import { useEffect, useState } from "react";
import { Platform, Text, View } from "react-native";
import { Action, AnswerText, Words, usePaper } from "./controls";
import { Safety, original, safetyFor, FixedHelp } from "./Safety";
import { Notice } from "./Notice";
import { phoneLine } from "../web/lib/ai/crisis";
import { details } from "./details";
import { duplicate, expiresAt, type createSession } from "./session";

type Session = ReturnType<typeof createSession>;

export function Compose({
	session,
	mode,
	change,
	working,
	pinned,
	compact,
	moreHelp,
	onSend,
}: {
	session: Session;
	working: boolean;
	pinned?: boolean;
	compact?: boolean;
	moreHelp?: string;
	onSend?: () => void;
	mode: "capture" | "coach";
	change: (value: string) => void;
}) {
	const busy = working || session.state().busy;
	const { captureReply, coachReply, question, cards, later, reviewed } =
		session.state();
	const c = usePaper();
	const capture = mode === "capture";
	const label = capture ? "Empty your head" : "Ask Coach";
	const value = session.state()[mode];
	const answer = capture
		? captureReply
		: (session.state().verbatim ?? coachReply);
	const state = session.state();
	const notice = state.notice === mode;
	const unchanged = capture && value.trim() === reviewed;
	const [, refreshClock] = useState(0);
	const now = Date.now();
	const next = Math.min(...cards.map(expiresAt).filter((time) => time > now));
	useEffect(() => {
		if (!Number.isFinite(next)) return;
		const timer = setTimeout(
			() => refreshClock((tick) => tick + 1),
			Math.min(2147483647, next - now),
		);
		return () => clearTimeout(timer);
	}, [next, now]);
	const first = cards.find(
		(card) =>
			card.status === "pending" &&
			now < expiresAt(card) &&
			!duplicate(card, cards),
	);
	const body = {
		fontFamily:
			Platform.OS === "web" ? '"Source Sans 3", sans-serif' : undefined,
		fontSize: 17,
		lineHeight: 25,
		color: c.ink,
	};
	const help = safetyFor(state, mode);
	const full = original(answer);
	const remaining =
		help?.line && full.startsWith(help.line)
			? full.slice(help.line.length).trimStart()
			: full;
	const fixed = phoneLine(remaining.split("\n")[0]);
	const reply = (
		<Text
			style={[
				body,
				/[א-ת]/.test(answer) && {
					writingDirection: "rtl",
					textAlign: "right",
				},
			]}
		>
			<AnswerText text={remaining} />
		</Text>
	);
	const hint = { ...body, color: c.inkMuted, fontSize: 16 };
	const actions = {
		flexDirection: "row",
		flexWrap: "wrap",
		alignItems: "center",
		gap: 6,
	} as const;
	const send = (
		<Action
			label={capture ? "Review" : "Send"}
			primary={!first}
			disabled={notice || busy || unchanged || !value.trim()}
			press={() => {
				onSend?.();
				return session.send(mode);
			}}
		/>
	);
	return (
		<View
			style={{
				gap: 16,
				flexGrow: 1,
				flexShrink: 1,
				minWidth: 0,
				backgroundColor: c.paper,
				padding: compact ? 0 : 22,
				borderRadius: 16,
			}}
		>
			{!pinned && help && <FixedHelp help={help} />}

			{!compact && (
				<>
					<View style={{ ...actions, justifyContent: "space-between" }}>
						<Text
							accessibilityRole="header"
							style={{
								fontFamily:
									Platform.OS === "web" ? "Newsreader, serif" : "serif",
								fontSize: 28,
								color: c.ink,
							}}
						>
							{label}
						</Text>
					</View>
					<Text style={hint}>
						{capture
							? "Write it as it comes. Review one idea at a time."
							: "Ask about your day or pick a place to start."}
					</Text>
				</>
			)}
			<View
				style={{
					flexDirection: compact ? "row" : "column",
					alignItems: compact ? "center" : "stretch",
					gap: 6,
				}}
			>
				<View style={compact ? { flex: 1 } : undefined}>
					<Words
						compact={compact}
						label={label}
						value={value}
						change={change}
					/>
				</View>
				{moreHelp && (
					<Text
						testID="help-more"
						accessibilityLabel={
							moreHelp === "↕"
								? "More help above and below"
								: moreHelp === "↑"
									? "More help above"
									: "More help below"
						}
						style={[body, { fontSize: 26, lineHeight: 32, fontWeight: "700" }]}
					>
						{moreHelp}
					</Text>
				)}
				{compact && send}
			</View>
			{fixed && reply}
			{notice && <Notice session={session} busy={busy} />}
			<View style={{ ...actions, justifyContent: "space-between" }}>
				{capture ? (
					<Text style={hint}>You choose what to save.</Text>
				) : (
					<Action
						label="What’s on my list?"
						disabled={busy || !!value}
						press={() => session.write(mode, "What is on my list?")}
					/>
				)}
				{!compact && send}
			</View>
			{!!answer && (
				<View accessibilityLiveRegion="polite" style={{ gap: 6 }}>
					{!capture && !!question && <Text style={hint}>{question}</Text>}
					{!fixed && reply}
					{session.state().warning === mode && (
						<>
							<Text style={hint}>
								{/[א-ת]/.test(value)
									? "אם מדובר במשהו אחר, אפשר לסגור וללחוץ שוב."
									: "If this is about something else, close this and press again."}
							</Text>
							<Action
								label="Close"
								disabled={busy}
								press={() => session.closeHelp(mode)}
							/>
						</>
					)}
				</View>
			)}
			{cards.map((card) => {
				const editable = typeof card.payload.title === "string";
				const pending = card.status === "pending";
				const passed = pending && !(now < expiresAt(card));
				const repeat = !passed && duplicate(card, cards);
				const description = pending ? details(card) : "";
				return (
					<View
						key={card.id}
						style={{
							gap: 8,
							borderTopWidth: 1,
							borderColor: c.line,
							paddingTop: 16,
						}}
					>
						<Text style={{ ...hint, color: c.accent }}>
							{card.kind === "page"
								? "Note"
								: card.kind[0].toUpperCase() + card.kind.slice(1)}{" "}
							·{" "}
							{pending
								? "For review"
								: card.status === "accepted"
									? "Saved"
									: card.status === "rejected"
										? "Rejected"
										: "Undone"}
						</Text>
						{card.edit === undefined || passed ? (
							<Text selectable style={{ ...body, fontWeight: "600" }}>
								{card.edit?.trim() || card.title}
							</Text>
						) : (
							<Words
								label="Card title"
								value={card.edit}
								change={(words) => session.edit(card.id, words)}
							/>
						)}
						{!!description && <Text style={hint}>{description}</Text>}
						{passed && (
							<Text style={hint}>
								That time has passed. Copy the title into Capture and add a new
								time.
							</Text>
						)}
						{pending && !!repeat && (
							<Text style={body}>
								{card.twice
									? "You wrote this twice."
									: "You already have this."}{" "}
								{repeat.replace(/[.]+$/, "")}. Edit the title or reject this
								card.
							</Text>
						)}
						{!!card.why && pending && (
							<>
								<Text style={hint}>
									<AnswerText text={original(card.why)} />
								</Text>
								<Safety answer={card.why} quoted />
							</>
						)}
						{pending ? (
							<View style={actions}>
								{!passed && (
									<Action
										label="Accept"
										primary={first === card}
										disabled={
											busy ||
											!!repeat ||
											(card.edit !== undefined && !card.edit.trim())
										}
										press={() => session.decide(card.id, "accept")}
									/>
								)}
								{!passed && editable && card.edit === undefined && (
									<Action
										label="Edit"
										disabled={busy}
										press={() => session.edit(card.id, card.title)}
									/>
								)}
								<Action
									label="Reject"
									disabled={busy}
									press={() => session.decide(card.id, "reject")}
								/>
							</View>
						) : (
							card.status === "accepted" && (
								<Action
									label="Undo"
									disabled={busy}
									press={() => session.decide(card.id, "undo")}
								/>
							)
						)}
					</View>
				);
			})}
			{capture && !!later.length && (
				<Text style={hint}>
					Still in your draft{"\n"}
					{later.join("\n")}
				</Text>
			)}
		</View>
	);
}
