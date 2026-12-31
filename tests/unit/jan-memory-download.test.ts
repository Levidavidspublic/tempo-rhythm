// A full account download and a way to load it back don't exist yet.
// These tests cover the memory Markdown download. Signed-in import is not covered.
import { expect, test } from "bun:test";
import { resolveObjectURL } from "node:buffer";
import { DeleteAccount } from "../../apps/web/components/flow/DeleteAccount";
import { candidates, Memories } from "../../apps/web/components/flow/Memory";
import { AlertDialogDescription } from "../../apps/web/components/ui/alert-dialog";
import { Button, Context, type View } from "../../apps/web/components/flow/ui";
import { type Fields, type Tables, uuid } from "../../apps/web/lib/insforge/flow/contract";
import { operations } from "../../apps/web/lib/insforge/flow/operations";
import { practice } from "../../apps/web/lib/insforge/flow/practice";
import { memories, zip } from "../../apps/web/lib/self/invented-person.fixture";
import { MAX_FACT } from "../../apps/web/lib/self/split";
import { FileError, readFile } from "../../apps/web/lib/self/zip";
import {
  Children,
  createElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";

const facts = [...memories, "שָׁלוֹם לעולם", "مَرْحَبًا بالعالم", "Tiles 🧑🏽‍🎨 🏳️‍🌈", "א".repeat(MAX_FACT)];

function memory(content: string): Fields["memories"] {
  return {
    content,
    sector: "general",
    salience: 1,
    decayRate: 0,
    lastAccessed: 1,
    accessCount: 0,
    source: null,
    importedAt: null,
  };
}

function person() {
  const { account, client } = practice();
  const uid = account.user.id;
  const rows = {
    memories: facts.map((content) => ({ ...memory(content), _id: uuid(), createdAt: 1, updatedAt: 1 })),
  } as Tables;
  return { uid, account, client, rows, mock: false, screen: "memory" } satisfies Partial<View>;
}

// Run hooks under the same provider as the screen. Inspect its returned elements
// before portals and DOM rendering so the actual button callbacks remain callable.
type Props = {
  children?: ReactNode;
  onClick?: () => void;
  type?: string;
  value?: string;
  onChange?: (event: { target: { value: string } }) => void;
  go?: string;
  disabled?: boolean;
  variant?: string;
};
function render(view: Partial<View>, draw: () => ReactNode) {
  let tree: ReactNode;
  function Probe() {
    tree = draw();
    return null;
  }
  renderToStaticMarkup(createElement(Context.Provider, { value: view as View }, createElement(Probe)));
  return tree;
}

function element(tree: ReactNode, match: (item: ReactElement<Props>) => boolean) {
  const found: ReactElement<Props>[] = [];
  function visit(node: ReactNode) {
    Children.forEach(node, (child) => {
      if (!isValidElement<Props>(child)) return;
      if (match(child)) found.push(child);
      visit(child.props.children);
    });
  }
  visit(tree);
  expect(found).toHaveLength(1);
  return found[0];
}

function download(view: Partial<View>, query = "") {
  const tree = render(view, () => {
    const screen = Memories();
    if (query) {
      // A render-phase update makes React render the same screen again with the search active.
      const field = element(screen, (item) => item.props.type === "search");
      if (field.props.value === "") field.props.onChange?.({ target: { value: query } });
    }
    return screen;
  });
  if (query) {
    const counter = element(tree, (item) => item.type === "output");
    expect(renderToStaticMarkup(counter.props.children)).toBe(`1 of ${facts.length} memories`);
  }
  const button = element(
    tree,
    (item) => item.type === Button && Children.toArray(item.props.children).includes("Export Markdown"),
  );
  const previous = Object.getOwnPropertyDescriptor(globalThis, "document");
  const files: File[] = [];
  const anchor = {
    href: "",
    download: "",
    click() {
      const blob = resolveObjectURL(this.href);
      if (!blob) throw Error("Missing download");
      files.push(new File([blob], this.download, { type: blob.type }));
    },
  };
  try {
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: {
        createElement(tag: string) {
          expect(tag).toBe("a");
          return anchor;
        },
      },
    });
    button.props.onClick?.();
  } finally {
    if (previous) Object.defineProperty(globalThis, "document", previous);
    else Reflect.deleteProperty(globalThis, "document");
  }
  expect(files).toHaveLength(1);
  return files[0];
}

async function expectAllFacts(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const expected = new TextEncoder().encode(facts.map((text) => `- ${text}`).join("\n"));
  // Keep unexpected file contents out of test failure logs.
  expect(Buffer.compare(bytes, expected) === 0).toBe(true);
}

