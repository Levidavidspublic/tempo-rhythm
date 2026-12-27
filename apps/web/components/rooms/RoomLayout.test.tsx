import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { launchChrome } from "../../../../tests/unit/launch-chrome";
import { LocaleProvider } from "../providers/LocaleProvider";
import { itemFromApproval } from "@/lib/rooms/needs-you";
import { NeedsYouView } from "./NeedsYou";
import { RoomViewBody } from "./RoomView";

const css = (file: string) => readFileSync(join(import.meta.dir, file), "utf8");
const note = "Sketchbook".repeat(12);
const message = {
  room_id: "garden",
  sender_handle: "writer",
  verb: "chat",
  hop: 0,
  task_id: null,
  artifact: null,
  created_at: "",
} as const;
const request = itemFromApproval({
  id: "change",
  room_id: "garden",
  reason: "send",
  payload: {
    change: { handle: "writer", app: note, action: "Edit", before: null, after: JSON.stringify({ note }) },
  },
}, note);

test("room turns follow the speaker and the first change gets a full row", async () => {
  const html = renderToStaticMarkup(
    <LocaleProvider>
      <RoomViewBody
        room={{ id: "garden", title: "Garden", purpose: null }}
        agents={[]}
        messages={[
          { ...message, id: "1", mentions: [], sender_kind: "human", body: "שלום" },
          { ...message, id: "2", mentions: [], sender_kind: "agent", body: note },
        ]}
        initialDraft="עוד רעיון"
        onStop={() => undefined}
        onSend={() => false}
      />
      <NeedsYouView
        items={[request, { ...request, id: "second" }]}
        state="ready"
        onDecide={() => undefined}
        onRetry={() => undefined}
      />
    </LocaleProvider>
  );
  const browser = await launchChrome({ headless: true });
  try {
    const page = await browser.newPage({ offline: true, reducedMotion: "reduce" });
    await page.setContent(`<!doctype html><style>
      ${css("../../../../packages/ui/src/theme/tempo-flow-tokens.css")}
      ${css("../flow/areas/rooms.css")}
      ${css("../flow/flow.css").replaceAll(/@import .*;/g, "")}
      * { box-sizing: border-box } .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden }
    </style><div class="tf" style="display:block" data-tempo-flow><main style="display:block">${html}</main></div>`);
    for (const width of [320, 960]) {
      await page.setViewportSize({ width, height: 800 });
      for (const dir of ["ltr", "rtl"]) {
        await page.locator("main").evaluate((el, direction) => el.setAttribute("dir", direction), dir);
        const human = page.locator('[data-sender="human"]');
        const reply = page.locator('[data-sender="agent"] p');
        expect(await human.evaluate((el) => getComputedStyle(el).justifySelf)).toBe("end");
        const endGap = await human.evaluate((el, direction) => {
          const turn = el.getBoundingClientRect();
          const log = el.closest("ol")!.getBoundingClientRect();
          return direction === "rtl" ? turn.left - log.left : log.right - turn.right;
        }, dir);
        expect(Math.abs(endGap)).toBeLessThan(1);
        expect(await reply.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(19);
        expect(await page.locator("textarea").inputValue()).toBe("עוד רעיון");
        const first = page.locator(".room-request").first();
        expect(await first.evaluate((el) => el.clientWidth / el.closest("ul")!.clientWidth)).toBeGreaterThan(0.9);
        expect(await first.locator("summary").evaluate((el) => el.clientHeight)).toBeGreaterThanOrEqual(48);
        expect(await first.locator(".primary").evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(60);
        await first.locator("summary").focus();
        await page.keyboard.press("Enter");
        expect(await first.locator("code").isVisible()).toBe(true);
        expect(await page.locator("main").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
        await page.keyboard.press("Enter");
        expect(await first.locator("code").isVisible()).toBe(false);
      }
    }
  } finally {
    await browser.close();
  }
}, 30000);
