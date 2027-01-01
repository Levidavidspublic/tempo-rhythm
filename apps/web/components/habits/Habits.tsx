import { useQuiet } from "@/lib/quiet-store";
import { bands, restDays, workDay } from "@/lib/quiet";
import { Button as DayButton } from "@/components/ui/button";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import { Item, ItemGroup } from "@/components/ui/item";
import { ChevronRight } from "lucide-react";
import { DayRing, dayWords } from "./DayRing";
import { request } from "@/lib/habits/client";
import { openPerson } from "@/lib/insforge/flow/operations";
import { recall, type Tap, tap, touch as remember } from "@/lib/habits/recent";
import { action, needsCheck, countLabel, goal, isSmall, opensAgain, type Habit, type Journal, parts, visible } from "@/lib/habits/model";
import { reason, uuid } from "@/lib/insforge/flow/contract";
import { shift, validDay } from "@/lib/insforge/flow/dates";
import { tabSessionStore } from "@/lib/task-draft-session";
import { Button, Empty, Field, Loading, Missing, Sheet, To, useFlow } from "../flow/ui";
import { HabitAction, type RecordAction } from "./HabitAction";
import { Mentioned } from "@/components/parts/links/Door";
import { HabitForm } from "./HabitForm";
import { Progress, Week } from "./History";
import "../flow/areas/habits.css";

/** Called at the tap. What it returns is called after the save: it remembers the habit under the server's day. */
type Touch = () => (id: string) => Promise<void>;

function HabitRow({ habit, day, record, select, selected }: {
  habit: Habit; day: string; record: RecordAction; select?: () => void; selected?: boolean;
}) {
  const entry = habit.history[day];
  const fraction = Math.min(1, (entry?.count ?? 0) / (habit.amount ?? 1));
  return (
    <Item role="listitem" className="habit-row" data-selected={selected} aria-current={selected}>
      <DayRing fraction={fraction} done={!!entry?.done} />
      <div className="habit-name">
        {select ? <Button className="text" aria-pressed={selected} onClick={select}><bdi>{habit.name}</bdi></Button>
          : <To className="text" screen="habit" id={habit.id}><bdi>{habit.name}</bdi></To>}
        <small aria-live="polite">{countLabel(habit, day)}{habit.after && <> · After <bdi>{habit.after}</bdi></>}</small>
      </div>
      <HabitAction habit={habit} day={day} record={record} />
    </Item>
  );
}

function Removed({ item, detail, touch }: {item: Journal["removed"][number]; detail?: boolean; touch: Touch}) {
  const { go, run } = useFlow();
  const [expired, expire] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => expire(true), item.remaining);
    return () => clearTimeout(timer);
  }, [item]);
  if (expired) return detail ? <Missing back="habits" /> : null;
  return (
    <div className="line">
      <output><bdi>{item.name}</bdi> removed.</output>
      <Button aria-label={"Undo removing " + item.name}
        onClick={() => {
          const saved = touch();
          run(() => request("restore", {id:item.id,version:item.version}).then(() => saved(item.id)), () => { if (detail) go("habits"); });
        }}>Undo</Button>
      {detail && <To screen="habits">Back to habits</To>}
    </div>
  );
}

