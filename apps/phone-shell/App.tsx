import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BackHandler,
  KeyboardAvoidingView,
  Linking as NativeLinking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { WebView, type WebViewNavigation } from "react-native-webview";
import { decideLink, parseHome } from "./src/address";
import { acceptBridge } from "./src/bridge";
import { DRAFT_KEY, mergeDrafts } from "./src/drafts";
import { bridgeScript, clearLocalScript, fillShareScript, restoreScript } from "./src/injected";
import {
  ID_PREFIX,
  lockScreenContent,
  noticeTarget,
  planReminders,
  syncPlan,
  taskPath,
  type ReachItem,
  type ReachSettings,
} from "./src/notifications";
import {
  HELP_LINES,
  LOADING_BODY,
  LOADING_TITLE,
  OFFLINE_BODY,
  OFFLINE_TITLE,
} from "./src/offline";
import { openShare, type SharePayload } from "./src/share";
import {
  SHARE_KEY,
  clearHeldShare,
  holdShare,
  offerShare,
  shareReady,
  type ShareHold,
} from "./src/share-hold";
import { clearOnSignOut, isAuthPath, pathOf, signedOut } from "./src/signout";

const development = typeof __DEV__ !== "undefined" ? __DEV__ : false;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

async function readShare(): Promise<SharePayload | null> {
  try {
    const module = require("./modules/share-intent") as {
      takeShare?: () => Promise<SharePayload | null>;
    };
    return (await module.takeShare?.()) ?? null;
  } catch {
    return null;
  }
}

