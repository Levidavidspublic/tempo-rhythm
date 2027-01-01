// A link becomes parts and items. Server only: the page comes through fetchLink and its rules, unchanged.
// - What the page says is text. It is never followed, never sent to a model and never stored here.
// - One call reads one page. When that page only points to the full list on the same site, the answer is
//   a question. The second page is read only after the person's yes, and never from another host.
import { fetchFrom, fetchLink, LINK_MESSAGES, type LinkDeps, type LinkErrorCode, parseLinkUrl } from "../../sources/fetch-link";
import { type List, outlineText, toOutline } from "./outline";
import type { OutlineAnswer, OutlineProblem, ReadOutline } from "./types";

export const FULL_LIST_QUESTION = "Read the full list?";

export type LinkOutlineCode = LinkErrorCode | "foreign_host" | "no_list";

export const LINK_OUTLINE_MESSAGES: Record<LinkOutlineCode, string> = {
  ...LINK_MESSAGES,
  foreign_host: "The full list is on another website, so Tempo does not open it from here. You can paste the list instead.",
  no_list: "We found no list on this page. You can paste the list instead.",
};

export type LinkOutline =
  | { ok: true; kind: "outline"; url: string; outline: List }
  | { ok: true; kind: "question"; question: typeof FULL_LIST_QUESTION; pageUrl: string; fullUrl: string; outline: List }
  | { ok: false; code: LinkOutlineCode; message: string };

const refuse = (code: LinkOutlineCode): LinkOutline => ({ ok: false, code, message: LINK_OUTLINE_MESSAGES[code] });

const POINTER = /\[([^[\]]{1,200})\]\(([^()\s]{1,2048})\)/g;
const FULL =
  /\b(?:full|complete|entire|whole)\s+(?:\w+\s+)?(?:index|list|catalog(?:ue)?|contents|syllabus|curriculum|outline)\b|\ball (?:lessons|items|chapters)\b|(?:הרשימה|התוכן|האינדקס|הסילבוס)\s+המלאה?|כל השיעורים/i;

const hostOf = (url: string) => new URL(url).hostname.toLowerCase().replace(/\.$/, "");

/** The link that the page itself names as the full list. The one named most often wins. */
function fullListLink(text: string, pageUrl: string): string | null {
  const found = new Map<string, number>();
  for (const [, label, target] of text.matchAll(POINTER)) {
    if (!FULL.test(label)) continue;
    let url: URL | LinkErrorCode;
    try {
      url = parseLinkUrl(new URL(target, pageUrl).toString());
    } catch {
      continue;
    }
    if (typeof url === "string" || url.toString() === pageUrl) continue;
    found.set(url.toString(), (found.get(url.toString()) ?? 0) + 1);
  }
  return [...found].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** First step: the link the person typed. */
export async function outlineLink(raw: string, deps: LinkDeps = {}, inGoal = 0): Promise<LinkOutline> {
  const page = await fetchLink(raw, deps);
  if (!page.ok) return refuse(page.code);
  const outline = outlineText(page.text, { from: "link", inGoal });
  if (outline.count.chosenItems) {
    outline.title ??= page.title || null;
    return { ok: true, kind: "outline", url: page.finalUrl, outline };
  }
  const fullUrl = fullListLink(page.text, page.finalUrl);
  if (!fullUrl) return refuse("no_list");
  if (hostOf(fullUrl) !== hostOf(page.finalUrl)) return refuse("foreign_host");
  return { ok: true, kind: "question", question: FULL_LIST_QUESTION, pageUrl: page.finalUrl, fullUrl, outline };
}

/** Second step, after the yes. Both addresses come back from the browser, so the host is checked again here. */
export async function outlineFullList(pageUrl: string, fullUrl: string, deps: LinkDeps = {}, inGoal = 0): Promise<LinkOutline> {
  const from = parseLinkUrl(pageUrl);
  const to = parseLinkUrl(fullUrl);
  if (typeof from === "string") return refuse(from);
  if (typeof to === "string") return refuse(to);
  const host = hostOf(to.toString());
  if (hostOf(from.toString()) !== host) {
    // The typed link may have led to another name of the site, such as www. Only that page can say so.
    const pointing = await fetchLink(from.toString(), deps);
    if (!pointing.ok) return refuse(pointing.code);
    if (hostOf(pointing.finalUrl) !== host) return refuse("foreign_host");
  }

  // A redirect may lead away. That address is refused before anything is sent to it.
  let foreign = false;
  const page = await fetchLink(to.toString(), {
    resolve: deps.resolve,
    timeoutMs: deps.timeoutMs,
    connect: (addresses) => {
      const send = deps.fetcher ?? (deps.connect ?? fetchFrom)(addresses);
      return (url, init) => {
        if (hostOf(url) === host) return send(url, init);
        foreign = true;
        return Promise.reject(new Error("foreign host"));
      };
    },
  });
  if (foreign) return refuse("foreign_host");
  if (!page.ok) return refuse(page.code);
  const outline = outlineText(page.text, { from: "link", inGoal });
  if (!outline.count.chosenItems) return refuse("no_list");
  outline.title ??= page.title || null;
  return { ok: true, kind: "outline", url: page.finalUrl, outline };
}

const PROBLEM: Record<LinkOutlineCode, OutlineProblem> = {
  bad_url: "address",
  not_https: "address",
  blocked_address: "address",
  foreign_host: "address",
  too_big: "too-long",
  empty: "empty",
  no_list: "empty",
  dns_failed: "unread",
  too_many_redirects: "unread",
  timeout: "unread",
  bad_type: "unread",
  http_error: "unread",
  network: "unread",
};

/** The `outline` call of /api/flow/goals. `deps` stands in for the web in tests. */
export function outlineReader(deps: LinkDeps = {}): ReadOutline {
  return async (input): Promise<OutlineAnswer> => {
    if ("text" in input) {
      const list = outlineText(input.text);
      if (list.problem?.code === "empty") return { problem: "empty" };
      if (list.problem?.code === "too_big") return { problem: "too-long" };
      return { outline: toOutline(list, "paste") };
    }
    const read = input.from ? await outlineFullList(input.from, input.link, deps) : await outlineLink(input.link, deps);
    if (!read.ok) return { problem: PROBLEM[read.code] };
    return { outline: toOutline(read.outline, "link", read.kind === "question" ? read.fullUrl : null) };
  };
}

export const readOutline: ReadOutline = outlineReader();
