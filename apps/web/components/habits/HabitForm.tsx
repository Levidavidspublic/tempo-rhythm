import { useState } from "react";
import { anchor, type Block, type Habit, parts } from "@/lib/habits/model";
import { request } from "@/lib/habits/client";
import { fail, uuid } from "@/lib/insforge/flow/contract";
import { usePlannerText } from "../flow/Pages";
import { Field, Form, Select, useFlow } from "../flow/ui";

const units = { times: "Times", glasses: "Glasses", minutes: "Minutes", custom: "My own word" };

export function HabitForm({ habit, blocks, close, simple, touch }: {
  habit?: Habit;
  blocks: Block[];
  close: (id: string) => void;
  simple?: boolean;
  touch?: () => (id: string) => Promise<void>;
}) {
  const { create, update } = useFlow();
  const [id] = useState(() => habit?.id ?? uuid());
  const unit = habit?.unit ?? "times";
  const custom = !Object.hasOwn(units, unit) || unit === "custom";
  const draft = usePlannerText("habit:" + (habit?.id || "new"), habit?.name, "", {
    cadence: habit?.cadence ?? "daily",
    amount: String(habit?.amount ?? 1),
    unit: custom ? "custom" : unit,
    custom: custom ? unit : "",
    days: String(habit?.days ?? ""),
    part: habit?.part ?? "any",
    after: habit?.after ?? "",
    block: "words",
  });
  const f = draft.fields;
  if (draft.review) return draft.review;
  return (
    <Form className="habit-form" label={habit ? "Save" : "Add habit"} after={() => {
      draft.clear();
      close(id);
    }} submit={async () => {
      const name = draft.title.value.trim();
      const cadence = f.cadence === "weekly" ? "weekly" : "daily";
      if (!name) fail("validation");
      if (simple) return habit ? update("habits", id, { name, cadence }) : create("habits", { name, cadence }, id);
      const blockId = f.block === "words" ? "" : f.block;
      const after = anchor(blockId, f.after, blocks);
      if (blockId && !after) fail("stale");
      const saved = touch?.();
      await request(habit ? "edit" : "create", {
        id, version: habit?.version, name, cadence,
        amount: Number(f.amount), unit: f.unit === "custom" ? f.custom.trim() : f.unit,
        days: f.days ? Number(f.days) : null, part: f.part, after, blockId: blockId || null,
      });
      await saved?.(id);
    }}>
      {draft.notice}
      <Field name="name" required maxLength={120} label="Habit" {...draft.title} />
      {simple ? (
        <Select name="cadence" label="How often" {...draft.field("cadence")} items={{daily:"Daily",weekly:"Weekly"}} />
      ) : (
        <>
          <Select label="Time of day" name="part" items={parts} {...draft.field("part")} />
          <Field label="Amount" name="amount" type="number" min={1} max={9999} required {...draft.field("amount")} />
          <Select label="Unit" name="unit" items={units} {...draft.field("unit")} />
          {f.unit === "custom" && <Field label="My word" required maxLength={32} {...draft.field("custom")} />}
          <Field label="Days a week" name="days" type="number" min={1} max={7}
            placeholder={f.cadence === "weekly" ? "1" : "7"} {...draft.field("days")} />
          {(blocks.length > 0 || f.block !== "words") && (
            <Select name="block" label="After a block" items={{
              words: "Use my words", ...Object.fromEntries(blocks.map(b => [b.id, b.title])),
            }} {...draft.field("block")} />
          )}
          {f.block === "words" && <Field label="After" placeholder="Breakfast" maxLength={240} {...draft.field("after")} />}
        </>
      )}
    </Form>
  );
}