export default function App() {
  const home = useMemo(() => {
    try {
      return parseHome(process.env.EXPO_PUBLIC_TEMPO_URL, development);
    } catch (error) {
      return error instanceof Error ? error : new Error("Missing EXPO_PUBLIC_TEMPO_URL.");
    }
  }, []);
  const web = useRef<WebView>(null);
  const pageUrl = useRef("");
  const loaded = useRef(false);
  const drafts = useRef<Record<string, string>>({});
  const shareHold = useRef<ShareHold | null>(null);
  const [canGoBack, setCanGoBack] = useState(false);
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(true);
  const [startUrl, setStartUrl] = useState<string | null>(null);

  const homeOk = !(home instanceof Error);
  const scheme = useColorScheme();
  const dark = scheme === "dark";

  useEffect(() => {
    if (!homeOk) return;
    setStartUrl((home as { href: string }).href || (home as { origin: string }).origin);
    void AsyncStorage.getItem(DRAFT_KEY).then((raw) => {
      if (!raw) return;
      try {
        drafts.current = JSON.parse(raw) as Record<string, string>;
      } catch {
        drafts.current = {};
      }
    });
    void AsyncStorage.getItem(SHARE_KEY).then((raw) => {
      if (!raw || shareHold.current) return;
      shareHold.current = holdShare(raw);
    });
    void readShare().then((payload) => {
      if (!payload || home instanceof Error) return;
      const open = openShare(payload);
      if (!open) return;
      shareHold.current = holdShare(open.fill);
      void AsyncStorage.setItem(SHARE_KEY, open.fill);
    });
  }, [home, homeOk]);

  const offerHeldShare = useCallback((url: string) => {
    if (home instanceof Error || !shareHold.current) return;
    const next = offerShare(shareHold.current, url);
    shareHold.current = next;
    if (!next?.offered) return;
    if (pathOf(url) !== "/brain-dump") {
      const capture = `${home.origin}/brain-dump`;
      setStartUrl(capture);
      web.current?.injectJavaScript(`location.assign(${JSON.stringify(capture)}); true;`);
      return;
    }
    const fill = shareReady(next, url);
    if (fill) web.current?.injectJavaScript(fillShareScript(fill));
  }, [home]);

  const persistDrafts = useCallback(async (fields: Record<string, string>) => {
    drafts.current = mergeDrafts(drafts.current, fields);
    await AsyncStorage.setItem(DRAFT_KEY, JSON.stringify(drafts.current));
  }, []);

  const clearPerson = useCallback(async () => {
    const plan = clearOnSignOut();
    if (plan.drafts) {
      drafts.current = {};
      await AsyncStorage.removeItem(DRAFT_KEY);
    }
    if (plan.notifications) {
      const scheduled = await Notifications.getAllScheduledNotificationsAsync();
      await Promise.all(
        scheduled
          .filter((row) => row.identifier.startsWith(ID_PREFIX))
          .map((row) => Notifications.cancelScheduledNotificationAsync(row.identifier)),
      );
      await Notifications.dismissAllNotificationsAsync();
    }
    if (plan.webStorage) web.current?.injectJavaScript(clearLocalScript());
    if (plan.cache) web.current?.clearCache?.(true);
    if (plan.share) {
      shareHold.current = clearHeldShare();
      await AsyncStorage.removeItem(SHARE_KEY);
    }
  }, []);

  const applyReminders = useCallback(async (items: ReachItem[], settings: ReachSettings | null) => {
    const planned = planReminders(items, settings, Date.now());
    const current = (await Notifications.getAllScheduledNotificationsAsync())
      .filter((row) => row.identifier.startsWith(ID_PREFIX))
      .map((row) => ({
        id: row.identifier,
        at: typeof row.trigger === "object" && row.trigger && "value" in row.trigger
          ? Number((row.trigger as { value?: number }).value)
          : 0,
      }));
    const diff = syncPlan(current, planned);
    if (diff.schedule.length) {
      const permission = await Notifications.getPermissionsAsync();
      if (!permission.granted) {
        const asked = await Notifications.requestPermissionsAsync();
        if (!asked.granted) return;
      }
    }
    for (const id of diff.cancel) await Notifications.cancelScheduledNotificationAsync(id);
    const lock = lockScreenContent();
    for (const row of diff.schedule) {
      await Notifications.scheduleNotificationAsync({
        identifier: row.id,
        content: {
          title: lock.title,
          body: lock.body,
          data: { taskId: row.taskId },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(Math.max(row.at, Date.now() + 1000)),
        },
      });
    }
  }, []);

  useEffect(() => {
    const openNotice = (response: Notifications.NotificationResponse | null) => {
      if (!response || home instanceof Error) return;
      const taskId = noticeTarget(
        response.notification.request.identifier,
        response.notification.request.content.data?.taskId,
      );
      if (!taskId) return;
      const next = home.origin + taskPath(taskId);
      setLoading(true);
      setStartUrl(next);
      web.current?.injectJavaScript(`location.assign(${JSON.stringify(next)}); true;`);
    };
    void Notifications.getLastNotificationResponseAsync().then(openNotice);
    const sub = Notifications.addNotificationResponseReceivedListener(openNotice);
    return () => sub.remove();
  }, [home]);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (canGoBack) {
        web.current?.goBack();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [canGoBack]);

  const openOutside = useCallback(async (url: string) => {
    await NativeLinking.openURL(url);
  }, []);

  if (home instanceof Error) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={[styles.screen, dark ? styles.screenDark : null]}>
          <Text style={[styles.title, dark ? styles.textDark : null]}>Tempo</Text>
          <Text style={[styles.body, dark ? styles.textDark : null]}>{home.message}</Text>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={[styles.screen, dark ? styles.screenDark : null]} edges={["top", "right", "bottom", "left"]}>
        <StatusBar style="auto" />
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          {startUrl ? (
            <WebView
              ref={web}
              source={{ uri: startUrl }}
              style={offline ? styles.hidden : styles.flex}
              originWhitelist={["*"]}
              sharedCookiesEnabled
              thirdPartyCookiesEnabled={false}
              domStorageEnabled
              javaScriptEnabled
              setSupportMultipleWindows={false}
              allowsInlineMediaPlayback
              mediaPlaybackRequiresUserAction
              mediaCapturePermissionGrantType="grantIfSameHostElsePrompt"
              injectedJavaScriptBeforeContentLoaded={bridgeScript(home, development)}
              injectedJavaScriptBeforeContentLoadedForMainFrameOnly
              onShouldStartLoadWithRequest={(request) => {
                const decision = decideLink(request.url, home, development);
                if (decision === "inside") return true;
                if (decision === "browser" || decision === "external") {
                  void openOutside(request.url);
                }
                return false;
              }}
              onNavigationStateChange={(nav: WebViewNavigation) => {
                if (signedOut(pageUrl.current, nav.url)) void clearPerson();
                pageUrl.current = nav.url;
                setCanGoBack(nav.canGoBack);
                if (!isAuthPath(pathOf(nav.url))) offerHeldShare(nav.url);
                const decision = decideLink(nav.url, home, development);
                if (decision !== "inside" && nav.url !== "about:blank") {
                  web.current?.stopLoading();
                  if (decision === "browser" || decision === "external") void openOutside(nav.url);
                  if (pageUrl.current) web.current?.injectJavaScript("history.back(); true;");
                }
              }}
              onLoadEnd={() => {
                loaded.current = true;
                setLoading(false);
                setOffline(false);
                web.current?.injectJavaScript(restoreScript(drafts.current));
                if (pageUrl.current) {
                  offerHeldShare(pageUrl.current);
                  if (shareReady(shareHold.current, pageUrl.current)) {
                    shareHold.current = clearHeldShare();
                    void AsyncStorage.removeItem(SHARE_KEY);
                  }
                }
              }}
              onError={() => {
                setLoading(false);
                setOffline(true);
              }}
              onHttpError={(event) => {
                if (event.nativeEvent.statusCode >= 500) setOffline(true);
              }}
              onMessage={(event) => {
                const message = acceptBridge(
                  event.nativeEvent.data,
                  event.nativeEvent.url || pageUrl.current,
                  home,
                  development,
                  true,
                );
                if (!message) return;
                if (message.type === "history") setCanGoBack(message.canGoBack || canGoBack);
                if (message.type === "draft") void persistDrafts(message.fields);
                if (message.type === "signed-out") void clearPerson();
                if (message.type === "reminders") void applyReminders(message.items, message.settings);
              }}
              onFileDownload={({ nativeEvent }) => {
                if (decideLink(nativeEvent.downloadUrl, home, development) === "inside") {
                  void openOutside(nativeEvent.downloadUrl);
                }
              }}
            />
          ) : null}
          {loading && !offline ? (
            <View style={[styles.offline, dark ? styles.screenDark : null]}>
              <Text style={[styles.title, dark ? styles.textDark : null]}>{LOADING_TITLE}</Text>
              <Text style={[styles.body, dark ? styles.textDark : null]}>{LOADING_BODY}</Text>
            </View>
          ) : null}
          {offline ? (
            <View style={[styles.offline, dark ? styles.screenDark : null]}>
              <Text style={[styles.title, dark ? styles.textDark : null]}>{OFFLINE_TITLE}</Text>
              <Text style={[styles.body, dark ? styles.textDark : null]}>{OFFLINE_BODY}</Text>
              {HELP_LINES.map((line) => (
                <Pressable
                  key={line.href}
                  onPress={() => NativeLinking.openURL(line.href)}
                  accessibilityRole="link"
                  accessibilityLabel={line.label}
                >
                  <Text style={styles.link}>{line.label}</Text>
                </Pressable>
              ))}
              <Pressable
                onPress={() => {
                  if (!loaded.current) web.current?.reload();
                  else setOffline(false);
                }}
                accessibilityRole="button"
              >
                <Text style={styles.link}>Try again</Text>
              </Pressable>
            </View>
          ) : null}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#fff" },
  screenDark: { backgroundColor: "#111" },
  textDark: { color: "#f4f4f4" },
  flex: { flex: 1 },
  hidden: { flex: 1, opacity: 0 },
  offline: { ...StyleSheet.absoluteFillObject, justifyContent: "center", padding: 24, gap: 12, backgroundColor: "#fff" },
  title: { fontSize: 22, fontWeight: "600" },
  body: { fontSize: 16, lineHeight: 22 },
  link: { fontSize: 20, textDecorationLine: "underline", minHeight: 44 },
});
