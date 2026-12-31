import { AnswerText as WebAnswer } from "@/components/coach-crisis/Help";
import "./web.css";
import { Textarea } from "@/components/ui/textarea";
import { useColorScheme } from "react-native";
import { Button } from "@/components/ui/button";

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
export function Row({ task, press, open, disabled, cached }: RowProps) {
  const c = usePaper();
  return <div style={{display:"flex",alignItems:"center"}}>
    <label style={{display:"grid",placeItems:"center",minWidth:48,minHeight:48}}>
      <input type="checkbox" aria-label={task.title} checked={task.done} disabled={disabled}
        style={{width:24,height:24,accentColor:c.done}} onChange={press} />
    </label>
    <button type="button" dir="auto" aria-label={"Open "+task.title} disabled={disabled} onClick={open}
      onPointerDown={cached ? event => event.preventDefault() : undefined}
      style={{flex:1,minWidth:0,minHeight:48,fontSize:19,textAlign:"start",overflowWrap:"anywhere",color:c.ink,
        textDecoration:task.done?"line-through":"none"}}>{task.title}</button>
  </div>;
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
