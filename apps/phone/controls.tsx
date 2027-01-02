import { Pressable, Text, TextInput, useColorScheme } from "react-native";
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
export type RowProps = { task: Task; press: () => void; disabled: boolean };

export function Action({ label, press, disabled, primary }: ActionProps) {
  const c = usePaper();
  return <Pressable onPress={press} accessibilityRole="button" disabled={disabled}
    style={({ pressed }) => ({
      minHeight: 48, justifyContent: "center", alignItems: "center", paddingHorizontal: 12,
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

export function Row({ task, press, disabled }: RowProps) {
  const c = usePaper();
  return <Pressable accessibilityRole="checkbox" accessibilityLabel={task.title}
    accessibilityState={{ checked: task.done, disabled }} disabled={disabled} onPress={press}
    style={{ flexDirection: "row", alignItems: "center", gap: 14, minHeight: 64 }}>
    <Text style={{ fontSize: 24, color: c.done }}>{task.done ? "☑" : "☐"}</Text>
    <Text style={{ flex: 1, fontSize: 18, color: c.ink,
      textDecorationLine: task.done ? "line-through" : "none" }}>{task.title}</Text>
  </Pressable>;
}
