import { Text } from "react-native";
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
			<Words>{LINES.dose[0]}</Words>
			<Text style={[s.text, { writingDirection: "rtl", textAlign: "right" }]}>
				{LINES.dose[1]}
			</Text>
			{hint && <Words>{hint}</Words>}
			<Button label="Close" press={close} />
		</View>
	);
}

// The web panel's static paragraphs are JSX. The parity test checks the rendered words.
export function Emergency({ compact = false }: { compact?: boolean }) {
	const s = useStyles();
	const style = [s.text, compact && { lineHeight: 22 }];
	const [failed, setFailed] = useState(false);
	const dial = (number: string) =>
		Linking.openURL("tel:" + number).catch(() => setFailed(true));
	return (
		<View accessibilityRole="alert" style={{ gap: compact ? 0 : 12 }}>
			<Text style={style}>Help is available</Text>
			<Text style={style}>
				In Israel, call{" "}
				<Text accessibilityRole="link" onPress={() => dial("101")}>
					101
				</Text>{" "}
				for an emergency or{" "}
				<Text accessibilityRole="link" onPress={() => dial("1201")}>
					1201
				</Text>{" "}
				for emotional support.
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
