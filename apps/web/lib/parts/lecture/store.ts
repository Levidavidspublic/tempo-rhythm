import { exampleNotes, type Line, type Row } from "./notes";

function result<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export async function openBook(owner: string, lost: (deleted: boolean) => void) {
  if (!owner) throw Error("Sign in first");
  const request = indexedDB.open("tempo:lecture:" + owner, 1);
  request.onupgradeneeded = () => {
    const db = request.result;
    db.createObjectStore("lessons", { autoIncrement: true });
    for (const name of ["text", "sound"]) {
      db.createObjectStore(name, { autoIncrement: true }).createIndex("lesson", "lesson");
    }
  };
  const db = await result(request);
  db.onclose = () => lost(false);
  db.onversionchange = event => {
    db.close();
    lost(event.newVersion === null);
  };
  async function save(name: string, value: unknown, key?: number) {
    const tx = db.transaction(name, "readwrite", { durability: "strict" });
    const write = tx.objectStore(name).put(value, key);
    return new Promise<number>((resolve, reject) => {
      tx.oncomplete = () => resolve(Number(write.result));
      tx.onabort = () => reject(tx.error);
    });
  }
  function index(name: string) {
    return db.transaction(name).objectStore(name).index("lesson");
  }
  return {
    close: () => db.close(),
    start: () => save("lessons", Date.now()),
    async list() {
      const store = db.transaction("lessons").objectStore("lessons");
      const [keys, dates] = await Promise.all([result(store.getAllKeys()), result(store.getAll())]);
      return keys.map((id, i) => ({ id: Number(id), date: Number(dates[i]) })).reverse();
    },
    append: (lesson: number, line: Line) => save("text", { ...line, lesson }),
    // Queue the transaction immediately, even when the previous draft is still committing.
    async replaceDraft(lesson: number, line: Line) {
      const tx = db.transaction("text", "readwrite", { durability: "strict" });
      const store = tx.objectStore("text");
      const cursor = store.index("lesson").openCursor(lesson, "prev");
      return new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
        cursor.onsuccess = () => {
          const item = cursor.result;
          if (item?.value.mark) return item.continue();
          if (item?.value.draft) item.update({ ...line, lesson });
          else store.add({ ...line, lesson });
        };
      });
    },
    audio: (lesson: number, blob: Blob) => save("sound", { lesson, blob }),
    async sound(lesson: number) {
      const keys = await result(index("sound").getAllKeys(lesson));
      const parts: Blob[] = [];
      for (const key of keys) parts.push((await result(db.transaction("sound").objectStore("sound").get(key))).blob);
      return parts.length ? new Blob(parts, { type: parts[0].type }) : null;
    },
    approve: (lesson: number, row: Row) => save("text", { ...row, lesson, yes: !row.yes }, row.id),
    async undo(id: number) {
      await result(db.transaction("text", "readwrite").objectStore("text").delete(id));
    },
    async read(lesson: number, page = 0) {
      const lines: Row[] = [];
      const notes = exampleNotes();
      let count = 0;
      let sensitive = false;
      const cursor = index("text").openCursor(lesson);
      await new Promise<void>((resolve, reject) => {
        cursor.onerror = () => reject(cursor.error);
        cursor.onsuccess = () => {
          const item = cursor.result;
          if (!item) return resolve();
          const row = { ...item.value, id: Number(item.primaryKey) };
          if (Math.floor(count++ / 40) === page) lines.push(row);
          if (row.sensitive) sensitive = true;
          notes.add(row);
          item.continue();
        };
      });
      return { notes, lines, count, page, lesson, sensitive };
    },
  };
}
export type Book = Awaited<ReturnType<typeof openBook>>;
