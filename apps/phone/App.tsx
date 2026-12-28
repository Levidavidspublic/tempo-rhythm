import { useEffect, useState, useSyncExternalStore } from "react";
import { Platform, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { selectionAsync } from "expo-haptics";
import { Compose } from "./Compose";
import { connect } from "./backend";
import { Action, Field, Row, usePaper } from "./controls";
import { createSession } from "./session";

const endpoint = process.env.EXPO_PUBLIC_INSFORGE_URL;
const web = process.env.EXPO_PUBLIC_TEMPO_URL;
if (!__DEV__ && Platform.OS !== "web" && (!endpoint?.trim() || !web?.trim())) {
  throw new Error("Missing phone service addresses in the native bundle");
}

export default function App() {
  const [session] = useState(() => createSession(connect(
    endpoint ?? (Platform.OS === "android" ? "http://10.0.2.2:7130" : "http://localhost:7130"),
    undefined,
    web ?? (Platform.OS === "android" ? "http://10.0.2.2:3000" : "http://localhost:3000"),
  )));
  const { screen, email, name, busy, error, tasks } = useSyncExternalStore(session.subscribe, session.state);
  useEffect(() => { if (Platform.OS !== "web") void session.resume(); }, [session]);
  const wide = useWindowDimensions().width >= 860 && screen === "today";
  const [address, setAddress] = useState("");
  const [code, setCode] = useState("");
  const c = usePaper();
  const enteringCode = screen === "code";
  const signingIn = screen === "email" || enteringCode;
  const firstTime = screen === "name";
  const waiting = screen === "waiting";
  const label = enteringCode ? "Six-digit code" : "Email address";
  const title = screen === "offline" ? "Open Tempo" : signingIn ? enteringCode ? "Check your email" : "Sign in"
    : firstTime ? "Welcome" : waiting ? "Waiting for approval" : "Today";
  const submit = async () => {
    if (enteringCode) {
      await session.verify(code);
      if (session.state().screen !== "code") setCode("");
    } else void session.request(address);
  };
  const body = { fontFamily: Platform.OS === "web" ? '"Source Sans 3", sans-serif' : undefined, fontSize: 17, lineHeight: 25, color: c.ink };
  const hint = { ...body, color: c.inkMuted };
  const done = tasks.filter((task) => task.done).length;
  return <SafeAreaProvider>
    <SafeAreaView style={{ flex: 1, backgroundColor: c.ground }}>
      <StatusBar style="auto" />
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ alignItems: "center", padding: 20, paddingTop: 60 }}>
        <View style={{ width: "100%", maxWidth: signingIn || firstTime || waiting ? 460 : wide ? 1080 : 680, gap: 20 }}>
          <Text style={{ ...body, color: c.accent, fontWeight: "700" }}>Tempo</Text>
          <View style={{ flexDirection: wide ? "row" : "column", gap: 18, alignItems: wide ? "flex-start" : "stretch" }}>
          <View style={{ ...(wide && { width: "40%" }), backgroundColor: c.paper, padding: 24, borderRadius: 16, gap: 18 }}>
            <Text accessibilityRole="header" style={{ fontFamily: Platform.OS === "web" ? "Newsreader, serif" : "serif", fontSize: 36, color: c.ink }}>{title}</Text>
            {screen === "offline" ? <Action label="Try again" disabled={busy} press={session.resume} /> : signingIn ? <>
              <Text style={hint}>{enteringCode ? "Enter the code we sent to " + email + "." :
                "We’ll send you a code to open your day."}</Text>
              <View style={{ gap: 8 }}>
                <Text style={body}>{label}</Text>
                <Field key={label} label={label} code={enteringCode} disabled={busy} error={error}
                  value={enteringCode ? code : address} change={enteringCode ? setCode : setAddress} submit={submit} />
              </View>
              <Action primary label={enteringCode ? "Sign in" : "Send code"} press={submit}
                disabled={busy || !(enteringCode ? code : address).trim()} />
              {enteringCode && <>
                <Action label="Send another code" disabled={busy} press={async () => { await session.request(email); if (!session.state().error) setCode(""); }} />
                <Action label="Change email" disabled={busy} press={() => { setCode(""); session.back(); }} />
              </>}
            </> : firstTime ? <>
              <View style={{ gap: 8 }}>
                <Text style={body}>What should we call you?</Text>
                <Field label="What should we call you?" name code={false} disabled={busy} error={error}
                  value={name} change={session.rename} submit={session.start} />
              </View>
              <Action primary label="Start my day" disabled={busy || !name.trim()} press={session.start} />
            </> : waiting ?
              <Text style={hint}>Your email is confirmed. Sign in again once your account is approved.</Text>
            : <>
              {screen === "today" && <>
                <Text style={hint} accessibilityLiveRegion="polite">{tasks.length ?
                  done + " of " + tasks.length + " done" : "Write down a thought to start your list."}</Text>
                {tasks.map((task) => <View key={task.id} style={{ borderTopWidth: 1, borderColor: c.line }}>
                  <Row task={task} disabled={busy} press={async () => {
                    await session.tick(task.id);
                    if (Platform.OS !== "web" && !task.done && session.state().tasks.some((t) => t.id === task.id && t.done))
                      void selectionAsync().catch(() => {});
                  }} />
                </View>)}
              </>}
              <Action label="Reload" disabled={busy} press={session.refresh} />
            </>}
            {busy && <Text accessibilityLiveRegion="polite" style={hint}>One moment…</Text>}
            {!!error && <Text nativeID="problem" accessibilityRole="alert" style={body}>{error}</Text>}
            {!signingIn && <Action label="Sign out" disabled={busy} press={() => {
              setAddress(""); setCode(""); void session.signOut();
            }} />}
          </View>
          {screen === "today" && <Compose session={session} />}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  </SafeAreaProvider>;
}
