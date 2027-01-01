import type { ChangeEvent, ComponentProps } from "react";
import { useState } from "react";
import { Field, useFlow } from "../flow/ui";
import { DateField, TimeField } from ".";
import { useNewLook } from "./mark";

type Props = ComponentProps<typeof Field> & { type: "date" | "time"; /** Words for "no day". */ clear?: string };
/** A day or a time in a form: our own picker in the new look, the field as before in the old one. Takes the same things as Field. */
export function PickField({ clear, ...props }: Props) {
  const fresh = useNewLook();
  const { prefs } = useFlow();
  const [own, set] = useState(String(props.defaultValue ?? ""));
  if (!fresh) return <Field {...props} />;
  const { type, label, name, disabled, min, max, onChange } = props;
  const shared = {
    label, name, disabled,
    value: String(props.value ?? own),
    locale: prefs.locale === "he" ? "he-IL" : "en-GB",
    onChange(value: string) {
      set(value);
      // A part that is not an input has no event of its own. Screens read only the value and the name.
      onChange?.({ target: { value, name }, currentTarget: { value, name } } as unknown as ChangeEvent<HTMLInputElement>);
    },
  };
  return type === "time" ? <TimeField {...shared} />
    : <DateField {...shared} clear={clear} min={min === undefined ? undefined : String(min)} max={max === undefined ? undefined : String(max)} />;
}
