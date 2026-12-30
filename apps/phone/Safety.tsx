import { useLayoutEffect } from "react";
import { View } from "react-native";
import { emergencyAnswer } from "../web/lib/ai/crisis";
import { MEDICINE_LINES, medicineWords } from "../web/lib/ai/dose";
import { Emergency } from "./parts/phoneapp/Help";
import { Medicine } from "./Medicine";
export function original(text: string) {
	const suffix = "\n" + MEDICINE_LINES;
	return text === MEDICINE_LINES
		? ""
		: text.endsWith(suffix)
			? text.slice(0, -suffix.length)
			: text;
}

// Evaluate the draft independently of the last turn, even before a request starts.
export function Safety({
	answer,
	question = "",
	draft = "",
	pending = "",
	quoted = false,
	reveal,
	busy,
}: {
	answer: string;
	question?: string;
	draft?: string;
	pending?: string;
	quoted?: boolean;
	reveal?: () => void;
	busy?: boolean;
}) {
	const urgent = emergencyAnswer(original(answer), quoted);
	const medicine =
		original(answer) !== answer ||
		medicineWords(answer, question) !== answer ||
		!!medicineWords("", draft) ||
		!!medicineWords("", pending);
	// Reveal fixed lines again after pressing Send or Review scrolls the field.
	const visibleTurn = urgent || medicine ? (busy ? null : answer) : undefined;
	useLayoutEffect(() => {
		if (visibleTurn !== undefined) reveal?.();
	}, [visibleTurn, reveal]);
	if (!urgent && !medicine) return null;
	return (
		<View style={{ gap: 12 }}>
			{urgent && <Emergency />}
			{medicine && <Medicine />}
		</View>
	);
}
