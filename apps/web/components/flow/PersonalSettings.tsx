import { WorkHours } from "./WorkHours";
import { type ReactNode, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { deviceZone, presentZone, type SavedZone } from "@/lib/ai/now";
import { reason } from "@/lib/insforge/flow/contract";
import { callFlow } from "@/lib/insforge/flow/operations";
import type { ReachSettings } from "@/lib/reach/types";
import { zoneNote } from "./Settings";
import { Drafts, type SessionDrafts } from "./Pages";
import { DeleteAccount } from "./DeleteAccount";
import { colour, displaySwitches, matches, type Preferences, prepareSound } from "./settingChoices";
import { Button, Field, Select, To, useFlow } from "./ui";

const times = [
  ["morningAt", "Morning plan", "Choose when the coach sends your plan."],
  ["eveningAt", "Evening wrap-up", "Choose when to look back on the day."],
  ["quietFrom", "Quiet from", "Pause coach messages from this time."],
  ["quietTo", "Quiet until", "Allow messages again from this time."],
] as const;
const colours = { system: "System", light: "Light", dark: "Dark", warm: "Warm" };
const week = { 0: "Sunday", 1: "Monday", 6: "Saturday" };
const tones = Object.fromEntries(
  Array.from({ length: 11 }, (_, i) => [
    i,
    i === 0 ? "0 · Gentle" : i === 5 ? "5 · Friendly" : i === 10 ? "10 · Direct" : String(i),
  ])
);
type Change = {
  label: string;
  apply: () => Promise<unknown>;
  reverse: (current: {
    patch: (value: Preferences) => Promise<void>;
    intensity: (value: number) => Promise<unknown>;
  }) => Promise<unknown>;
  sound?: boolean;
  reverseSound?: boolean;
};

/** When the read of an answer started: a profile, the preference rows or the schedule settings. */
export const readTimes = new WeakMap<object, number>();

/** `at` is when `saved` was last known to be true: the end of a save, or the start of the read that brought it.
 *  `asked` is the last value a save was asked for. It can still wait in the queue behind another save. */
type SettingSave = { running: number; saved: string; at: number; asked?: string };
// A save can outlast the screen that started it. The next screen has to know about it.
const settingSaves = new WeakMap<SessionDrafts, Map<string, SettingSave>>();
function settingSave(drafts: SessionDrafts, key: string, loaded?: string) {
  const all = settingSaves.get(drafts) ?? new Map<string, SettingSave>();
  settingSaves.set(drafts, all);
  const save = all.get(key) ?? { running: 0, saved: loaded ?? "", at: 0 };
  all.set(key, save);
  return save;
}

// Use the workspace's per-account tab storage. A slow save must never clear newer typing.
function useSettingText(key: string, loaded?: string, answer?: object | null) {
  const drafts = useContext(Drafts);
  const [save] = useState<SettingSave>(() => drafts
    ? settingSave(drafts, key, loaded) : { running: 0, saved: loaded ?? "", at: 0 });
  const [text, show] = useState(() => drafts?.pages.get(key)?.title ?? save.saved);
  useLayoutEffect(() => {
    // A save, or a newer read, can overtake a read. What was asked for before it says nothing about the value now.
    const started = answer && readTimes.get(answer);
    if (loaded === undefined || started == null || started < save.at) return;
    const before = save.saved;
    save.saved = loaded;
    save.at = started;
    if (!save.running && !drafts?.pages.has(key)) show((current) => current === before ? loaded : current);
  }, [loaded, answer, save, drafts, key]);
  const coming = () => save.asked ?? save.saved;
  function edit(value: string) {
    show(value);
    if (!save.running && value === save.saved && value === coming()) drafts?.pages.delete(key);
    else drafts?.pages.set(key, {
      title: value,
      body: "",
      inline: "",
      base: { title: save.saved, body: "" },
    });
    drafts?.flush();
  }
  async function commit(value: string, write: () => Promise<unknown>, expected = text) {
    // Returning to the old value is still an edit until this write settles.
    save.running++;
    try {
      await write();
      save.saved = value;
      save.at = performance.now();
    } finally {
      save.running--;
      if (save.asked === value) save.asked = undefined;
    }
    if (drafts?.pages.get(key)?.title === expected) {
      drafts.pages.delete(key);
      drafts.flush();
    }
    show((current) => current === expected ? value : current);
  }
  return {
    text,
    edit,
    commit,
    saved: () => save.saved,
    /** What will be saved once the queue is done. */
    coming,
    /** Leaving the field saves it. While a save runs or waits, the old value counts as a change too. */
    changed: (value: string) => save.running > 0 || value !== save.saved || value !== coming(),
    ask: (value: string) => { save.asked = value; },
  };
}

export function PersonalSettings() {
  const {
    prefs,
    device,
    preferences,
    account,
    mock,
    client,
    uid,
    run,
    exit,
    cal,
    rows,
    create,
    update,
    refreshAccount,
  } = useFlow();
  const [query, search] = useState("");
  const [undo, remember] = useState<Change>();
  const [reach, setReach] = useState<ReachSettings>();
  const [lost, setLost] = useState(false);
  const [asking, ask] = useState(false);
  const stay = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const returning = useRef(false);
  useEffect(() => {
    if (asking) stay.current?.focus();
    else if (returning.current) trigger.current?.focus();
    returning.current = asking;
  }, [asking]);
  const nameDraft = useSettingText("settings:name", account.profile?.name ?? "", account.profile);
  const shownZone = presentZone(cal.timeZone) ?? cal.timeZone;
  const zoneDraft = useSettingText("settings:zone", shownZone, rows.user_preferences);
  const timeDrafts = {
    morningAt: useSettingText("settings:morningAt", reach?.morningAt, reach),
    eveningAt: useSettingText("settings:eveningAt", reach?.eveningAt, reach),
    quietFrom: useSettingText("settings:quietFrom", reach?.quietFrom, reach),
    quietTo: useSettingText("settings:quietTo", reach?.quietTo, reach),
  };
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    if (mock) return;
    let active = true;
    callFlow<SavedZone>("reach", "seen", { timeZone: deviceZone() }).then(
      (info) => { if (active) setNote(zoneNote(info, shownZone)); },
      () => { if (active) setNote(null); }
    );
    return () => { active = false; };
  }, [mock, shownZone]);
  const name = nameDraft.text;
  const zone = zoneDraft.text;
  const [invalid, setInvalid] = useState(false);
  const coach = rows.coach_settings?.[0];
  const dial = coach?.dial ?? 5;
  const theme = prefs.warmPaper ? "warm" : (prefs.theme ?? "system");
  const switches = {
    largerType: prefs.largerType ?? device.largeText,
    friendlyLetters: prefs.friendlyLetters ?? device.readingMode,
    extraSpacing: prefs.extraSpacing ?? prefs.friendlyLetters ?? device.readingMode,
    lessMotion: prefs.lessMotion ?? device.reducedMotion,
    saveSound: !!prefs.saveSound,
  };
  useEffect(() => {
    if (mock) return;
    let active = true;
    const started = performance.now();
    callFlow<{ settings: ReachSettings }>("reach", "settings").then(
      ({ settings }) => {
        readTimes.set(settings, started);
        if (active) setReach(settings);
      },
      () => {
        if (active) setLost(true);
      }
    );
    return () => {
      active = false;
    };
  }, [mock]);

  function save(change: Change, reverting = false) {
    run(
      async () => {
        const play = prepareSound((reverting ? change.reverseSound : change.sound) ?? switches.saveSound);
        let saved = false;
        try {
          if (reverting) await change.reverse({ patch, intensity });
          else await change.apply();
          saved = true;
        } finally {
          try {
            play?.(saved);
          } catch {
            /* Audio availability never changes the receipt. */
          }
        }
      },
      () => remember(reverting ? undefined : change)
    );
  }
  async function patch(next: Preferences) {
    if (!mock && !prefs.timeZone && !next.timeZone)
      await callFlow("reach", "seen", { timeZone: deviceZone() });
    await preferences(next);
  }
  function choose(label: string, next: Preferences, previous: Preferences) {
    save({
      label,
      apply: () => patch(next),
      reverse: (current) => current.patch(previous),
      sound: next.saveSound ?? undefined,
      reverseSound: "saveSound" in previous ? !!previous.saveSound : undefined,
    });
  }
  async function schedule(change: Partial<ReachSettings>) {
    const started = performance.now();
    const result = await callFlow<{ settings: ReachSettings }>("reach", "settings", { change });
    readTimes.set(result.settings, started);
    setReach(result.settings);
  }
  async function rename(value: string | null) {
    await nameDraft.commit(value ?? "", () => client.updateProfile(uid, { name: value }));
    await refreshAccount();
  }
  function intensity(value: number) {
    return coach
      ? update("coach_settings", coach._id, { dial: value })
      : create("coach_settings", { dial: value });
  }

  let count = 0;
  function group(title: string, children: [string, string, ReactNode][]) {
    const visible = children.filter(
      ([text, hint, element]) => element && matches(query, title, text, hint)
    );
    count += visible.length;
    if (!visible.length) return null;
    return (
      <section className="set-card p-4">
        <h2>{title}</h2>
        {visible.map(([text, hint, element]) => (
          <div key={text} data-setting="">
            {element}
            <p className="quiet">{hint}</p>
            {undo && text.startsWith(undo.label) && (
              <div className="line">
                <output>Saved</output>
                <Button
                  onClick={(event) => {
                    event.currentTarget.closest("[data-setting]")
                      ?.querySelector<HTMLElement>('input, [role="combobox"]')?.focus();
                    save(undo, true);
                  }}
                >
                  Undo
                </Button>
              </div>
            )}
          </div>
        ))}
      </section>
    );
  }
  const oldName = account.profile?.name ?? "";
  const firstDay = prefs.weekStartsOn ?? 1;
  return (
    <>
      <Field
        label="Search settings"
        type="search"
        placeholder="Try text size or quiet hours"
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      {group("Me", [
        [
          "Display name profile",
          "This is the name Tempo uses for you.",
          <>
            <bdi>{mock ? "Practice account" : account.user.email}</bdi>
            <Field
              label="Display name"
              value={name}
              onChange={(e) => nameDraft.edit(e.target.value)}
              onBlur={() => {
                if (!name.trim() || !nameDraft.changed(name)) return;
                let before = oldName;
                nameDraft.ask(name);
                save({
                  label: "Display name",
                  apply: () => {
                    before = nameDraft.saved();
                    return rename(name);
                  },
                  reverse: () => rename(before || null),
                });
              }}
            />
            {name !== oldName && !name.trim() && <p role="alert">Enter a name to change it.</p>}
          </>,
        ],
        [
          "Working hours shift calendar",
          "Check breaks and time set aside when your shift changes.",
          reach && <WorkHours quiet={reach} schedule={schedule} />,
        ],
        [
          "Week starts on calendar",
          "Choose the first day for weekly views.",
          <Select
            key="Week starts on"
            label="Week starts on"
            items={week}
            value={firstDay}
            onChange={(e) =>
              choose(
                "Week starts on",
                { weekStartsOn: Number(e.target.value) as 0 | 1 | 6 },
                { weekStartsOn: firstDay }
              )
            }
          />,
        ],
        [
          "Time zone clock",
          "Your calendar and coach use this time zone.",
          <>
            <Field
              name="zone"
              label="Time zone"
              aria-invalid={invalid || undefined}
              aria-describedby={invalid || note ? "zone-note" : undefined}
              value={zone}
              onChange={(e) => zoneDraft.edit(e.target.value)}
              onBlur={() => {
                const next = presentZone(zone);
                setInvalid(!next);
                if (next && zoneDraft.changed(next)) {
                  let before = shownZone;
                  zoneDraft.ask(next);
                  save({
                    label: "Time zone",
                    apply: () => {
                      before = zoneDraft.saved();
                      return zoneDraft.commit(next, () => patch({ timeZone: next }));
                    },
                    reverse: (current) => zoneDraft.commit(before, () => current.patch({ timeZone: before }), next),
                  });
                }
              }}
            />
            {invalid ? (
              <p id="zone-note" role="alert">Tempo doesn’t know this time zone. Try a city name like Europe/Paris.</p>
            ) : note && <p id="zone-note" className="quiet">{note}</p>}
          </>,
        ],
      ])}
      {group("How Tempo talks to me", [
        [
          "Coach intensity tone gentle direct",
          "Choose how firmly the coach encourages you, from gentle to direct.",
          <Select
            key="Coach intensity"
            label="Coach intensity"
            items={tones}
            value={dial}
            onChange={(e) => {
              const next = Number(e.target.value);
              save({
                label: "Coach intensity",
                apply: () => intensity(next),
                reverse: (current) => current.intensity(dial),
              });
            }}
          />,
        ],
        [
          "Let the coach write first",
          "Allow the coach to send plans and reminders without waiting for you to ask.",
          !mock && (
            <label className="line">
              <input
                type="checkbox"
                checked={prefs.inAppNotifications !== false}
                onChange={(e) =>
                  choose(
                    "Let the coach write first",
                    { inAppNotifications: e.target.checked },
                    { inAppNotifications: !e.target.checked }
                  )
                }
              />
              Let the coach write first
            </label>
          ),
        ],
      ])}
      {group("What it looks like", [
        [
          "Theme colour color light dark warm system",
          "Follow your device or choose a background.",
          <Select
            key="Theme"
            label="Theme"
            items={colours}
            value={theme}
            onChange={(e) => choose("Theme", colour(e.target.value), colour(theme))}
          />,
        ],
        ...displaySwitches.map(([key, title, hint]): [string, string, ReactNode] => [
          title + (key === "largerType" ? " size" : ""),
          hint,
          <label className="line justify-between" key={key}>
            <input
              type="checkbox"
              checked={switches[key]}
              onChange={() => choose(title, { [key]: !switches[key] }, { [key]: prefs[key] ?? null })}
            />
            {title}
          </label>,
        ]),
        [
          "Live example font text spacing theme motion sound letters reading colour size",
          "This example changes with your choices.",
          <div key="example" className="paper">Take a break at 11. One small step is enough.</div>,
        ],
      ])}
      {group("Reminders and quiet hours", [
        ...times.map(([key, title, hint]): [string, string, ReactNode] => [
          title,
          hint,
          reach && (
            <Field
              type="time"
              label={title}
              value={timeDrafts[key].text}
              onChange={(e) => timeDrafts[key].edit(e.target.value)}
              onBlur={(e) => {
                const draft = timeDrafts[key];
                const field = e.target;
                const next = field.value;
                if (!next) return draft.edit(draft.coming());
                if (!draft.changed(next)) return;
                let before = draft.saved();
                draft.ask(next);
                save({
                  label: title,
                  apply: () => {
                    before = draft.saved();
                    return draft.commit(next, () => schedule({ [key]: next }), next).catch((error) => {
                      if (reason(error) === "validation" && field.value === next && !field.matches(":focus"))
                        draft.edit(draft.saved());
                      throw error;
                    });
                  },
                  reverse: () => draft.commit(before, () => schedule({ [key]: before }), next),
                });
              }}
            />
          ),
        ]),
        [
          "Daily limit",
          "Limit the number of messages the coach can send in a day.",
          reach && (
            <Select
              label="At most in a day"
              value={reach.maxPerDay}
              items={{ 1: "1", 2: "2", 3: "3", 4: "4", 5: "5" }}
              onChange={(e) => {
                const next = Number(e.target.value);
                save({
                  label: "Daily limit",
                  apply: () => schedule({ maxPerDay: next }),
                  reverse: () => schedule({ maxPerDay: reach.maxPerDay }),
                });
              }}
            />
          ),
        ],
        [
          "Notifications browser push pause",
          lost
            ? "Times could not load here. Try Notifications."
            : "Pause messages or manage alerts on this browser.",
          <To key="notifications" screen="notifications">Notifications</To>,
        ],
        ["Reminders nags", "Choose the words you want to hear in reminders.", <To key="nags" screen="nags" />],
      ])}
      {group("My connections", [
        [
          "Integrations Executor skills tokens",
          "Connect an assistant, manage tokens or import skills.",
          !mock && <To screen="integrations" />,
        ],
        [
          "AI providers keys models",
          "Manage the providers and models you use for chat.",
          !mock && (
            <div className="settings-list">
              <To screen="aiKeys" />
            </div>
          ),
        ],
      ])}
      {group("My data", [
        [
          "Memory import export forget",
          "Review, correct, import or export what Tempo remembers.",
          <To key="memory" screen="memory" />,
        ],
        [
          "Privacy delete account",
          "Read the privacy policy and manage your account.",
          <To key="privacy" screen="privacy" />,
        ],
      ])}
      {group("Help and about", [
        ["Guide", "Learn how to use Tempo.", <To key="guide" screen="guide" />],
        [
          "Contact support founder",
          "Write to the team using your mail app.",
          !mock && <To screen="founder" />,
        ],
      ])}
      {!count && !matches(query, "sign out exit practice") && (
        <output>No settings found. Try “text” or “quiet”.</output>
      )}
      {matches(query, "sign out exit practice") &&
        (asking ? (
          <section>
            <h2>Sign out on this device?</h2>
            <Button ref={stay} onClick={() => ask(false)}>Stay signed in</Button>
            <Button onClick={exit}>Yes, sign out</Button>
          </section>
        ) : (
          <Button ref={trigger} onClick={() => (mock ? exit() : ask(true))}>
            {mock ? "Exit practice" : "Sign out"}
          </Button>
        ))}
      {matches(query, "delete my account") && !mock && <DeleteAccount />}
    </>
  );
}
