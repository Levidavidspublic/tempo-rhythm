export type Source = { id: string; title: string; url: string; opened: string };
export type Entry = {
  id: string;
  file: string;
  name: string;
  tags: string[];
  for_whom: string;
  when: string;
  when_not: string;
  minutes: number;
  evidence: string;
  evidence_note: string;
  sources: Source[];
};
export type Skill = Entry & {
  kind: string;
  level: string;
  questions: string[];
  intro: string;
  quick: string;
  follow: string;
};
export type Question = {
  id: number;
  area: string;
  prompt: string;
  options: string[];
  limit: number;
};
const slug = /^[a-z][a-z0-9-]{0,62}$/;
export function exact(v: unknown, keys: string) {
  return (
    !!v &&
    typeof v === "object" &&
    !Array.isArray(v) &&
    Object.keys(v).sort().join(" ") === keys.split(" ").sort().join(" ")
  );
}
function check(v: unknown): asserts v {
  if (!v) throw Error("Check the skill library.");
}
const string = (v: unknown) =>
  typeof v === "string" && !!v.trim() && v.length <= 1200 && !/[<>\p{C}]/u.test(v);
const kind = "self-help and coaching, not treatment";
export function readLibrary(index: string, files: Record<string, string>): Skill[] {
  const data = JSON.parse(index);
  check(
    exact(data, "version made kind safety evidence_levels skills") &&
      data.version === 1 &&
      data.kind === kind &&
      exact(data.evidence_levels, "strong some practice-based unknown") &&
      Object.values(data.evidence_levels).every(string) &&
      Array.isArray(data.skills) &&
      data.skills.length === 32 &&
      Object.keys(files).length === 32
  );
  const seen = new Set<string>();
  return data.skills.map((s: Entry) => {
    check(
      exact(s, "id file name tags for_whom when when_not minutes evidence evidence_note sources") &&
        string(s.id) &&
        slug.test(s.id) &&
        !seen.has(s.id) &&
        s.file === s.id + ".md" &&
        Object.hasOwn(files, s.file)
    );
    seen.add(s.id);
    check(
      [s.name, s.for_whom, s.when, s.when_not, s.evidence_note, s.evidence].every(string) &&
        Object.hasOwn(data.evidence_levels, s.evidence) &&
        Number.isInteger(s.minutes) &&
        s.minutes > 0 &&
        s.minutes <= 60 &&
        Array.isArray(s.tags) &&
        s.tags.length &&
        s.tags.every((t) => string(t) && slug.test(t)) &&
        new Set(s.tags).size === s.tags.length &&
        Array.isArray(s.sources) &&
        s.sources.length &&
        new Set(s.sources.map((x) => x.id)).size === s.sources.length
    );
    // Compare the entire canonical front matter, including nesting and duplicate fields.
    const quote = JSON.stringify;
    const header = [
      "---",
      "id: " + s.id,
      "name: " + quote(s.name),
      "for_whom: " + quote(s.for_whom),
      "when_to_use: " + quote(s.when),
      "when_not_to_use: " + quote(s.when_not),
      "minutes: " + s.minutes,
      "evidence: " + s.evidence,
      "evidence_note: " + quote(s.evidence_note),
      "tags: [" + s.tags.join(", ") + "]",
      "kind: " + kind,
      "sources:",
    ];
    for (const src of s.sources) {
      check(
        exact(src, "id title url opened") &&
          Object.values(src).every(string) &&
          slug.test(src.id) &&
          /^https:\/\//.test(src.url) &&
          !new URL(src.url).username &&
          !new URL(src.url).password &&
          /^\d{4}-\d\d-\d\d$/.test(src.opened) &&
          new Date(src.opened).toISOString().startsWith(src.opened)
      );
      header.push(
        "  - id: " + src.id,
        "    title: " + quote(src.title),
        "    url: " + src.url,
        "    opened: " + src.opened
      );
    }
    const raw = files[s.file].replace(/\r\n/g, "\n");
    check(
      raw.length < 16000 && raw.startsWith([...header, "---", "", "# " + s.name, ""].join("\n"))
    );
    const sections = raw.split(/^## .+\n/gm);
    const questions = Array.from(raw.matchAll(/^   Coach asks: "(.+)"$/gm), (m) => m[1]);
    const steps = Array.from(raw.matchAll(/^(\d+)\. .+\n   Coach asks: /gm), (m) => Number(m[1]));
    check(
      sections.length === 7 &&
        questions.length >= 2 &&
        questions.length <= 10 &&
        questions.every(string) &&
        steps.length === questions.length &&
        steps.every((x, i) => x === i + 1)
    );
    return {
      ...s,
      kind,
      level: data.evidence_levels[s.evidence],
      questions,
      intro: sections[1].trim(),
      quick: sections[3].trim(),
      follow: sections[6].trim(),
    };
  });
}
export function readQuestions(raw: string): Question[] {
  const rows = raw.split("\n").filter((l) => /^\| Q\d+ [SML] \|/.test(l));
  check(rows.length === 35);
  return rows.map((row, i) => {
    const [, num, area, prompt, answers] = row.split("|").map((x) => x.trim());
    check(
      num === "Q" + (i + 1) + " " + (i < 6 ? "S" : i < 15 ? "M" : "L") &&
        string(prompt) &&
        string(area) &&
        string(answers)
    );
    const options = answers
      .split(". ")
      .map((x) => x.replace(/\.$/, ""))
      .filter((x) => !/^Own words|^Talk about:|^Ideas:/.test(x));
    return {
      id: i + 1,
      area,
      prompt,
      options,
      limit: i === 19 ? 5 : Number(prompt.match(/up to (\d)/)?.[1] ?? 1),
    };
  });
}
