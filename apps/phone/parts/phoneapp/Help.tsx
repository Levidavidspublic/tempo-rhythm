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
	const [failed, setFailed] = useState(false);
	const dial = (number: string) =>
		Linking.openURL("tel:" + number).catch(() => setFailed(true));
	return (
		<View accessibilityRole="alert" style={{ gap: 16 }}>
			<Words>{LINES.emergency[he ? 1 : 0]}</Words>
			<Button label="Call 101 in Israel" press={() => dial("101")} lit />
			<Button label="Call 1201 in Israel" press={() => dial("1201")} />
			{failed && <Words>Use your phone to dial the number.</Words>}
			{hint && <Words>{hint}</Words>}
			<Button label="Close" press={close} />
		</View>
	);
}
