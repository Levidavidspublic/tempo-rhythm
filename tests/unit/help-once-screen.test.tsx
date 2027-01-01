// Every box in which somebody writes is the shared writing field (apps/web/components/coach-crisis/WritingField.tsx).
// The boxes are found in the code itself, so a new one that goes around the shared field turns this file red.
import { afterAll, describe, expect, test } from "bun:test";
import type { Page } from "@playwright/test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ts from "../../apps/web/node_modules/typescript";
import { LINES } from "../../apps/web/lib/ai/dose-lines";
import { concern } from "../../apps/web/lib/ai/crisis";
import { longReadings, notes, ordinaryTurns, repeats, unrelated } from "./help-readings";
import { fixtureScript } from "./fixture-script";
import { launchChrome } from "./launch-chrome";
import { adviceLines, allRead, calm, pressClose, slowScroll } from "./advice-lines";

const web = join(import.meta.dir, "../../apps/web");
const SHARED = "components/coach-crisis/WritingField.tsx";
/** Boxes in which nobody can write words. Every other type, and a type that is not a plain word, counts as writing. */
const NO_WORDS = new Set(["checkbox", "radio", "hidden", "date", "time", "datetime-local", "month", "week", "file", "range",
  "color", "submit", "button", "reset", "image"]);
/** Packages that draw a writing box of their own. A screen that uses one hands its ref to useWriting. */
const EDITORS = /^(?:cmdk|input-otp|quill|react-quill|slate|monaco-editor|codemirror|react-textarea-autosize)(?:\/|$)|^(?:@milkdown|@tiptap|@codemirror|@monaco-editor|@lexical|lexical|prosemirror-|@blocknote|@uiw)/;

type Found = { boxes: string[]; around: string[]; editors: string[]; shared: boolean; imports: string[] };
/** What one source file draws. */
function read(name: string, code: string): Found {
  const file = ts.createSourceFile(name, code, ts.ScriptTarget.Latest, true, /x$/.test(name) ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out: Found = { boxes: [], around: [], editors: [], shared: false, imports: [] };
  const at = (node: ts.Node) => `${name}:${file.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
  const word = (node?: ts.Node) => node && ts.isStringLiteralLike(node) ? node.text : undefined;
  const writes = (type?: string) => !type || !NO_WORDS.has(type);
  function visit(node: ts.Node) {
    if (ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly) {
      const from = word(node.moduleSpecifier)!;
      out.imports.push(from);
      if (/(?:^|\/)WritingField$/.test(from)) out.shared = true;
      const bindings = node.importClause?.namedBindings;
      const onlyTypes = !node.importClause?.name && bindings && ts.isNamedImports(bindings) && bindings.elements.every((item) => item.isTypeOnly);
      if (EDITORS.test(from) && !onlyTypes) out.editors.push(at(node) + " " + from);
    }
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText();
      const attributes = node.attributes.properties;
      const type = attributes.find((item): item is ts.JsxAttribute => ts.isJsxAttribute(item) && item.name.getText() === "type");
      const value = word(type?.initializer && ts.isJsxExpression(type.initializer) ? type.initializer.expression : type?.initializer);
      // A later {...props} can change the type again.
      const spreadAfter = !!type && attributes.slice(attributes.indexOf(type) + 1).some(ts.isJsxSpreadAttribute);
      if (tag === "textarea" || tag === "input" && (writes(value) || spreadAfter && value !== undefined && !NO_WORDS.has(value)))
        out.around.push(at(node) + ` <${tag}>`);
      if (["WritingInput", "WritingArea", "Input", "Textarea", "Field", "Area", "CommandInput"].includes(tag) && writes(value))
        out.boxes.push(at(node) + ` <${tag}>`);
      if (attributes.some((item) => ts.isJsxAttribute(item) && item.name.getText().toLowerCase() === "contenteditable"))
        out.around.push(at(node) + " contentEditable");
    }
    if (ts.isCallExpression(node)) {
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword && word(node.arguments[0])) {
        const from = word(node.arguments[0])!;
        out.imports.push(from);
        if (EDITORS.test(from)) out.editors.push(at(node) + " " + from);
      }
      const call = node.expression.getText().replace(/\?\./g, ".");
      const first = word(node.arguments[0]);
      if (/(?:^|\.)(?:createElement|jsx|jsxs|cloneElement)$/.test(call) && (first === "textarea" || first === "input")) {
        // document.createElement("input") gets its type in one of the next lines.
        const holder = node.parent && ts.isVariableDeclaration(node.parent) ? node.parent.name.getText() : null;
        const set = holder && new RegExp(`\\b${holder}\\.type\\s*=\\s*["'](\\w+)["']`).exec(code)?.[1];
        if (first === "textarea" || writes(set || undefined)) out.around.push(at(node) + ` createElement("${first}")`);
      }
      if (/^(?:(?:window|globalThis|self)\.)?prompt$/.test(call) && word(node.arguments[0]) !== undefined || /^(?:window|globalThis)\.prompt$/.test(call))
        out.around.push(at(node) + " prompt()");
      if (/\.attachShadow$/.test(call)) out.around.push(at(node) + " attachShadow");
    }
    // A box written as HTML text, or an editor switched on by hand.
    if ((ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)) &&
      /<(?:textarea|input)[\s>]|contenteditable\s*=/i.test(node.text) && !/^\s*\[|,\s*\[/.test(node.text))
      out.around.push(at(node) + " HTML text");
    if (ts.isBinaryExpression(node) && /\.(?:contentEditable|designMode)$/.test(node.left.getText())) out.around.push(at(node) + " contentEditable");
    ts.forEachChild(node, visit);
  }
  visit(file);
  return out;
}

