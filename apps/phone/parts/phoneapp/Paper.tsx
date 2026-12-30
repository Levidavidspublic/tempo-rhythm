import type { ReactNode } from "react";
import {
	Platform,
	Pressable,
	StyleSheet,
	Text,
	TextInput,
	View,
} from "react-native";
import { usePaper } from "../../controls";

export function useStyles() {
	const ink = usePaper();
	return StyleSheet.create({
		paper: { flex: 1, backgroundColor: ink.paper },
		frame: {
			width: "100%",
			maxWidth: 640,
			alignSelf: "center",
			paddingHorizontal: 22,
		},
		stack: { gap: 16, paddingTop: 12, paddingBottom: 32 },
		row: {
			flexDirection: "row",
			alignItems: "center",
			justifyContent: "space-between",
			flexWrap: "wrap",
			gap: 6,
		},
		text: {
			fontSize: 19,
			lineHeight: 29,
			color: ink.ink,
			writingDirection: "auto",
		},
		title: {
			fontSize: 40,
			lineHeight: 50,
			fontFamily: Platform.OS === "ios" ? "Georgia" : "serif",
			color: ink.ink,
		},
		button: {
			minHeight: 50,
			minWidth: 44,
			maxWidth: "100%",
			justifyContent: "center",
			paddingHorizontal: 8,
			borderRadius: 10,
		},
		line: { borderTopWidth: 1, borderColor: ink.line, paddingVertical: 8 },
		input: {
			borderWidth: 1,
			borderColor: ink.lineControl,
			borderRadius: 10,
			padding: 12,
			minHeight: 54,
		},
		nav: { borderTopWidth: 1, borderColor: ink.line, paddingVertical: 6 },
	});
}
export function Words({
	children,
	muted = false,
}: {
	children: ReactNode;
	muted?: boolean;
}) {
	const ink = usePaper();
	const s = useStyles();
	return (
		<Text style={[s.text, muted && { color: ink.inkMuted }]}>{children}</Text>
	);
}
export function Button({
	label,
	press,
	lit,
	disabled,
	checked,
	completed,
}: {
	label: string;
	press: () => void;
	lit?: boolean;
	disabled?: boolean;
	checked?: boolean;
	completed?: boolean;
}) {
	const ink = usePaper();
	const s = useStyles();
	return (
		<Pressable
			accessibilityRole={checked === undefined ? "button" : "checkbox"}
			accessibilityLabel={label}
			accessibilityState={{ checked, disabled: !!disabled }}
			aria-checked={checked}
			onPress={press}
			disabled={disabled}
			style={({ pressed }) => [
				s.button,
				{
					backgroundColor: lit ? ink.accent : pressed ? ink.hover : ink.paper,
					opacity: disabled ? 0.65 : 1,
				},
				checked !== undefined && s.line,
			]}
		>
			<Text
				style={[
					s.text,
					{
						textAlign: checked === undefined ? "center" : "auto",
						color: lit ? ink.onAccent : ink.accent,
						fontWeight: "600",
						textDecorationLine: completed ? "line-through" : "none",
					},
				]}
			>
				{checked === undefined ? "" : checked ? "✓   " : "○   "}
				{label}
			</Text>
		</Pressable>
	);
}
export function Field({
	label,
	value,
	change,
	busy,
	multi,
	submit,
}: {
	label: string;
	value: string;
	change: (v: string) => void;
	busy: boolean;
	multi?: boolean;
	submit?: () => void;
}) {
	const otp = label === "Six-digit code",
		email = label === "Email address";
	const s = useStyles();
	return (
		<View style={{ gap: 6 }}>
			<Words>{label}</Words>
			<TextInput
				accessibilityLabel={label}
				value={value}
				editable={!busy}
				multiline={multi}
				style={[
					s.text,
					s.input,
					multi && { minHeight: 122, textAlignVertical: "top" },
				]}
				autoCapitalize={email || otp ? "none" : "sentences"}
				autoCorrect={!email && !otp}
				autoComplete={otp ? "one-time-code" : email ? "email" : "off"}
				keyboardType={otp ? "number-pad" : email ? "email-address" : "default"}
				onChangeText={change}
				onSubmitEditing={submit}
			/>
		</View>
	);
}

// Three ridges, cut from the same paper palette as the rest of Tempo.
export function Print() {
	const ink = usePaper();
	return (
		<View
			accessible={false}
			importantForAccessibility="no-hide-descendants"
			style={{ height: 86, overflow: "hidden" }}
		>
			<View
				style={{
					position: "absolute",
					right: "18%",
					top: 3,
					width: 55,
					height: 55,
					borderRadius: 30,
					backgroundColor: ink.accent,
				}}
			/>
			{[ink.sunken, ink.accentWash, ink.lineStrong, ink.accent].map(
				(color, i) => (
					<View
						key={color}
						style={{
							width: "105%",
							height: 156,
							position: "absolute",
							top: 30 + i * 14,
							left: i % 2 ? "20%" : "-32%",
							borderRadius: "50%",
							backgroundColor: color,
							transform: [{ rotate: i % 2 ? "-8deg" : "6deg" }],
						}}
					/>
				),
			)}
		</View>
	);
}
