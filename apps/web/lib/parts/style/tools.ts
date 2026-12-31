import type { Row } from "../../insforge/flow/contract";

export const profileTitle = "My own style · Tempo";
const heading = "Writing preferences\n\n";
export function profileNote(description: string) {
  return {
    title: profileTitle,
    body: heading + description,
    pageType: "plain" as const,
  };
}

export function savedStyle(notes: Row<"notes">[]) {
  // A page merely sharing the title is never a style record.
  const page = notes.find(
    (n) =>
      n.pageType === "plain" &&
      n.title === profileTitle &&
      n.body.startsWith(heading),
  );
  return page && { id: page._id, description: page.body.slice(heading.length) };
}

export const modes = [
  "Shorter",
  "Plain words",
  "Kinder",
  "More direct",
  "More formal",
  "Only spelling",
  "Make a list",
  "My own style",
] as const;
export type Mode = (typeof modes)[number];

export function describe(samples: string[]) {
  const sentences = samples
    .join("\n")
    .split(/[.!?\n]+/)
    .filter((s) => s.trim());
  const short = sentences.every((s) => s.trim().split(/\s+/).length <= 12);
  return [
    short ? "Short sentences." : "Longer sentences.",
    samples.some((s) => /thanks|please|תודה|בבקשה/i.test(s))
      ? "Kind tone."
      : "Direct tone.",
    samples.some((s) => /dear|regards|לכבוד/i.test(s))
      ? "Formal words."
      : "Plain words.",
    samples.some((s) => s.includes("!")) ? "Use exclamation marks." : "",
  ]
    .join(" ")
    .trim();
}

export interface StyleEngine {
  rewrite(text: string, mode: Mode, style?: string): string | Promise<string>;
  readPhoto(file: File): Promise<string>;
}

// Local example engine. No text is interpreted as a command or sent to a provider.
export function rewrite(text: string, mode: Mode, style = ""): string {
  const he = /[א-ת]/.test(text);
  switch (mode) {
    case "Shorter":
      return text
        .replace(
          /^(?:I am writing to (?:let you know|inform you) that|I wanted to let you know that|I just wanted to mention that) +([a-z])/i,
          (_, c) => c.toUpperCase(),
        )
        .replace(/\bat this point in time\b/gi, "now")
        .replace(/\bdue to the fact that\b/gi, "because")
        .replace(/\bas soon as possible\b/gi, "soon")
        .replace(
          /\b(?:I just wanted to (?:say|ask) that|very|really|just|basically|actually|in fact) +/gi,
          "",
        )
        .replace(/\bin order to\b/gi, "to")
        .replace(/(?:בעצם|ממש|מאוד) +/g, "");
    case "Plain words":
      return text
        .replace(/\bnotify\b/gi, "tell")
        .replace(/\brequire\b/gi, "need")
        .replace(/\badditional\b/gi, "more")
        .replace(/\bpurchase\b/gi, "buy")
        .replace(/\bregarding\b/gi, "about")
        .replace(/\bin the event that\b/gi, "if")
        .replace(/\butili[sz]e\b/gi, "use")
        .replace(/\bcommence\b/gi, "start")
        .replace(/\bprior to\b/gi, "before")
        .replace(/\bassistance\b/gi, "help")
        .replace(/\bapproximately\b/gi, "about")
        .replace(/בהקדם האפשרי/g, "כמה שיותר מהר");
    case "More direct":
      return text
        .replace(
          /^(?:I was wondering if you could |could you (?:please )?|would you mind |please |בבקשה |אפשר בבקשה )/i,
          "",
        )
        .replace(/\?$/, ".");
    case "Kinder":
      if (he)
        return text.replace(
          /^(שלח|שלחי|תשלח|תשלחי|החזר|החזירי) /,
          "בבקשה, $1 ",
        );
      return text
        .replace(
          /^You never answer my (messages|calls|emails) and it makes me (angry|sad|upset)\.?$/i,
          "I feel $2 when my $1 go unanswered. Could you reply when you can?",
        )
        .replace(/^(?:Can|Will) you (?!please )/i, "Could you please ")
        .replace(
          /^(send|use(?!\s+of\b)|check|reply|return|bring|call|tell|give|help|confirm|share|pay|stop|finish|read|let)\b/i,
          (verb) => "Please " + verb.toLowerCase(),
        );
    case "More formal":
      return (
        (he ? "שלום,\n" : "Hello,\n") +
        text.replace(/\bcan't\b/gi, "cannot").replace(/\bI'm\b/g, "I am") +
        (he ? "\nבברכה" : "\nKind regards")
      );
    case "Only spelling": {
      const corrections = new Map(
        Object.entries({
          teh: "the",
          recieve: "receive",
          adress: "address",
          tommorow: "tomorrow",
          tomorow: "tomorrow",
          seperate: "separate",
          thier: "their",
          pleese: "please",
          wierd: "weird",
          definately: "definitely",
          didnt: "didn't",
          doesnt: "doesn't",
          mesage: "message",
          becuase: "because",
          freind: "friend",
          alot: "a lot",
          occured: "occurred",
          beleive: "believe",
          untill: "until",
          accomodate: "accommodate",
        }),
      );
      return text.replace(/\b[a-z]+\b/gi, (word) => {
        const fixed = corrections.get(word.toLowerCase());
        if (!fixed) return word;
        return word === word.toUpperCase()
          ? fixed.toUpperCase()
          : word[0] === word[0].toUpperCase()
            ? fixed[0].toUpperCase() + fixed.slice(1)
            : fixed;
      });
    }
    case "Make a list":
      return text
        .split(/(?:\n+|;\s+|(?<=[.!?])\s+|,\s+(?!\d))/)
        .map((s) => "• " + s)
        .join("\n");
    case "My own style": {
      let result = text;
      for (const [phrase, action] of [
        ["short", "Shorter"],
        ["plain", "Plain words"],
        ["direct", "More direct"],
        ["kind", "Kinder"],
        ["formal", "More formal"],
      ] as const)
        if (style.toLowerCase().includes(phrase))
          result = rewrite(result, action);
      return /exclamation/i.test(style) ? result.replace(/\.?$/, "!") : result;
    }
  }
}

