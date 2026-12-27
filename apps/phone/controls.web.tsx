import "./web.css";
import { useColorScheme } from "react-native";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { tempoV3Colors, tempoV3ColorsDark } from "../../packages/ui/src/theme/tokens";
import type { ActionProps, FieldProps, RowProps } from "./controls";

export function usePaper() {
  return useColorScheme() === "dark" ? tempoV3ColorsDark : tempoV3Colors;
}
export function Action({ label, press, disabled, primary }: ActionProps) {
  return <Button variant={primary ? "default" : "ghost"} size="touch" disabled={disabled} onClick={press}>
    {label}
  </Button>;
}
export function Field({ label, code, value, change, disabled, submit, error }: FieldProps) {
  return <Input aria-label={label} aria-describedby={error ? "problem" : undefined}
    type={code ? "text" : "email"} inputMode={code ? "numeric" : "email"}
    autoComplete={code ? "one-time-code" : "email"} disabled={disabled} value={value}
    onChange={(event) => change(event.target.value)}
    onKeyDown={(event) => { if (event.key === "Enter") submit(); }} />;
}
export function Row({ task, press, disabled }: RowProps) {
  return <label className="flex min-h-16 items-center gap-4 py-3">
    <Checkbox aria-label={task.title} checked={task.done} disabled={disabled} onCheckedChange={press} />
    <span dir="auto" className={task.done ? "wrap-anywhere line-through" : "wrap-anywhere"}>{task.title}</span>
  </label>;
}
