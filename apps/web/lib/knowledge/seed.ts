// Tempo's own knowledge (contract P11). Short guides in Tempo's words, searched with every chat question
// next to the person's own files, links and past chats (P09), as sources of kind 'knowledge'.
// The Markdown files in ./seed/ are the source. KNOWLEDGE_SEED below holds the same text, so the app
// reads no files at run time. tests/unit/tempo-chat-artifacts.test.tsx fails when the two differ; to refresh,
// paste each file's text in as a JSON string. Pure: no I/O.
import { chunkText } from "../sources/chunk";

/** File name (without .md) to the file's exact text. */
export const KNOWLEDGE_SEED: Readonly<Record<string, string>> = {
  "bad-day-plan":
    "# A plan for a bad day\nKeywords: bad day, low energy, no energy, exhausted, burned out, burnt out, can't do anything, nothing done, rough day, hard day, יום רע, אין לי כוח, יום קשה\n\nSome days the battery is low. That is allowed.\nPick one thing that matters today. Only one.\nMake it smaller: the 10-minute version counts.\nCover the basics: water, food, medicine if you take it, some light.\nMove the rest to another day on purpose. Moving a task is a plan, not a failure.\nTell one person, or write one line about how the day went.\nTomorrow starts fresh. You do not need to make up for today.\n",
  "body-doubling":
    '# Body doubling\nKeywords: body doubling, body double, work with someone, someone with me, accountability, work alongside, focus with others, alone I can\'t focus, focus session, גוף כפול, לעבוד עם מישהו\n\nBody doubling means doing your task while another person is there.\nThey do not need to help. Their presence helps the brain stay on task.\nIt can be a friend on a video call, a library, a cafe, or an online focus room.\nSay out loud what you will do and for how long, for example "reply to 3 emails in 25 minutes".\nAt the end, say what you did. Small wins count.\nIf no one is free, a recorded "work with me" video can also help.\n',
  "planning-the-day":
    "# Planning the day\nKeywords: plan my day, planning my day, daily plan, too many tasks, what to do today, prioritize, prioritise, priorities, to do list, todo list, לתכנן את היום, תוכנית ליום, יותר מדי משימות\n\nA short plan beats a long list.\nPick up to three tasks that matter today. Put the hardest one where your energy is best.\nGive each task a time, not only a place on the list.\nLeave empty space in the day. Things take longer than planned, and that is normal.\nGroup small tasks, like calls and emails, into one block.\nAt the end of the day, look at what you did, not only what is left.\n",
  "rejection-sensitivity":
    '# When criticism hurts a lot\nKeywords: rejection sensitivity, rejection sensitive, rejection, criticism, criticized, criticised, feedback hurt, they hate me, everyone is angry, feel rejected, rsd, רגישות לדחייה, ביקורת, מרגיש דחוי, מרגישה דחויה\n\nSome people with ADHD feel rejection and criticism very strongly. The feeling is real, even when the facts are smaller.\nName it: "This is the rejection feeling. It is loud right now."\nWait before you answer a hard message. One hour is often enough.\nWrite down the facts you know, and the story your brain adds. Keep them apart.\nAsk a person you trust what they see.\nBe kind to yourself, the way you would be with a friend.\nIf these feelings are very heavy or come often, talking with a professional can help.\n',
  "starting-a-task":
    "# Getting started when you can't\nKeywords: get started, getting started, can't get started, cannot get started, motivation, no motivation, avoid, avoiding, putting it off, keep putting off, task paralysis, להתחיל, אין לי מוטיבציה, דוחה\n\nNot starting is not laziness. The task may feel boring, unclear or scary.\nAsk: what makes this hard? Unclear tasks need a first step. Boring tasks need a reward. Scary tasks need a smaller step.\nTry a 5-minute start. Set a timer and do only 5 minutes. You may stop after.\nMake it interesting: music, a new place, a race against the timer.\nPair it with something you like, such as a drink or a podcast.\nStarting is the hardest part. Once you start, keep the next step in sight.\n",
  "task-breakdown":
    '# Breaking a big task down\nKeywords: break down, break it down, too big, overwhelmed, overwhelming, where to start, stuck on a task, can\'t start, cannot start, procrastinating, procrastinate, first step, לפרק, משימה גדולה, לא יודע מאיפה להתחיל\n\nA big task feels heavy because the brain sees all of it at once.\nCut it into steps of 5 to 15 minutes.\nEach step starts with a verb you can see: open, write, send, call.\nThe first step should be so small it feels silly. "Open the file" is a good first step.\nWrite only the next three steps. You can plan the rest later.\nWhen a step is done, tick it off. Seeing progress gives the brain a little reward.\nIf a step still feels hard, cut it again.\n',
  "time-blindness":
    '# Time blindness\nKeywords: time blindness, lose track of time, losing track of time, lost track of time, always late, running late, how long things take, time slips, forget the time, עיוורון זמן, מאחר, מאחרת, לאבד את תחושת הזמן\n\nTime blindness means "later" and "now" feel the same. It is a brain difference, not a choice.\nMake time visible. Use a timer you can see, not only a clock.\nGuess how long a task will take, then check. Over a week your guesses get better.\nAdd a buffer. Most tasks take about one and a half times what you first think.\nSet two alarms before you need to leave: one to start wrapping up, one to walk out.\nPut the start time in your plan, not only the deadline.\n',
  transitions:
    "# Switching between tasks\nKeywords: transition, transitions, switching tasks, switch tasks, change tasks, stop what i am doing, stop what i'm doing, hard to stop, hyperfocus, hyperfocused, can't stop, מעבר בין משימות, היפרפוקוס, קשה לעצור\n\nStopping one thing and starting another costs energy.\nGive yourself a warning before the switch: a timer 10 minutes before the end.\nLeave a note for future you: where you stopped and the very next step.\nUse a short bridge between tasks: stand up, drink water, take three breaths.\nStart the new task with its smallest step.\nAfter deep focus, plan a soft landing. Check the time, eat, and look at what is next.\n",
};