function Detail({ habit, data, record, simple, touch, choose }: {
  habit: Habit; data: Journal; record: RecordAction; simple: boolean; touch: Touch; choose: (id: string) => void;
}) {
  const { go, run, remove, cal } = useFlow();
  const { settings } = useQuiet(useFlow());
  const rest = useMemo(() => cal ? restDays(settings, data.day, cal) : new Set<string>(), [settings, data.day, cal]);
  const [draft, setEdit] = useState<{date:string; amount:string; seen?:string}>();
  const latest = draft && habit.history[draft.date];
  const changed = draft && draft.seen !== latest?.seen;
  const edit = changed ? {...draft, amount:String(latest?.count ?? 0), seen:latest?.seen} : draft;
  const close = () => setEdit(undefined);
  const amount = Number(edit?.amount);
  const { id } = habit;
  useEffect(() => choose(id), [choose, id]);
  return (
    <div className="habit-layout">
      <div>
        <HabitForm habit={habit} blocks={data.blocks} simple={simple} touch={touch} close={() => go("habits")} />
        <Button className="remove" onClick={() => simple
          ? run(() => remove("habits",habit.id), () => go("habits"))
          : run(() => request("remove", {id:habit.id,version:habit.version}))}>
          Remove
        </Button>
        <Mentioned kind="habit" id={habit.id} />
      </div>
      <aside>
        <h2>Last six weeks</h2>
        <p className="quiet">Press a day to change it.</p>
        <div className="habit-calendar">
          {Array.from({ length: 7 }, (_, i) => shift(data.day, i - 41)).map(date =>
            <span className="habit-day" key={date}>{new Date(date).toLocaleDateString("en-GB", { weekday:"short", timeZone:"UTC" })}</span>)}

          {Array.from({ length: 42 }, (_, i) => shift(data.day, i - 41)).map(date => {
            if (rest.has(date) && !habit.history[date]?.count && !habit.history[date]?.done) return <span role="img" key={date} title={dayWords(date) + " · Rest"} aria-label={date + " Rest"}>–</span>;
            const entry = habit.history[date];
            const past = date !== data.day;
            const confirm = needsCheck(habit, date);
            const op = past ? "history" : entry?.count && !confirm ? "undo" : "add";
            return <DayButton type="button" variant="ghost" size="icon" className="w-full" key={date} aria-label={habit.name + " " + date} title={dayWords(date)}
              aria-pressed={!!entry?.done} onClick={() => {
                if (op === "history" && !simple && action(habit) !== "Did it") {
                  setEdit({date, amount:String(entry?.count ?? 0), seen:entry?.seen});
                } else if (past && entry?.done) {
                  record("undo",habit,{date,past:true});
                } else record(op, habit, confirm ? {date,confirm} : {date, minutes:1});
              }}>
              <span className="habit-dot" data-state={entry?.done ? "done" : "open"} aria-current={past ? undefined : "date"}>{Number(date.slice(8))}</span>
            </DayButton>;
          })}
        </div>
        {edit && <Sheet label={habit.name + " · " + dayWords(edit.date)} close={close}>
          {changed && <p role="alert">This day changed in another tab. The latest amount is shown.</p>}
          <Field type="number" label={"Amount in " + habit.unit} min={0} max={9999}
            value={edit.amount} onChange={e => setEdit({...edit, amount:e.target.value})} />
          {edit.amount && opensAgain(habit, edit.date, amount) &&
            <output>That is under the goal of {habit.amount ?? 1}. Once saved, this day opens again. Undo then gives its tick back.</output>}
          <Button className="primary" disabled={!edit.amount || !Number.isInteger(amount) || amount<0 || amount>9999}
            onClick={() => record("history",habit,{date:edit.date, seen:edit.seen, count:amount},close)}>
            Save amount
          </Button>
          {edit.seen && <Button aria-label={habit.name + " Undo " + edit.date}
            onClick={() => record("undo",habit,{date:edit.date, seen:edit.seen, past:true},close)}>Undo</Button>}
        </Sheet>}
      </aside>
    </div>
  );
}

