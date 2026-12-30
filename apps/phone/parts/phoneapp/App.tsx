import { useEffect, useState, useSyncExternalStore } from "react";
import { Platform, ScrollView, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { connect } from "../../backend";
import { createSession } from "../../session";
import {
	useHelpGate,
	type Warning,
} from "../../../web/components/coach-crisis/Help";
import { workspace } from "./daily";
import { uuid, reminders } from "./device";
import { Help } from "./Help";
import { Button, Field, Print, s, Words } from "./Paper";
import { Day, type Writing } from "./Day";

type Held = { owner: string; writing: Writing };
const tabKey = "tempo:phone:writing:v1";

// The web build hands drafts across a reload in this tab only.
function restoreWriting(): Held | undefined {
	if (Platform.OS !== "web") return;
	try {
		const raw = window.sessionStorage.getItem(tabKey);
		if (!raw) return;
		const saved = JSON.parse(raw);
		if (typeof saved?.owner !== "string" || !saved.writing ||
			typeof saved.writing !== "object" || Array.isArray(saved.writing)) return;
		if (Object.entries(saved.writing).every(([key, value]) =>
			key === "chat" ? Array.isArray(value) && value.every(v => typeof v === "string")
				: typeof value === "string"
		)) return saved;
	} catch {
		// Storage may be disabled. Access checks still preserve the in-memory copy.
	}
}

const endpoint =
	process.env.EXPO_PUBLIC_INSFORGE_URL ??
	(Platform.OS === "android"
		? "http://10.0.2.2:7130"
		: "http://localhost:7130");

export default function App() {
	return (
		<SafeAreaProvider>
			<SafeAreaView style={s.paper}>
				<StatusBar style="dark" />
				<Phone />
			</SafeAreaView>
		</SafeAreaProvider>
	);
}
function Phone() {
	const [phone] = useState(() => connect(endpoint));
	const [session] = useState(() => createSession(phone));
	const state = useSyncExternalStore(session.subscribe, session.state);
	const { screen, busy, error, email, name } = state;
	const [address, setAddress] = useState("");
	const [digits, setDigits] = useState("");
	const [help, setHelp] = useState<Warning | null>();
	const gate = useHelpGate();

	useEffect(() => {
		if (screen !== "code") setDigits("");
	}, [screen]);
	const [held, setHeld] = useState(restoreWriting);
	const current = phone.current();
	const owner = current.status !== "signedOut" ? current.account.user.id : undefined;
	useEffect(() => {
		if (owner && held && held.owner !== owner) setHeld(undefined);
	}, [held, owner]);
	useEffect(() => {
		if (Platform.OS !== "web") return;
		try {
			window.sessionStorage.removeItem(tabKey);
		} catch {
			return;
		}
		if (!held || !Object.values(held.writing).some(Boolean)) return;
		const stash = () => {
			try {
				window.sessionStorage.setItem(tabKey, JSON.stringify(held));
			} catch {
				// Storage may be disabled or full.
			}
		};
		window.addEventListener("pagehide", stash);
		return () => window.removeEventListener("pagehide", stash);
	}, [held]);
	function signOut() {
		setHeld(undefined);
		lostAccess();
	}
	function lostAccess() {
		setAddress("");
		setDigits("");
		gate.reset();
		void session.signOut();
	}
	if (screen === "today" && current.status === "approved" && owner)
		return (
			<Day
				key={owner}
				writing={held?.owner === owner ? held.writing : {}}
				edit={(patch) => setHeld(previous => ({
					owner,
					writing: { ...(previous?.owner === owner ? previous.writing : {}), ...patch },
				}))}
				lostAccess={lostAccess}
				service={workspace(current, uuid)}
				alarms={reminders(current.account.user.id)}
				initialTasks={state.tasks}
				today={phone.today}
				signOut={signOut}
			/>
		);
	const code = screen === "code";
	const title = {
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
					{!code && held && (!owner || held.owner === owner) && Object.values(held.writing).some(Boolean) && (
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
					{screen === "retry" && (
						<Button
							label="Reload"
							lit
							disabled={busy}
							press={session.refresh}
						/>
					)}
					{busy && (
						<Text accessibilityLiveRegion="polite" style={s.text}>
							One moment…
						</Text>
					)}
					{!!error && (
						<Text accessibilityRole="alert" style={s.text}>
							{error}
						</Text>
					)}
					{!code && screen !== "email" && (
						<Button label="Sign out" disabled={busy} press={lostAccess} />
					)}
				</>
			)}
		</ScrollView>
	);
}
