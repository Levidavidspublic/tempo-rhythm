import { useState } from "react";
import { UniversalChat } from "@/components/chat/UniversalChat";
import { fail, uuid } from "@/lib/insforge/flow/contract";
import { normalize } from "./Memory";
import { Nowledge } from "./Nowledge";
import { SkillCoach } from "./Skills";
import { Area, Button, Empty, Field, To, useFlow } from "./ui";
import { Mascot } from "./Zen";

export function crisis(input: string) {
  return /suicid|kill (myself|me)|end (my life|it all)|self[ -]?harm|hurt(ing)? myself|want to die|don['’]?t want to live|להתאבד|אובדנ|התאבדות|למות|לפגוע בעצמי|לשים קץ לחיי|להרוג את עצמי|לא רוצה לחיות/i.test(
    normalize(input)
  );
}
export function Coach() {
  const {mock}=useFlow();
  const { rows, run, create, update, day, cal, client, uid } = useFlow();
  const settings = rows.coach_settings[0];
  const [dial, set] = useState(settings?.dial ?? 5);
  const [text, write] = useState("");
  const [proposal, review] = useState("");
  const [panic, ground] = useState(false);
  const [voice, panel] = useState(false);
  const [ids, renew] = useState<string[]>([]);
  if (crisis(text))
    return (
      <section role="alert">
        <h2>Help is available</h2>
        <p>
          If you are in danger or thinking of hurting yourself, contact your local emergency number now. Reach out to someone you trust. In Israel, call 101 for an emergency or 1201 for emotional support.
        </p>
        <Button
          onClick={() => {
            write("");
            review("");
          }}
        >
          Clear text
        </Button>
      </section>
    );
  if (panic)
    return (
      <section className="hero">
        <Mascot pose="resting" />
        <h2>Feel the ground beneath your feet.</h2>
        <p>
          For ten seconds, name one thing you can see.
        </p>
        <Button onClick={() => ground(false)}>Return</Button>
      </section>
    );
  return (
    <div className="coach-layout">
      <div className="stack">
        <div className="coach-turn">
          <Mascot />
          <p>
            Live replies need provider setup. You can review a local action here.
          </p>
        </div>
        <div className="line">
          <Button onClick={() => ground(true)}>I feel overwhelmed</Button>
          <Button onClick={() => panel(!voice)}>Voice</Button>
          <To screen="history" />
        </div>
        {voice && (
          <section className="voice">
            <p>
              Voice is unavailable until a provider is approved. No microphone is in use.
            </p>
            <Button className="link" onClick={() => panel(false)}>
              Use text
            </Button>
            <To screen="tracking" />
          </section>
        )}
        <div className="composer stack">
          {" "}
          <Area
            label="Draft an action"
            value={text}
            onChange={(e) => {
              write(e.target.value);
              review("");
            }}
          />
          {!mock && !proposal && <SkillCoach text={text} apply={write} />}
          {!proposal ? (
            <div className="line">
              {Object.entries({
                tasks: "Plan tasks",
                notes: "Note",
                templates: "Template",
              }).map(([key, label]) => (
                <Button
                  className={key === "tasks" ? "primary" : undefined}
                  key={key}
                  disabled={!text.trim()}
                  onClick={() => {
                    renew(text.split("\n").map(() => uuid()));
                    review(key);
                  }}
                >
                  {label}
                </Button>
              ))}
            </div>
          ) : (
            <section>
              <h2>
                Review ·{" "}
                {proposal === "tasks"
                  ? "Tasks"
                  : proposal === "notes"
                    ? "Note"
                    : "Template"}
              </h2>
              <p dir="auto">{text}</p>
              <Button
                className="primary"
                onClick={() =>
                  run(
                    async () => {
                      if (crisis(text)) return fail("validation");
                      const lines = text
                        .trim()
                        .split("\n")
                        .map((s) => s.trim())
                        .filter(Boolean);
                      if (proposal === "tasks")
                        return client.addPlan(
                          uid,
                          lines.map((title, i) => ({ id: ids[i], title, dueAt: cal.at(day) }))
                        );
                      if (proposal === "notes")
                        return create(
                          "notes",
                          { title: lines[0], body: text, pageType: "plain" },
                          ids[0]
                        );
                      return create(
                        "templates",
                        { name: lines[0], body: text, periodType: "none" },
                        ids[0]
                      );
                    },
                    () => {
                      review("");
                      write("");
                    }
                  )
                }
              >
                Accept and save
              </Button>
              <Button onClick={() => review("")}>Cancel</Button>
            </section>
          )}
        </div>
      </div>{" "}
      <section className="coach-panel">
        {!mock && <Nowledge />}
        <h2>Coach intensity</h2>
        <Mascot pose={dial < 4 ? "leaning" : "steady"} />
        <Field
          label={`${"Coach intensity"} · ${dial}`}
          type="range"
          min={0}
          max={10}
          value={dial}
          onChange={(e) => set(Number(e.target.value))}
        />
        <div className="line">
          <Button onClick={() => set(Math.max(0, dial - 2))}>
            Bad day · {dial} → {Math.max(0, dial - 2)}
          </Button>
          <Button
            onClick={() =>
              run(() =>
                settings
                  ? update("coach_settings", settings._id, { dial })
                  : create("coach_settings", { dial })
              )
            }
          >
            Save dial
          </Button>
        </div>
      </section>
    </div>
  );
}

/** The coach chat. It talks to /api/chat, so it has nothing to show in practice. */
export function Chat() {
  const { mock } = useFlow();
  return mock ? <Empty>Chat is off in practice.</Empty> : <UniversalChat />;
}