const nothing = () => {};
function Overview({ data, record, simple, recent = null, touch = () => async () => {}, choose = nothing }: {
  data: Journal; record: RecordAction; simple: boolean; recent?: string | null; touch?: Touch; choose?: (id: string) => void;
}) {
  const { prefs, screen, id, cal } = useFlow();
  const { settings } = useQuiet(useFlow());
  const rest = useMemo(() => cal ? restDays(settings, data.day, cal) : new Set<string>(), [settings, data.day, cal]);
  const [adding, add] = useState(false);
  const [view, changeView] = useState("Today");
  const [picking, pick] = useState(false);
  const [selected, select] = useState("");
  const { items, day, mood, keep } = data;
  const list = visible(items, mood, keep, recent);
  const current = list.find(h => h.id === selected) ?? list[0];
  const habit = items.find(h => h.id === id);
  const strip = screen === "today";
  const small = isSmall(mood);
  const removed = data.removed.find(item => item.id === id);
  if (id && !strip && removed) return <Removed item={removed} detail touch={touch} />;
  if (id && !strip) return habit ? <Detail habit={habit} data={data} record={record} simple={simple} touch={touch} choose={choose} /> : <Missing back="habits" />;
  if (strip) return current ? <ItemGroup>{list.map(h =>
    <HabitRow key={h.id} habit={h} day={day} record={record} />)}</ItemGroup> : <p>Add a habit to see it here.</p>;
  const hidden = items.find(h => h.id === selected && !list.includes(h));
  const form = <HabitForm simple={simple} blocks={data.blocks} touch={touch} close={created => {
    select(created);
    changeView("Today");
    add(false);
  }} />;
  if (!current && simple) return form;
  return (
    <div className="habits">
      {hidden && <p>Outside today’s selection: <To screen="habit" id={hidden.id}><bdi>{hidden.name}</bdi></To></p>}
      {data.removed.map(item => <Removed key={item.id} item={item} touch={touch} />)}
      {!current ? <Empty action={{label:"New habit",onClick:()=>add(true)}}>Choose one small thing to do today.</Empty> : (
        <Tabs value={view} onValueChange={changeView}>
          <div className="habit-bar">
            <TabsList aria-label="Habit views">
              {["Today","Week","Progress"].map(view => <TabsTrigger key={view} value={view}>{view}</TabsTrigger>)}
            </TabsList>
            <Button className="primary" onClick={() => add(true)}>+ New</Button>
          </div>
          <TabsContent value="Today" className="habit-layout">
            <div>
              {Object.entries(parts).map(([key,title]) => {
                const group = list.filter(h => (h.part ?? "any") === key);
                return group.length > 0 && <div key={key} className="habit-group">
                  <h2>{title}</h2>
                  <ItemGroup>{group.map(h => <HabitRow key={h.id} habit={h} day={day} record={record}
                    selected={current.id === h.id} select={simple ? undefined : () => { select(h.id); choose(h.id); }} />)}</ItemGroup>
                </div>;
              })}
              {!simple && items.length > 1 && <div className="line">
                {!keep && !small && <span className="quiet">Too much today?</span>}
                {keep && list.length === 1 && <small>The others rest until tomorrow.</small>}
                {keep && !small && list.length === 1
                  ? <Button className="link" onClick={() => record("show",current,{seen:data.seen})}>Show all</Button>
                  : <Button className="link" onClick={() => pick(true)}>{small ? "Choose one" : "Keep only one"}</Button>}
              </div>}
            </div>
            <aside><Card className="habit-peek">
              <div className="line">
                <h2 className="grow"><bdi>{current.name}</bdi></h2>
                <To className="link" screen="habit" id={current.id}>Edit habit</To>
              </div>
              <small>{goal(current)} {goal(current)===1?"day":"days"} a week · {parts[current.part ?? "any"]}</small>
              <Progress rest={rest} habit={current} day={day} />
              <p>Nothing starts again from zero.</p>
            </Card></aside>
          </TabsContent>
          {["Week","Progress"].map(view => <TabsContent value={view} key={view}>
            <div className="habit-facts">
              {list.map(h => <div key={h.id}>
                <To className="text" screen="habit" id={h.id}><bdi>{h.name}</bdi></To>
                {view === "Week" ? <Week rest={rest} habit={h} day={day} start={prefs.weekStartsOn ?? 1} />
                  : <Progress rest={rest} habit={h} day={day} />}
              </div>)}
            </div>
            {view === "Progress" && <p>Nothing starts again from zero.</p>}
          </TabsContent>)}
        </Tabs>
      )}
      {adding && <Sheet label="New habit" close={() => add(false)}>{form}</Sheet>}
      {picking && <Sheet label="Keep only one" close={() => pick(false)}>
        <p>The others will rest until tomorrow.</p>
        <ItemGroup>{items.map(h => <Item role="listitem" key={h.id}><Button className="text grow" onClick={() => record("keep",h,{seen:data.seen},()=>pick(false))}>
          <bdi className="grow">{h.name}</bdi><ChevronRight aria-hidden="true" />
        </Button></Item>)}</ItemGroup>
      </Sheet>}
    </div>
  );
}

