import { expect, test } from "bun:test";

test("the offline reader hides a failed write and retries with the first session mark", async () => {
  const worker = await Bun.file(new URL("../../apps/web/public/sw.js", import.meta.url)).text();
  const html = await new Function("self", worker + ";return offlineReader()")({ addEventListener() {} }).text();
  for (const first of ["", "first"]) for (const signedOut of [false, true]) {
    const draft = { value: "" };
    const section = { hidden: false };
    const pointer = { owner: "fern", scope: "page", path: "/" };
    let raw = JSON.stringify({ ...pointer, savedAt: Date.now(), session: "?",
      data: JSON.stringify({ pages: [["page", { body: "Quiet words" }]] }) });
    let note = first;
    let storage!: (event: { key: string }) => void;
    let retry: (() => void) | undefined;
    let blocked = true;
    const sessionStorage = {
      getItem: (key: string) => key === "tempo:open-draft" ? JSON.stringify(pointer) : raw,
      setItem(_: string, value: string) {
        if (blocked) throw Error("full");
        raw = value;
      },
      removeItem() { raw = ""; },
    };
    const env = {
      document: { getElementById: (id: string) => id === "draft" ? draft : {}, querySelector: () => section },
      window: { sessionStorage, localStorage: { getItem: () => note } }, sessionStorage,
      location: { pathname: "/" }, addEventListener(name: string, handler: typeof storage) { if (name === "storage") storage = handler; }, clearTimeout() {},
      setTimeout(fn: () => void, ms: number) { if (ms === 1000) retry = fn; },
    };
    new Function(...Object.keys(env), html.split("<script>")[1].split("</script>")[0])(...Object.values(env));
    expect(section.hidden).toBe(true);
    expect(draft.value).toBe("");
    expect(raw).toContain("Quiet words");
    expect(retry).toBeDefined();
    if (signedOut) {
      note = "signed-out";
      storage({ key: "tempo:flow:sign-out:fern" });
      expect(section.hidden).toBe(true);
      expect(draft.value).toBe("");
    }
    blocked = false;
    retry!();
    expect(section.hidden).toBe(signedOut);
    expect(draft.value).toBe(signedOut ? "" : "Quiet words");
    expect(signedOut ? raw : JSON.parse(raw).session).toBe(signedOut ? "" : first);
  }
});
