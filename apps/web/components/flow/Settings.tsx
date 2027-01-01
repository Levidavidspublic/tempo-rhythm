import { dictation } from "@/lib/ear/on";
import { Transfer } from "./Transfer";
import { CONTACT_EMAIL } from "@/lib/contact";
import { ReturnToNotice } from "./FirstWords";
import { DeleteAccount } from "./DeleteAccount";
import { Skills } from "./Skills";
import { Executor } from "./Executor";
import { TokensCard } from "./Connections";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { deviceZone, presentZone, type SavedZone } from "@/lib/ai/now";
import { type Fields, fail, reason } from "@/lib/insforge/flow/contract";
import { callFlow } from "@/lib/insforge/flow/operations";
import { Notifications } from "./Reach";
import { routes, type Screen } from "./routes";
import { Area, Button, Empty, Field, Form, Missing, Select, To, useFlow, value } from "./ui";

const EarPacks = lazy(() => import("@/components/ear/EarPacks"));
const ways = process.env.NEXT_PUBLIC_TEMPO_PART_WAYS === "1";
export const hasSettingsParts = ways ||
  process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS === "1" ||
  process.env.NEXT_PUBLIC_TEMPO_PART_PLAY === "1" ||
  process.env.NEXT_PUBLIC_TEMPO_PART_START === "1" ||
  process.env.NEXT_PUBLIC_TEMPO_PART_SKILLS === "1" ||
  process.env.NEXT_PUBLIC_TEMPO_PART_LOCAL === "1" ||
  process.env.NEXT_PUBLIC_TEMPO_PART_PLANS === "1" ||
  process.env.NEXT_PUBLIC_TEMPO_PART_LOOKS === "1" ||
  process.env.NEXT_PUBLIC_TEMPO_PART_CONTROLS === "1" ||
  process.env.NEXT_PUBLIC_TEMPO_PART_OWNER === "1" ||
  process.env.NEXT_PUBLIC_TEMPO_PART_MEDTIMES === "1";

const Parts = hasSettingsParts ? lazy(() => import("./PartSettings")) : null;

export function WorkspaceSettings({ local }: { local: boolean }) {
  const { uid } = useFlow();
  return Parts && <Suspense fallback={null}><Parts key={uid} local={local} /></Suspense>;
}

/** The zone goes along only when the person touched that field: the database counts a zone that is sent as chosen. */
export function zonePatch(touched: boolean, typed: string): { timeZone?: string } {
  return touched ? { timeZone: presentZone(typed) ?? fail("validation") } : {};
}
/** Which zone is used while none was chosen. `shown` is the zone of the screens. */
export function zoneNote({ chosen, seenTimeZone }: SavedZone, shown: string): string | null {
  const seen = presentZone(seenTimeZone);
  if (chosen || !seen) return null;
  const here = presentZone(shown) ?? shown;
  return here === seen
    ? `Tempo uses your device’s time zone: ${seen}`
    : `Your screens use ${here} and the coach uses your device’s time zone: ${seen}. Choose one here to use it everywhere.`;
}

