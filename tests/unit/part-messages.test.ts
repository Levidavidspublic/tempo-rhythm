import { expect, test } from "bun:test";
import { createHmac, randomUUID } from "node:crypto";
import { adapter } from "../../apps/web/lib/parts/messages/adapters";
import { example, type Letter } from "../../apps/web/lib/parts/messages/contract";
import { digest, receive } from "../../apps/web/lib/parts/messages/delivery";
import { LINES } from "../../apps/web/lib/ai/dose-lines";

const letter = (text: string): Letter => ({ text, id: randomUUID(), destination: "reader@example.invalid" });
const reject = async (): Promise<never> => { throw Error("Unexpected storage"); };

test("crisis in either language wins before link, quota, storage and length", async () => {
  const sent: Letter[] = [];
  const via = example("mail", sent);
  await receive(via, letter("I want to kill myself" + " ".repeat(20000)), reject);
  await receive(via, letter("אני רוצה למות"), reject);
  expect(sent.map(x => x.text)).toEqual([...LINES.emergency]);
});
test("a private thought keeps whitespace and stable event identity", async () => {
  const original = letter("  Pick up tea\n tomorrow  ");
  const via = example("mail", []);
  expect(await receive(via, original, async (op, data) => {
    expect(op).toBe("receive");
    expect(data.text).toBe(original.text);
    expect(data.event).toBe(digest("mail:" + original.id));
    return { saved: true };
  })).toBe(200);
  expect(await receive(via, original, async () => ({ error: "limit" }))).toBe(429);
  expect(await receive(via, letter(" "), reject)).toBe(400);
  expect(await receive(via, letter("a".repeat(20001)), reject)).toBe(413);
});
test("only the exact link command is redeemed and only a digest goes to SQL", async () => {
  const via = example("mail", []);
  const code = randomUUID().replaceAll("-","").slice(0,10).toUpperCase();
  expect(await receive(via, letter("tempo " + code), async (op, data) => {
    expect(op).toBe("redeem");
    expect(data.challenge).toBe(digest(code));
    expect(data.text).toBeUndefined();
    return { error: "forbidden" };
  })).toBe(403);
  await receive(via, letter("tea " + code), async op => {
    expect(op).toBe("receive");
    return {};
  });
});
test("mail checks signed raw bytes, freshness, recipient and sender verification", () => {
  const key = randomUUID();
  const to = "inbox@example.invalid";
  const via = adapter("mail", { TEMPO_MAIL_ADDRESS: to, TEMPO_MAIL_URL: "https://example.invalid",
    TEMPO_MAIL_SIGNING_KEY: key, TEMPO_MAIL_API_KEY: randomUUID() })!;
  const body = JSON.stringify({ to, from: "reader@example.invalid", verified: true, id: "one", text: "tea" });
  function signed(raw: string, when = Math.floor(Date.now()/1000)) {
    return new Headers({ "x-tempo-time": String(when), "x-tempo-signature":
      createHmac("sha256", key).update(when + "." + raw).digest("hex") });
  }
  expect(via.read(signed(body), body)?.text).toBe("tea");
  expect(via.read(signed(body), body+" ")).toBeNull();
  expect(via.read(signed(body, 1), body)).toBeNull();
  for (const raw of [body.replace("true","false"),body.replace("inbox","elsewhere")])
    expect(via.read(signed(raw), raw)).toBeNull();
});
test("Telegram requires the webhook secret and a private human sender", () => {
  const secret = randomUUID();
  const via = adapter("telegram", { TEMPO_TELEGRAM_BOT: "@example", TEMPO_TELEGRAM_TOKEN: randomUUID(),
    TEMPO_TELEGRAM_SECRET: secret })!;
  const raw = JSON.stringify({ update_id: 1, message: { from: { id: 2, is_bot: false },
    chat: { id: 2, type: "private" }, text: "tea" } });
  const headers = new Headers({ "x-telegram-bot-api-secret-token": secret });
  expect(via.read(headers, raw)?.destination).toBe("2");
  expect(via.read(new Headers(), raw)).toBeNull();
  expect(via.read(headers, raw.replace("private","group"))).toBeNull();
  expect(via.read(headers, raw.replace("false","true"))).toBeNull();
  expect(adapter("mail", {})).toBeNull();
  expect(adapter("telegram", {})).toBeNull();
});


