import { Linking, Platform, View, Pressable, Text, TextInput, useColorScheme } from "react-native";
import { phoneLine } from "../web/lib/ai/crisis";
import { tempoWaveColors, tempoWaveColorsDark } from "../../packages/ui/src/theme/tokens";
import type { Task } from "./session";

export function usePaper() {
  return useColorScheme() === "dark" ? tempoWaveColorsDark : tempoWaveColors;
}
export type ActionProps = { label: string; press: () => void; disabled: boolean; primary?: boolean };
export type FieldProps = {
  label: string; name?: boolean; code: boolean; value: string; change: (value: string) => void;
  disabled: boolean; submit: () => void; error: string;
};
export type RowProps = { cached?: boolean; open: () => void; task: Task; press: () => void; disabled: boolean };

export function Action({ label, press, disabled, primary }: ActionProps) {
  const c = usePaper();
  return <Pressable onPress={press} accessibilityLabel={label} accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled}
    style={({ pressed }) => ({
      minWidth:44, maxWidth:"100%", minHeight: 48, justifyContent: "center", alignItems: "center", paddingHorizontal: 12,
      borderRadius: 10, backgroundColor: primary ? c.accent : pressed ? c.hover : c.paper,
    })}>
    <Text style={{ color: primary ? c.onAccent : c.accent, fontSize: 17, fontWeight: "600" }}>{label}</Text>
  </Pressable>;
}

export function Field({ label, name, code, value, change, disabled, submit, error }: FieldProps) {
  const c = usePaper();
  return <TextInput accessibilityLabel={label} accessibilityHint={error} value={value}
    autoCapitalize={name ? "words" : "none"} autoCorrect={false} keyboardType={name ? "default" : code ? "number-pad" : "email-address"}
    autoComplete={name ? "name" : code ? "one-time-code" : "email"} editable={!disabled}
    onChangeText={change} onSubmitEditing={submit}
    style={{ fontSize: 18, color: c.ink, minHeight: 52, borderWidth: 1, borderColor: c.lineControl,
      borderRadius: 10, paddingHorizontal: 14 }} />;
}

export function Row({ task, press, open, disabled, cached }: RowProps) {
  const c = usePaper();
  return <View style={{flexDirection:"row",alignItems:"center"}}>
    <Pressable accessibilityRole="checkbox" accessibilityLabel={task.title}
      accessibilityState={{checked:task.done,disabled}} aria-checked={task.done} disabled={disabled} onPress={press}
      style={{width:48,minHeight:48,alignItems:"center",justifyContent:"center"}}>
      <Text style={{fontSize:24,color:c.done}}>{task.done?"☑":"☐"}</Text>
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={"Open "+task.title}
      onPointerDown={cached && Platform.OS === "web" ? event => event.preventDefault() : undefined}
      disabled={disabled} onPress={open} style={{flex:1,minHeight:48,justifyContent:"center"}}>
      <Text style={{fontSize:19,color:c.ink,textDecorationLine:task.done?"line-through":"none"}}>{task.title}</Text>
    </Pressable>
  </View>;
}

export type WordsProps = { compact?: boolean; label: string; value: string; change: (value: string) => void };

export function Words({ label, value, change, compact }: WordsProps) {
  const c = usePaper();
  return <TextInput multiline accessibilityLabel={label} value={value} onChangeText={change}
    style={{ fontSize: 17, color: c.ink, textAlignVertical: "top", minHeight: compact?48:108, height:compact?48:undefined, padding: compact?6:14,
      borderRadius: 10, borderWidth: 1, borderColor: c.lineControl }} />;
}

export function AnswerText({ text }: { text: string;compact?:boolean }) {
  return text.split(/(\n)/).map(line => !phoneLine(line) ? line :
    line.split(/\b(101|1201)\b/g).map((part, index) => index % 2 ?
      <Text key={line + part} accessibilityRole="link" style={{fontSize:20,lineHeight:22,textDecorationLine:"underline"}}
        onPress={() => void Linking.openURL("tel:" + part)}>{part}</Text> : part));
}
