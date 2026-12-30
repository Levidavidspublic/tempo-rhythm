import { AnswerText as WebAnswer } from "@/components/coach-crisis/Help";
import "./web.css";
import { Textarea } from "@/components/ui/textarea";
import { useColorScheme } from "react-native";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { tempoWaveColors, tempoWaveColorsDark } from "../../packages/ui/src/theme/tokens";
import type { ActionProps, FieldProps, RowProps, WordsProps } from "./controls";

export function usePaper() {
  return useColorScheme() === "dark" ? tempoWaveColorsDark : tempoWaveColors;
}
export function Action({ label, press, disabled, primary }: ActionProps) {
  return <Button variant={primary ? "default" : "ghost"} size="touch" disabled={disabled} onClick={press}>
    {label}
  </Button>;
}
export function Field({ label, name, code, value, change, disabled, submit, error }: FieldProps) {
  return <Input aria-label={label} aria-describedby={error ? "problem" : undefined}
    required pattern={name ? ".*\\S.*" : undefined}
    type={code || name ? "text" : "email"} inputMode={name ? "text" : code ? "numeric" : "email"}
    autoComplete={name ? "name" : code ? "one-time-code" : "email"} disabled={disabled} value={value}
    onChange={(event) => change(event.target.value)}
    onKeyDown={(event) => { if (event.key === "Enter") submit(); }} />;
}
export function Row({ task, press, disabled }: RowProps) {
  return <label htmlFor={task.id} className="flex min-h-16 items-center gap-4 py-3">
    <Checkbox id={task.id} aria-label={task.title} checked={task.done} aria-disabled={disabled}
      onCheckedChange={() => { if (!disabled) press(); }} />
    <span dir="auto" className={task.done ? "wrap-anywhere line-through" : "wrap-anywhere"}>{task.title}</span>
  </label>;
}

export function Words({ label, value, change, compact }: WordsProps) {
  return <Textarea style={compact?{height:48,minHeight:48,width:"100%",boxSizing:"border-box"}:undefined} dir="auto" aria-label={label} value={value} onChange={event => change(event.target.value)} />;
}

export function AnswerText({text,compact}:{text:string;compact?:boolean}){
  return compact ? <>
    <style>{".fixed-answer a{display:inline!important;line-height:22px}"}</style>
    <span className="fixed-answer"><WebAnswer text={text}/></span>
  </> : <WebAnswer text={text}/>;
}
