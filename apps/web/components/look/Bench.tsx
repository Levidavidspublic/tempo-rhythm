"use client";

// Every part of the new look in every state, on one page. For tests, pictures and builders: no route opens it and
// nothing in the app imports it. Start it with `bun components/look/serve.ts` in apps/web. All people here are invented.
import { dictation } from "@/lib/ear/on";
import { Mic, Moon, Pencil, Trash2, Volume2 } from "lucide-react";
import { type ReactNode, useState } from "react";
import {
  AreaField, Bubble, CardPaper, Choice, DateField, Glass, Hero, Knob, Lit, Menu, MessageBox, Notice, Paper, Quiet, Round, Row, Rows,
  Segment, Switch, TextField, TimeField,
} from ".";

const none = () => undefined;
const views = [["day", "Day"], ["three", "3 days"], ["week", "Week"], ["month", "Month"]] as const;
const words = {
  en: {
    title: "Write to the landlord about the kitchen tap", note: "Your one thing · about 20 minutes", start: "Start", say: "Two sentences are enough.",
    later: "Not now", row: "Book the dentist", typed: "Oat milk and lamp bulbs", ask: "Write to Tempo", bubble: "You have a free half hour at 15:00. Shall I keep it for the letter?",
    yes: "Yes, keep it", no: "No, leave it", notice: "Dentist moved to tomorrow.",
  },
  he: {
    title: "לכתוב לבעל הבית על הברז במטבח", note: "הדבר האחד שלך · בערך 20 דקות", start: "להתחיל", say: "שני משפטים מספיקים.",
    later: "לא עכשיו", row: "לקבוע תור לרופא שיניים", typed: "חלב שיבולת שועל ונורות", ask: "לכתוב לטמפו", bubble: "יש לך חצי שעה פנויה ב-15:00. לשמור אותה למכתב?",
    yes: "כן, לשמור", no: "לא, להשאיר", notice: "התור עבר למחר.",
  },
};
function Part({ name, children }: { name: string; children: ReactNode }) {
  return <section className="bench-part" data-part={name}><h2 dir="ltr">{name}</h2>{children}</section>;
}

