import { type Href, router, useLocalSearchParams } from 'expo-router';
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Compass,
} from 'lucide-react-native';
import { type ReactNode, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import {
  type Code,
  errorCode,
  type Resource,
  type Rows,
} from '@/lib/flow/types';
import { textDirection } from '@/lib/v3/i18n';
import { useFlow } from './App';
export function go(path: string) {
  router.push(path as Href);
}
export function back() {
  if (router.canGoBack()) router.back();
  else router.replace('/today');
}
export function useId(name = 'id') {
  const params = useLocalSearchParams();
  const id = params[name];
  return typeof id === 'string' ? id : '';
}
export function Mark({ size = 30 }: { size?: number }) {
  const { c } = useFlow();
  return (
    <Svg width={size} height={size} viewBox="0 0 36 36">
      <Path
        fill={c.accent}
        d="M1 16C5 16 8 3 15 3h18l-4 7H17C11 10 9 20 1 20Zm4 9c7 0 9-11 15-11h8l-4 7h-3c-5 0-7 10-16 10Z"
      />
    </Svg>
  );
}
type Tone =
  | 'title'
  | 'heading'
  | 'muted'
  | 'accent'
  | 'danger'
  | 'body'
  | 'small';
export function T({
  children,
  tone = 'body',
}: {
  children: ReactNode;
  tone?: Tone;
}) {
  const { device, c, lang } = useFlow();
  const big = tone === 'title' || tone === 'heading';
  const size =
    {
      title: 34,
      heading: 21,
      muted: 15,
      small: 13,
      accent: 16,
      danger: 16,
      body: 17,
    }[tone] * (device.largeText ? 1.18 : 1);
  const dir =
    typeof children === 'string'
      ? textDirection(children, lang === 'he' ? 'rtl' : 'ltr')
      : lang === 'he'
        ? 'rtl'
        : 'ltr';
  return (
    <Text
      accessibilityRole={big ? 'header' : undefined}
      selectable={!big}
      style={{
        color:
          tone === 'muted' || tone === 'small'
            ? c.inkMuted
            : tone === 'danger'
              ? c.danger
              : tone === 'accent'
                ? c.accent
                : c.ink,
        fontSize: size,
        lineHeight: size * (device.readingMode ? 1.75 : big ? 1.2 : 1.45),
        fontWeight: big || tone === 'accent' ? '600' : '400',
        fontFamily:
          big && !device.readingMode
            ? Platform.OS === 'ios'
              ? 'Georgia'
              : 'serif'
            : undefined,
        letterSpacing: device.readingMode ? 0.7 : 0,
        writingDirection: dir,
        textAlign: dir === 'rtl' ? 'right' : 'left',
        flexShrink: 1,
      }}
    >
      {children}
    </Text>
  );
}
export function Row({ children }: { children: ReactNode }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        gap: 8,
        alignItems: 'center',
        flexWrap: 'wrap',
      }}
    >
      {children}
    </View>
  );
}
export function Card({
  children,
  wash = false,
}: {
  children: ReactNode;
  wash?: boolean;
}) {
  const { c } = useFlow();
  return (
    <View
      style={{
        padding: 16,
        gap: 12,
        borderRadius: 20,
        backgroundColor: wash ? c.accentWash : c.paper,
        borderColor: c.line,
        borderWidth: wash ? 0 : 1,
      }}
    >
      {children}
    </View>
  );
}
type ButtonProps = {
  label: string;
  onPress: () => unknown;
  primary?: boolean;
  danger?: boolean;
  selected?: boolean;
  disabled?: boolean;
  name?: string;
  icon?: ReactNode;
};
export function A({
  label,
  onPress,
  primary,
  danger,
  selected,
  disabled,
  name,
  icon,
}: ButtonProps) {
  const { c, busy, run, device } = useFlow();
  const [focus, set] = useState(false);
  const dim = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name ?? label}
      accessibilityState={{ disabled: dim, selected }}
      aria-pressed={Platform.OS === 'web' ? selected : undefined}
      disabled={dim}
      onFocus={() => set(true)}
      onBlur={() => set(false)}
      onPress={() => void run(async () => onPress())}
      style={({ pressed }) => ({
        minHeight: 46,
        maxWidth: '100%',
        justifyContent: 'center',
        alignItems: 'center',
        flexDirection: 'row',
        gap: 6,
        borderRadius: 15,
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderColor: focus ? c.info : selected ? c.accent : 'transparent',
        borderWidth: 2,
        backgroundColor: primary
          ? c.accent
          : selected
            ? c.accentWash
            : danger
              ? c.dangerWash
              : c.hover,
        opacity: dim ? 0.55 : pressed ? 0.76 : 1,
      })}
    >
      {icon}
      <Text
        style={{
          flexShrink: 1,
          color: primary
            ? c.onAccent
            : danger
              ? c.danger
              : selected
                ? c.accent
                : c.ink,
          fontWeight: '600',
          fontSize: device.largeText ? 18 : 15,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
export function Go({
  href,
  label,
  primary,
}: {
  href: string;
  label: string;
  primary?: boolean;
}) {
  return <A label={label} primary={primary} onPress={() => go(href)} />;
}
export function LinkRow({
  title,
  detail,
  href,
  onPress,
}: {
  title: string;
  detail?: string;
  href?: string;
  onPress?: () => void;
}) {
  const { c, lang, busy } = useFlow();
  const [focus, setFocus] = useState(false);
  const Chevron = lang === 'he' ? ChevronLeft : ChevronRight;
  return (
    <Pressable
      accessibilityRole="link"
      onFocus={() => setFocus(true)}
      onBlur={() => setFocus(false)}
      accessibilityLabel={title}
      disabled={busy}
      onPress={onPress ?? (() => go(href!))}
      style={({ pressed }) => ({
        paddingVertical: 12,
        minHeight: 52,
        borderBottomWidth: 1,
        borderColor: c.line,
        backgroundColor: focus ? c.infoWash : pressed ? c.hover : undefined,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
      })}
    >
      <View style={{ flex: 1 }}>
        <T>{title}</T>
        {detail ? <T tone="muted">{detail}</T> : null}
      </View>
      <Chevron size={19} color={c.inkMuted} />
    </Pressable>
  );
}
export function Pick<V extends string>({
  values,
  value,
  set,
  labels,
}: {
  values: readonly V[];
  value?: V | null;
  set: (v: V) => void;
  labels?: readonly string[];
}) {
  return (
    <Row>
      {values.map((v, i) => (
        <A
          key={v}
          label={labels?.[i] ?? v}
          selected={value === v}
          onPress={() => set(v)}
        />
      ))}
    </Row>
  );
}
export function Field({
  label,
  value,
  set,
  lines = false,
  ltr = false,
  ...props
}: Omit<TextInputProps, 'value' | 'onChangeText'> & {
  label: string;
  value: string;
  set: (s: string) => void;
  lines?: boolean;
  ltr?: boolean;
}) {
  const { c, device, lang, busy } = useFlow();
  const [focus, highlight] = useState(false);
  const dir = ltr ? 'ltr' : textDirection(value, lang === 'he' ? 'rtl' : 'ltr');
  return (
    <View style={{ gap: 6 }}>
      <T tone="muted">{label}</T>
      <TextInput
        {...props}
        accessibilityLabel={label}
        editable={!busy}
        value={value}
        onChangeText={set}
        onFocus={() => highlight(true)}
        onBlur={() => highlight(false)}
        multiline={lines}
        placeholderTextColor={c.inkSubtle}
        selectionColor={c.accent}
        style={{
          minHeight: lines ? 120 : 50,
          padding: 12,
          borderRadius: 13,
          borderWidth: focus ? 2 : 1,
          borderColor: focus ? c.info : c.lineControl,
          backgroundColor: c.paper,
          color: c.ink,
          fontSize: device.largeText ? 20 : 17,
          lineHeight: device.readingMode ? 34 : 25,
          textAlignVertical: lines ? 'top' : 'center',
          direction: dir,
          writingDirection: dir,
          textAlign: dir === 'rtl' ? 'right' : 'left',
        }}
      />
    </View>
  );
}
export function Empty({ children }: { children?: ReactNode }) {
  const { t } = useFlow();
  return (
    <T tone="muted">
      {children ?? t('Nothing here yet.', 'עדיין אין פריטים.')}
    </T>
  );
}
export function Missing() {
  const { t } = useFlow();
  return (
    <Card>
      <T>{t('This item is unavailable.', 'הפריט אינו זמין.')}</T>
      <A label={t('Go back', 'חזרה')} onPress={back} />
    </Card>
  );
}
export function Loading() {
  const { c, t } = useFlow();
  return (
    <ActivityIndicator
      accessibilityLabel={t('Loading', 'בטעינה')}
      color={c.accent}
      size="large"
    />
  );
}
function errorText(code: Code, t: ReturnType<typeof useFlow>['t']) {
  switch (code) {
    case 'invalid-code':
      return t(
        'Check the six digits or request a new code.',
        'בדקו את שש הספרות או בקשו קוד חדש.'
      );
    case 'invalid-email':
      return t('Check the email address.', 'בדקו את כתובת הדוא״ל.');
    case 'validation':
      return t('Check the fields and try again.', 'בדקו את השדות ונסו שוב.');
    case 'expired':
      return t('The time to undo has passed.', 'הזמן לביטול חלף.');
    case 'unconfirmed':
      return t(
        'Save unconfirmed. Check your records before trying again.',
        'השמירה לא אושרה. בדקו את הרשומות לפני ניסיון נוסף.'
      );
    case 'rate-limit':
      return t(
        'Please wait before trying again.',
        'נא להמתין לפני ניסיון נוסף.'
      );
    case 'missing':
    case 'conflict':
    case 'stale':
      return t(
        'This record changed. Reopen it to see the latest version.',
        'הרשומה השתנתה. פתחו שוב לצפייה בגרסה העדכנית.'
      );
    default:
      return t('Unavailable right now. Try again.', 'לא זמין כרגע. נסו שוב.');
  }
}
export function Feedback() {
  const { error, t, busy, setError, undo, restore, c } = useFlow();
  if (!error && !busy && !undo.length) return null;
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{ backgroundColor: c.paper, padding: 10, gap: 6 }}
    >
      {busy ? (
        <Loading />
      ) : error ? (
        <Row>
          <T tone="danger">{errorText(error, t)}</T>
          <A label={t('Close', 'סגירה')} onPress={() => setError(undefined)} />
        </Row>
      ) : (
        <Row>
          <T tone="muted">{t('Change saved', 'השינוי נשמר')}</T>
          <A label={t('Undo', 'ביטול')} onPress={() => restore(undo[0])} />
        </Row>
      )}
    </View>
  );
}
export function Page({
  title,
  children,
  tab = false,
  publicPage = false,
}: {
  title: string;
  children: ReactNode;
  tab?: boolean;
  publicPage?: boolean;
}) {
  const { c, t, local, lang, gate } = useFlow();
  const Arrow = lang === 'he' ? ArrowRight : ArrowLeft;
  return (
    <SafeAreaView
      edges={
        tab ? ['top', 'left', 'right'] : ['top', 'left', 'right', 'bottom']
      }
      style={{ flex: 1, backgroundColor: c.ground }}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            maxWidth: 650,
            width: '100%',
            alignSelf: 'center',
            padding: 18,
            gap: 16,
            paddingBottom: 40,
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            {tab || publicPage ? (
              <Row>
                <Mark />
                <T tone="accent">Tempo Flow</T>
              </Row>
            ) : (
              <A
                label={t('Back', 'חזרה')}
                icon={<Arrow color={c.ink} size={17} />}
                onPress={back}
              />
            )}
            {local ? <T tone="small">{t('Practice', 'תרגול')}</T> : null}
            {!publicPage && gate === 'ready' ? (
              <A
                label={t('Explore', 'גילוי')}
                icon={<Compass size={17} color={c.ink} />}
                onPress={() => go('/explore')}
              />
            ) : null}
          </View>
          <T tone="title">{title}</T>
          {children}
        </ScrollView>
        <Feedback />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
export function Read<K extends Resource>({
  keys,
  children,
}: {
  keys: readonly K[];
  children: (rows: Pick<Rows, K>) => ReactNode;
}) {
  const { api, t, versions, revision, run } = useFlow();
  const [data, store] = useState<Pick<Rows, K>>();
  const [failed, mark] = useState(false);
  const [attempt, retry] = useState(0);
  const request = JSON.stringify({
    keys,
    attempt,
    revision,
    versions: keys.map((k) => versions[k]),
  });
  useEffect(() => {
    let active = true;
    mark(false);
    const { keys: list } = JSON.parse(request) as { keys: K[] };
    Promise.all(list.map(async (k) => [k, await api.list(k)] as const))
      .then((pairs) => {
        if (active) store(Object.fromEntries(pairs) as Pick<Rows, K>);
      })
      .catch((e) => {
        if (!active) return;
        mark(true);
        if (['session', 'approval', 'forbidden'].includes(errorCode(e)))
          void run(async () => {
            throw e;
          });
      });
    return () => {
      active = false;
    };
  }, [api, request, run]);
  if (failed)
    return (
      <Card>
        <T>{t('Could not load your data.', 'הטעינה לא הצליחה.')}</T>
        <A
          label={t('Retry', 'ניסיון נוסף')}
          onPress={() => retry(attempt + 1)}
        />
      </Card>
    );
  return data ? <>{children(data)}</> : <Loading />;
}
export function Confirm({
  label,
  action,
}: {
  label: string;
  action: () => Promise<unknown>;
}) {
  const { t } = useFlow();
  const [asked, set] = useState(false);
  return asked ? (
    <Row>
      <A
        danger
        label={t('Confirm', 'אישור')}
        onPress={async () => {
          await action();
          set(false);
        }}
      />
      <A label={t('Cancel', 'ביטול')} onPress={() => set(false)} />
    </Row>
  ) : (
    <A label={label} danger onPress={() => set(true)} />
  );
}

import type { Level } from '@/lib/flow/types';
export function Levels({
  value,
  set,
}: {
  value?: Level | null;
  set: (s: Level) => void;
}) {
  const { t } = useFlow();
  return (
    <Pick
      values={['low', 'medium', 'high'] as const}
      labels={[t('Low', 'נמוכה'), t('Medium', 'בינונית'), t('High', 'גבוהה')]}
      value={value}
      set={set}
    />
  );
}