export type KnowledgeDoc = { slug: string; title: string; keywords: string[]; body: string };

/** One seed file: "# Title", then "Keywords: a, b, c", then the body. */
export function parseKnowledgeDoc(slug: string, text: string): KnowledgeDoc {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const title = (lines.find((l) => l.startsWith("# ")) ?? slug).replace(/^#\s+/, "").trim();
  const kwLine = lines.find((l) => /^keywords:/i.test(l)) ?? "";
  const keywords = kwLine
    .replace(/^keywords:/i, "")
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);
  const body = lines
    .filter((l) => !l.startsWith("# ") && !/^keywords:/i.test(l))
    .join("\n")
    .trim();
  return { slug, title, keywords, body };
}

export const KNOWLEDGE_DOCS: readonly KnowledgeDoc[] = Object.entries(KNOWLEDGE_SEED)
  .map(([slug, text]) => parseKnowledgeDoc(slug, text))
  .sort((a, b) => a.slug.localeCompare(b.slug));

/** The seed op: every guide as a source of kind 'knowledge', cut into chunks like an upload (P07). */
export function knowledgeSources(): {
  id: string;
  kind: "knowledge";
  name: string;
  status: "ready";
  chunks: string[];
}[] {
  return KNOWLEDGE_DOCS.map((d) => ({
    id: `knowledge:${d.slug}`,
    kind: "knowledge" as const,
    name: d.title,
    status: "ready" as const,
    chunks: chunkText(d.body),
  }));
}

/** Lower case, letters and digits only (any script), single spaces. */
export function normalizeWords(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u2018\u2019']/g, "'")
    .replace(/[^\p{L}\p{N}']+/gu, " ")
    .replace(/(^|\s)'+|'+(?=\s|$)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** A search hit in the shape search.ts reads (`kind`, `id`, `name`, `content`). */
export type KnowledgeHit = { kind: "knowledge"; id: string; name: string; content: string };

/**
 * Guides whose keywords appear in the question as whole words, most keywords first, at most n.
 * A question with no keyword gets no guide, so ordinary questions stay as they were.
 */
export function searchKnowledge(question: string, n = 2): KnowledgeHit[] {
  const q = ` ${normalizeWords(question)} `;
  if (!q.trim()) return [];
  return KNOWLEDGE_DOCS.map((d) => ({
    d,
    score: d.keywords.filter((k) => {
      const w = normalizeWords(k);
      return w !== "" && q.includes(` ${w} `);
    }).length,
  }))
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || a.d.slug.localeCompare(b.d.slug))
    .slice(0, Math.max(0, n))
    .map(({ d }) => ({
      kind: "knowledge",
      id: `knowledge:${d.slug}`,
      name: d.title,
      content: d.body,
    }));
}
