import { Skills } from "./Skills";
import { Executor } from "./Executor";
import { TokensCard } from "./Connections";
import { useState } from "react";
import { type Fields, fail } from "@/lib/insforge/flow/contract";
import { routes, type Screen } from "./routes";
import { Area, Button, Empty, Field, Form, Missing, Select, To, useFlow, value } from "./ui";

function Preferences() {
  const { prefs, preferences, device, toggle, cal } = useFlow();
  return (
    <>
      <h2>Display</h2>
      <Form
        className="set-card"
        submit={async (d) => {
          const timeZone = value(d, "zone");
          try {
            new Intl.DateTimeFormat("en", { timeZone });
          } catch {
            return fail("validation");
          }
          return preferences({
            weekStartsOn: Number(value(d, "week")) as 0 | 1 | 6,
            timeZone,
            theme: value(d, "theme") as Fields["user_preferences"]["theme"],
          });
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
          defaultValue={cal.timeZone}
        />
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
    </>
  );
}
function Founder() {
  const { mock } = useFlow();
  const [subject, set] = useState("");
  const [body, write] = useState("");
  return (
    <>
      <Field label="Subject" value={subject} onChange={(e) => set(e.target.value)} />
      <Area label="Message" value={body} onChange={(e) => write(e.target.value)} />
      {mock ? (
        <p>Mail is off in practice.</p>
      ) : (
        <a
          href={
            "mailto:amit@tempoflow.app?subject=" +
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
function Notifications() {
  const { rows, run, uid, client, prefs, preferences } = useFlow();
  return (
    <>
      <Button
        disabled={!rows.notifications.some((n) => !n.readAt)}
        onClick={() => run(() => client.markAllNotificationsRead(uid))}
      >
        Mark all as read
      </Button>
      {!rows.notifications.length && <Empty />}
      {rows.notifications.map((n) => (
        <section key={n._id}>
          <h3 dir="auto">{n.title}</h3>
          <p dir="auto">{n.body}</p>
          {n.readAt ? (
            <small>Read</small>
          ) : (
            <Button onClick={() => run(() => client.markNotificationRead(uid, n._id))}>
              Unread · Mark read
            </Button>
          )}
        </section>
      ))}
      <section>
        <h2>Alert preferences</h2>
        <p>Delivery is off in the prototype.</p>
        <Form
          className="set-card"
          submit={(d) =>
            preferences({ emailReminders: d.has("email"), inAppNotifications: d.has("app") })
          }
        >
          <label>
            <input type="checkbox" name="email" defaultChecked={prefs.emailReminders} />
            Email reminders
          </label>
          <label>
            <input type="checkbox" name="app" defaultChecked={prefs.inAppNotifications} />
            In-app notifications
          </label>
        </Form>
      </section>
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
          <Executor />
          <Skills />
          <TokensCard />
        </>
      );
    case "privacy":
      return (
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
              <a href="/privacy">Privacy policy</a>
              <a href="/terms">Terms</a>
            </>
          )}
        </section>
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
          <div className="tiles settings-list">
            {!mock && (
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
