import { ConvexAuthProvider } from '@convex-dev/auth/react';
import { ConvexReactClient } from 'convex/react';
import { Redirect, router, Slot, useSegments } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { type ReactNode, useMemo, useState } from 'react';
import { Linking } from 'react-native';
import { RevenueCatProvider } from '@/contexts/RevenueCatContext';
import { normalize } from '@/lib/flow/session';
import { errorCode, requireValid } from '@/lib/flow/types';
import { readPublicConvexUrl } from '@/utils/convexConfig';
import { useFlow } from './App';
import { A, Field, Loading, Page, Row, T } from './UI';

// Existing sample screens retain their independent sign-in and premium guards.
export function Legacy({ children }: { children: ReactNode }) {
  const { local, gate } = useFlow();
  const url = readPublicConvexUrl();
  const client = useMemo(
    () =>
      url && !local && gate === 'ready' ? new ConvexReactClient(url) : null,
    [local, url, gate]
  );
  if (!client) return <Redirect href="/sign-in" />;
  return (
    <ConvexAuthProvider
      client={client}
      storage={{
        getItem: SecureStore.getItemAsync,
        setItem: SecureStore.setItemAsync,
        removeItem: SecureStore.deleteItemAsync,
      }}
    >
      <RevenueCatProvider>{children}</RevenueCatProvider>
    </ConvexAuthProvider>
  );
}
export function AuthLayout() {
  const { gate, destination } = useFlow();
  const parts = useSegments() as string[];
  if (gate === 'loading') return <Loading />;
  if (gate === 'ready' && !parts.includes('paywall'))
    return <Redirect href={destination()} />;
  if (gate === 'onboarding' && !parts.includes('onboarding'))
    return <Redirect href="/onboarding" />;
  if (
    gate !== 'ready' &&
    gate !== 'onboarding' &&
    !parts.includes('sign-in') &&
    !(gate === 'signIn' && parts.includes('sign-up'))
  )
    return <Redirect href="/sign-in" />;
  return <Slot />;
}
export function Language() {
  const { lang, setLang } = useFlow();
  return (
    <Row>
      <A
        segment
        label="English"
        selected={lang === 'en'}
        onPress={() => setLang('en')}
      />
      <A
        segment
        label="עברית"
        selected={lang === 'he'}
        onPress={() => setLang('he')}
      />
    </Row>
  );
}
export function Policies() {
  const { t, local } = useFlow();
  return (
    <Row>
      {(['terms', 'privacy', 'contact'] as const).map((key, i) => (
        <A
          key={key}
          label={
            [
              t('Terms', 'תנאים'),
              t('Privacy', 'פרטיות'),
              t('Contact', 'יצירת קשר'),
            ][i]
          }
          disabled={local}
          onPress={() => Linking.openURL('https://tempoflow.app/' + key)}
        />
      ))}
    </Row>
  );
}
export function SignIn({ signup = false }: { signup?: boolean }) {
  const {
    t,
    live,
    start,
    verify,
    gate,
    refresh,
    exit,
    pendingEmail,
    setPendingEmail,
  } = useFlow();
  const [email, address] = useState(pendingEmail);
  const [otp, code] = useState('');
  const [sent, step] = useState(Boolean(pendingEmail));
  const send = async () => {
    if (!live) return;
    await live.requestCode(normalize(email));
    code('');
    if (signup) {
      setPendingEmail(normalize(email));
      router.replace('/sign-in');
    } else step(true);
  };
  if (gate === 'error' || gate === 'waiting')
    return (
      <Page publicPage title={t('Access check', 'בדיקת גישה')}>
        <Language />
        <T>
          {gate === 'error'
            ? t(
                'We could not check this account.',
                'לא הצלחנו לבדוק את החשבון.'
              )
            : t(
                'Access is pending or unavailable.',
                'הגישה ממתינה לאישור או אינה זמינה.'
              )}
        </T>
        <A primary label={t('Check again', 'בדיקה חוזרת')} onPress={refresh} />
        <A label={t('Sign out', 'יציאה')} onPress={exit} />
      </Page>
    );
  return (
    <Page
      publicPage
      title={
        sent
          ? t('Enter your code', 'הזנת קוד')
          : signup
            ? t('Create an account', 'יצירת חשבון')
            : t('Welcome to Tempo', 'ברוכים הבאים לטמפו')
      }
    >
      <>
        {sent ? (
          <>
            <T>{email}</T>
            <Field
              label={t('Six-digit code', 'קוד בן שש ספרות')}
              value={otp}
              set={code}
              ltr
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              maxLength={6}
            />
            <A
              primary
              label={t('Verify', 'אימות')}
              disabled={!/^\d{6}$/.test(otp)}
              onPress={async () => {
                try {
                  await verify(email, otp);
                } catch (e) {
                  if (['expired', 'invalid-code'].includes(errorCode(e)))
                    code('');
                  throw e;
                }
              }}
            />
            <Row>
              <A label={t('Resend', 'שליחה חוזרת')} onPress={send} />
              <A
                label={t('Edit address', 'עריכת כתובת')}
                onPress={() => {
                  setPendingEmail('');
                  step(false);
                  code('');
                }}
              />
            </Row>
          </>
        ) : (
          <>
            {signup ? (
              <>
                <T>
                  {t(
                    'A new account needs approval before your planner opens.',
                    'חשבון חדש זקוק לאישור לפני פתיחת היומן.'
                  )}
                </T>
                <Policies />
              </>
            ) : null}
            <Field
              label={t('Email address', 'כתובת דוא״ל')}
              value={email}
              set={address}
              keyboardType="email-address"
              textContentType="emailAddress"
              autoCorrect={false}
              autoCapitalize="none"
              ltr
              placeholder="you@example.com"
            />
            {!live ? (
              <T tone="muted">
                {t(
                  'Email codes need a configured InsForge preview. Sign-in is unavailable in this build.',
                  'קוד בדוא״ל דורש חיבור לסביבת התצוגה של InsForge. הכניסה לא זמינה בגרסה זו.'
                )}
              </T>
            ) : null}
            <A
              primary={!!live}
              label={t('Send code', 'שליחת קוד')}
              onPress={send}
              disabled={!live || !email.trim()}
            />
            <A
              label={
                signup
                  ? t('Back to sign in', 'חזרה לכניסה')
                  : t('Create an account', 'יצירת חשבון')
              }
              onPress={() => router.replace(signup ? '/sign-in' : '/sign-up')}
            />
          </>
        )}
      </>
      {!live ? (
        <>
          <Row>
            <T tone="heading">{t('Try a blank day', 'מתחילים ביום ריק')}</T>
          </Row>
          <T>
            {t(
              'Practice stays in memory on this device. Exiting or reloading clears it.',
              'התרגול נשאר בזיכרון המכשיר ונמחק ביציאה או בטעינה מחדש.'
            )}
          </T>
          <A
            primary
            label={t('Start practice', 'התחלת תרגול')}
            onPress={start}
          />
        </>
      ) : null}
      <Language />
    </Page>
  );
}
export function Onboarding() {
  const { t, account, lang, preferences, api, refresh, exit } = useFlow();
  const [name, set] = useState(account?.profile?.name ?? '');
  return (
    <Page publicPage title={t('Make Tempo yours', 'היכרות עם טמפו')}>
      <Field label={t('Display name', 'שם תצוגה')} value={name} set={set} />
      <Language />
      <A
        primary
        label={t('Continue', 'המשך')}
        onPress={async () => {
          requireValid(name.trim());
          await preferences({ locale: lang });
          await api.profile({ name: name.trim(), onboardedAt: Date.now() });
          await refresh();
        }}
      />
      <A label={t('Sign out', 'יציאה')} onPress={exit} />
    </Page>
  );
}