function Preferences() {
  const { prefs, preferences, device, toggle, cal, mock } = useFlow();
  const shown = presentZone(cal.timeZone) ?? cal.timeZone;
  const touched = useRef(false);
  const [unknown, setUnknown] = useState(false);
  const [saved, setSaved] = useState<SavedZone>();
  const look = useCallback(async () => {
    if (mock) return;
    setSaved(await callFlow<SavedZone>("reach", "seen", { timeZone: deviceZone() }).catch(() => undefined));
  }, [mock]);
  useEffect(() => void look(), [look]);
  const note = saved ? zoneNote(saved, shown) : mock && !prefs.timeZone ? zoneNote({ seenTimeZone: shown }, shown) : null;
  return (
    <>
      <h2>Display</h2>
      <Form
        className="set-card"
        after={() => {
          touched.current = false;
          void look();
        }}
        submit={async (d) => {
          setUnknown(false);
          try {
            const zone = zonePatch(touched.current, value(d, "zone"));
            // A first row of preferences takes the zone this browser was seen in, so the screens keep their clock.
            if (!mock && !prefs.timeZone && !zone.timeZone)
              await callFlow("reach", "seen", { timeZone: deviceZone() });
            await preferences({
              weekStartsOn: Number(value(d, "week")) as 0 | 1 | 6,
              theme: value(d, "theme") as Fields["user_preferences"]["theme"],
              ...zone,
            });
          } catch (error) {
            setUnknown(touched.current && reason(error) === "validation");
            throw error;
          }
        }}
      >
        <Select
          name="theme"
          label="Theme"
          items={{
            system: "System",
            light: "Light",
            dark: "Dark",
          }}
          defaultValue={prefs.theme}
        />
        <p className="quiet">This device keeps its own theme.</p>
        <Select
          name="week"
          label="Week starts on"
          items={{
            0: "Sunday",
            1: "Monday",
            6: "Saturday",
          }}
          defaultValue={prefs.weekStartsOn ?? 1}
        />
        <Field
          name="zone"
          required
          dir="ltr"
          label="Time zone (IANA)"
          key={shown}
          defaultValue={shown}
          aria-invalid={unknown || undefined}
          aria-describedby={unknown || note ? "zone-note" : undefined}
          onChange={() => {
            touched.current = true;
          }}
        />
        {(unknown || note) && (
          <p id="zone-note" className="quiet">
            {unknown ? "Tempo doesn’t know this time zone. Type a name such as Asia/Kolkata." : note}
          </p>
        )}
      </Form>
      <section className="set-card">
        <h2>Accessibility</h2>
        {(["largeText", "readingMode", "reducedMotion"] as const).map((key) => (
          <label key={key}>
            <input type="checkbox" checked={device[key]} onChange={() => toggle(key)} />
            {key === "largeText"
              ? "Larger text"
              : key === "readingMode"
                ? "Reading mode"
                : "Reduce motion"}
          </label>
        ))}
      </section>
      {dictation && <Suspense fallback={null}><EarPacks /></Suspense>}
    </>
  );
}
function Founder() {
  const { mock } = useFlow();
  const [subject, set] = useState("");
  const [body, write] = useState("");
  if (!mock && !CONTACT_EMAIL) return <p>Email contact is currently unavailable.</p>;
  return (
    <>
      <Field label="Subject" value={subject} onChange={(e) => set(e.target.value)} />
      <Area label="Message" value={body} onChange={(e) => write(e.target.value)} />
      {mock ? (
        <p>Mail is off in practice.</p>
      ) : (
        <a
          href={
            `mailto:${CONTACT_EMAIL}?subject=` +
            encodeURIComponent(subject) +
            "&body=" +
            encodeURIComponent(body)
          }
        >
          Open mail app
        </a>
      )}
    </>
  );
}
export function Settings() {
  const [showSkills, openSkills] = useState(false);
  const {
    screen,
    account,
    uid,
    client,
    run,
    queue,
    exit,
    mock,
    refreshAccount,
  } = useFlow();
  switch (screen) {
    case "preferences":
      return <Preferences />;
    case "profile":
      return (
        <>
          <bdi dir="ltr">{mock ? "Practice account" : account.user.email}</bdi>
          <Form
            className="paper"
            submit={async (d) => {
              await client.updateProfile(uid, { name: value(d, "name") });
              await refreshAccount();
            }}
          >
            <Field
              label="Display name"
              required
              name="name"
              defaultValue={account.profile?.name ?? ""}
            />
          </Form>
        </>
      );
    case "notifications":
      return <Notifications />;
    case "integrations":
      return mock ? (
        <section>Connections are off in practice.</section>
      ) : (
        <>
          {ways && !account.access?.isAgent && <WorkspaceSettings local={false} />}
          <Executor />
          <Skills />
          <TokensCard />
        </>
      );
    case "privacy":
      return (
        <>
        <section>
          <p>
            Learning and anonymized sharing are off. No consent is collected here. You control what stays in memory.
          </p>
          <To screen="memory" />
          {mock ? (
            <p>
              Policies are available on the sign-up page outside practice.
            </p>
          ) : (
            <>
              <ReturnToNotice />
              <a href="/privacy">Privacy policy</a>
              <a href="/terms">Terms</a>
            </>
          )}
        </section>
        {!mock && !account.access?.isAgent && <Transfer key={uid} />}
        <DeleteAccount />
        </>
      );
    case "founder":
      return <Founder />;
    case "billing":
      return (
        <section>
          <h2>
            {account.premium ? "Premium active" : "Basic plan"}
          </h2>
          <p>
            Purchases are unavailable in this prototype.
          </p>
          <To className="primary" screen="trial" />
        </section>
      );
    case "trial":
      return (
        <>
          <p>
            After a trial ends, your account determines your access. Check your current plan.
          </p>
          <To className="primary" screen="billing" />
        </>
      );
    case "approvals":
      return account.access?.isAdmin && !mock ? (
        <>
          {!queue.length && <Empty />}
          {queue.map((row) => (
            <section key={row.id}>
              <bdi dir="ltr">{row.email ?? "Unavailable"}</bdi>
              <small>
                {row.status === "approved"
                  ? "Approved"
                  : row.status === "pending"
                    ? "Pending"
                    : "Revoked"}
              </small>
              <div className="line">
                {(["approved", "revoked"] as const).map((status) => (
                  <Button
                    key={status}
                    disabled={row.status === status}
                    onClick={() => {
                      if (!confirm("Confirm access change?")) return;
                      run(async () => {
                        const latest = await client.account();
                        if (
                          latest.user.id !== uid ||
                          !latest.access?.isAdmin ||
                          latest.access.status !== "approved"
                        )
                          fail("forbidden");
                        await client.decideApproval(uid, row.id, status);
                      });
                    }}
                  >
                    {status === "approved" ? "Approve" : "Revoke"}
                  </Button>
                ))}
              </div>
            </section>
          ))}
        </>
      ) : (
        <Missing />
      );
    default: {
      const links: Screen[] = [
        "profile",
        "preferences",
        "notifications",
        "memory",
        "nags",
        "privacy",
        "aiKeys",
        "integrations",
        "billing",
        "founder",
      ];
      if (account.access?.isAdmin && !mock) links.push("approvals");
      return (
        <>
          <section className="hero">
            <h2 dir="auto">{account.profile?.name}</h2>
            <bdi dir="ltr">{account.user.email}</bdi>
          </section>
          {hasSettingsParts && <WorkspaceSettings local={false} />}
          <div className="tiles settings-list">
            {!mock && process.env.NEXT_PUBLIC_TEMPO_PART_SKILLS !== "1" && (
              <Button
                aria-label="Skills"
                aria-expanded={showSkills}
                onClick={() => openSkills(!showSkills)}
              >
                Skills
              </Button>
            )}
            {links.map((s) => (
              <To key={s} screen={s}>
                {routes[s].en}
              </To>
            ))}
          </div>
          {!mock && showSkills && <Skills />}
          <Button onClick={exit}>
            {mock ? "Exit practice" : "Sign out"}
          </Button>
        </>
      );
    }
  }
}
