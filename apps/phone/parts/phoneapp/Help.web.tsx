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
		<div className="phoneapp-help" style={{ fontSize: 19, lineHeight: 1.55 }}>
			<style>{".phoneapp-help button.tp-btn { font-size: 19px; }"}</style>
			<SharedHelp hint={hint} close={close}>
				{he && <p dir="rtl">{LINES.emergency[1]}</p>}
			</SharedHelp>
		</div>
	);
}