export function Bench({ locale = "en" }: { locale?: "en" | "he" }) {
  const t = words[locale];
  const lang = locale === "he" ? "he-IL" : "en-GB";
  const [done, tick] = useState(false);
  const [text, type] = useState("");
  const [day, setDay] = useState("2027-01-14");
  const [time, setTime] = useState("09:30");
  const [on, turn] = useState(true);
  const [much, slide] = useState(60);
  const [view, show] = useState<(typeof views)[number][0]>("day");
  const [message, write] = useState("");
  const [said, say] = useState("");
  const more = [
    { label: "Change", icon: <Pencil aria-hidden="true" />, onSelect: () => say("change") },
    { label: "Not possible now", onSelect: none, off: true },
    { label: "Remove", icon: <Trash2 aria-hidden="true" />, onSelect: () => say("remove"), danger: true },
  ];
  return (
    <div className="bench" lang={locale} dir={locale === "he" ? "rtl" : "ltr"}>
      <output className="sr-only" data-said>{said}</output>
      <div className="bench-print">
        <Glass as="div" className="bench-bar" data-part="glass">
          <Segment glass label="View on the print" options={views} value={view} onChange={show} />
          <Quiet aria-label="Sound"><Volume2 aria-hidden="true" size={20} /></Quiet>
          <Quiet aria-label="Night"><Moon aria-hidden="true" size={20} /></Quiet>
        </Glass>
        <MessageBox glass label={t.ask + " "} value={message} onChange={write} onSend={() => say("sent glass")} />
      </div>
      <Paper reach className="bench-paper" data-part="paper">
        <Hero note={t.note} title={t.title} face="Liora" say={t.say} data-part="hero">
          <Lit data-state="rest" onClick={() => say("start")}>{t.start}</Lit>
          <Quiet>{t.later}</Quiet>
        </Hero>
        <Part name="Lit">
          <div className="bench-line">
            <Lit>{t.start}</Lit><Lit size="small">{t.start}</Lit><Lit data-state="busy" busy onClick={() => say("busy pressed")}>{t.start}</Lit>
            <Lit data-state="off" disabled>{t.start}</Lit>
          </div>
        </Part>
        <Part name="Quiet">
          <div className="bench-line">
            <Quiet>{t.later}</Quiet><Quiet aria-label="Change"><Pencil aria-hidden="true" size={20} /></Quiet><Quiet danger>Remove</Quiet>
            <Quiet busy>{t.later}</Quiet><Quiet disabled>{t.later}</Quiet>
            <Menu label="More choices" items={more} />
          </div>
        </Part>
        <Part name="Choice">
          <div className="look-choices">
            <Choice>{t.later}</Choice><Choice lead>{t.yes}</Choice><Choice pressed={on} onClick={() => turn(!on)}>15 min</Choice><Choice busy>{t.later}</Choice><Choice disabled>{t.later}</Choice>
          </div>
        </Part>
        <Part name="Row">
          <Rows>
            <Row title={t.row} done={done} onDone={tick} onOpen={() => say("open")} note="10:30" more={more} />
            <Row title={t.title} onDone={none} note="20 min" more={more} />
            <Row title={t.typed} done onDone={none} />
            <Row title={t.row + " "} name="Saving" busy onDone={none} />
            <Row title={t.row + "  "} name="Off" off onDone={none} onOpen={none} more={more} />
          </Rows>
        </Part>
        <Part name="Field">
          <div className="bench-grid">
            <TextField label="Name" hint="Only you see this." value={text} onChange={(event) => type(event.target.value)} placeholder={t.typed} />
            <TextField label="Place" error="Write a place, or leave the day open." defaultValue={t.typed} />
            <DateField label="Day" value={day} onChange={setDay} locale={lang} />
            <TimeField label="Time" value={time} onChange={setTime} locale={lang} />
            <TextField label="Not now" disabled value={t.typed} readOnly />
            <DateField label="Day, off" value="" onChange={none} disabled />
            <AreaField label="Note" defaultValue={t.bubble} />
          </div>
        </Part>
        <Part name="Switch">
          <Switch label="Remind me" note="Ten minutes before." checked={on} onChange={turn} />
          <Switch label="Saving" busy checked={false} onChange={none} />
          <Switch label="Off for now" disabled checked onChange={none} />
        </Part>
        <Part name="Knob">
          <Knob label="Energy" value={much} onChange={slide} step={10} say={(value) => value + " %"} />
          <Knob label="Energy, off" value={30} onChange={none} disabled />
        </Part>
        <Part name="Segment">
          <Segment label="View" options={views} value={view} onChange={show} />
          <Segment label="View, off" options={views} value="week" onChange={none} disabled />
        </Part>
        <Part name="Message">
          <MessageBox label={t.ask} value={message} onChange={write} onSend={() => say("sent")}
            tools={!dictation && <Quiet aria-label="Speak"><Mic aria-hidden="true" size={20} /></Quiet>}>
            <Choice>{t.yes}</Choice>
          </MessageBox>
          <MessageBox label="Waiting" value={t.typed} onChange={none} onSend={none} onStop={() => say("stop")} busy />
          <div className="bench-line"><Round aria-label="Round"><Mic aria-hidden="true" size={20} /></Round><Round aria-label="Round, off" disabled><Mic aria-hidden="true" size={20} /></Round></div>
        </Part>
        <Part name="Bubble">
          <Bubble name="Liora" answers={<><Choice lead>{t.yes}</Choice><Choice>{t.no}</Choice></>}>{t.bubble}</Bubble>
          <Bubble name="You" mine>{t.typed}</Bubble>
        </Part>
        <Part name="Notice">
          <Notice undo={() => say("undo")} close={() => say("close")}>{t.notice}</Notice>
          <Notice undo={none} busy>{t.notice}</Notice>
        </Part>
        <Part name="Card">
          <div className="bench-grid"><CardPaper><h3 className="look-title">{t.row}</h3><p>{t.say}</p></CardPaper><CardPaper>{t.typed}</CardPaper></div>
        </Part>
      </Paper>
    </div>
  );
}
