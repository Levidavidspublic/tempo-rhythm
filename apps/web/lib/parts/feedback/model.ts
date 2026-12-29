export const states = ["new", "looking", "repaired"] as const;
export type State = (typeof states)[number];
export type Block = [number, number, number, number, "panel" | "line" | "cover"];
export type Report = {
  id: string;
  kind: "off" | "like";
  words: string;
  consent: boolean;
  page: string;
  width: number;
  height: number;
  version: string;
  error: "script" | "promise" | "none";
  picture: Block[];
};
export type Item = Omit<Report, "consent"> & { state: State; answer: string };
export type RequestData =
  | { op: "mine" | "inbox" | "counts" }
  | { op: "send"; report: Report }
  | { op: "undo"; id: string }
  | { op: "answer"; id: string; state: State; answer: string };
export type Transport = (
  uid: string,
  data: RequestData
) => Promise<{
  items?: Item[];
  manager?: boolean;
  counts?: Record<string, number>;
  ok?: boolean;
}>;
export const example: Transport = async () => ({ items: [], manager: false });
export const tempo: Transport = async (uid, data) => {
  const response = await fetch("/api/feedback", {
    method: "POST",
    headers: { "content-type": "application/json", "x-tempo-session": "1" },
    body: JSON.stringify({ uid, ...data }),
    cache: "no-store",
    redirect: "error",
  });
  if (!response.ok) throw Error("Unavailable");
  return response.json();
};

export function groups(items: Item[]) {
  const map = new Map<string, Item[]>();
  for (const item of items) {
    const key = [
      item.page,
      item.kind,
      item.words
        .toLowerCase()
        .replace(/[\s\p{P}]+/gu, " ")
        .trim(),
    ].join("|");
    const list = map.get(key) ?? [];
    list.push(item);
    map.set(key, list);
  }
  return [...map.values()];
}

export function question(start: number, last: number, now: number) {
  const days = Math.floor((now - start) / 86400000);
  if (days >= 10 && last < 10) return 10;
  if (days >= 3 && last < 3) return 3;
  return 0;
}

// Only fixed tags and rounded positions. Never serialize DOM, text, URLs, media or styles.
export function layout(root: ParentNode, width: number, height: number): Block[] {
  const blocks: Block[] = [];
  for (const el of root.querySelectorAll("main,header,nav,section,button,h1,h2,p,input,textarea")) {
    if (el.closest("[data-feedback]")) continue;
    const r = el.getBoundingClientRect();
    if (
      r.bottom <= 0 ||
      r.right <= 0 ||
      r.left >= width ||
      r.top >= height ||
      !r.width ||
      !r.height
    )
      continue;
    const line = el.matches("p,h1,h2");
    blocks.push([
      Math.round(r.left / 8) * 8,
      Math.round(r.top / 8) * 8,
      line ? 96 : Math.round(r.width / 8) * 8,
      line ? 10 : Math.round(r.height / 8) * 8,
      line ? "line" : "panel",
    ]);
    if (blocks.length === 250) break;
  }
  return blocks;
}

export function outbox(store: Storage, uid: string) {
  const prefix = "feedback:" + uid + ":";
  return {
    add(report: Report) {
      store.setItem(prefix + report.id, JSON.stringify(report));
    },
    remove(id: string) {
      store.removeItem(prefix + id);
    },
    list(): Report[] {
      return Object.keys(store)
        .filter((k) => k.startsWith(prefix))
        .map((k) => JSON.parse(store.getItem(k)!));
    },
  };
}

// Discard covered geometry before storage, so removing a cover cannot reveal it.
export function masked(blocks: Block[]) {
  const covers = blocks.filter((b) => b[4] === "cover");
  return blocks.filter(
    ([x, y, w, h, kind]) =>
      kind === "cover" ||
      !covers.some(([a, b, c, d]) => a < x + w && b < y + h && a + c > x && b + d > y)
  );
}
