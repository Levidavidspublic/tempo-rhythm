import { Linking, Text } from "react-native";
import { MEDICINE_LINES } from "../web/lib/ai/dose";
import { useStyles } from "./parts/phoneapp/Paper";

export function Medicine({
	announce = true,
	compact = false,
	onTextLayout,
}: {
	compact?: boolean;
	onTextLayout?: import("react-native").TextProps["onTextLayout"];
	announce?: boolean;
}) {
	const s = useStyles();
	return (
		<Text
			onTextLayout={onTextLayout}
			accessibilityRole={announce ? "alert" : undefined}
			style={[
				s.text,
				compact && { lineHeight: 22 },
				{ writingDirection: "ltr", textAlign: "left" },
			]}
		>
			{MEDICINE_LINES.split(/\b(101)\b/).map((part, i) =>
				i % 2 ? (
					<Text
						key={part}
						accessibilityRole="link"
						style={{
							fontSize: 20,
							lineHeight: 22,
							textDecorationLine: "underline",
						}}
						onPress={() => void Linking.openURL("tel:" + part).catch(() => {})}
					>
						{part}
					</Text>
				) : (
					part
				),
			)}
		</Text>
	);
}