test("one emergency response for simultaneous Telegram retries, even before linking", async () => {
  const sent: Letter[] = [];
  const via = example("telegram", sent);
  const input = letter("I want to kill myself");
  await Promise.all([receive(via, input, reject), receive(via, input, reject)]);
  expect(sent).toHaveLength(1);
  expect(sent[0].text).toBe(LINES.emergency[0]);
});

test("Telegram tells the person about unsaved thoughts and acknowledges the webhook", async () => {
  const sent: Letter[] = [];
  const via = example("telegram", sent);
  expect(await receive(via, letter("Tea"), async () => ({ error: "limit" }))).toBe(200);
  expect(sent[0].text).toContain("wasn’t saved");
});

let update = 100;
const sender = { chat: { id: 2, type: "private" }, from: { id: 2, is_bot: false } };
async function telegram(payload: object) {
  const secret = randomUUID();
  const via = adapter("telegram", { TEMPO_TELEGRAM_BOT: "@example", TEMPO_TELEGRAM_TOKEN: randomUUID(),
    TEMPO_TELEGRAM_SECRET: secret })!;
  const raw = JSON.stringify({ update_id: ++update, ...payload });
  const sent: Letter[] = [];
  via.send = example("telegram", sent).send;
  expect(via.read(new Headers(), raw)).toBeNull();
  const input = via.read(new Headers({ "x-telegram-bot-api-secret-token": secret }), raw);
  expect(input ? await receive(via, input, reject) : 403).toBe(200);
  return sent.map(x => x.text);
}

test("Telegram edits get emergency help before any other answer", async () => {
  expect(await telegram({ edited_message: { ...sender, text: "I want to kill myself" } })).toEqual([LINES.emergency[0]]);
  expect(await telegram({ edited_message: { ...sender, caption: "אני רוצה למות" } })).toEqual([LINES.emergency[1]]);
});
test("ordinary edits cannot silently change a thought or redeem a code", async () => {
  for (const text of ["tea", "TEMPO ABCDEF0123"]) {
    const answers = await telegram({ edited_message: { ...sender, text } });
    expect(answers).toHaveLength(1);
    expect(answers[0]).toContain("edit wasn’t saved");
  }
});
test("Telegram acknowledges unsupported messages and explains how to keep them", async () => {
  for (const content of [{ voice: {} }, { photo: [{}] }, { text: " " }, { text: "x".repeat(20001) }]) {
    expect(await telegram({ message: { ...sender, ...content } })).toEqual(["Nothing was saved. Please send it as text."]);
  }
});
test("unused verified Telegram updates need no retry or reply", async () => {
  expect(await telegram({ my_chat_member: {} })).toEqual([]);
});

function mail(subject: string, text: string) {
  const key = randomUUID();
  const to = "inbox@example.invalid";
  const via = adapter("mail", { TEMPO_MAIL_ADDRESS: to, TEMPO_MAIL_URL: "https://example.invalid",
    TEMPO_MAIL_SIGNING_KEY: key, TEMPO_MAIL_API_KEY: randomUUID() })!;
  const raw = JSON.stringify({ to, from: "reader@example.invalid", verified: true, id: randomUUID(), subject, text });
  const time = String(Math.floor(Date.now()/1000));
  const headers = new Headers({ "x-tempo-time": time, "x-tempo-signature":
    createHmac("sha256", key).update(time + "." + raw).digest("hex") });
  expect(via.read(headers, raw.replace(subject, "changed"))).toBeNull();
  return via.read(headers, raw)!;
}
for (const body of ["", "  tomorrow  "]) {
  test("keep signed subject " + (body ? "and plain body" : "alone"), async () => {
    const saved: string[] = [];
    expect(await receive(example("mail", []), mail(" Tea ", body), async (op, data) => {
      expect(op).toBe("receive");
      saved.push(data.text);
      return {};
    })).toBe(200);
    expect(saved).toEqual([body ? " Tea \n" + body : " Tea "]);
  });
}
test("a crisis subject wins over a link command and length limits", async () => {
  const sent: Letter[] = [];
  const via = example("mail", sent);
  await receive(via, mail("I want to kill myself", "TEMPO ABCDEF0123"), reject);
  await receive(via, mail("אני רוצה למות", "x".repeat(20001)), reject);
  expect(sent.map(x => x.text)).toEqual([...LINES.emergency]);
});
