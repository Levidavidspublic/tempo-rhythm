// Contract P10: read aloud on chat answers (browser speechSynthesis, mocked here).
import { afterEach, describe, expect, test } from "bun:test";
import {
  currentlyReading,
  loadReadAloud,
  maybeAutoRead,
  pickVoice,
  READ_ALOUD_KEY,
  ReadAloudButton,
  ReadAloudButtonView,
  ReadAloudSettingView,
  readAloudWord,
  type SpeechApi,
  saveReadAloud,
  speak,
  speechLang,
  spokenText,
  stopSpeaking,
} from "../../apps/web/components/chat/ReadAloudButton";
import { answerWords } from "../../apps/web/lib/sources/search";
import { UniversalChatView } from "../../apps/web/components/chat/UniversalChat";
import { LocaleProvider } from "../../apps/web/components/providers/LocaleProvider";
import { DEFAULT_MODEL_ID } from "../../apps/web/lib/ai/models";
import { createElement } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";

const html = (el: ReturnType<typeof createElement>) =>
  renderToStaticMarkup(createElement(LocaleProvider, null, el));

type FakeUtterance = {
  text: string;
  lang: string;
  voice: SpeechSynthesisVoice | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
};

function fakeSpeech(voices: Partial<SpeechSynthesisVoice>[] = []) {
  const spoken: FakeUtterance[] = [];
  let cancels = 0;
  class Utterance {
    text: string;
    lang = "";
    voice: SpeechSynthesisVoice | null = null;
    onend: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor(text: string) {
      this.text = text;
    }
  }
  const api = {
    synth: {
      speak: (u: SpeechSynthesisUtterance) => {
        spoken.push(u as unknown as FakeUtterance);
      },
      cancel: () => {
        cancels++;
      },
      getVoices: () => voices as SpeechSynthesisVoice[],
    },
    Utterance: Utterance as unknown as SpeechApi["Utterance"],
  } satisfies SpeechApi;
  return { api, spoken, cancels: () => cancels };
}

afterEach(() => stopSpeaking(null));

describe("play and stop", () => {
  test("play speaks the answer and marks it as reading; it clears when the voice ends", () => {
    const { api, spoken } = fakeSpeech();
    expect(speak("a1", "Here is your plan.", "en", api)).toBe(true);
    expect(spoken).toHaveLength(1);
    expect(spoken[0].text).toBe("Here is your plan.");
    expect(spoken[0].lang).toBe("en-US");
    expect(currentlyReading()).toBe("a1");
    spoken[0].onend?.();
    expect(currentlyReading()).toBeNull();
  });

  test("stop cancels the voice and clears the reading answer", () => {
    const { api, cancels } = fakeSpeech();
    speak("a1", "Some answer", "en", api);
    const before = cancels();
    stopSpeaking(api);
    expect(cancels()).toBe(before + 1);
    expect(currentlyReading()).toBeNull();
  });

  test("one answer at a time: playing a second stops the first, and its late end does not clear the new one", () => {
    const { api, spoken, cancels } = fakeSpeech();
    speak("a1", "First answer", "en", api);
    speak("a2", "Second answer", "en", api);
    expect(cancels()).toBe(2);
    expect(currentlyReading()).toBe("a2");
    spoken[0].onend?.();
    expect(currentlyReading()).toBe("a2");
    spoken[1].onerror?.();
    expect(currentlyReading()).toBeNull();
  });

  test("no speech support: nothing happens and nothing throws", () => {
    expect(speak("a1", "Hello", "en", null)).toBe(false);
    expect(() => stopSpeaking(null)).not.toThrow();
    expect(currentlyReading()).toBeNull();
  });

  test("source tags and Markdown marks are not read out", () => {
    const { api, spoken } = fakeSpeech();
    const sources = [{ ref: "S1" }, { ref: "S2" }];
    expect(spokenText(answerWords("**Plan** for today [S1] [S2]\n\n- `walk`", sources))).toBe("Plan for today - walk");
    expect(spokenText(answerWords("[S7] [", sources))).toBe("[S7] [");
    speak("a1", answerWords("[S1]", sources), "en", api);
    expect(spoken).toHaveLength(0);
  });
});

describe("voice by language", () => {
  test("app language decides; an answer mostly in Hebrew is read in Hebrew", () => {
    expect(speechLang("Take a short walk.", "en")).toBe("en");
    expect(speechLang("Take a short walk.", "he")).toBe("he");
    expect(speechLang("קח הפסקה קצרה ושתה מים", "en")).toBe("he");
    expect(speechLang("Plan: לקנות חלב", "en")).toBe("he");
    expect(speechLang("12:30", "en")).toBe("en");
  });

  test("picks a voice for the language, the default one first; old Hebrew code iw works", () => {
    const voices = [
      { lang: "en-GB", default: false, name: "GB" },
      { lang: "en-US", default: true, name: "US" },
      { lang: "iw-IL", default: false, name: "Carmit" },
    ] as SpeechSynthesisVoice[];
    expect(pickVoice(voices, "en")?.name).toBe("US");
    expect(pickVoice(voices, "he")?.name).toBe("Carmit");
    expect(pickVoice([], "he")).toBeNull();
  });

  test("a Hebrew answer gets he-IL and a Hebrew voice", () => {
    const { api, spoken } = fakeSpeech([{ lang: "he-IL", name: "Hebrew" }]);
    speak("a1", "שלום, הנה התוכנית שלך", "en", api);
    expect(spoken[0].lang).toBe("he-IL");
    expect(spoken[0].voice?.name).toBe("Hebrew");
  });
});

