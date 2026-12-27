import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { CodeField, codeDigits } from "./CodeField";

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