// Practice has no server. Keep its original check-ins, draft form and six-week editor.
function Practice({ day }: { day: string }) {
  const { rows, create, remove, run } = useFlow();
  const items = rows.habits.map(h => ({
    ...h, id:h._id, version:h.updatedAt, amount:null, unit:null, days:null, part:null, after:null,
    history:Object.fromEntries(rows.habit_check_ins.filter(c=>c.habitId===h._id)
      .map(c=>[c.localDate,{count:1,done:true}])),
  }));
  const record: RecordAction = (_,h,args) => {
    const localDate = String(args?.date ?? day);
    const check = rows.habit_check_ins.find(c=>c.habitId===h.id && c.localDate===localDate);
    run(()=>check ? remove("habit_check_ins",check._id) : create("habit_check_ins",{
      localDate,habitId:h.id,source:"habits",checkedAt:Date.now(),
    }));
  };
  return <Overview simple data={{day,items,removed:[],mood:null,keep:null,seen:null,blocks:[]}} record={record} />;
}

/**
 * The one door for the answer of the habits server. It is good when every field that Habits and Today read has the
 * kind and the values they work with. What may be empty may also be missing, as in an older answer. What nobody
 * reads is not looked at. An answer that is not good is refused whole, so the rows on the screen stay.
 */
export function goodJournal(answer: unknown): answer is Journal {
  type Fields = Record<string, unknown>;
  type Check = (value: unknown) => boolean;
  const fields = (value: unknown): value is Fields => typeof value === "object" && value !== null && !Array.isArray(value);
  const text: Check = (value) => typeof value === "string";
  const id: Check = (value) => text(value) && value !== "";
  const number: Check = (value) => Number.isFinite(value);
  const whole = (from: number, to = Infinity): Check => (value) => Number.isInteger(value) && Number(value) >= from && Number(value) <= to;
  const word = (...allowed: string[]): Check => (value) => allowed.some((one) => one === value);
  const may = (check: Check): Check => (value) => value == null || check(value);
  const date: Check = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && validDay(value);
  const row = (checks: Record<string, Check>): Check => (value) => fields(value) && Object.entries(checks).every(([key, check]) => check(value[key]));
  const list = (check: Check): Check => (value) => Array.isArray(value) && value.every(check);
  const entry = row({ count: whole(0), done: (value) => typeof value === "boolean", seen: may(text) });
  return row({
    day: date,
    items: list(row({
      id, version: number, name: text, cadence: word("daily", "weekly"),
      amount: may(whole(1)), unit: may(text), part: may(word(...Object.keys(parts))), days: may(whole(1, 7)), after: may(text),
      // Only days are read from it.
      history: (value) => fields(value) && Object.entries(value).every(([key, one]) => !date(key) || entry(one)),
    })),
    removed: list(row({ id, version: number, name: text, remaining: number })),
    blocks: list(row({ id, title: text })),
    mood: may(whole(1, 5)), keep: may(text), seen: may(text),
  })(answer);
}

