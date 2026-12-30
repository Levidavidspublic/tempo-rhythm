import { MEDICINE_LINES } from "../../../web/lib/ai/dose";
import { Help as SharedHelp } from "../../../web/components/coach-crisis/Help";
import { LINES } from "../../../web/lib/ai/dose-lines";
export function Help({
	hint,
	close,
	he,
}: {
	hint?: string;
	close: () => void;
	he: boolean;
}) {
	return (
		<div
			className="phoneapp-help"
			style={{ direction: he ? "rtl" : "ltr", fontSize: 19, lineHeight: 1.55 }}
		>
			<style>{".phoneapp-help button.tp-btn { font-size: 19px; }"}</style>
			<SharedHelp hint={hint} close={close}>
				<p lang="en">{LINES.emergency[0]}</p>
				<p dir="rtl" lang="he">
					{LINES.emergency[1]}
				</p>
				<p style={{ whiteSpace: "pre-line" }}>{MEDICINE_LINES}</p>
				<p>{LINES.dose[0]}</p>
				<p dir="rtl" lang="he">
					{LINES.dose[1]}
				</p>
			</SharedHelp>
		</div>
	);
}
