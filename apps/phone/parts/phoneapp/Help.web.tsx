import { Medicine } from "../../Medicine.web";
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
			<style>
				{
					".phoneapp-help h2{font-size:24px;line-height:29px}.phoneapp-help button.tp-btn { font-size: 19px; }"
				}
			</style>
			<SharedHelp hint={hint} close={close}>
				<p style={{ fontSize: 20 }} lang="en">
					{LINES.emergency[0]}
				</p>
				<p style={{ fontSize: 20 }} dir="rtl" lang="he">
					{LINES.emergency[1]}
				</p>
				<Medicine announce={false} />
				<p style={{ fontSize: 20 }}>{LINES.dose[0]}</p>
				<p style={{ fontSize: 20 }} dir="rtl" lang="he">
					{LINES.dose[1]}
				</p>
			</SharedHelp>
		</div>
	);
}

export function Emergency({
	compact = false,
}: {
	compact?: boolean;
	roomForLinks?: boolean;
}) {
	return compact ? (
		<div className="urgent">
			<style>
				{
					".urgent :is(h3,p){font:19px/22px sans-serif;margin:0}.urgent h3{font-size:22px;line-height:24px;margin-bottom:2px}.urgent a{display:inline!important}"
				}
			</style>
			<SharedHelp />
		</div>
	) : (
		<SharedHelp />
	);
}