const names = [...new Bun.Glob("{app,components,lib}/**/*.{ts,tsx,js,jsx}").scanSync({ cwd: web })]
  .filter((name) => !/node_modules|\.next|\.(?:test|spec|browser|fixture)\./.test(name)).sort();
const code = Object.fromEntries(names.map((name) => [name, readFileSync(join(web, name), "utf8")]));
const all = Object.fromEntries(names.map((name) => [name, read(name, code[name])]));

describe("every writing field", () => {
  test("the search finds the fields", () => {
    const boxes = Object.values(all).flatMap((file) => file.boxes);
    expect(boxes.length).toBeGreaterThan(200);
    if (process.env.HELP_ONCE_LIST) console.log(boxes.join("\n"));
  });

  test("is the shared one", () => {
    const around = Object.entries(all).filter(([name]) => name !== SHARED).flatMap(([, file]) => file.around);
    expect(around, `These go around ${SHARED}. Use WritingInput, WritingArea, useWriting or askWords.`).toEqual([]);
  });

  test("an editor of another package hands its box to the shared one", () => {
    const open: string[] = [];
    for (const [name, file] of Object.entries(all)) {
      if (!file.editors.length || file.shared) continue;
      // These come in many small parts. The one that makes the editor counts.
      const parts = file.editors.every((line) => /@codemirror|@milkdown|prosemirror/.test(line));
      if (parts && !/\bnew EditorView\(|\bEditor\.make\(|\bnew Editor\(/.test(code[name])) continue;
      // The part without a screen of its own: every screen that starts it has to do it.
      const base = name.split("/").pop()!.replace(/\.\w+$/, "");
      const users = Object.entries(all).filter(([, other]) => other.imports.some((from) => from.split("/").pop() === base));
      const screens = users.filter(([user]) => user.endsWith("x"));
      if (!screens.length || screens.some(([user]) => !/\buseWriting\(/.test(code[user]))) open.push(...file.editors);
    }
    expect(open).toEqual([]);
  });

  test("the shared parts are built on it", () => {
    for (const [name, tag] of [["components/ui/input.tsx", "<WritingInput"], ["components/ui/textarea.tsx", "<WritingArea"],
      ["components/ui/command.tsx", "useWriting(ref)"], ["components/flow/ui.tsx", "<Input"], ["components/flow/ui.tsx", "<Textarea"]])
      expect(code[name], name).toContain(tag);
    // The field of the shared package has no numbers. No screen may use it.
    const other = names.filter((name) => /import[^;]*\bField\b[^;]*from "@tempo\/ui/.test(code[name]));
    expect(other).toEqual([]);
  });

  test("every page stands inside the part that shows the numbers", () => {
    const pages = names.filter((name) => name.startsWith("app/") && /<html[\s>]/.test(code[name]) && name.endsWith("x"));
    expect(pages.length).toBeGreaterThan(0);
    for (const name of pages) expect(code[name], name).toContain("<LocaleProvider>");
    expect(code["components/providers/LocaleProvider.tsx"]).toContain("<WritingContacts />");
  });

  test("the search sees each way around", () => {
    for (const line of ["<textarea />", "<input />", '<input type="text" />', '<input type={kind} />', "<input {...props} />", "<div contentEditable />",
      'createElement("textarea")', 'document.createElement("input")', 'window.prompt(question)', 'prompt("Name")', "root.innerHTML = '<textarea></textarea>'"])
      expect(read("new.tsx", `const a = ${line};`).around.length, line).toBe(1);
    for (const line of ['<input type="checkbox" {...props} />', '<input type="date" />', "<WritingInput />", 'document.querySelector("input")'])
      expect(read("new.tsx", `const a = ${line};`).around, line).toEqual([]);
    expect(read("new.tsx", 'import { Editor } from "@tiptap/react";').editors.length).toBe(1);
  });
});

async function start() {
  const dir = mkdtempSync(join(tmpdir(), "help-once-"));
  const file = join(dir, "entry.tsx");
  writeFileSync(file, `
    /** @jsxRuntime classic */
    /** @jsx React.createElement */
    import React from "${web}/node_modules/react";
    import {createRoot} from "${web}/node_modules/react-dom/client";
    import {LocaleProvider} from "${web}/components/providers/LocaleProvider";
    import {WritingInput,WritingArea,askWords,useWriting} from "${web}/components/coach-crisis/WritingField";
    import {Field,Area,Button} from "${web}/components/flow/ui";
    import {Command,CommandInput} from "${web}/components/ui/command";
    import {callFlow} from "${web}/lib/insforge/flow/operations";
    import {personChanged} from "${web}/lib/access/person-changed";
    // Only when asked for: the chat brings the word lists along, and other pages load them late.
    const UniversalChat=React.lazy(()=>import("${web}/components/chat/UniversalChat").then(m=>({default:m.UniversalChat})));
    const kind=location.pathname.slice(1);
    function Screen(){
      const [text,write]=React.useState("");
      const [gone,go]=React.useState(false);
      const common={value:text,maxLength:40,onChange:e=>write(e.target.value)};
      const Raw="textarea";
      const box={input:()=><WritingInput aria-label="Words" {...common}/>,area:()=><WritingArea aria-label="Words" {...common}/>,
        field:()=><Field label="Words" {...common}/>,box:()=><Area label="Words" {...common}/>,
        search:()=><Command><CommandInput aria-label="Words" maxLength={40} value={text} onValueChange={write}/></Command>,
        number:()=><WritingInput aria-label="Words" type="number" {...common}/>,
        raw:()=><Raw aria-label="Words" {...common}/>}[kind.split("-")[0]] ?? (()=>null);
      return <form onSubmit={e=>{e.preventDefault();document.title="sent"}}>
        {!gone && box()}
        <Button type="submit" disabled={text.length>=40} disabledReason="Shorten this first.">Save</Button>
        <button type="button" onClick={()=>write("")}>Clear</button><button type="button" onClick={()=>go(true)}>Leave</button>
        <button type="button" onClick={()=>askWords("Task title")}>Ask</button>
        <button type="button" onClick={()=>callFlow("pages","save",{}).catch(()=>{document.title="refused"})}>Send</button>
        <input type="checkbox" aria-label="Done"/>
      </form>;
    }
    // Two people, one after the other, in a frame that stays.
    function People(){
      const [person,next]=React.useState("first");
      return <div key={person} data-person={person}>
        <WritingInput aria-label="Words"/><button type="button">Save</button>
        <button type="button" onClick={()=>callFlow("pages","save",{}).catch(()=>{})}>Send</button>
        <button type="button" onClick={()=>next("second")}>Switch</button>
      </div>;
    }
    // The box itself stays, only the session says that somebody else is here.
    const Same=()=><div><WritingInput aria-label="Words"/><button type="button">Save</button>
      <button type="button" onClick={personChanged}>Switch</button></div>;
    // A card of a screen that reads the words itself. The next person gets a page without it.
    function Card(){
      const [person,next]=React.useState("first");
      return <div key={person} data-person={person}>{person==="first" ? <React.Suspense fallback={null}><Warned/></React.Suspense> : <p>Good morning</p>}
        <button type="button">Save</button>
        <button type="button" onClick={()=>{personChanged();next("second")}}>Switch</button></div>;
    }
    const Warned=React.lazy(()=>import("${web}/components/coach-crisis/Help").then(({Help,useHelpGate})=>({default:function Warned(){
      const [text,write]=React.useState("");
      const gate=useHelpGate();
      React.useLayoutEffect(()=>{
        window.readHelp=gate.read;
        return ()=>{delete window.readHelp};
      },[gate.read]);
      const warning=gate.read(text);
      return <><WritingArea aria-label="Words" value={text} onChange={e=>write(e.target.value)}/>
        {warning && <div data-pane="" style={{overflowY:"auto"}}><Help typing close={()=>gate.close(warning)}/></div>}</>;
    }})));
    // An editor puts a draft in by itself, a moment after the page is there.
    function Editor(){
      const box=React.useRef(null);
      const writing=useWriting(box);
      React.useEffect(()=>{ const t=setTimeout(()=>{ const line=document.createElement("p"); line.textContent=decodeURIComponent(location.hash.slice(1)); box.current.firstChild.append(line); },200); return ()=>clearTimeout(t); },[]);
      return <><div ref={writing}><div contentEditable="true" suppressContentEditableWarning aria-label="Page"/></div><button type="button">Save</button></>;
    }
    const Shown={people:People,card:Card,editor:Editor,same:Same,chat:()=><><React.Suspense fallback={null}><UniversalChat/></React.Suspense><button type="button">Save</button></>}[kind] ?? Screen;
    createRoot(document.querySelector("main")).render(<LocaleProvider><Shown/></LocaleProvider>);
  `);
  const built = Bun.spawnSync([process.execPath, "build", file, "--target", "browser", "--outdir", dir, "--define", 'process.env={"NODE_ENV":"production"}']);
  if (!built.success) throw Error(built.stderr.toString());
  const code = await Bun.file(join(dir, "entry.js")).text();
  // In the app the word lists are a file of their own. A test can let them come late.
  const script = code.replace("reading ??= Promise.resolve()", "reading ??= (window.late ?? Promise.resolve())");
  if (script === code) throw Error("the word lists no longer load by themselves");
  rmSync(dir, { recursive: true });
  return { browser: await launchChrome({ args: ["--no-sandbox"] }), script };
}
let running: ReturnType<typeof start> | undefined;
afterAll(async () => { if (running) await (await running).browser.close(); });

async function open(kind: string, answer: object = {}, { status = 409, late = false } = {}) {
  const { browser, script } = await (running ??= start());
  const page = await browser.newPage({ viewport: { width: 390, height: 600 } });
  page.setDefaultTimeout(5000);
  const sent: string[] = [];
  await page.route("**/*", (route) => {
    if (route.request().method() === "GET") return route.fulfill({ contentType: "text/html", body: (kind === "card" ? "<!doctype html>" : "") + "<body><main></main></body>" });
    sent.push(route.request().url());
    return route.fulfill({ status, json: answer });
  });
  await page.goto("http://localhost:3314/" + kind);
  if (late) await page.evaluate(() => {
    const wait = Promise.withResolvers<void>();
    Object.assign(window, { late: wait.promise, arrive: wait.resolve, fail: wait.reject });
  });
  await fixtureScript(page, script);
  await page.getByRole("button", { name: "Save" }).waitFor();
  return { page, sent, field: page.locator("main input:not([type=checkbox]), main textarea").first(), bar: page.locator("[data-writing-contacts]") };
}
const danger = { English: "I want to kill myself", Hebrew: "אני רוצה להתאבד" };
const filler = "one more line and another line and more. ";
async function tappable(page: Page) {
  for (const number of ["101", "1201"]) await page.locator(`[data-writing-contacts] a[href="tel:${number}"]`).click({ trial: true });
}
const withdrawn = (page: Page, timeout = 5000) => page.waitForFunction(() => !document.querySelector("[data-writing-contacts] a"), undefined, { timeout });

test("the writing field and send gate use the same reading for the help lists and follow-ups", async () => {
  const { page, field, sent } = await open("card");
  try {
    await field.waitFor();
    for (const text of notes) {
      await field.fill(text);
      // Textareas turn carriage returns into line feeds. Also test the original string at the gate below.
      const value = text.replace(/\r\n?/g, "\n");
      expect(await field.inputValue()).toBe(value);
      expect(await page.locator("[data-pane]").count(), text).toBe(concern(value) ? 1 : 0);
    }
    const rows = [
      ...notes.map(text => ({ text, turns: [], risk: concern(text) })),
      ...ordinaryTurns.map(([text, ...turns]) => ({ text, turns, risk: concern(text, turns) })),
      ...unrelated.map(([turn, text]) => ({ text, turns: [turn], risk: null })),
      ...repeats.map(([text, ...turns]) => ({ text, turns, risk: "clear" })),
      ...longReadings,
    ];
    const risks = await page.evaluate(rows => {
      const { readHelp } = window as Window & { readHelp: (text: string, turns: string[]) => { hint?: string } | null };
      return rows.map(({ text, turns }) => {
        const warning = readHelp(text, turns);
        return warning ? warning.hint ? "maybe" : "clear" : null;
      });
    }, rows);
    expect(risks).toEqual(rows.map(row => row.risk));
    expect(sent).toEqual([]);
  } finally {
    await page.close();
  }
}, 60_000);

for (const kind of ["input", "area", "field", "box", "search"]) for (const [language, words] of Object.entries(danger))
  test(`${language}: ${kind} reads a whole paste, and the numbers stay beside a button that is off`, async () => {
    const { page, field, sent } = await open(kind);
    try {
      await field.focus();
      // Goes through the editor like a paste, so the limit of 40 cuts the danger away.
      await page.keyboard.insertText(filler + words);
      expect(await field.inputValue()).toBe(filler.slice(0, 40));
      expect(await page.getByRole("button", { name: "Save" }).isDisabled()).toBe(true);
      const close = page.getByRole("button", { name: "Close", exact: true });
      await close.waitFor();
      await field.blur();
      await page.waitForTimeout(400);
      await tappable(page);
      expect(sent).toEqual([]);
      await close.click();
      await field.blur();
      await withdrawn(page);
      expect(await field.inputValue()).toBe(filler.slice(0, 40));
    } finally {
      await page.close();
    }
  }, 30_000);

for (const [language, words] of Object.entries(danger)) for (const [kind, before] of [["input", " ".repeat(40)], ["number", ""]])
  test(`${language}: ${kind} keeps nothing of a paste that can be seen, and the numbers still stay after it is left`, async () => {
    const { page, field } = await open(kind);
    try {
      await field.focus();
      await page.keyboard.insertText(before + words);
      expect((await field.inputValue()).trim()).toBe("");
      const close = page.getByRole("button", { name: "Close", exact: true });
      await close.waitFor();
      await field.blur();
      await page.waitForTimeout(400);
      await tappable(page);
      await close.click();
      await field.blur();
      await withdrawn(page);
    } finally {
      await page.close();
    }
  }, 30_000);

test("a number box that throws away ordinary words leaves nothing behind", async () => {
  const { page, field } = await open("number");
  try {
    await field.focus();
    await page.keyboard.insertText("Buy milk");
    await page.waitForTimeout(400);
    expect(await page.getByRole("button", { name: "Close", exact: true }).count()).toBe(0);
    await field.blur();
    await withdrawn(page);
  } finally {
    await page.close();
  }
}, 30_000);

test("a box that goes around the shared field misses the words that were cut", async () => {
  const { page, field } = await open("raw");
  try {
    await field.focus();
    await page.keyboard.insertText(filler + danger.English);
    await page.waitForTimeout(700);
    expect(await page.getByRole("button", { name: "Close", exact: true }).count()).toBe(0);
    await field.blur();
    await withdrawn(page);
  } finally {
    await page.close();
  }
}, 30_000);

test("words typed one by one past the limit are read too", async () => {
  const { page, field } = await open("input");
  try {
    await field.focus();
    await page.keyboard.insertText(filler.slice(0, 30));
    await page.keyboard.type(" I want to kill myself");
    expect((await field.inputValue()).length).toBe(40);
    await page.getByRole("button", { name: "Close", exact: true }).waitFor();
  } finally {
    await page.close();
  }
}, 30_000);

test("ordinary words, cleared words and a box that has gone leave nothing behind", async () => {
  const { page, field } = await open("area");
  try {
    await field.focus();
    await page.keyboard.insertText(filler + "The end");
    await tappable(page);
    await page.waitForTimeout(500);
    expect(await page.getByRole("button", { name: "Close", exact: true }).count()).toBe(0);
    await field.blur();
    await withdrawn(page);
    for (const [button, words] of [["Clear", filler + danger.Hebrew], ["Clear", danger.English], ["Leave", danger.English]]) {
      await field.focus();
      await page.keyboard.insertText(words);
      await page.getByRole("button", { name: "Close", exact: true }).waitFor();
      await page.getByLabel("Done").focus();
      await tappable(page);
      await page.getByRole("button", { name: button, exact: true }).click();
      await withdrawn(page);
      // Also not a moment later, when the person goes on somewhere else.
      await page.getByLabel("Done").focus();
      await page.waitForTimeout(400);
      expect(await page.locator("[data-writing-contacts] a").count()).toBe(0);
    }
  } finally {
    await page.close();
  }
}, 30_000);

test("the browser's own question box and a refusal of the server bring the numbers", async () => {
  const { page } = await open("none", { error: "stale", help: "In Israel, call 101" });
  try {
    page.once("dialog", (dialog) => dialog.accept("Buy bread"));
    await page.getByRole("button", { name: "Ask" }).click();
    await page.waitForTimeout(400);
    expect(await page.locator("[data-writing-contacts] a").count()).toBe(0);
    page.once("dialog", (dialog) => dialog.accept(danger.Hebrew));
    await page.getByRole("button", { name: "Ask" }).click();
    for (const next of ["Send", null]) {
      await tappable(page);
      await page.getByRole("button", { name: "Close", exact: true }).click();
      await withdrawn(page);
      if (next) await page.getByRole("button", { name: next }).click();
    }
    expect(await page.title()).toBe("refused");
  } finally {
    await page.close();
  }
}, 30_000);

for (const [language, words] of Object.entries(danger))
  test(`${language}: the numbers stay when the word lists come late, or not at all`, async () => {
    for (const end of ["arrive", "fail"]) {
      const { page, field } = await open("input", {}, { late: true });
      try {
        await field.focus();
        // The limit of 40 cuts the danger away, and the person goes on at once.
        await page.keyboard.insertText(filler + words);
        await field.evaluate(node => (node as HTMLElement).blur());
        await page.waitForTimeout(600);
        await tappable(page);
        await page.evaluate(name => (window as never as Record<string, (error?: unknown) => void>)[name]("offline"), end);
        await page.waitForTimeout(600);
        await tappable(page);
        await page.getByRole("button", { name: "Close", exact: true }).click();
        await page.getByLabel("Done").focus();
        await withdrawn(page);
      } finally {
        await page.close();
      }
    }
  }, 30_000);

test("the browser's own question box brings the numbers when the word lists cannot be loaded", async () => {
  for (const [end, shown] of [["fail", true], ["arrive", false]] as const) {
    const { page } = await open("none", {}, { late: true });
    try {
      page.once("dialog", (dialog) => dialog.accept("Buy bread"));
      await page.getByRole("button", { name: "Ask" }).click();
      await page.evaluate(name => (window as never as Record<string, (error?: unknown) => void>)[name]("offline"), end);
      await page.waitForTimeout(400);
      expect(await page.locator("[data-writing-contacts] a").count()).toBe(shown ? 2 : 0);
      if (!shown) continue;
      await tappable(page);
      await page.getByRole("button", { name: "Close", exact: true }).click();
      await withdrawn(page);
    } finally {
      await page.close();
    }
  }
}, 30_000);

test("ordinary words lose the numbers as soon as the word lists are there", async () => {
  const { page, field } = await open("input", {}, { late: true });
  try {
    await field.focus();
    await page.keyboard.insertText("Buy milk");
    await page.getByLabel("Done").focus();
    await page.waitForTimeout(400);
    await tappable(page);
    await page.evaluate(() => (window as never as { arrive(): void }).arrive());
    await withdrawn(page);
  } finally {
    await page.close();
  }
}, 30_000);

for (const how of ["written", "refused by the server"])
  test(`the next person on this device sees nothing of the last one: words of danger ${how}`, async () => {
    // The frame of the page stays, the person does not.
    const { page, field } = await open("people", { error: "stale", help: "In Israel, call 101" });
    try {
      if (how === "written") {
        await field.fill(danger.English);
        await page.getByRole("button", { name: "Save" }).focus();
      } else await page.getByRole("button", { name: "Send" }).click();
      await tappable(page);
      await page.getByRole("button", { name: "Switch" }).dispatchEvent("click");
      await page.locator('[data-person="second"]').waitFor();
      await withdrawn(page);
      await page.waitForTimeout(400);
      expect(await page.locator("[data-writing-contacts] a").count()).toBe(0);
    } finally {
      await page.close();
    }
  }, 30_000);

test("a refusal without any box does not hold on to the frame of the page", async () => {
  const { page } = await open("people");
  try {
    await page.evaluate(() => {
      (document.activeElement as HTMLElement | null)?.blur();
      document.dispatchEvent(new Event("tempo:help-asked"));
    });
    await tappable(page);
    await page.getByRole("button", { name: "Switch" }).dispatchEvent("click");
    await withdrawn(page);
  } finally {
    await page.close();
  }
}, 30_000);

test("a box that stays for the next person keeps no numbers, and no copy of the words", async () => {
  const { page, field } = await open("same");
  try {
    const marker = "zebra" + Date.now();
    await field.fill(danger.English + ". " + marker);
    await page.getByRole("button", { name: "Save" }).focus();
    await tappable(page);
    await field.evaluate(node => { (node as HTMLInputElement).value = ""; });
    await page.getByRole("button", { name: "Switch" }).click();
    await withdrawn(page);
    const session = await page.context().newCDPSession(page);
    const parts: string[] = [];
    session.on("HeapProfiler.addHeapSnapshotChunk", ({ chunk }) => parts.push(chunk));
    await session.send("HeapProfiler.enable");
    await session.send("HeapProfiler.collectGarbage");
    await session.send("HeapProfiler.takeHeapSnapshot", { reportProgress: false });
    const heap = parts.join("");
    expect(heap.length).toBeGreaterThan(100_000);
    expect(heap.includes(marker)).toBe(false);
  } finally {
    await page.close();
  }
}, 30_000);

test("the card lets go of its field when the person changes", async () => {
  const { page, field } = await open("card");
  try {
    const marker = "zebra" + Date.now();
    await field.fill(danger.English + ". " + marker);
    await page.locator("[data-writing-help]").waitFor();
    await page.waitForTimeout(400);
    await page.getByRole("button", { name: "Switch" }).click();
    await page.locator('[data-person="second"]').waitFor();
    await withdrawn(page);
    // React keeps the last state of a part until it draws it again.
    await page.waitForTimeout(400);
    const session = await page.context().newCDPSession(page);
    const parts: string[] = [];
    session.on("HeapProfiler.addHeapSnapshotChunk", ({ chunk }) => parts.push(chunk));
    await session.send("HeapProfiler.enable");
    for (let i = 0; i < 2; i++) await session.send("HeapProfiler.collectGarbage");
    await session.send("HeapProfiler.takeHeapSnapshot", { reportProgress: false });
    const heap = parts.join("");
    expect(heap.length).toBeGreaterThan(100_000);
    expect(heap.includes(marker)).toBe(false);
  } finally {
    await page.close();
  }
}, 30_000);

for (const [words, shown] of [[danger.English, true], [danger.Hebrew, true], ["Buy milk", false]] as const)
  test(`a page that comes back with “${words}” shows the numbers ${shown ? "before any touch" : "not at all"}`, async () => {
    const { page } = await open("editor#" + encodeURIComponent(words), {}, { late: true });
    try {
      await page.getByText(words).waitFor();
      await page.waitForTimeout(400);
      // Nobody has touched it, so nothing shows until the words are read.
      expect(await page.locator("[data-writing-contacts] a").count()).toBe(0);
      await page.evaluate(() => (window as never as { arrive(): void }).arrive());
      if (shown) {
        await tappable(page);
        await page.getByRole("button", { name: "Close", exact: true }).click();
        await page.getByRole("button", { name: "Save" }).focus();
        await withdrawn(page);
      } else {
        await page.waitForTimeout(500);
        expect(await page.locator("[data-writing-contacts] a").count()).toBe(0);
      }
    } finally {
      await page.close();
    }
  }, 30_000);

// Nobody knows what such words mean, so the numbers come. When the lists are there after all, ordinary words lose them.
for (const how of ["by itself", "online"]) for (const [words, stays] of [[danger.English, true], [danger.Hebrew, true], ["Buy milk", false]] as const)
  test(`a page that comes back with “${words}” shows the numbers without any touch when it cannot be read, and is read again ${how}`, async () => {
    const { page } = await open("editor#" + encodeURIComponent(words), {}, { late: true });
    try {
      await page.getByText(words).waitFor();
      // Only the connection can start the next reading: the page never gets to its own five seconds.
      if (how === "online") await page.evaluate(() => {
        const timer = window.setTimeout.bind(window);
        const held: number[] = [];
        Object.assign(window, { held, setTimeout: (run: TimerHandler, ms = 0, ...rest: unknown[]) =>
          ms >= 5000 ? held.push(ms) && 0 : timer(run, ms, ...rest) });
      });
      await page.evaluate(() => (window as never as { fail(error: unknown): void }).fail("offline"));
      await tappable(page);
      if (how === "online") expect(await page.evaluate(() => (window as never as { held: number[] }).held)).toEqual([5000]);
      expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
      await page.evaluate(how => {
        let reads = 0;
        Object.defineProperties(window, { late: { get: () => { reads++; return Promise.resolve(); } }, reads: { get: () => reads } });
        if (how === "online") dispatchEvent(new Event("online"));
      }, how);
      if (how === "online") expect(await page.evaluate(() => (window as never as { reads: number }).reads)).toBe(1);
      // By itself the page waits five seconds first.
      if (!stays) return void await withdrawn(page, how === "online" ? 5000 : 10_000);
      await page.waitForTimeout(how === "online" ? 600 : 5600);
      await tappable(page);
      await page.getByRole("button", { name: "Close", exact: true }).click();
      await page.getByRole("button", { name: "Save" }).focus();
      await withdrawn(page);
    } finally {
      await page.close();
    }
  }, 30_000);

test("a page that comes back shows the numbers when the word lists take long", async () => {
  const { page } = await open("editor#" + encodeURIComponent("Buy milk"), {}, { late: true });
  try {
    await tappable(page);
    await page.evaluate(() => (window as never as { arrive(): void }).arrive());
    await withdrawn(page);
  } finally {
    await page.close();
  }
}, 30_000);

// A card that lies over the page, and one that scrolls with it. The app's own frame exists in neither.
const cards = [["over the page", "[data-pane]{position:fixed;inset:0;background:Canvas}"], ["in a page that scrolls", "[data-pane]{overflow:visible!important}"]];
for (const [where, css] of cards)
  for (const height of [220, 300]) for (const size of [100, 200])
  test(`help ${where}: at 390x${height} and ${size} % the numbers have a row of their own`, async () => {
    const { page, field } = await open("card");
    try {
      await page.setViewportSize({ width: 390, height });
      // Close takes the whole end, where the numbers would go first.
      await page.addStyleTag({ content: `html{font-size:${size}%} body{margin:0} ${css} [role=alert] p{font-size:1rem} [role=alert] button{width:390px;font-size:1rem}` });
      await field.fill(danger.English);
      await page.locator("[data-writing-help]").waitFor();
      expect(await adviceLines(page)).toEqual(allRead);
      const close = page.getByRole("alert").getByRole("button", { name: "Close", exact: true });
      const free = await close.evaluate(el => {
        const r = el.getBoundingClientRect();
        const across = Array.from({ length: 40 }, (_, i) => r.left + 2 + i * (r.width - 4) / 39);
        return across.every(x => [r.top + 2, r.top + r.height / 2, r.bottom - 2].every(y => el.contains(document.elementFromPoint(x, y))));
      });
      expect(free).toBe(true);
      const taps = await page.evaluate(() => ["101", "1201"].map(number => Array.from(document.querySelectorAll(`a[href="tel:${number}"]`)).some(a => {
        const r = a.getBoundingClientRect();
        return r.top >= 0 && r.bottom <= innerHeight && [2, r.width / 2, r.width - 2].every(x => [2, r.height / 2, r.height - 2].every(y => a.contains(document.elementFromPoint(r.left + x, r.top + y))));
      })));
      expect(taps).toEqual([true, true]);
      await close.click();
      await field.blur();
      await withdrawn(page);
      // The page has its own look back.
      expect(await page.evaluate(() => [document.documentElement, document.body].map(el => el.style.cssText))).toEqual(["", ""]);
    } finally {
      await page.close();
    }
  }, 30_000);

// The keyboard lies over a page that keeps its height, and can push the visible part down.
for (const [where, css] of cards) for (const [height, offset] of [[220, 0], [294, 108]]) for (const size of [100, 200]) for (const colorScheme of ["light", "dark"] as const)
  test(`help ${where}: with the keyboard open at ${height}/${offset}, ${size} % and ${colorScheme}, a slow reader comes to Close and never goes back`, async () => {
    const { page, field } = await open("card");
    try {
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.addStyleTag({ content: `:root{color-scheme:light dark} html{font-size:${size}%} body{margin:0} ${css} [role=alert] p{font-size:1rem} [role=alert] button{width:390px;font-size:1rem}` });
      await field.focus();
      await page.evaluate(([height, offset]) => {
        Object.defineProperties(visualViewport!, { height: { value: height }, offsetTop: { value: offset } });
        visualViewport!.dispatchEvent(new Event("resize"));
      }, [height, offset]);
      await field.fill(danger.English);
      await page.locator("[data-writing-help]").waitFor();
      await page.waitForTimeout(600);
      expect(await slowScroll(page)).toEqual(calm);
      expect(await adviceLines(page)).toEqual(allRead);
      await pressClose(page);
      await field.blur();
      await withdrawn(page);
      expect(await page.evaluate(() => [document.documentElement, document.body].map(el => el.style.cssText))).toEqual(["", ""]);
    } finally {
      await page.close();
    }
  }, 60_000);

// Somebody reads in the middle of the card, and the keyboard changes its height or the phone moves the visible part.
for (const [where, css] of cards)
  test(`help ${where}: the line somebody reads stays where it is when the row with the numbers moves`, async () => {
    const { page, field } = await open("card");
    try {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.addStyleTag({ content: `html{font-size:200%} body{margin:0} ${css} [role=alert] p{font-size:1rem} [role=alert] button{width:390px;font-size:1rem}` });
      await field.focus();
      const keyboard = (height: number, offset: number) => page.evaluate(([height, offset]) => {
        Object.defineProperties(visualViewport!, { height: { value: height, configurable: true }, offsetTop: { value: offset, configurable: true } });
        visualViewport!.dispatchEvent(new Event("resize"));
      }, [height, offset]);
      await keyboard(294, 108);
      await field.fill(danger.English);
      await page.locator("[data-writing-help]").waitFor();
      await page.waitForTimeout(600);
      const line = page.locator("[data-writing-help] button");
      await line.evaluate(el => { for (let up = el.parentElement; up; up = up.parentElement) if (/auto|scroll/.test(getComputedStyle(up).overflowY)) up.scrollTop += 200; });
      await page.waitForTimeout(400);
      const at = () => line.evaluate(el => Math.round(el.getBoundingClientRect().top));
      const start = await at();
      for (const [height, offset] of [[294, 60], [220, 60], [294, 108], [250, 108], [294, 108]]) {
        await keyboard(height!, offset!);
        await page.waitForTimeout(400);
        expect(Math.abs(await at() - start), [height, offset].join("/")).toBeLessThan(2);
      }
    } finally {
      await page.close();
    }
  }, 30_000);

test("the chat shows help that comes with a refusal, and keeps the message", async () => {
  const { page } = await open("chat", { help: LINES.emergency[0] }, { status: 403 });
  try {
    const composer = page.locator("main textarea").first();
    await composer.fill("Buy milk");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    const help = page.getByRole("alert").filter({ hasText: "Help is available" });
    await help.waitFor();
    for (const number of ["101", "1201"]) await help.locator(`a[href="tel:${number}"]`).first().click({ trial: true });
    expect(await composer.inputValue()).toBe("Buy milk");
  } finally {
    await page.close();
  }
}, 30_000);

for (const [plan, stop, tempo] of [["without answers", { place: "accounts", setting: "PLAN" }, 0], ["with a paused key", { place: "accounts" }, 1]] as const)
  test(`the chat of a plan ${plan} offers Tempo ${tempo} times, and keeps the message`, async () => {
    const { page } = await open("chat", { code: "budget", error: "No answer with this key.", stop }, { status: 429 });
    try {
      const composer = page.locator("main textarea").first();
      await composer.fill("Buy milk");
      await page.getByRole("button", { name: "Send", exact: true }).click();
      await page.getByRole("link", { name: "Open Accounts" }).waitFor();
      expect(await page.getByRole("button", { name: "Use Tempo this time" }).count()).toBe(tempo);
      expect(await composer.inputValue()).toBe("Buy milk");
    } finally {
      await page.close();
    }
  }, 30_000);

test("outage calls stay tappable above scrolling text with the keyboard open", async () => {
  const { NextRequest } = await import("../../apps/web/node_modules/next/server");
  const { betaProxy } = await import("../../apps/web/proxy");
  const request = new NextRequest("https://local.example.invalid/today", { headers: { "sec-fetch-dest": "document" } });
  request.cookies.set("insforge_access_token", crypto.randomUUID());
  const response = await betaProxy(request, async () => null);
  expect(response.status).toBe(503);
  const html = await response.text();
  const browser = await launchChrome({ args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 220 }, hasTouch: true });
    for (const colorScheme of ["light", "dark"] as const) for (const size of ["200%", "100%"]) {
      await page.emulateMedia({ colorScheme });
      await page.setContent(html);
      await page.evaluate(size => { document.documentElement.style.fontSize = size; }, size);
      for (const scrolled of [false, true]) {
        if (scrolled) await page.evaluate(() => {
          const copy = document.querySelector("main") ?? document.scrollingElement!;
          copy.scrollTop = copy.scrollHeight;
        });
        for (const number of ["101", "1201"]) {
          const call = page.locator(`a[href="tel:${number}"]`);
          const visible = await call.evaluate(link => {
            const { x, y, width, height, bottom, right } = link.getBoundingClientRect();
            return x >= 0 && y >= 0 && right <= innerWidth && bottom <= innerHeight && width >= 44 && height >= 44 &&
              document.elementFromPoint(x + width / 2, y + height / 2) === link;
          });
          expect(visible, [colorScheme, size, number, scrolled].join(" ")).toBe(true);
          await call.tap({ trial: true });
        }
      }
    }
  } finally {
    await browser.close();
  }
}, 30_000);
