import { Linking, Text, View } from "react-native";
import { TERMS } from "../web/lib/first-words";
import { Button, Words, useStyles } from "./parts/phoneapp/Paper";
import type { createSession } from "./session";

export function Notice({
	session,
	busy,
}: {
	session: ReturnType<typeof createSession>;
	busy: boolean;
}) {
	const s = useStyles();
	const privacy = process.env.EXPO_PUBLIC_TEMPO_URL ?? "http://localhost:3000";
	const open = (url: string) => void Linking.openURL(url).catch(() => {});
	return (
		<View style={{ gap: 12 }}>
			<Text accessibilityRole="header" style={s.title}>
				Before you use AI
			</Text>
			<Words>
				The Coach uses AI. It can be wrong. It is not a doctor or an emergency
				service.
			</Words>
			<Words>
				What you write to the Coach goes to DeepInfra in the United States,
				along with the tasks and pages it needs. DeepInfra runs the AI model.
			</Words>
			<Text
				accessibilityRole="link"
				style={[s.text, { textDecorationLine: "underline" }]}
				onPress={() => open("https://deepinfra.com/terms")}
			>
				{TERMS}
			</Text>
			<Words>
				If you use your own AI key, your words go to the company that issued it.
			</Words>
			<Words>
				You can write pages, manage tasks and plan your day without AI. If you
				continue without AI, you can turn it on later in Settings → Privacy.
			</Words>
			<Words>
				Read the{" "}
				<Text
					accessibilityRole="link"
					style={{ textDecorationLine: "underline" }}
					onPress={() => open(privacy + "/privacy")}
				>
					privacy policy
				</Text>
				. To delete your account and its contents, go to Settings → Privacy →
				Delete my account.
			</Words>
			<Button
				label={busy ? "Saving…" : "I understand"}
				lit
				disabled={busy}
				press={session.acceptNotice}
			/>
			<Button
				label="Continue without AI"
				disabled={busy}
				press={session.dismissNotice}
			/>
		</View>
	);
}