test("the memory download contains every fact verbatim and no other bytes", async () => {
  const owner = person(),
    other = person();
  const add = operations(other.client, other.uid, () => {});
  await add.create("memories", memory("Another workshop"));
  other.rows.memories = await other.client.list(other.uid, "memories");
  expect(other.rows.memories).toHaveLength(1);
  await expect(owner.client.list(other.uid, "memories")).rejects.toMatchObject({
    code: "forbidden",
  });
  const markers = {
    key: uuid(),
    token: uuid(),
    session: uuid(),
    other: other.rows.memories[0],
  };
  Object.assign(owner.rows.memories[0], markers);
  const file = download(owner);
  expect(file.name).toBe("tempo-memory.md");
  expect(file.type).toBe("text/markdown");
  await expectAllFacts(file);
  expect(await readFile(file)).toEqual([{ name: file.name, text: await file.text() }]);
});

test("the memory download still contains every fact when search shows one match", async () => {
  await expectAllFacts(download(person(), "No writing before 10:00"));
});

// Practice takes pasted text. This feeds the file reader's text to practice, without running signed-in import.
function destination() {
  const { client, account } = practice();
  const uid = account.user.id;
  const list = () => client.list(uid, "memories");
  async function bringIn(file: File) {
    const docs = await readFile(file);
    const rows = { memories: await list() } as Tables;
    const memoryReview = candidates(docs.map((doc) => doc.text).join("\n\n"), "other", rows.memories);
    let pending: Promise<unknown> | undefined;
    const view: Partial<View> = {
      ...operations(client, uid, () => {}),
      uid,
      client,
      account,
      rows,
      mock: true,
      screen: "importMemory",
      memoryReview,
      setMemoryReview: () => {},
      run: (write) => {
        pending = write();
      },
    };
    const practiceImport = element(render(view, Memories), () => true);
    if (typeof practiceImport.type !== "function") throw Error("Missing practice import");
    const keep = element(
      render(view, practiceImport.type as () => ReactNode),
      (item) => item.type === Button && item.props.children === "Keep selected",
    );
    if (keep.props.disabled) {
      expect(memoryReview.every((item) => item.duplicate)).toBe(true);
      return;
    }
    keep.props.onClick?.();
    expect(pending).toBeDefined();
    await pending;
  }
  return { list, bringIn };
}

test("saving the memory download twice in practice keeps the same facts and row IDs", async () => {
  const file = download(person());
  const target = destination();
  await target.bringIn(file);
  const once = await target.list();
  expect(once.map((row) => row.content)).toEqual(facts);
  await target.bringIn(file);
  expect(await target.list()).toEqual(once);
});

async function memoryZip() {
  const file = download(person());
  const bytes = await zip({ [file.name]: await file.text(), "last.md": "- Last fact" }, false);
  return { file, bytes };
}

test("the file reader refuses the whole memory ZIP if a later entry is broken or the ZIP is cut", async () => {
  const { file, bytes } = await memoryZip();
  const broken = bytes.slice();
  const offset = Buffer.from(bytes).indexOf("Last fact");
  expect(offset).toBeGreaterThan(0);
  broken[offset] ^= 1;
  for (const bad of [new File([broken], "broken.zip"), new File([bytes.slice(0, -1)], "cut.zip")]) {
    await expect(readFile(bad)).rejects.toBeInstanceOf(FileError);
  }
  expect(await readFile(new File([bytes], "facts.zip"))).toEqual([
    { name: file.name, text: await file.text() },
    { name: "last.md", text: "- Last fact" },
  ]);
});

test("the file reader refuses memory Markdown ending in incomplete UTF-8", async () => {
  const file = download(person());
  const cut = new File([file, new Uint8Array([0xf0, 0x9f])], file.name);
  await expect(readFile(cut)).rejects.toBeInstanceOf(FileError);
});

test("saving the text from a valid memory ZIP twice in practice preserves existing rows", async () => {
  const target = destination();
  await target.bringIn(new File(["- Existing fact"], "before.md"));
  const before = await target.list();
  expect(before).toHaveLength(1);
  const { bytes } = await memoryZip();
  const intact = new File([bytes], "facts.zip");
  await target.bringIn(intact);
  const after = await target.list();
  expect(after[0]).toEqual(before[0]);
  expect(after.map((row) => row.content)).toEqual(["Existing fact", ...facts, "Last fact"]);
  await target.bringIn(intact);
  expect(await target.list()).toEqual(after);
});

test("the own-account confirmation tells the person where to download memories first", () => {
  const owner = person();
  const question = element(render(owner, DeleteAccount), (item) => item.props.go === "Delete my account");
  const draw = question.type as (props: Props) => ReactNode;
  let advised = false;
  const send = element(
    render(owner, () => draw(question.props)),
    (item) => {
      if (item.type === AlertDialogDescription) {
        expect(renderToStaticMarkup(item.props.children)).toContain(
          "Settings, then Memory, and press Export Markdown first",
        );
        advised = true;
      }
      if (item.props.variant !== "destructive") return false;
      expect(advised).toBe(true);
      return true;
    },
  );
  expect(send.props.children).toBe("Delete my account");
  expect(send.props.onClick).toBeFunction();
});
