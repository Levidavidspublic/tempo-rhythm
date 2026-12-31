import { useRoom } from "./room";
import { Row } from "../../controls";
import { pendingSave } from "../../pending";
import {
	type ReactNode,
	type Ref,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { air, HelpScroll } from "../../HelpScroll";
import { safetyFor } from "../../Safety";
import {
	AccessibilityInfo,
	Platform,
	AppState,
	ScrollView,
	Text,
	View,
} from "react-native";
import {
	useHelpGate,
	type Warning,
} from "../../../web/components/coach-crisis/Help";
import type { Phone, Task } from "../../session";
import {
	type Daily,
	type Kind,
	type Undo,
	localTime,
	workspace,
} from "./daily";
import { listen, type reminders, uuid } from "./device";
import { Button, Field, useStyles, Words } from "./Paper";
import { Help } from "./Help";
import { Clock } from "./Focus";

import { Compose } from "../../Compose";
import type { createSession } from "../../session";
import type { connect } from "../../backend";
import type { drafts } from "../../drafts";
import {
	beyondReminderWindow,
	planTasks,
	type Reach,
	type Reminder,
} from "./schedule";

const more = [
	"Notes",
	"Tasks",
	"Calendar",
	"Focus",
	"Calm",
	"Reminders",
	"Settings",
] as const;
const bar = ["Today", "Capture", "Coach", "More"] as const;
const offlineReason = "This task can’t open until your day loads.";
type Page = (typeof more)[number] | (typeof bar)[number];
export type Writing = Partial<Record<Page | "day" | "time", string>> & {
	pending?: { id: string; words: string; kind: Kind; at?: number; page: Page };
};
type Props = {
	session: ReturnType<typeof createSession>;
	storage: ReturnType<typeof drafts>;

	renew: ReturnType<typeof connect>["withRenewal"];
	current: ReturnType<typeof connect>["current"];
	flow: ReturnType<typeof connect>["flow"];
	lostAccess: () => void;
	service: ReturnType<typeof workspace>;
	safeTop?: number;
	alarms: ReturnType<typeof reminders>;
	initialTasks: Task[];
	today: Phone["today"];
	signOut: () => void;
};
type Timer = { id: string; start: number; end: number };
const steps = [
	"Let your feet rest on the ground.",
	"Find one thing you can see.",
	"Notice one sound near you.",
	"Take a moment. You can stay here.",
];
const display = (ms: number) =>
	new Date(ms).toLocaleString(undefined, {
		month: "short",
		day: "numeric",
		hour: "numeric",
		minute: "2-digit",
	});

export function Day({
	safeTop,
	service,
	alarms,
	initialTasks,
	today,
	signOut,
	lostAccess,
	session,
	storage,
	current,
	renew,
	flow,
}: Props) {
	const s = useStyles();
	const [writing, setWriting] = useState<Writing>(
		() => storage.read().writing ?? {},
	);
	const latest = useRef(writing);
	function edit(patch: Writing) {
		const next = { ...latest.current, ...patch };
		latest.current = next;
		setWriting(next);
		try {
			storage.patch({ writing: next });
		} catch {
			setError("Keep Tempo open. We couldn’t save your words on this phone.");
			if (patch.pending) throw Error("draft");
		}
	}
	const [selected, selectTask] = useState<string>();
	const [reminding, setReminding] = useState<string>();
	const [reachError, setReachError] = useState("");
	const compose = session.state();
	const [lastTasks, setLastTasks] = useState(initialTasks);

	const [page, setPage] = useState<Page>("Today");
	const [data, setData] = useState<Daily>();
	const [scheduled, setScheduled] = useState<
		Awaited<ReturnType<typeof alarms.list>>
	>([]);
	const draft =
		page === "Capture"
			? compose.capture
			: page === "Coach"
				? compose.coach
				: (writing[page] ?? "");
	const [todayDate] = useState(() =>
		new Intl.DateTimeFormat("sv-SE").format(new Date()),
	);
	const { day = todayDate, time = "09:00" } = writing;
	const [confirmExit, setConfirmExit] = useState(false);
	const [timer, setTimer] = useState<Timer>();
	const [step, setStep] = useState(0);
	const [undo, setUndo] = useState<{ page: Page; run: Undo }>();
	const [unavailable, setUnavailable] = useState<{ id: string; tap: number }>();
	const [message, setMessage] = useState("");
	const [error, setError] = useState("");
	const lock = useRef(false);
	const [working, setBusy] = useState(false);
	const busy = working || compose.busy;
	const scroll = useRef<ScrollView>(null);
	const gate = useHelpGate();
	const [dismissed, dismiss] = useState(false);
	const [help, setHelp] = useState<Warning | null>();
	const earlier = page === "Coach" ? compose.earlier : [];
	const top = useCallback(
		() => scroll.current?.scrollTo({ y: 0, animated: false }),
		[],
	);
	const [editing, setEditing] = useState(false);
	const room = useRoom(safeTop);
	const [moreHelp, indicate] = useState("");
	function go(next: Page) {
		setEditing(false);
		dismiss(false);
		setPage(next);
		setUnavailable(undefined);
		selectTask(undefined);
		setReminding(undefined);
		setConfirmExit(false);
		setMessage("");
		if (data) setError("");
		gate.reset();
		top();
	}
	function check(text: string) {
		try {
			return gate.read(text, earlier);
		} catch {
			return { key: "limit" };
		}
	}
	function change(text: string) {
		if (pinned) setEditing(true);
		dismiss(false);
		gate.reset();
		if (page === "Capture" || page === "Coach")
			session.write(page === "Coach" ? "coach" : "capture", text);
		else edit({ [page]: text });
		if (page === "Coach" || page === "Capture") return;
		const warning = check(text);
		if (warning && !warning.hint) {
			setHelp(warning);
			top();
		}
	}
	async function run(
		action: () => Promise<void>,
		failure = "We couldn’t confirm the change. Reload to check.",
	) {
		if (lock.current || (session.state().busy && data)) return;
		lock.current = true;
		setBusy(true);
		setUnavailable(undefined);
		setError("");
		setMessage("");
		try {
			await action();
		} catch (e) {
			const code = e && typeof e === "object" && "code" in e ? e.code : "";
			if (
				code === "forbidden" ||
				code === "approval" ||
				code === "expired" ||
				code === "session"
			) {
				setData(undefined);
				lostAccess();
			} else
				setError(
					code === "validation" ? "Check the details and try again." : failure,
				);
		} finally {
			lock.current = false;
			setBusy(false);
		}
	}
	async function load() {
		const fresh = await renew(() => workspace(current(), uuid).load());
		const item = latest.current.pending;
		if (item) {
			const rows =
				item.kind === "tasks"
					? fresh.tasks
					: item.kind === "notes"
						? fresh.notes
						: fresh.events;
			if (rows.some((row) => row._id === item.id)) finishSave(item);
		}
		if (current().status !== "approved") return;
		setData(fresh);
		if (alarms.supported) {
			await openTap(fresh);
			await sync(fresh);
		}
		setScheduled(await alarms.list());
	}
	function openTask(id: string) {
		go("Tasks");
		selectTask(id);
	}
	async function openTap(fresh: Daily) {
		const tapped = await alarms.tap();
		if (!tapped) return;
		if (fresh.tasks.some((t) => t._id === tapped)) {
			openTask(tapped);
		} else setMessage("That task is no longer available.");
	}
	async function sync(fresh: Daily) {
		const saved: Reminder[] = storage.read().reminders ?? [];
		const cached: Reach | undefined = storage.read().reach;
		let reach: Reach;
		try {
			reach = await flow.reach<Reach>("settings", {
				includeTaskReminders: true,
			});
			storage.patch({
				reach: {
					settings: reach.settings,
					coachOff: reach.coachOff,
					reminders: reach.reminders,
				},
			});
			setReachError(
				reach.reminders
					? ""
					: "This phone can only confirm reminders set here.",
			);
		} catch (error) {
			if (
				error &&
				typeof error === "object" &&
				"code" in error &&
				["session", "expired", "approval", "forbidden"].includes(
					String(error.code),
				)
			)
				throw error;
			setReachError("Couldn’t check reminder settings. Try again.");
			if (!cached) return;
			reach = cached;
		}
		const planned = planTasks(
			fresh.tasks,
			{
				...reach,
				coachOff: reach.coachOff || fresh.prefs?.inAppNotifications === false,
				reminders: reach.reminders ?? saved,
			},
			Date.now(),
		);
		try {
			await alarms.sync(planned);
		} catch {
			setReachError(
				"Allow notifications in phone settings to receive reminders.",
			);
		}
	}
	async function reload() {
		setNow(await today());
		await load();
	}
	// This component is keyed by account and is discarded on any loss of access.
	const initial = useRef(() =>
		run(async () => {
			await load();
			const item = latest.current.pending;
			if (item) await deliver(item);
		}, "We couldn’t open your lists. Try again."),
	);
	useEffect(() => {
		void initial.current();
	}, []);
	useEffect(() => {
		if (lastTasks !== initialTasks && !busy) {
			setLastTasks(initialTasks);
			setNow(initialTasks);
			void run(load);
		}
		const subscription = AppState.addEventListener("change", (state) => {
			if (state === "active" && !session.state().busy) void run(reload);
		});
		const retry =
			!busy && writing.pending && error
				? setTimeout(() => {
						void run(async () => {
							await load();
							if (latest.current.pending) await deliver(latest.current.pending);
						}, "Your words are here. We’ll try again.");
					}, 30000)
				: undefined;
		const timer =
			alarms.supported && data
				? setInterval(() => {
						if (AppState.currentState === "active" && !busy && !help)
							void openTap(data).catch(() => {});
					}, 2000)
				: undefined;
		return () => {
			subscription.remove();
			clearInterval(timer);
			clearTimeout(retry);
		};
	});
	function send(action: () => Promise<void>) {
		if (!draft.trim()) return;
		const warning = check(draft);
		if (warning) {
			setHelp(warning);
			top();
			return;
		}
		void run(action);
	}
	function finishSave(item: NonNullable<Writing["pending"]>) {
		const unchanged = latest.current[item.page] === item.words;
		edit({ pending: undefined, ...(unchanged ? { [item.page]: "" } : {}) });
		if (item.page === "Capture" && session.state().capture === item.words)
			session.write("capture", "");
	}
	async function deliver(item: NonNullable<Writing["pending"]>) {
		const { id, kind, words, at } = item;
		const revert = await renew(() =>
			workspace(current(), uuid).add(kind, words, at, id),
		).catch((error) => {
			// A refusal is not an uncertain write. Keep the draft for another decision.
			if (
				["forbidden", "approval", "session", "expired", "validation"].includes(
					error?.code,
				)
			)
				edit({ pending: undefined });
			throw error;
		});
		setUndo({ page: item.page, run: revert });
		finishSave(item);
		setMessage("Saved.");
		await reload();
	}
	function save(kind: Kind) {
		send(async () => {
			const at = kind === "calendar_events" ? localTime(day, time) : undefined;
			const pending = writing.pending;
			if (
				pending &&
				(pending.words !== draft || pending.kind !== kind || pending.at !== at)
			) {
				setError("Finish the earlier save first.");
				return;
			}
			const item = pendingSave(pending, { kind, words: draft, at, page }, uuid);
			edit({ pending: item });
			await deliver(item);
		});
	}
	function input(label: string, multi = false) {
		return (
			<Field
				label={label}
				multi={multi}
				busy={busy}
				change={change}
				value={draft}
			/>
		);
	}
	function taskList(rows: Daily["tasks"]) {
		return rows.length ? (
			rows.map((task) => (
				<View key={task._id}>
					<Row
						task={{
							id: task._id,
							title: task.title,
							done: task.status === "done",
						}}
						open={() => openTask(task._id)}
						disabled={busy}
						press={() =>
							run(async () => {
								setUndo({
									page,
									run: await renew(() => workspace(current(), uuid).tick(task)),
								});
								await reload();
							})
						}
					/>
					{selected === task._id && (
						<Words>{task.description ?? task.title}</Words>
					)}
					{page === "Tasks" && (
						<>
							<Button
								label={"Remind me · " + task.title}
								disabled={busy || task.status === "done"}
								press={() => setReminding(task._id)}
							/>
							{task.status !== "done" && reminding === task._id && (
								<>
									{times}
									{valid && beyondReminderWindow(valid, Date.now()) ? (
										<Words>Choose a reminder within the next 48 hours.</Words>
									) : null}
									<Button
										label="Save reminder"
										disabled={
											busy ||
											!valid ||
											valid <= Date.now() ||
											beyondReminderWindow(valid, Date.now())
										}
										press={() =>
											run(async () => {
												if (!valid || !data) return;
												const warning = gate.read(
													task.description ?? "",
													[],
													task.title,
												);
												if (warning) {
													setHelp(warning);
													top();
													return;
												}
												const result = await flow.reach<{
													dueAt?: number;
													coachOff?: boolean;
												}>("remind", { taskId: task._id, dueAt: valid });
												if (!result.dueAt) {
													setMessage("Check your reminder settings.");
													return;
												}
												const saved: Reminder[] =
													storage.read().reminders ?? [];
												storage.patch({
													reminders: [
														...saved.filter((t) => t.taskId !== task._id),
														{ taskId: task._id, dueAt: result.dueAt },
													],
												});
												if (alarms.supported) await sync(data);
												setReminding(undefined);
												setMessage("Saved for " + display(result.dueAt));
											})
										}
									/>
								</>
							)}
						</>
					)}
				</View>
			))
		) : (
			<Words muted>No tasks here yet.</Words>
		);
	}
	const times = (
		<>
			<Field
				label="Date (YYYY-MM-DD)"
				value={day}
				change={(day) => edit({ day })}
				busy={busy}
			/>
			<Field
				label="Phone time (HH:MM)"
				value={time}
				change={(time) => edit({ time })}
				busy={busy}
			/>
		</>
	);
	const valid = (() => {
		try {
			return localTime(day, time);
		} catch {
			return null;
		}
	})();
	const [now, setNow] = useState(initialTasks);
	const alerts = data?.alerts.filter((item) => item.readAt == null) ?? [];
	const close = () => {
		gate.close(help ?? null);
		setHelp(undefined);
	};
	const navigation = help === undefined && (
		<View style={[s.frame, s.row, s.nav]}>
			{bar.map((label) => (
				<Button
					key={label}
					label={label}
					lit={page === label}
					press={() => go(label)}
				/>
			))}
		</View>
	);
	const header = (
		<View style={[s.frame, s.row]}>
			<Words>Tempo</Words>
			<Button
				label="Get help"
				press={() => {
					setHelp(null);
					top();
				}}
			/>
		</View>
	);

	const mode =
		page === "Coach" ? "coach" : page === "Capture" ? "capture" : null;
	const pinned =
		mode && help === undefined && !dismissed ? safetyFor(compose, mode) : null;
	// Keep the same input mounted while the alert changes the space below it.
	const compact = !!pinned || !!(mode && editing && help === undefined);
	const previous = useRef<
		{ draft: string; line?: string; urgent?: boolean } | undefined
	>(undefined);
	useLayoutEffect(() => {
		const last = previous.current;
		const line = pinned?.line,
			urgent = pinned?.urgent;
		previous.current = compact ? { draft, line, urgent } : undefined;

		if (
			compact &&
			(!last ||
				last.draft !== draft ||
				last.line !== line ||
				last.urgent !== urgent)
		)
			top();
	}, [compact, top, draft, pinned?.line, pinned?.urgent]);
	const taskPage = page === "Today" || page === "Tasks";
	const reason = !data && unavailable ? offlineReason : "";
	const failure = compose.error || error;
	const status = busy ? "One moment…" : reason || failure || message;
	const statusScroll = useRef<ScrollView>(null);
	useLayoutEffect(() => {
		// A repeat tap creates a new request even when the words are identical.
		if (
			status ||
			unavailable ||
			compose.reminderWarning ||
			reachError ||
			undo ||
			writing.pending
		)
			statusScroll.current?.scrollTo({ y: 0, animated: false });
	}, [
		status,
		unavailable,
		compose.reminderWarning,
		reachError,
		undo,
		writing.pending,
	]);
	const reloadButton =
		failure && !busy ? (
			<Button
				label={compose.error ? "Reload Today" : "Reload"}
				press={compose.error ? session.refresh : () => run(reload)}
			/>
		) : null;
	const undoButton = undo?.page === page && (
		<Button
			label="Undo last change"
			disabled={busy}
			press={() =>
				run(async () => {
					await undo.run();
					setUndo(undefined);
					setMessage("Undone.");
					await reload();
				})
			}
		/>
	);
	const retryButton = writing.pending && (
		<Button
			label="Retry save"
			disabled={busy}
			press={() => run(() => deliver(writing.pending!))}
		/>
	);
	const feedback = (
		<>
			{taskPage ? (
				<>
					{status ? (
						<StatusText
							key={reason ? unavailable?.tap : status}
							text={status}
							failed={!!failure && !reason && !busy}
						/>
					) : null}
					{compose.reminderWarning ? (
						<StatusText text={compose.reminderWarning} />
					) : null}
					{page === "Tasks" && reachError ? (
						<StatusText text={reachError} failed />
					) : null}
				</>
			) : (
				<>
					{busy && (
						<Text style={s.text} accessibilityLiveRegion="polite">
							One moment…
						</Text>
					)}
					{compose.reminderWarning && (
						<Text accessibilityRole="alert" style={s.text}>
							{compose.reminderWarning}
						</Text>
					)}
					{!!compose.error && (
						<>
							<Text accessibilityRole="alert" style={s.text}>
								{compose.error}
							</Text>
							<Button
								label="Reload Today"
								disabled={busy}
								press={session.refresh}
							/>
						</>
					)}
					{reachError && page === "Reminders" ? (
						<Words>{reachError}</Words>
					) : null}
					{!!error && (
						<>
							<Text accessibilityRole="alert" style={s.text}>
								{error}
							</Text>
							<Button
								label="Reload"
								press={() => run(reload)}
								disabled={busy}
							/>
						</>
					)}
					{!!message && (
						<Text style={s.text} accessibilityLiveRegion="polite">
							{message}
						</Text>
					)}
				</>
			)}
			{!taskPage && undoButton}
			{writing.pending && (
				<View style={s.line}>
					<Words>Still on this phone</Words>
					<Text selectable style={s.text}>
						{writing.pending.words}
					</Text>
					{!taskPage && retryButton}
				</View>
			)}
		</>
	);
	const content = (
		<View
			testID="phone-room"
			style={[{ flex: 1, paddingBottom: pinned ? air : 0 }, room.style]}
		>
			{!pinned && header}
			{pinned && (
				<HelpScroll
					key={pinned.line ?? "medicine"}
					help={pinned}
					room={room.height - air}
					indicate={indicate}
				/>
			)}
			<ScrollView
				ref={scroll}
				keyboardShouldPersistTaps="handled"
				style={{
					flexBasis: 0,
					flexGrow: 1,
					minHeight: taskPage && help === undefined ? 112 : 48,
				}}
				contentContainerStyle={[
					s.frame,
					s.stack,
					taskPage &&
						help === undefined && {
							paddingBottom: 8,
							paddingHorizontal: 10,
							paddingTop: 4,
							gap: 16,
						},
					compact && { paddingTop: 0, paddingHorizontal: 8 },
				]}
			>
				{help !== undefined ? (
					<Help hint={help?.hint} he={/[א-ת]/.test(draft)} close={close} />
				) : (
					<>
						{page === "Today" ? (
							<View style={s.row}>
								<Text accessibilityRole="header" style={s.title}>
									{page}
								</Text>
								<Button
									label="Refresh day"
									disabled={busy}
									press={() => run(reload)}
								/>
							</View>
						) : (
							!compact && (
								<Text accessibilityRole="header" style={s.title}>
									{page}
								</Text>
							)
						)}
						{(page === "Capture" || page === "Coach") && (
							<Compose
								session={session}
								mode={page === "Coach" ? "coach" : "capture"}
								change={change}
								working={working}
								pinned={!!pinned}
								compact={compact}
								moreHelp={pinned ? moreHelp : ""}
								onSend={() => dismiss(false)}
							/>
						)}
						{pinned?.immediate && !compose.warning && (
							<Button label="Close" press={() => dismiss(true)} />
						)}
						{pinned && header}
						{!taskPage && feedback}
						{page === "More" &&
							more.map((label) => (
								<View key={label} style={s.line}>
									<Button label={label} press={() => go(label)} />
								</View>
							))}
						{page === "Today" && (
							<>
								<Words muted>
									{new Date().toLocaleDateString(undefined, {
										weekday: "long",
										month: "long",
										day: "numeric",
									})}
								</Words>
								{!data &&
									now.map((item) => (
										<Row
											key={item.id}
											task={item}
											cached
											disabled={busy}
											open={() =>
												setUnavailable((last) => ({
													id: item.id,
													tap: (last?.tap ?? 0) + 1,
												}))
											}
											press={() => {
												setUnavailable(undefined);
												return session.tick(item.id, true);
											}}
										/>
									))}
								{data &&
									taskList(
										now.flatMap(
											(t) => data.tasks.find((row) => row._id === t.id) ?? [],
										),
									)}
								<View style={s.row}>
									<Button label="Add a task" lit press={() => go("Tasks")} />
									<Button
										label={timer ? "Return to focus" : "Focus"}
										press={() => go("Focus")}
									/>
									<Button label="Calm" press={() => go("Calm")} />
									<Button label="Calendar" press={() => go("Calendar")} />
								</View>
							</>
						)}
						{page === "Tasks" && (
							<>
								{input("New task")}
								<Button
									label="Add task"
									lit
									disabled={busy || !draft.trim()}
									press={() => save("tasks")}
								/>
								{selected && (
									<Button
										label="All tasks"
										press={() => selectTask(undefined)}
									/>
								)}
								{data &&
									taskList(
										data.tasks.filter((t) => !selected || t._id === selected),
									)}
							</>
						)}
						{(page === "Capture" || page === "Notes") && (
							<>
								{page === "Notes" && input("New note", true)}
								<Words muted>
									{listen
										? "Your phone handles speech. It may use the internet."
										: "Use the microphone on your keyboard to dictate."}
								</Words>
								{listen && (
									<Button
										label="Use voice"
										disabled={busy}
										press={() =>
											run(async () => {
												const words = await listen?.();
												if (words) change(draft ? draft + " " + words : words);
											}, "Voice isn’t available. Use your keyboard microphone.")
										}
									/>
								)}
								<Button
									label="Save note"
									lit
									disabled={busy || !draft.trim()}
									press={() => save("notes")}
								/>
								<Button
									label="Save as task"
									disabled={busy || !draft.trim()}
									press={() => save("tasks")}
								/>
								{data &&
									(data.notes.length ? (
										[...data.notes].reverse().map((n) => (
											<View style={s.line} key={n._id}>
												<Words>{n.body}</Words>
											</View>
										))
									) : (
										<Words muted>No notes yet.</Words>
									))}
							</>
						)}
						{page === "Calendar" && (
							<>
								{input("Event name")}
								{times}
								{!valid && <Words>Check the date and time.</Words>}
								<Button
									label="Add 30 minutes"
									lit
									disabled={!valid || busy || !draft.trim()}
									press={() => save("calendar_events")}
								/>
								{data &&
									(data.events.length ? (
										[...data.events]
											.sort(
												(a, b) =>
													(a.startsAtMs ?? Date.parse(a.startDate ?? "")) -
													(b.startsAtMs ?? Date.parse(b.startDate ?? "")),
											)
											.map((e) => (
												<View key={e._id} style={s.line}>
													<Words muted>
														{e.startsAtMs ? display(e.startsAtMs) : e.startDate}
													</Words>
													<Words>{e.title}</Words>
												</View>
											))
									) : (
										<Words muted>No events yet.</Words>
									))}
							</>
						)}
						{page === "Focus" && (
							<>
								{timer ? (
									<>
										<Clock end={timer.end} />
										<Button
											label="Finish and save"
											lit
											disabled={busy}
											press={() =>
												run(async () => {
													await service.focus(
														timer.start,
														Math.max(
															1,
															Math.min(timer.end, Date.now()) - timer.start,
														),
														timer.id,
													);
													setTimer(undefined);
													setMessage("Focus saved.");
													await load();
												})
											}
										/>
										<Button
											label="Stop without saving"
											disabled={busy}
											press={() => {
												setTimer(undefined);
												setUndo({ page, run: async () => setTimer(timer) });
											}}
										/>
									</>
								) : (
									<>
										<Words>Choose a little time for one thing.</Words>
										{[5, 15, 25].map((minutes) => (
											<Button
												key={minutes}
												label={minutes + " minutes"}
												lit={minutes === 5}
												press={() => {
													const start = Date.now();
													setUndo(undefined);
													setTimer({
														id: uuid(),
														start,
														end: start + minutes * 60000,
													});
												}}
											/>
										))}
									</>
								)}
								{data && (
									<Words muted>
										{data.blocks.length
											? data.blocks.length + " sessions saved."
											: "No sessions yet."}
									</Words>
								)}
							</>
						)}
						{page === "Calm" && (
							<>
								<Text style={s.text} accessibilityLiveRegion="polite">
									{steps[step]}
								</Text>
								<Button
									label={step === steps.length - 1 ? "Start again" : "Next"}
									lit
									press={() => setStep((step + 1) % steps.length)}
								/>
								{step > 0 && (
									<Button label="Back" press={() => setStep(step - 1)} />
								)}
							</>
						)}
						{page === "Reminders" && (
							<>
								{alarms.supported ? (
									<>
										<Words muted>
											One quiet check-in on this phone. It may arrive late.
										</Words>
										{times}
										{(!valid || valid <= Date.now()) && (
											<Words>Pick a time in the future.</Words>
										)}
										<Button
											lit
											label="Remind me"
											disabled={busy || !valid || valid <= Date.now()}
											press={() =>
												run(async () => {
													if (!valid) return;
													setUndo({ page, run: await alarms.add(valid) });
													setScheduled(await alarms.list());
												}, "Check the time and allow notifications in phone settings.")
											}
										/>
										{scheduled.map((item) => (
											<Button
												key={item.id}
												label={"Cancel " + display(item.at)}
												disabled={busy}
												press={() =>
													run(async () => {
														await alarms.cancel(item.id);
														setUndo({ page, run: () => alarms.add(item.at) });
														setScheduled(await alarms.list());
													})
												}
											/>
										))}
									</>
								) : (
									<Words muted>
										Install the phone app to schedule a check-in.
									</Words>
								)}
								{data &&
									(alerts.length ? (
										alerts.map((item) => (
											<View key={item._id} style={s.line}>
												<Words>{item.title}</Words>
												<Words>{item.body}</Words>
												<Button
													label="Mark as read"
													disabled={busy}
													press={() =>
														run(async () => {
															await service.read(item._id);
															await load();
														})
													}
												/>
											</View>
										))
									) : (
										<Words>No new messages.</Words>
									))}
							</>
						)}
						{page === "Settings" && (
							<>
								{data && (
									<Button
										label="In-app notifications"
										checked={data.prefs?.inAppNotifications ?? true}
										disabled={busy}
										press={() =>
											run(async () => {
												const before = data.prefs?.inAppNotifications ?? true;
												await service.settings(data.prefs, !before);
												const fresh = await service.load();
												setData(fresh);
												if (alarms.supported) await sync(fresh);
												setUndo({
													page,
													run: () => service.settings(fresh.prefs, before),
												});
											})
										}
									/>
								)}
								<Words muted>
									Sign out clears drafts and chat on this phone. Local check-ins
									are cancelled.
								</Words>
								{confirmExit ? (
									<>
										<Button
											label="Keep working"
											press={() => setConfirmExit(false)}
										/>
										<Button
											label="Discard and sign out"
											disabled={busy}
											press={signOut}
										/>
									</>
								) : (
									<Button
										label="Sign out"
										disabled={busy}
										press={
											Object.values(writing).some(Boolean) ||
											compose.capture ||
											compose.coach ||
											compose.cards.some((card) => card.edit !== undefined)
												? () => setConfirmExit(true)
												: signOut
										}
									/>
								)}
							</>
						)}
					</>
				)}
				{pinned && navigation}
			</ScrollView>
			{taskPage && help === undefined && (
				<TaskStatus
					key={page}
					scroll={statusScroll}
					actions={
						reloadButton || undoButton || retryButton ? (
							<>
								{reloadButton}
								{undoButton}
								{retryButton}
							</>
						) : null
					}
				>
					{feedback}
				</TaskStatus>
			)}
			{!pinned && navigation}
		</View>
	);
	return (
		<View
			ref={room.frame}
			collapsable={false}
			style={{ flex: 1 }}
			onLayout={room.measure}
		>
			{content}
		</View>
	);
}

// Reserve the largest status shown on this page. The list can get shorter
// from the bottom, but clearing a message cannot pull its last row down.
function TaskStatus({
	children,
	actions,
	scroll,
}: {
	children: ReactNode;
	actions: ReactNode;
	scroll: Ref<ScrollView>;
}) {
	// Reserve the action row before the first tap. Only text may grow into
	// space previously occupied by tasks, even when two actions are available.
	const buttonHeight = 50;
	const [height, reserve] = useState(buttonHeight);
	const s = useStyles();
	return (
		<ScrollView
			ref={scroll}
			testID="task-status"
			style={{ flexGrow: 0, flexShrink: 1 }}
			keyboardShouldPersistTaps="handled"
		>
			<View
				style={[s.frame, { paddingHorizontal: 8, minHeight: height }]}
				onLayout={(event) => {
					const next = Math.ceil(event.nativeEvent.layout.height);
					reserve((old) => Math.max(old, next));
				}}
			>
				<View style={{ flexGrow: 1 }}>{children}</View>
				{actions && (
					<ScrollView
						horizontal
						keyboardShouldPersistTaps="handled"
						style={{ height: buttonHeight, flexGrow: 0, flexShrink: 0 }}
						contentContainerStyle={{
							flexGrow: 1,
							justifyContent: "space-evenly",
						}}
					>
						{actions}
					</ScrollView>
				)}
			</View>
		</ScrollView>
	);
}

function StatusText({ text, failed }: { text: string; failed?: boolean }) {
	const s = useStyles();
	useEffect(() => {
		if (Platform.OS === "ios") AccessibilityInfo.announceForAccessibility(text);
	}, [text]);
	return (
		<Text
			style={s.text}
			accessibilityRole={Platform.OS === "web" && failed ? "alert" : undefined}
			accessibilityLiveRegion={
				Platform.OS === "web" && failed ? undefined : "polite"
			}
		>
			{text}
		</Text>
	);
}
