import { useEffect, useState, useSyncExternalStore } from "react";
import { Platform, ScrollView, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { connect } from "./backend";
import { createSession } from "./session";
import { useHelpGate, type Warning } from "../web/components/coach-crisis/Help";
import { workspace } from "./parts/phoneapp/daily";
import {
	uuid,
	reminders,
	clearReminders,
	restoreReminders,
} from "./parts/phoneapp/device";
import { Help } from "./parts/phoneapp/Help";
import { Button, Field, Print, useStyles, Words } from "./parts/phoneapp/Paper";
import { Day } from "./parts/phoneapp/Day";

import { drafts } from "./drafts";
import { writingStore } from "./vault";
import { usePaper } from "./controls";
const storage = (owner: string) => drafts(writingStore, owner);
const web = process.env.EXPO_PUBLIC_TEMPO_URL;
if (
	!__DEV__ &&
	Platform.OS !== "web" &&
	(!process.env.EXPO_PUBLIC_INSFORGE_URL?.trim() || !web?.trim())
)
	throw Error("Missing phone service addresses in the native bundle");

const endpoint =
	process.env.EXPO_PUBLIC_INSFORGE_URL ??
	(Platform.OS === "android"
		? "http://10.0.2.2:7130"
		: "http://localhost:7130");

export default function App() {
	return (
		<SafeAreaProvider>
			<SafeAreaView style={{ flex: 1, backgroundColor: usePaper().paper }}>
				<StatusBar style="auto" />
				<Phone />
			</SafeAreaView>
		</SafeAreaProvider>
	);
}
function Phone() {
	const [phone] = useState(() =>
		connect(
			endpoint,
			undefined,
			web ??
				(Platform.OS === "android"
					? "http://10.0.2.2:3000"
					: "http://localhost:3000"),
		),
	);
	const [session] = useState(() =>
		createSession(phone, storage, clearReminders),
	);
	const state = useSyncExternalStore(session.subscribe, session.state);
	const { screen, busy, error, email, name } = state;
	const [address, setAddress] = useState("");
	const [digits, setDigits] = useState("");
	const [help, setHelp] = useState<Warning | null>();
	const gate = useHelpGate();
	const [held, setHeld] = useState<string>();

	useEffect(() => {
		if (screen !== "code") setDigits("");
		if (screen === "today") {
			setAddress("");
			setHeld(undefined);
		}
	}, [screen]);

	const s = useStyles();
	useEffect(() => {
		void session.resume()?.then(() => {
			if (
				!session.state().reminderWarning &&
				["today", "offline", "retry"].includes(session.state().screen)
			)
				void restoreReminders()?.catch(() => {});
		});
	}, [session]);
	useEffect(() => {
		if (busy || (screen !== "offline" && screen !== "retry")) return;
		const timer = setTimeout(
			() => void (screen === "offline" ? session.resume() : session.refresh()),
			10000,
		);
		return () => clearTimeout(timer);
	}, [session, busy, screen]);
	const current = phone.current();
	const owner =
		current.status !== "signedOut" ? current.account.user.id : undefined;
	function signOut() {
		setHeld(undefined);
		exit(false);
	}
	function exit(preserveDrafts: boolean) {
		setAddress("");
		setDigits("");
		gate.reset();
		void session.signOut(preserveDrafts);
	}
	if (screen === "today" && current.status === "approved" && owner)
		return (
			<Day
				key={owner}
				session={session}
				storage={storage(owner)}
				lostAccess={() => {
					setHeld(owner);
					exit(true);
				}}
				service={workspace(current, uuid)}
				renew={phone.withRenewal}
				current={phone.current}
				flow={phone.flow}
				alarms={reminders(current.account.user.id)}
				initialTasks={state.tasks}
				today={phone.today}
				signOut={signOut}
			/>
		);
	const code = screen === "code";
	const title = {
		offline: "Open Tempo",
		email: "Sign in",
		code: "Check your email",
		name: "Welcome",
		waiting: "Waiting for approval",
		retry: "Try again",
		today: "Sign in",
	}[screen];
	const ready = code ? /^[0-9]{6}$/.test(digits) : !!address.trim();
	const submit = () => {
		if (!ready || busy) return;
		if (code) void session.verify(digits);
		else void session.request(address);
	};
	function start() {
		const issue = gate.read(name);
		if (issue) setHelp(issue);
		else void session.start();
	}
	return (
		<ScrollView
			keyboardShouldPersistTaps="handled"
			automaticallyAdjustKeyboardInsets
			contentContainerStyle={[s.frame, s.stack]}
		>
			<View style={s.row}>
				<Words>Tempo</Words>
				<Button label="Get help" press={() => setHelp(null)} />
			</View>
			{help !== undefined ? (
				<Help
					he={/[א-ת]/.test(name)}
					hint={help?.hint}
					close={() => {
						gate.close(help);
						setHelp(undefined);
					}}
				/>
			) : (
				<>
					<Print />
					<Text accessibilityRole="header" style={s.title}>
						{title}
					</Text>
					{!code && held && (!owner || held === owner) && (
						<Words>
							{screen === "email"
								? "Your words are still here. Sign in again."
								: "Your words are still here. Signing out will keep them for you."}
						</Words>
					)}
					{(screen === "email" || code) && (
						<>
							<Words muted>
								{code
									? "Enter the six digits sent to " + email + "."
									: "We’ll email you a code to open your day."}
							</Words>
							<Field
								key={screen}
								label={code ? "Six-digit code" : "Email address"}
								busy={busy}
								value={code ? digits : address}
								change={code ? setDigits : setAddress}
								submit={submit}
							/>
							<Button
								lit
								disabled={busy || !ready}
								press={submit}
								label={code ? "Sign in" : "Send code"}
							/>
							{code && (
								<>
									<Button
										label="Send another code"
										disabled={busy}
										press={async () => {
											await session.request(email);
											if (!session.state().error) setDigits("");
										}}
									/>
									<Button
										label="Change email"
										disabled={busy}
										press={session.back}
									/>
								</>
							)}
						</>
					)}
					{screen === "name" && (
						<>
							<Field
								label="What should we call you?"
								busy={busy}
								change={(v) => {
									gate.reset();
									session.rename(v);
									const issue = gate.read(v);
									if (issue && !issue.hint) setHelp(issue);
								}}
								value={name}
								submit={start}
							/>
							<Button
								label="Start my day"
								lit
								disabled={busy || !name.trim()}
								press={start}
							/>
						</>
					)}
					{screen === "waiting" && (
						<Words>
							Your email is confirmed. Sign in again once your account is
							approved.
						</Words>
					)}
					{(screen === "retry" || screen === "offline") && (
						<Button
							label={screen === "offline" ? "Try again" : "Reload"}
							lit
							disabled={busy}
							press={screen === "offline" ? session.resume : session.refresh}
						/>
					)}
					{busy && (
						<Text accessibilityLiveRegion="polite" style={s.text}>
							One moment…
						</Text>
					)}
					{state.reminderWarning && (
						<Text accessibilityRole="alert" style={s.text}>
							{state.reminderWarning}
						</Text>
					)}
					{!!error && (
						<Text accessibilityRole="alert" style={s.text}>
							{error}
						</Text>
					)}
					{!code && screen !== "email" && (
						<Button
							label="Sign out"
							disabled={busy}
							press={() =>
								exit(!!held || screen === "offline" || screen === "retry")
							}
						/>
					)}
				</>
			)}
		</ScrollView>
	);
}