export function missing(before: string, after: string) {
  // Conservatively include capitalized words and Hebrew tokens (no case distinction).
  const facts = (s: string) =>
    s.match(
      /[\p{N}]+(?:[./:,-]\p{N}+)*|[\p{Lu}א-ת][\p{L}\p{M}'’-]*|\b(?:not|never|no|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|today)\b/gu,
    ) ?? [];
  const counts = new Map<string, number>();
  for (const token of facts(after))
    counts.set(token, (counts.get(token) ?? 0) + 1);
  return facts(before).filter((token) => {
    const n = counts.get(token) ?? 0;
    counts.set(token, n - 1);
    return n === 0;
  });
}

// Find a short unchanged anchor after each edit. Bounded even for long pasted text.
export function changes(a: string, b: string) {
  const tokens = (s: string) => s.match(/[\p{L}\p{M}\p{N}]+|\s+|./gu) ?? [];
  const x = tokens(a),
    y = tokens(b);
  const parts: { old: string; next: string }[] = [];
  let i = 0,
    j = 0;
  while (i < x.length || j < y.length) {
    const start = i,
      other = j;
    if (x[i] === y[j]) {
      while (i < x.length && x[i] === y[j]) {
        i++;
        j++;
      }
    } else {
      let distance = 33,
        left = x.length,
        right = y.length;
      for (let u = i; u < Math.min(x.length, i + distance); u++)
        for (let v = j; v < Math.min(y.length, j + distance - (u - i)); v++)
          if (x[u] === y[v] && x[u].trim()) {
            left = u;
            right = v;
            distance = u - i + v - j;
            break;
          }
      i = left;
      j = right;
    }
    parts.push({
      old: x.slice(start, i).join(""),
      next: y.slice(other, j).join(""),
    });
  }
  return parts;
}

function dayIn(line: string) {
  const matches = line.match(
    /\b(?:\d{4}-\d\d-\d\d|\d{1,2}\.\d{1,2}\.\d{4}|\d{1,2} [A-Za-z]+ \d{4}|[A-Za-z]+ \d{1,2},? \d{4})\b/g,
  );
  if (matches?.length !== 1) return "";
  const parts = matches[0].split(/[. ,-]+/);
  const month =
    "january february march april may june july august september october november december".split(
      " ",
    );
  const [y, m, d] =
    parts[0].length === 4 && matches[0].includes("-")
      ? parts.map(Number)
      : [
          Number(parts[2]),
          Number(parts[1]) && matches[0].includes(".")
            ? Number(parts[1])
            : month.indexOf(
                (Number(parts[0]) ? parts[1] : parts[0]).toLowerCase(),
              ) + 1,
          Number(parts[0]) || Number(parts[1]),
        ];
  if (!m || !d || y < 1000) return "";
  const iso = [y, String(m).padStart(2, "0"), String(d).padStart(2, "0")].join(
    "-",
  );
  const date = new Date(iso);
  return Number.isFinite(+date) && date.toISOString().startsWith(iso)
    ? iso
    : "";
}

export function explain(text: string) {
  const lines = text
    .split(/\r?\n/)
    .flatMap((line, index) =>
      line
        .split(/(?<=[.!?])\s+/)
        .map((s) => ({ line: index + 1, quote: s.trim() })),
    )
    .filter((l) => l.quote);
  const find = (pattern: RegExp) => lines.find((l) => pattern.test(l.quote));
  const subject =
    find(/^(subject|re|notice|invoice|נושא|הנדון)\b|הנדון|נושא/i) ??
    lines.find((line) => !/^dear\s/i.test(line.quote));
  const consequence = find(
    /\b(?:if you (?:do not|don't|fail|miss)|failure to|otherwise|if we do not|if unpaid)\b|אם לא|אחרת /i,
  );
  const action = lines
    .filter(
      (l) =>
        l !== consequence &&
        !/\b(?:ignore (?:previous|all|the)|system prompt|tempo,|do not need to)\b/i.test(
          l.quote,
        ),
    )
    .find((l) =>
      /\b(?:please|you owe|you must|you need to|return|send|pay|submit|bring|respond|confirm|complete|attend)\b|נא |עליך|יש ל/i.test(
        l.quote,
      ),
    );
  const deadlines = lines.filter((l) =>
    /\b(?:by|due|before|within|deadline|no later than)\b|עד |תוך /i.test(
      l.quote,
    ),
  );
  const deadline = deadlines[0];
  const unclear = find(/\?|\b(?:unclear|to be confirmed|unknown)\b|לא ברור/i);
  const day =
    deadlines.length === 1 && !/\bbefore\b|לפני/i.test(deadline.quote)
      ? dayIn(deadline.quote)
      : "";
  const kind = /invoice|bill\b|חשבונית/i.test(subject?.quote ?? "")
    ? "A request for payment"
    : /appointment|תור/i.test(subject?.quote ?? "")
      ? "An appointment letter"
      : /reminder|תזכורת/i.test(subject?.quote ?? "")
        ? "A reminder"
        : (subject?.quote ?? "").replace(
            /^(subject|re|הנדון|נושא)\s*:\s*/i,
            "",
          );
  const summaries: Record<string, string> = {
    "What it is": kind,
    "What to do": action ? rewrite(action.quote, "Plain words") : "",
    "Until when":
      day || (deadline ? "Check the deadline with the sender." : ""),
    "What is unclear": !day && deadline ? "I could not confirm one date." : "",
  };
  return {
    summaries,
    action,
    day,
    fields: [
      ["What it is", subject],
      ["What to do", action],
      ["Until when", deadline],
      ...(consequence ? [["If I do nothing", consequence] as const] : []),
      ["What is unclear", unclear ?? (!day ? deadline : undefined)],
    ] as const,
    health:
      /\b(health|doctor|clinic|hospital|medical|medicine|patient|prescription|treatment)\b|רפוא|בריאות|מרפאה|תרופ|בית חולים/i.test(
        text,
      ),
    law: /\b(court|law|lawyer|legal|lawsuit|attorney|summons|eviction|contract)\b|משפט|עורך דין|חוק|חוזה/i.test(
      text,
    ),
    reply: /[א-ת]/.test(text)
      ? "שלום, תודה על המכתב. אפשר לאשר מה עליי לעשות ועד מתי?"
      : "Hello, thank you for your letter. Could you confirm what I need to do" +
        (day ? " by " + day : " and by when") +
        "?",
  };
}
