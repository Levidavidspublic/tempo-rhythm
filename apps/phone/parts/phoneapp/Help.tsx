import type { Anchor } from "../../HelpScroll";
import { Pressable, Text } from "react-native";
import { useStyles } from "./Paper";
import { Medicine } from "../../Medicine";
import { Linking, View } from "react-native";
import { useState } from "react";
import { LINES } from "../../../web/lib/ai/dose-lines";
import { Button, Words } from "./Paper";
export function Help({
	hint,
	close,
	he,
}: {
	hint?: string;
	close: () => void;
	he: boolean;
}) {
	const s = useStyles();
	return (
		<View accessibilityRole="alert" style={{ gap: 16 }}>
			{[he ? 1 : 0, he ? 0 : 1].map((i) => (
				<Text
					key={i}
					style={[
						s.text,
						{
							fontSize: 20,
							writingDirection: i ? "rtl" : "ltr",
							textAlign: i ? "right" : "left",
						},
					]}
				>
					{LINES.emergency[i]}
				</Text>
			))}
			<Emergency />
			<Medicine announce={false} />
			<Text style={[s.text, { fontSize: 20 }]}>{LINES.dose[0]}</Text>
			<Text
				style={[
					s.text,
					{ fontSize: 20, writingDirection: "rtl", textAlign: "right" },
				]}
			>
				{LINES.dose[1]}
			</Text>
			{hint && <Words>{hint}</Words>}
			<Button label="Close" press={close} />
		</View>
	);
}

// The web panel's static paragraphs are JSX. The parity test checks the rendered words.
export function Emergency({
	compact = false,
	roomForLinks = !compact,
	anchor,
}: {
	compact?: boolean;
	roomForLinks?: boolean;
	anchor?: Anchor;
}) {
	const s = useStyles();
	const style = [
		s.text,

		compact && { lineHeight: 22 },
	];
	const numberStyle = {
		fontSize: 20,
		lineHeight: 22,
		textDecorationLine: "underline",
	} as const;
	const [failed, setFailed] = useState(false);
	const dial = (number: string) =>
		Linking.openURL("tel:" + number).catch(() => setFailed(true));
	function link(number: "101" | "1201") {
		const press = () => dial(number);
		if (!roomForLinks)
			return (
				<Text accessibilityRole="link" style={numberStyle} onPress={press}>
					{number}
				</Text>
			);
		return (
			<Pressable
				accessibilityRole="link"
				accessibilityLabel={number}
				onPress={press}
				style={{
					minWidth: 44,
					minHeight: 44,
					alignItems: "center",
					justifyContent: "center",
				}}
			>
				<Text style={[s.text, numberStyle]}>{number}</Text>
			</Pressable>
		);
	}
	const heading = (
		<Text style={[style, { fontSize: 22, lineHeight: 24 }]}>
			Help is available
		</Text>
	);
	return (
		<View
			onLayout={(e) => anchor?.group(e.nativeEvent.layout.y)}
			accessibilityRole="alert"
			style={{ gap: compact ? 2 : 12 }}
		>
			{heading}
			<Text onLayout={(e) => anchor?.panel(e.nativeEvent.layout)} style={style}>
				In Israel, call {link("101")} for an emergency or {link("1201")} for
				emotional support.
			</Text>

			<Text style={style}>
				If you are in danger or thinking of hurting yourself, contact your local
				emergency number now. Reach out to someone you trust.
			</Text>
			{!compact && (
				<>
					<Button label="Call 101 in Israel" press={() => dial("101")} lit />
					<Button label="Call 1201 in Israel" press={() => dial("1201")} />
				</>
			)}
			{failed && <Text style={style}>Use your phone to dial the number.</Text>}
		</View>
	);
}
