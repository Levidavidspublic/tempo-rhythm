import { syncColours } from "../../scripts/sync-colours";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { tempoWaveColors, tempoWaveColorsDark } from "../../packages/ui/src/theme/tokens";

const root = resolve(import.meta.dir, "../..");
const read = (file: string) => readFileSync(resolve(root, file), "utf8");
const css = read("apps/web/app/globals.css");
function palette(selector: string) {
  const block = css.split(selector)[1]?.split("}")[0] ?? "";
  return Object.fromEntries(
    [...block.matchAll(/--tp-([\w-]+):\s*(#[\da-f]{6});/gi)].map((m) => [m[1], m[2]]),
  );
}

test("generated palettes, drawings and design references match globals", () => {
  expect(syncColours()).toEqual([]);
});

function mix(a: string, b: string, alpha: number) {
  return (
    "#" +
    [1, 3, 5]
      .map((i) =>
        Math.round(
          Number.parseInt(a.slice(i, i + 2), 16) * alpha +
            Number.parseInt(b.slice(i, i + 2), 16) * (1 - alpha),
        )
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}

function ratio(a: string, b: string) {
  const light = (hex: string) =>
    [0.2126, 0.7152, 0.0722].reduce((sum, weight, i) => {
      const v = Number.parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
      return sum + weight * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    }, 0);
  return (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
}

const utilities = new Set<string>();
const aliases = new Set([...css.matchAll(/--color-([\w-]+): var\(--tp-/g)].map((m) => m[1]));
function* screens(extension: string) {
  for (const dir of ["apps/web/app", "apps/web/components", "apps/phone", "packages/ui/src"]) {
    for (const file of new Bun.Glob("**/*." + extension).scanSync({ cwd: resolve(root, dir) })) {
      if (!file.split("/").includes("node_modules")) yield dir + "/" + file;
    }
  }
}

for (const path of screens("tsx")) {
  for (const [, classes] of read(path).matchAll(/"([^"\n]*\bbg-[^"\n]*)"/g)) {
    const parts = classes!.split(/\s+/);
    for (const part of parts) {
      const bg = /^(.*:)?bg-([a-z-]+)(?:\/(\d+))?$/.exec(part);
      if (!bg || !aliases.has(bg[2])) continue;
      const prefix = (bg[1] ?? "") + "text-";
      for (const token of parts) {
        if (!token.startsWith(prefix)) continue;
        const text = token.slice(prefix.length);
        if (aliases.has(text))
          utilities.add(
            [text, bg[2], bg[3] ?? "100", prefix.includes("tooltip-content") ? "tooltip" : "surface"].join(
              " ",
            ),
          );
      }
    }
  }
}

for (const [mode, selector, phone] of [
  ["day", ":root {", tempoWaveColors],
  ["night", '[data-theme="dark"] {', tempoWaveColorsDark],
] as const) {
  const colors = palette(selector);
  test(mode + " shared palette and phone", () => {
    for (const [key, value] of Object.entries(phone)) {
      expect(colors[key.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase())], key).toBe(value);
    }
    for (const file of ["controls", "controls.web"]) {
      expect(read("apps/phone/" + file + ".tsx")).toContain("tempoWaveColors, tempoWaveColorsDark");
    }
    const bindings = read(
      mode === "day" ? "packages/ui/src/theme/tempo-flow-tokens.css" : "apps/web/components/flow/flow.css",
    );
    for (const [name, value] of Object.entries(colors)) {
      if (["foam", "mist", "water", "wave", "indigo", "deep"].includes(name)) {
        expect(mode).toBe("day");
        expect(read("docs/design/zen/assets/tokens.css")).toContain(`--tp-${name}: ${value};`);
        continue;
      }
      expect(bindings).toContain(`--tp-${name}: var(--tp-${mode}-${name});`);
      expect(css).toContain(`--tp-${mode}-${name}: ${value};`);
    }
    expect(read("apps/phone/web.css")).toContain("../web/app/globals.css");
    expect(read("apps/web/app/tempo.css")).toContain("background: var(--tp-ground)");
    if (mode === "night") expect(palette(":root:not([data-theme]) {")).toEqual(colors);
  });
  test(mode + " reading, controls, selected rows, chips and filled actions", () => {
    const glass = /--tp-glass:\s*rgba\(([^)]+)\)/.exec(css.split(selector)[1]!)![1]!.split(",").map(Number);
    const glassFill =
      "#" +
      glass
        .slice(0, 3)
        .map((v) => v.toString(16).padStart(2, "0"))
        .join("");
    const table = new Map<string, number>();
    const record = (label: string, score: number, min: number) => {
      table.set(`${mode} | ${label} | ${min}`, score);
      expect(score, label).toBeGreaterThanOrEqual(min);
    };
    const check = (fg: string, bg: string, min = 4.5) => {
      if (bg === "glass") {
        for (const under of ["paper", "ground", "card", "accent"])
          record(
            fg + " on glass over " + under,
            ratio(colors[fg], mix(glassFill, colors[under], glass[3]!)),
            min,
          );
        return;
      }
      record(fg + " on " + bg, ratio(colors[fg], colors[bg]), min);
    };
    for (const ground of "ground paper input card floating sunken well soft hover accent-wash glass-solid done-wash danger-wash info-wash caution-wash sakura-chip".split(
      " ",
    )) {
      for (const ink of "ink ink-muted ink-subtle accent danger seal done info caution sakura".split(" "))
        check(ink, ground);
      check("line-control", ground, 3);
      for (const fill of ["accent", "danger", "seal"]) {
        record(
          "on-accent on " + fill + " hover over " + ground,
          ratio(colors["on-accent"], mix(colors[fill], colors[ground], 0.9)),
          4.5,
        );
      }
      record(
        "on-accent on primary hover",
        ratio(colors["on-accent"], mix(colors.accent, colors.ink, 0.88)),
        4.5,
      );
    }
    check("ground", "ink");
    check("paper", "ink");
    check("paper", "done");
    for (const track of ["line", "sunken"]) {
      check("accent", track, 3);
      check("ink-muted", track, 3);
    }
    if (mode === "day") check("indigo", "foam", 3);
    let pairs = 0;
    for (const file of screens("css")) {
      for (const [, rule] of read(file).matchAll(/\{([^{}]+)\}/g)) {
        const fg = /(?:^|;)\s*color:\s*var\(--tp-([\w-]+)\)/.exec(rule)?.[1];
        const bg = /(?:^|;)\s*background(?:-color)?:\s*var\(--tp-([\w-]+)\)/.exec(rule)?.[1];
        if (fg && bg) {
          pairs++;
          check(fg, bg);
        }
      }
    }
    expect(pairs).toBeGreaterThan(20);
    expect(utilities.size).toBeGreaterThan(15);
    // Resolve Tailwind aliases again on each scope. Pressed/current, hover and disabled
    // names come from the shared controls, including shells with a local theme.
    for (const scope of ["@theme {", "\n.tf {", ".front {"]) {
      const declarations = (text: string, selector: string) =>
        Object.fromEntries(
          [
            ...text
              .split(selector)[1]!
              .split("}")[0]!
              .matchAll(/--color-([\w-]+):\s*var\(--tp-([\w-]+)\)/g),
          ].map((m) => [m[1], m[2]]),
        );
      const names = {
        ...declarations(css, "@theme {"),
        ...declarations(
          scope === ".front {" ? read("apps/web/components/marketing-pages/front.css") : css,
          scope,
        ),
      };
      for (const [text, base] of [
        ["foreground", "background"],
        ["card-foreground", "card"],
        ["primary-foreground", "primary"],
        ["secondary-foreground", "secondary"],
        ["destructive-foreground", "destructive"],
        ["accent-foreground", "accent"],
        ["muted-foreground", "muted"],
        ["primary", "accent-wash"],
        ["popover-foreground", "popover"],
        ["sidebar-foreground", "sidebar"],
        ["sidebar-accent-foreground", "sidebar-accent"],
      ]) {
        check(names[text!], names[base!]);
      }
      // Exercise utilities paired in the same class string and state, also on translucent fills.
      for (const pair of utilities) {
        const [text, base, amount, layer] = pair.split(" ");
        const foreground = names[text!],
          background = names[base!];
        if (!foreground || !background) throw Error("Unresolved utility " + pair);
        if (amount === "100") check(foreground, background);
        else
          for (const under of layer === "tooltip" ? [names.foreground] : ["paper", "card", "ground"]) {
            const painted = mix(colors[background], colors[under], Number(amount) / 100);
            record(
              foreground + " on " + background + " " + amount + "% over " + under,
              ratio(colors[foreground], painted),
              4.5,
            );
          }
      }
      check(names.ring, names.background, 3);
      check(names.input, names.card, 3);
    }
    for (const fill of ["accent", "danger", "seal", "done"]) check("on-accent", fill);
    check("on-seal", "seal");
    check("on-sakura-chip", "sakura-chip");
    for (const [label, score] of table) console.log(`| ${label} | ${score.toFixed(3)} |`);
  });
}

const direct =
  /#[\da-f]{3,8}\b|(?:^|[^\w])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(\s*(?:[-.\d]|var\(|from |display-p3|srgb|calc\(|none|[a-z]+-rgb)|(?:color|background(?:Color|-color)?|fill|stroke|shadow)\s*[:=]\s*["\x27]?(?:white|black|red|blue|orange|green|gray|grey|purple|yellow|pink|indigo|navy)\b|\b(?:bg|text|border|ring|shadow|outline|decoration|divide|from|via|to|fill|stroke|accent|caret|placeholder)(?:-[\w]+)*-(?:black|white|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d+)\b/i;
/** The public pages of the live site keep its own paint. File by file, so a new one is still read. */
const LIVE_PAINT = new Set([
  "packages/ui/src/theme/live-paint.css",
  "apps/web/lib/live-viewport.ts",
  "apps/web/app/pricing/pricing-design.css",
  "apps/web/components/coming-soon/export.generated.css",
  "apps/web/components/coming-soon/sections/Closing.tsx",
  "apps/web/components/coming-soon/sections/Compare.tsx",
  "apps/web/components/coming-soon/sections/Demo.tsx",
  "apps/web/components/coming-soon/sections/Header.tsx",
  "apps/web/components/coming-soon/sections/Hero.tsx",
  "apps/web/components/coming-soon/sections/launch.css",
  "apps/web/components/coming-soon/sections/Metronome.tsx",
  "apps/web/components/coming-soon/sections/Pledge.tsx",
  "apps/web/components/coming-soon/sections/Problem.tsx",
]);
test("screen colours come from tokens", () => {
  const found: string[] = [];
  for (const area of ["apps/web", "apps/phone", "packages/ui"]) {
    for (const file of new Bun.Glob("**/*.{css,tsx,ts,jsx,js,html,svg}").scanSync({
      cwd: resolve(root, area),
    })) {
      if (file.split("/").includes("node_modules") || file.startsWith(".next/")) continue;
      const path = area + "/" + file;
      if (["apps/web/app/globals.css", "packages/ui/src/theme/tokens.ts"].includes(path)) continue;
      if (LIVE_PAINT.has(path)) continue;
      let source = read(path)
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/(?:^|\s)\/\/.*$/gm, "");
      if (!["packages/ui/src/index.ts", "packages/ui/src/theme/tokens-v3.test.ts"].includes(path))
        expect(source, path).not.toMatch(/\btempo(?:V3)?Colors(?:Dark)?\b/);
      if (path === "apps/web/lib/firestore/preferences-save.test.ts")
        source = source.replace(/planPreferencesSave\(null, \{ color: "[a-z]+" \}, NOW\)/, "");
      // Exact historic examples and issue IDs, never a whole test or asset.
      if (path === "apps/web/lib/public-words.test.ts")
        source = source.replace(
          /expect\(list\("a \{ --tp-ink: [^;]+; \}", start\)\).toEqual\(list\("a\{ \}a \{--tp-ink:rgb\([\d ]+\)\}"/,
          "",
        );
      if (path === "apps/web/lib/period-pages.test.ts") source = source.replaceAll("#1075", "");
      if (path === "apps/web/lib/executor-connection.test.ts") source = source.replace("#1089", "");
      if (path.startsWith("apps/web/components/flow/art/"))
        source = source.replace(/var\(--tp-([\w-]+), (#[\da-f]{6})\)/gi, (_, name, value) => {
          expect(value, path + " " + name).toBe(palette(":root {")[name]);
          return "";
        });
      const vendor: Record<string, string[]> = {
        "public/file.svg": ["666"],
        "public/window.svg": ["666"],
        "public/globe.svg": ["666", "fff"],
        "public/next.svg": ["000", "000"],
        "public/vercel.svg": ["fff"],
      };
      if (area === "apps/web")
        for (const value of vendor[file] ?? []) source = source.replace(new RegExp("#" + value + "\\b"), "");
      for (const line of source.split("\n")) {
        const match = direct.exec(line);
        if (match) found.push(path + " " + match[0]);
      }
    }
  }
  expect([...new Set(found)]).toEqual([]);
});