function JournalScreen({ day }: { day: string }) {
  const { rows, screen, uid } = useFlow();
  // Taps wait for each other here, so each keeps the person this screen was opened for.
  const [person] = useState(openPerson);
  const [data, set] = useState<Journal>();
  const latest = useRef<Journal>(undefined);
  const tapNow = useCallback(() => tap(uid, latest.current?.seen ?? null), [uid]);
  const choose = useCallback((id: string) => {
    if (latest.current) remember(tabSessionStore(), latest.current, id, tapNow());
  }, [tapNow]);
  const [error, report] = useState("");
  const sequence = useRef(0);
  const refresh = useCallback(async (touched?: string, at?: Tap) => {
    const n = ++sequence.current;
    try {
      let next = await request<unknown>("list", {}, person);
      if (!goodJournal(next)) throw new Error("Broken answer");
      // A create or restore can be acknowledged before the list includes it.
      // Retry the read only. Never repeat the write or override a later removal.
      if (touched && !latest.current?.items.some(h => h.id === touched)
        && !next.items.some(h => h.id === touched) && !next.removed.some(h => h.id === touched)) {
        next = await request<unknown>("list", {}, person);
        if (!goodJournal(next)) throw new Error("Broken answer");
      }
      if (touched && at) remember(tabSessionStore(), next, touched, at);
      if (sequence.current !== n) return;
      latest.current = next;
      set(next);
    } catch {
      // The save itself was answered, so its habit counts under the last day known.
      if (touched && at && latest.current) remember(tabSessionStore(), latest.current, touched, at);
      if (sequence.current === n) report("Could not load habits. Try again.");
    }
  }, [person]);
  const touch: Touch = () => {
    const at = tapNow();
    return id => refresh(id, at);
  };
  useEffect(() => {
    // A Today snapshot without habits already has everything the strip needs.
    // A new Workspace snapshot follows an add, edit or mood change.
    if (screen === "today" && rows.habits.length === 0) return;
    void refresh();
    const focus = () => void refresh();
    window.addEventListener("focus",focus);
    return () => { sequence.current++; window.removeEventListener("focus",focus); };
  },[screen, rows, refresh]);

  // The workspace save lock drops a second gesture while busy. Give every tap
  // its own receipt and serialize this screen's writes without disabling Add.
  const queue = useRef(Promise.resolve());
  const pending = useRef(new Map<string, {seen?:string}>());
  const record: RecordAction = (op,h,args,after) => {
    if (!data) return;
    if (op === "start") return choose(h.id);
    // A choice for the day is no touch: it wins by itself.
    const touched = op === "keep" || op === "show" ? undefined : h.id;
    const at = tapNow();
    const date = String(args?.date ?? data.day);
    const payload = {id:h.id,version:h.version,request:uuid(),date,seen:h.history[date]?.seen,...args};
    const key = h.id + ":" + date;
    const previous = pending.current.get(key);
    const receipt: {seen?:string} = {};
    if (op === "add" || op === "undo") pending.current.set(key,receipt);
    queue.current = queue.current.then(async () => {
      try {
        // Follow our own queued write only. A different tab's receipt still conflicts.
        if (op === "undo" && previous?.seen) payload.seen = previous.seen;
        type Reply = {seen?:string; newDay?:string};
        let result = await request<Reply>(op,{...payload, today:date===data.day}, person);
        if (result.newDay) {
          // An Undo ends here. Another tap still has to be saved under the new day.
          await refresh(op === "undo" ? touched : undefined, at);
          if (op === "undo") {
            report("A new day has started. The previous day is unchanged.");
            return;
          }
          result = await request<Reply>(op,{...payload,date:result.newDay}, person);
        }
        receipt.seen = result.seen;
        report("");
        await refresh(touched, at);
        after?.();
      } catch (e) {
        report(reason(e)==="stale" ? "This changed in another tab. Check the latest entry and try again." :
          "Could not confirm the change. Check the latest entry.");
        await refresh();
      } finally {
        if (pending.current.get(key) === receipt) pending.current.delete(key);
      }
    });
  };
  if (screen === "today" && !rows.habits.length) return <p>Add a habit to see it here.</p>;
  return <>
    {error && <div role="alert" data-slot="habit-error"><Empty action={{label:"Reload", onClick:() => { report(""); void refresh(); }}}>{error}</Empty></div>}
    {data ? <Overview data={data} record={record} simple={false} touch={touch} choose={choose}
      recent={recall(tabSessionStore(), uid, data)} /> :
      error ? !rows.habits.length && screen==="habits" && <Practice day={day} /> :
        <Loading retry={() => void refresh()}>Loading habits…</Loading>}
  </>;
}

export function Habits() {
  const flow = useFlow();
  const { mock, uid, cal } = flow;
  const { settings } = useQuiet(flow);
  const day = cal && settings.edge !== "00:00" ? workDay(cal, Date.now(), settings.edge) : flow.day;
  const now = Date.now();
  const paused = bands(settings.rules, now, now + 1, "Habits").length > 0;
  return <>
    {paused && <p className="text-[17px]">Habits rest during quiet time. Your progress stays as it is.</p>}
    <div hidden={paused}>{mock ? <Practice day={day} /> : <JournalScreen key={uid + day} day={day} />}</div>
  </>;
}
export { Habits as HabitStrip };
