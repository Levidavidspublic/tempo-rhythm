import { Text } from "react-native";
import { useStyles } from "./Paper";
import { MEDICINE_LINES } from "../../../web/lib/ai/dose";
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
	const [failed, setFailed] = useState(false);
	const dial = (number: string) =>
		Linking.openURL("tel:" + number).catch(() => setFailed(true));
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
			<Button label="Call 101 in Israel" press={() => dial("101")} lit />
			<Button label="Call 1201 in Israel" press={() => dial("1201")} />
			{failed && <Words>Use your phone to dial the number.</Words>}
			<Words>{MEDICINE_LINES}</Words>
			<Words>{LINES.dose[0]}</Words>
			<Text style={[s.text, { writingDirection: "rtl", textAlign: "right" }]}>
				{LINES.dose[1]}
			</Text>
			{hint && <Words>{hint}</Words>}
			<Button label="Close" press={close} />
		</View>
	);
}