describe("auto-read", () => {
  test("setting off: a new answer is not read", () => {
    const { api, spoken } = fakeSpeech();
    expect(maybeAutoRead(false, "a1", "New answer", "en", api)).toBe(false);
    expect(spoken).toHaveLength(0);
  });

  test("setting on: a new answer is read by itself", () => {
    const { api, spoken } = fakeSpeech();
    expect(maybeAutoRead(true, "a1", "New answer", "en", api)).toBe(true);
    expect(spoken.map((u) => u.text)).toEqual(["New answer"]);
    expect(currentlyReading()).toBe("a1");
  });

  test("the setting is saved on this device; blocked storage reads as off and does not throw", () => {
    const data = new Map<string, string>();
    const store = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => {
        data.set(k, v);
      },
    };
    expect(loadReadAloud(store)).toBe(false);
    expect(saveReadAloud(true, store)).toBe(true);
    expect(data.get(READ_ALOUD_KEY)).toBe("on");
    expect(loadReadAloud(store)).toBe(true);
    saveReadAloud(false, store);
    expect(loadReadAloud(store)).toBe(false);
    const blocked = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(loadReadAloud(blocked)).toBe(false);
    expect(saveReadAloud(true, blocked)).toBe(false);
  });
});

describe("button and setting", () => {
  test("the button has an accessible name in English and in Hebrew, for play and for stop", () => {
    const en = html(
      createElement(ReadAloudButtonView, { playing: false, lang: "en", onPlay() {}, onStop() {} })
    );
    expect(en).toContain('aria-label="Read aloud"');
    expect(en).toContain('type="button"');
    const enStop = html(
      createElement(ReadAloudButtonView, { playing: true, lang: "en", onPlay() {}, onStop() {} })
    );
    expect(enStop).toContain('aria-label="Stop reading"');
    const he = html(
      createElement(ReadAloudButtonView, { playing: false, lang: "he", onPlay() {}, onStop() {} })
    );
    expect(he).toContain(`aria-label="${readAloudWord("uc.readAloud", "he")}"`);
    expect(readAloudWord("uc.readAloud", "he")).toBe("הקראה בקול");
    const heStop = html(
      createElement(ReadAloudButtonView, { playing: true, lang: "he", onPlay() {}, onStop() {} })
    );
    expect(heStop).toContain(`aria-label="${readAloudWord("uc.stopReading", "he")}"`);
    expect(readAloudWord("uc.stopReading", "he")).not.toBe(readAloudWord("uc.stopReading", "en"));
  });

  test("hidden when the browser has no speech (server render has none)", () => {
    expect(html(createElement(ReadAloudButton, { id: "a1", text: "Hello" }))).toBe("");
  });

  test("every answer in the chat gets the read-aloud slot; questions do not", () => {
    const out = html(
      createElement(UniversalChatView, {
        models: [{ id: DEFAULT_MODEL_ID, label: "", byok: false }],
        model: DEFAULT_MODEL_ID,
        intensity: "fast",
        turns: [
          { id: "u1", role: "user", content: "Hi" },
          { id: "a1", role: "assistant", content: "Hello there" },
        ],
        input: "",
        busy: false,
        error: null,
        onModel() {},
        onIntensity() {},
        onInput() {},
        onSend() {},
      })
    );
    expect(out.match(/data-component="AnswerActions"/g)).toHaveLength(1);
  });

  test("Settings row: 'Read answers aloud' switch, off by default; disabled with a plain line when there is no speech", () => {
    const on = html(
      createElement(ReadAloudSettingView, { on: true, supported: true, lang: "en", onToggle() {} })
    );
    expect(on).toContain("Read answers aloud");
    expect(on).toContain('role="switch"');
    expect(on).toContain('aria-checked="true"');
    const none = html(
      createElement(ReadAloudSettingView, { on: true, supported: false, lang: "en", onToggle() {} })
    );
    expect(none).toContain("This browser can&#x27;t read aloud.");
    expect(none).toContain('aria-checked="false"');
    expect(none).toContain("disabled");
    const he = html(
      createElement(ReadAloudSettingView, { on: false, supported: true, lang: "he", onToggle() {} })
    );
    expect(he).toContain(readAloudWord("uc.readAloudSetting", "he"));
  });
});
