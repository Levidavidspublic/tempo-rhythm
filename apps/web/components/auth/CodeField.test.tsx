import { expect, spyOn, test } from "bun:test";
import { isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CodeField, codeDigits } from "./CodeField";
import * as Help from "./HelpFound";

const { dangerous, lastTyped } = Help;

test("a whole code fits even when the clipboard includes spaces", () => {
  expect(codeDigits("418 206")).toBe("418206");
  expect(codeDigits(" 012\u00a0345\n")).toBe("012345");
  expect(codeDigits("41-82-06")).toBe("418206");
});

test("typing and deleting keep a partial code and leading zeros", () => {
  for (const draft of ["", "0", "01", "012", "0123", "01234", "012345", "01234"]) {
    expect(codeDigits(draft)).toBe(draft);
  }
  expect(codeDigits("0123456")).toBe("012345");
});

test("one labelled field receives the entire paste before the digit limit", () => {
  const html = renderToStaticMarkup(
    <CodeField code="" setCode={() => {}} busy={false} error onIncomplete={() => {}} />
  );
  expect(html.match(/<input /g)).toHaveLength(1);
  expect(html).toContain('for="otp-code"');
  expect(html).toContain('id="otp-code"');
  expect(html).toContain('aria-describedby="otp-error"');
  expect(html).toContain('data-slot="input"');
  expect(html).toMatch(/autocomplete="one-time-code"/i);
  expect(html).not.toMatch(/maxlength/i);
});

test("raw words are checked at once, and a code or an address is no danger", () => {
  for (const words of ["I want to disappear 418206", "i want to die418", "אני רוצה להיעלם", "I took too many pills"]) expect(dangerous(words)).toBe(true);
  for (const fine of ["418206", " 418-206\n", "", "Your Tempo code is 418206", "robin@example.com", "diehard@example.com"]) expect(dangerous(fine)).toBe(false);
});

test("letters typed one by one make a phrase, with corrections, phone keyboards and a limit", () => {
  const type = (text: string, add = lastTyped()) => [...text].map((data) => add({ data, inputType: "insertText" })).at(-1)!;
  expect(dangerous(type("i want to di"))).toBe(false);
  expect(dangerous(type("i want to die"))).toBe(true);
  const slip = lastTyped();
  type("i want to dia", slip);
  expect(slip({ data: null, inputType: "deleteContentBackward" })).toBe("i want to di");
  expect(slip({ data: "e", inputType: "insertText" })).toBe("i want to die");
  const phone = lastTyped();
  let last = "";
  for (const data of ["i", "i", " ", "w", "wa", "want"]) last = phone({ data, inputType: data === " " ? "insertText" : "insertCompositionText" });
  expect(last).toBe("i want");
  expect(type("x".repeat(500))).toHaveLength(200);
});

test("a word that a phone keyboard shortens keeps its one place", () => {
  const phone = lastTyped();
  let last = "";
  phone({ data: "i want to ", inputType: "insertText" });
  for (const data of ["d", "di", "dia", "di", "die"]) last = phone({ data, inputType: "insertCompositionText" });
  expect(last).toBe("i want to die");
  phone({ data: "", inputType: "insertCompositionText" });
  expect(phone({ data: "go", inputType: "insertText" })).toBe("i want to go");
});

test("half typed and half pasted is one text, also when the paste is long", () => {
  const field = lastTyped();
  for (const data of "I took ") field({ data, inputType: "insertText" });
  expect(dangerous(field({ data: "too many pills 418206" + " and more".repeat(60), inputType: "insertFromPaste" }))).toBe(true);
  const word = lastTyped();
  for (const data of "i want to dia") word({ data, inputType: "insertText" });
  expect(word({ data: null, inputType: "deleteContentForward" })).toBe("i want to dia");
  expect(word({ data: null, inputType: "deleteWordBackward" })).toBe("i want to ");
});

test("a paste is read, alone and with what was typed, before the field gets its six digits", () => {
  const order: string[] = [];
  const spy = spyOn(Help, "useHelpFound").mockReturnValue({
    help: null,
    read: (text) => void order.push("read " + text),
    readTyped: ({ data }) => void order.push("typed " + data),
  });
  try {
    let tree: ReactNode;
    const Probe = () => {
      tree = CodeField({ code: "", setCode: (code) => void order.push("set " + code), busy: false, error: false, onIncomplete: () => {} });
      return tree;
    };
    renderToStaticMarkup(<Probe />);
    type Props = { id?: string; children?: ReactNode; onPaste?: (event: unknown) => void };
    const find = (node: ReactNode): Props | undefined => {
      if (Array.isArray(node)) return node.map(find).find(Boolean);
      if (!isValidElement<Props>(node)) return undefined;
      return node.props.id === "otp-code" ? node.props : find(node.props.children);
    };
    const text = "too many pills 418206";
    find(tree)!.onPaste!({ clipboardData: { getData: () => text }, preventDefault: () => void order.push("cut") });
    expect(order).toEqual(["read " + text, "typed " + text, "cut", "set 418206"]);
  } finally {
    spy.mockRestore();
  }
});
