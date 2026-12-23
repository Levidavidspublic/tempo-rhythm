import {
  type Href,
  router,
  useLocalSearchParams,
  usePathname,
} from 'expo-router';
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Compass,
} from 'lucide-react-native';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  type Code,
  errorCode,
  type Resource,
  type Rows,
} from '@/lib/flow/types';
import {
  type as font,
  frame,
  radius,
  shadow,
  size,
  space,
  motion as transition,
} from '@/lib/flow/zen';
import { textDirection } from '@/lib/v3/i18n';
import { useFlow } from './App';
import { Press } from './Press';
import { ZenTabs } from './Tabs';
import { Mark, Mascot, Wash } from './Zen';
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
type Tone =
  | 'title'
  | 'heading'
  | 'muted'
  | 'accent'
  | 'danger'
  | 'body'
  | 'small'
  | 'eyebrow'
  | 'meta'
  | 'label'
  | 'done'
  | 'display';
export function T({
  children,
  tone = 'body',
}: {
  children: ReactNode;
  tone?: Tone;
}) {
  const { device, c, lang } = useFlow();
  const big = tone === 'title' || tone === 'heading' || tone === 'display';
  const mono = tone === 'meta' || tone === 'eyebrow';
  const sz =
    {
      title: 28,
      display: size['2xl'],
      heading: size.xl,
      muted: size.sm,
      small: size.xs,
      accent: size.sm,
      danger: size.sm,
      body: size.md,
      eyebrow: size.xs,
      meta: size.xs,
      label: size.sm,
      done: size.sm,
    }[tone] * (device.largeText ? 1.18 : 1);
  const dir =
    typeof children === 'string'
      ? textDirection(children, lang === 'he' ? 'rtl' : 'ltr')
      : lang === 'he'
        ? 'rtl'
        : 'ltr';
  return (
    <Text
      accessibilityRole={
        tone === 'title' || tone === 'heading' ? 'header' : undefined
      }
      aria-level={tone === 'title' ? 1 : tone === 'heading' ? 2 : undefined}
      selectable={!big}
      style={{
        color:
          tone === 'accent'
            ? c.accent
            : tone === 'done'
              ? c.done
              : tone === 'muted' || tone === 'small' || mono
                ? c.inkMuted
                : c.ink,
        fontSize: sz,
        lineHeight:
          sz * (device.readingMode ? 1.75 : big ? font.heading : font.body),
        fontWeight:
          tone === 'label' || tone === 'danger' || tone === 'accent'
            ? '600'
            : big
              ? '500'
              : '400',
        fontFamily: device.readingMode
          ? font.sans
          : big
            ? font.serif
            : mono
              ? font.mono
              : font.sans,
        letterSpacing:
          lang === 'he'
            ? 0
            : device.readingMode
              ? 0.7
              : sz *
                (big ? font.display : tone === 'eyebrow' ? font.eyebrow : 0),
        textTransform: tone === 'eyebrow' ? 'uppercase' : 'none',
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
        gap: space[2],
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
  bubble = false,
}: {
  children: ReactNode;
  wash?: boolean;
  bubble?: boolean;
}) {
  const { c } = useFlow();
  return (
    <View
      style={{
        padding: space[5],
        gap: space[3],
        borderRadius: radius.lg,
        backgroundColor: bubble ? c.accentWash : c.paper,
        borderColor: wash ? c.lineStrong : c.line,
        borderWidth: 1,
        boxShadow: wash ? shadow.lift : shadow.card,
        marginStart: bubble ? space[6] : 0,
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
  quiet?: boolean;
  segment?: boolean;
  iconOnly?: boolean;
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
  quiet,
  segment,
  iconOnly,
  disabled,
  name,
  icon,
}: ButtonProps) {
  const { c, busy, run, device } = useFlow();
  const [focus, set] = useState(false);
  const dim = disabled || busy;
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={name ?? label}
      accessibilityState={{ disabled: dim, selected }}
      aria-pressed={Platform.OS === 'web' ? selected : undefined}
      disabled={dim}
      onFocus={() => set(true)}
      onBlur={() => set(false)}
      onPress={() => void run(async () => onPress())}
      style={({ pressed }) => ({
        minHeight: primary ? frame.button : frame.target,
        minWidth: frame.target,
        maxWidth: '100%',
        justifyContent: 'center',
        alignItems: 'center',
        flexDirection: 'row',
        gap: space[2],
        borderRadius: segment || iconOnly ? radius.pill : radius.md,
        paddingHorizontal: iconOnly ? 0 : quiet ? space[2] : space[3],
        paddingVertical: space[2],
        outlineWidth: focus ? frame.focus : 0,
        outlineColor: c.accent,
        outlineOffset: frame.offset,
        borderColor:
          quiet || segment || iconOnly
            ? 'transparent'
            : selected
              ? c.accent
              : dim
                ? c.lineStrong
                : primary
                  ? c.accent
                  : c.lineControl,
        borderWidth: 1,
        backgroundColor:
          dim && !quiet
            ? c.sunken
            : primary
              ? c.accent
              : pressed
                ? c.hover
                : selected
                  ? c.accentWash
                  : 'transparent',
        opacity: pressed ? 0.82 : 1,
      })}
    >
      {icon}
      {!iconOnly ? (
        <Text
          style={{
            flexShrink: 1,
            textAlign: 'center',
            fontFamily: font.sans,
            color: dim
              ? c.inkMuted
              : primary
                ? c.onAccent
                : quiet || selected
                  ? c.accent
                  : c.ink,
            fontWeight: '600',
            fontSize: device.largeText ? size.lg : primary ? size.md : size.sm,
            textDecorationLine: quiet || danger ? 'underline' : 'none',
          }}
        >
          {label}
        </Text>
      ) : null}
    </Press>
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
  return (
    <A
      label={label}
      primary={primary}
      quiet={!primary}
      onPress={() => go(href)}
    />
  );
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
    <Press
      accessibilityRole="link"
      onFocus={() => setFocus(true)}
      onBlur={() => setFocus(false)}
      accessibilityLabel={title}
      disabled={busy}
      onPress={onPress ?? (() => go(href!))}
      style={({ pressed }) => ({
        paddingVertical: 12,
        minHeight: 52,
        outlineWidth: focus ? frame.focus : 0,
        outlineColor: c.accent,
        outlineOffset: frame.offset,
        borderBottomWidth: 1,
        borderColor: c.line,
        backgroundColor: focus ? c.accentWash : pressed ? c.hover : undefined,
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
    </Press>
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
  const { c } = useFlow();
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        flexDirection: 'row',
        alignItems: 'center',
        gap: space[2],
        flexWrap: 'wrap',
        padding: space[1],
        borderWidth: 1,
        borderColor: c.line,
        borderRadius: radius.lg,
        maxWidth: '100%',
      }}
    >
      {values.map((v, i) => (
        <A
          key={v}
          segment
          label={labels?.[i] ?? v}
          selected={value === v}
          onPress={() => set(v)}
        />
      ))}
    </View>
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
    <View style={{ gap: space[1] }}>
      <T tone="label">{label}</T>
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
          minHeight: lines ? 128 : frame.button,
          paddingHorizontal: space[3],
          paddingVertical: space[2],
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: c.lineControl,
          outlineWidth: focus ? frame.focus : 0,
          outlineColor: c.accent,
          outlineOffset: frame.offset,
          backgroundColor: c.input,
          fontFamily: font.sans,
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
  const { t } = useFlow();
  return (
    <View accessibilityLiveRegion="polite" style={{ padding: space[3] }}>
      <T tone="muted">{t('Loading…', 'בטעינה…')}</T>
    </View>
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
  const { error, t, busy, setError, undo, restore, c, motion } = useFlow();
  const slide = useRef(new Animated.Value(1)).current;
  const visible = !busy && Boolean(error || undo.length);
  useEffect(() => {
    if (!visible || motion) {
      slide.setValue(1);
      return;
    }
    slide.setValue(0);
    const effect = Animated.timing(slide, {
      toValue: 1,
      duration: transition.fast,
      easing: Easing.bezier(...transition.easing),
      useNativeDriver: Platform.OS !== 'web',
    });
    effect.start();
    return () => effect.stop();
  }, [visible, motion, slide]);
  if (!error && !busy && !undo.length) return null;
  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      style={{
        opacity: motion ? 1 : slide,
        transform: [
          {
            translateY: motion
              ? 0
              : slide.interpolate({
                  inputRange: [0, 1],
                  outputRange: [space[2], 0],
                }),
          },
        ],
        backgroundColor: c.paper,
        paddingHorizontal: space[4],
        paddingVertical: space[2],
        gap: space[2],
        borderTopWidth: 1,
        borderColor: c.line,
      }}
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
          <T tone="done">{t('Change saved', 'השינוי נשמר')}</T>
          <A label={t('Undo', 'ביטול')} onPress={() => restore(undo[0])} />
        </Row>
      )}
    </Animated.View>
  );
}
function TopBar({ backButton = false }: { backButton?: boolean }) {
  const { c, t, local, lang, gate, device } = useFlow();
  const Arrow = lang === 'he' ? ArrowRight : ArrowLeft;
  return (
    <View
      style={{
        minHeight: frame.bar,
        paddingHorizontal: space[4],
        gap: space[2],
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: c.glass,
        borderBottomWidth: 1,
        borderColor: c.line,
      }}
    >
      {backButton ? (
        <A
          iconOnly
          label={t('Back', 'חזרה')}
          icon={<Arrow size={20} color={c.ink} />}
          onPress={back}
        />
      ) : null}
      <Mark />
      <Text
        numberOfLines={1}
        style={{
          flex: 1,
          textAlign: lang === 'he' ? 'right' : 'left',
          fontFamily: device.readingMode ? font.sans : font.serif,
          fontWeight: '500',
          color: c.ink,
          fontSize: device.largeText ? size.lg : size.md,
        }}
      >
        Tempo Flow
      </Text>
      {local ? <T tone="label">{t('Practice', 'תרגול')}</T> : null}
      {gate === 'ready' ? (
        <A
          iconOnly
          label={t('Explore', 'גילוי')}
          icon={
            <View
              style={{
                backgroundColor: c.accentWash,
                padding: space[2],
                borderRadius: radius.pill,
              }}
            >
              <Compass size={18} color={c.accent} />
            </View>
          }
          onPress={() => go('/explore')}
        />
      ) : null}
    </View>
  );
}
export function Page({
  title,
  children,
  tab = false,
  publicPage = false,
  eyebrow,
  subtitle,
}: {
  title: string;
  children: ReactNode;
  tab?: boolean;
  publicPage?: boolean;
  eyebrow?: string;
  subtitle?: string;
}) {
  const { c, lang, gate, device } = useFlow();
  const path = usePathname();
  const tools = !publicPage && gate === 'ready';
  const current = /^(\/coach|\/voice-call|\/history)/.test(path)
    ? 'coach'
    : /^\/(tasks|projects)/.test(path)
      ? 'tasks'
      : /^\/(page|notes|week|journal|daily-note|templates)/.test(path)
        ? 'notes'
        : /^\/(plan|calendar|capture|today|habits|routines)/.test(path)
          ? 'today'
          : 'more';
  const content = (
    <>
      <View style={{ gap: space[1] }}>
        {eyebrow ? <T tone="eyebrow">{eyebrow}</T> : null}
        <T tone="title">{title}</T>
        {subtitle ? <T tone="muted">{subtitle}</T> : null}
      </View>
      {children}
    </>
  );
  return (
    <SafeAreaView
      edges={
        tools ? ['top', 'left', 'right'] : ['top', 'left', 'right', 'bottom']
      }
      style={{ flex: 1, backgroundColor: c.ground }}
    >
      <KeyboardAvoidingView
        style={{
          flex: 1,
          width: '100%',
          maxWidth: frame.width,
          alignSelf: 'center',
          direction: lang === 'he' ? 'rtl' : 'ltr',
        }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {!device.plainMode ? <Wash strong={publicPage} /> : null}
        {publicPage ? null : <TopBar backButton={!tab} />}
        <ScrollView
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            flexGrow: 1,
            padding: space[4],
            paddingTop: space[6],
            paddingBottom: space[10],
            gap: space[4],
            justifyContent: publicPage ? 'center' : 'flex-start',
          }}
        >
          {publicPage ? (
            <View
              style={{
                padding: space[5],
                gap: space[4],
                backgroundColor: c.paper,
                borderRadius: radius.xl,
                borderWidth: 1,
                borderColor: c.line,
                boxShadow: shadow.lift,
              }}
            >
              <Row>
                <Mark />
                <Text
                  style={{
                    fontSize: size.md,
                    fontFamily: device.readingMode ? font.sans : font.serif,
                    color: c.ink,
                  }}
                >
                  Tempo Flow
                </Text>
                <View style={{ flex: 1 }} />
                <Mascot />
              </Row>
              {content}
            </View>
          ) : (
            content
          )}
        </ScrollView>
        <Feedback />
        {tools && !tab ? <ZenTabs current={current} /> : null}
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
