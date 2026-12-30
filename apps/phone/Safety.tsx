import type { Anchor } from "./HelpScroll";
import { LINES } from "../web/lib/ai/dose-lines";
import { concern } from "../web/lib/ai/crisis";
import { doseSentence } from "../web/lib/ai/dose";
import { AnswerText, usePaper } from "./controls";
import type { createSession } from "./session";
import { Platform, Text, View } from "react-native";
import { emergencyAnswer } from "../web/lib/ai/crisis";
import { MEDICINE_LINES, medicineWords } from "../web/lib/ai/dose";
import { Emergency } from "./parts/phoneapp/Help";
import { Medicine } from "./Medicine";
const fixedAnswers = Object.values(LINES).flat();
export function original(text: string) {
	const suffix = "\n" + MEDICINE_LINES;
	return text === MEDICINE_LINES
		? ""
		: text.endsWith(suffix)
			? text.slice(0, -suffix.length)
			: text;
}

export function safetyFor(
	state: ReturnType<ReturnType<typeof createSession>["state"]>,
	mode: "coach" | "capture",
) {
	const coach = mode === "coach";
	const answer = coach
		? (state.verbatim ?? state.coachReply)
		: state.captureReply;
	const draft = state[mode];
	const pending = state.sending?.mode === mode ? state.sending.text : "";
	const question = coach ? state.question : state.reviewed;
	const reply = original(answer);
	const immediate =
		draft && concern(draft, coach ? state.earlier : []) === "clear";
	const urgent = immediate || emergencyAnswer(reply);
	const line = immediate
		? doseSentence("emergency", draft)
		: urgent
			? reply
			: fixedAnswers.find((d) => reply.startsWith(d));
	const medicine =
		!urgent &&
		(reply !== answer ||
			medicineWords(answer, question) !== answer ||
			!!medicineWords("", draft) ||
			!!medicineWords("", pending));
	return urgent || medicine ? { line, urgent, medicine, immediate } : null;
}

export function FixedHelp({
	help,
	roomForLinks,
	anchor,
}: {
	anchor?: Anchor;
	roomForLinks?: boolean;
	help: NonNullable<ReturnType<typeof safetyFor>>;
}) {
	const c = usePaper();
	const { line, urgent, medicine } = help;
	const he = line && /[א-ת]/.test(line);
	return (
		<View
			style={{
				paddingHorizontal: 6,
				paddingVertical: roomForLinks ? 0 : 2,
				gap: roomForLinks ? 1 : 3,
			}}
			accessibilityLiveRegion="polite"
		>
			{line && (
				<Text
					onTextLayout={anchor?.text}
					style={{
						color: c.ink,
						fontSize: 19,
						fontFamily: Platform.OS === "web" ? "sans-serif" : undefined,
						lineHeight: 22,
						writingDirection: he ? "rtl" : "ltr",
						textAlign: he ? "right" : "left",
					}}
				>
					<AnswerText text={line} compact />
				</Text>
			)}
			{urgent && (
				<Emergency compact anchor={anchor} roomForLinks={roomForLinks} />
			)}
			{medicine && (
				<Medicine compact onTextLayout={line ? undefined : anchor?.text} />
			)}
		</View>
	);
}

export function Safety({
	answer,
	quoted,
}: {
	answer: string;
	quoted: boolean;
}) {
	const urgent = emergencyAnswer(original(answer), quoted);
	const medicine =
		original(answer) !== answer || medicineWords(answer) !== answer;
	if (!urgent && !medicine) return null;
	return (
		<View style={{ gap: 12 }}>
			{urgent && <Emergency />}
			{medicine && <Medicine />}
		</View>
	);
}
