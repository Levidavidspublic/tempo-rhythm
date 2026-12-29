export const states = ["new", "looking", "repaired"] as const;
export type State = (typeof states)[number];
export type Block =
  | [number, number, number, number, "panel" | "line" | "cover"]
  | [number, number, number, number, "paint" | "edge" | "blur", string, number];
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
export type Waiting = Report & { refused?: "invalid" | "large" | "help" };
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
  refused?: Waiting["refused"];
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
  if (response.status === 422 && (await response.json()).help) return { refused: "help" };
  if (response.status === 400) return { refused: "invalid" };
  if (response.status === 413) return { refused: "large" };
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

// Take a vector picture of the painted viewport. Read line fragments, never
// glyphs, form values, URLs or media. Only numeric geometry and colours leave.
type Bounds = Pick<DOMRect, "left" | "top" | "right" | "bottom">;
export function layout(root: Document, width: number, height: number): Block[] {
  const blocks: Block[] = [];
  const range = root.createRange();
  const pixel = root.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!pixel) return [];
  const colors = new Map<string, string>();
  function color(css: string) {
    if (!colors.has(css)) {
      pixel!.clearRect(0, 0, 1, 1);
      pixel!.fillStyle = css;
      pixel!.fillRect(0, 0, 1, 1);
      const rgba = pixel!.getImageData(0, 0, 1, 1).data;
      const bytes = rgba.slice(0, rgba[3] === 255 ? 3 : 4);
      colors.set(css, rgba[3] ? "#" + Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("") : "");
    }
    return colors.get(css)!;
  }
  function visit(el: Element, clip: Bounds) {
    if (blocks.length >= 600 || el.matches("[data-feedback],script,style,svg,canvas,video,img,iframe")) return;
    const style = root.defaultView!.getComputedStyle(el);
    if (style.display === "none" || style.visibility !== "visible" || style.opacity === "0") return;
    const rect = el.getBoundingClientRect();
    function paint(r: Bounds, kind: "paint" | "edge" | "blur", css: string, radius = 0) {
      const x = Math.round(Math.max(clip.left, r.left));
      const y = Math.round(Math.max(clip.top, r.top));
      const w = Math.round(Math.min(clip.right, r.right)) - x;
      const h = Math.round(Math.min(clip.bottom, r.bottom)) - y;
      if (w <= 0 || h <= 0 || blocks.length >= 600) return;
      const fill = color(css);
      if (fill) blocks.push([x, y, w, h, kind, fill, Math.min(Math.round(radius), w, h)]);
    }
    const radius = parseFloat(style.borderTopLeftRadius) || 0;
    paint(rect, "paint", style.backgroundColor, radius);
    if (parseFloat(style.borderTopWidth)) paint(rect, "edge", style.borderTopColor, radius);
    if (el.matches("input,textarea,select,[contenteditable=true]")) return;
    if (style.overflowX !== "visible" || style.overflowY !== "visible") {
      clip = {
        left: Math.max(rect.left, clip.left), top: Math.max(rect.top, clip.top),
        right: Math.min(rect.right, clip.right), bottom: Math.min(rect.bottom, clip.bottom),
      };
      if (clip.right <= clip.left || clip.bottom <= clip.top) return;
    }
    for (const child of el.childNodes) {
      if (child.nodeType === 1) visit(child as Element, clip);
      else if (child.nodeType === 3) {
        range.selectNodeContents(child);
        for (const line of range.getClientRects()) {
          if (line.width > 1) paint(line, "blur", style.color, 4);
        }
      }
    }
  }
  visit(root.body, { left: 0, top: 0, right: width, bottom: height });
  return blocks;
}

export function outbox(store: Storage, uid: string) {
  const prefix = "feedback:" + uid + ":";
  return {
    add(report: Waiting) {
      store.setItem(prefix + report.id, JSON.stringify(report));
    },
    remove(id: string) {
      store.removeItem(prefix + id);
    },
    list(): Waiting[] {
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
