import { fail, ulid } from "@/lib/insforge/flow/contract";
import { shift } from "@/lib/insforge/flow/dates";
import { Button, Empty, Field, Form, useFlow, value } from "./ui";

export function Reminders() {
  const { rows, answers, answer, cal, day, go } = useFlow();
  return (
    <>
      {rows.nags.map((n) => {
        const phrase = n.phrases?.find((p) => p.status === "accepted");
        if (!n.enabled || !phrase || (answers[n._id]?.until ?? 0) > Date.now()) return null;
        return (
          <section key={n._id}>
            <p dir="auto">{phrase.text}</p>
            <div className="line">
              <Button
                onClick={() => {
                  answer(n._id, { answer: "now", until: cal.at(shift(day, 1)) });
                  go("tracking");
                }}
              >
                Do now
              </Button>
              <Button
                onClick={() => answer(n._id, { answer: "snooze", until: Date.now() + 600000 })}
              >
                In 10 minutes
              </Button>
              <Button
                onClick={() => answer(n._id, { answer: "notToday", until: cal.at(shift(day, 1)) })}
              >
                Not today
              </Button>
            </div>
          </section>
        );
      })}
    </>
  );
}
export function Nags() {
  const { rows, run, create, remove, update } = useFlow();
  return (
    <>
      <Form
        clear
        label="Review phrase"
        submit={(d) => {
          const text = value(d, "phrase");
          if (!text || /\p{Extended_Pictographic}/u.test(text)) return fail("validation");
          return create("nags", {
            label: value(d, "label"),
            enabled: false,
            phrases: [{ id: `phr_${ulid()}`, text, source: "user", status: "proposed" }],
          });
        }}
      >
        <Field required name="label" maxLength={60} label="Label" />
        <Field
          required
          name="phrase"
          label="Your words, without emoji"
        />
      </Form>
      <Reminders />
      {!rows.nags.length && <Empty />}
      {rows.nags.map((n) => (
        <section key={n._id}>
          <h2 dir="auto">{n.label}</h2>
          {n.phrases?.map((p) => (
            <div key={p.id}>
              <p dir="auto">{p.text}</p>
              {p.status === "proposed" && (
                <Button
                  onClick={() =>
                    run(() =>
                      update("nags", n._id, {
                        phrases: n.phrases?.map((x) =>
                          x.id === p.id ? { ...x, status: "accepted" } : x
                        ),
                      })
                    )
                  }
                >
                  Accept wording
                </Button>
              )}
            </div>
          ))}
          <div className="line">
            <Button
              disabled={!n.phrases?.some((p) => p.status === "accepted")}
              onClick={() => run(() => update("nags", n._id, { enabled: !n.enabled }))}
            >
              {n.enabled ? "Pause" : "Enable"}
            </Button>
            <Button onClick={() => run(() => remove("nags", n._id))}>Remove</Button>
          </div>
        </section>
      ))}
    </>
  );
}
export function Notifications() {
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
