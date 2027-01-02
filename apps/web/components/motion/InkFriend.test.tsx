import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { InkFriend } from "./InkFriend";

for (const kind of ["wren", "snail"] as const) {
  test(`${kind} starts at rest on a shared, named, non-submit button`, () => {
    const html = renderToStaticMarkup(<InkFriend kind={kind} reducedMotion={false} />);
    expect(html).toContain('data-slot="button"');
    expect(html).toContain('type="button"');
    expect(html).toContain(`Greet the ${kind}`);
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('<output aria-live="polite"');
    expect(html).not.toContain("<animate");
    expect(html).not.toContain("<image");
    expect(renderToStaticMarkup(<InkFriend kind={kind} reducedMotion />)).toEqual(html);
  });
}
