import { useEffect, useState } from 'react';
import { Linking } from 'react-native';
import { founderDraft } from '@/lib/flow/catalog';
import { validZone } from '@/lib/flow/dates';
import { type Approval, type Connection, requireValid } from '@/lib/flow/types';
import { useFlow } from './App';
import { Policies } from './Gate';
import {
  A,
  Card,
  Confirm,
  Empty,
  Field,
  Go,
  LinkRow,
  Loading,
  Missing,
  Page,
  Pick,
  Read,
  Row,
  T,
} from './UI';
import { Tag } from './Zen';
export function Languages() {
  const { lang, preferences } = useFlow();
  return (
    <Pick
      values={['en', 'he'] as const}
      labels={['English', 'עברית']}
      value={lang}
      set={(locale) => preferences({ locale })}
    />
  );
}
export function Settings({ children }: { children: React.ReactNode }) {
  const { t, exit, local, pref, account, preferences } = useFlow();
  return (
    <Page title={t('Settings', 'הגדרות')}>
      <Card>
        <T tone="eyebrow">{t('Your account', 'החשבון שלך')}</T>
        <T tone="heading">
          {account?.profile?.name ??
            (local ? t('Practice', 'תרגול') : account?.user.email)}
        </T>
        <T tone="label">{t('Language', 'שפה')}</T>
        <Languages />
        <A
          danger
          label={
            local ? t('Exit practice', 'יציאה מתרגול') : t('Sign out', 'יציאה')
          }
          onPress={exit}
        />
      </Card>
      <Card>
        <T tone="heading">{t('Personal settings', 'הגדרות אישיות')}</T>
        <LinkRow href="/settings/profile" title={t('Profile', 'פרופיל')} />
        <LinkRow
          href="/settings/preferences"
          title={t('Preferences', 'העדפות')}
        />
        {children}
        <LinkRow href="/paywall" title={t('Plan and billing', 'מסלול וחיוב')} />
        <LinkRow href="/settings/privacy" title={t('Privacy', 'פרטיות')} />
        <LinkRow
          href="/settings/integrations"
          title={t('Integrations', 'חיבורים')}
        />
        <LinkRow href="/settings/memory" title={t('Memory', 'זיכרון')} />
        <LinkRow href="/settings/nags" title={t('Reminders', 'תזכורות')} />
        <LinkRow
          href="/ask-founder"
          title={t('Ask the founder', 'שאלה למייסד')}
        />
        {account?.access?.isAdmin && !local ? (
          <LinkRow href="/admin/approvals" title={t('Approvals', 'אישורים')} />
        ) : null}
      </Card>
      <Card>
        <T tone="heading">{t('Notifications', 'התראות')}</T>
        <T tone="muted">
          {t(
            'Preferences only. Delivery is off.',
            'העדפות בלבד. השליחה כבויה.'
          )}
        </T>
        <A
          selected={!!pref?.emailReminders}
          label={t('Email reminders', 'תזכורות בדוא״ל')}
          onPress={() => preferences({ emailReminders: !pref?.emailReminders })}
        />
        <A
          selected={!!pref?.inAppNotifications}
          label={t('In-app notifications', 'התראות באפליקציה')}
          onPress={() =>
            preferences({ inAppNotifications: !pref?.inAppNotifications })
          }
        />
      </Card>
    </Page>
  );
}
export function Preferences() {
  const { t, pref, zone, preferences } = useFlow();
  const [value, set] = useState(zone.timeZone);
  return (
    <Page title={t('Preferences', 'העדפות')}>
      <Languages />
      <T>{t('Theme', 'ערכת נושא')}</T>
      <Pick
        values={['system', 'light', 'dark'] as const}
        labels={[t('System', 'מערכת'), t('Light', 'בהיר'), t('Dark', 'כהה')]}
        value={pref?.theme ?? 'system'}
        set={(theme) => preferences({ theme })}
      />
      <T>{t('Week starts on', 'תחילת השבוע')}</T>
      <Pick
        values={['0', '1', '6'] as const}
        labels={[
          t('Sunday', 'ראשון'),
          t('Monday', 'שני'),
          t('Saturday', 'שבת'),
        ]}
        value={String(pref?.weekStartsOn ?? 1)}
        set={(s) => preferences({ weekStartsOn: Number(s) as 0 | 1 | 6 })}
      />
      <Field
        label={t('IANA time zone', 'אזור זמן IANA')}
        value={value}
        set={set}
        autoCapitalize="none"
        ltr
      />
      <A
        primary
        label={t('Save time zone', 'שמירת אזור זמן')}
        onPress={() => {
          requireValid(validZone(value.trim()));
          return preferences({ timeZone: value.trim() });
        }}
      />
      <Go href="/accessibility" label={t('Accessibility', 'נגישות')} />
    </Page>
  );
}
export function Profile() {
  const { t, account, local, api, refresh } = useFlow();
  const [name, set] = useState(account?.profile?.name ?? '');
  return (
    <Page title={t('Profile', 'פרופיל')}>
      <T>
        {local
          ? t('Practice has no verified email.', 'לתרגול אין דוא״ל מאומת.')
          : account?.user.email}
      </T>
      <Field label={t('Display name', 'שם תצוגה')} value={name} set={set} />
      <A
        primary
        label={t('Save', 'שמירה')}
        disabled={!name.trim()}
        onPress={async () => {
          await api.profile({ name: name.trim() });
          await refresh();
        }}
      />
    </Page>
  );
}
export function Accessibility() {
  const { t, device, setDevice, motion } = useFlow();
  return (
    <Page title={t('Accessibility', 'נגישות')}>
      {(['largeText', 'readingMode', 'reducedMotion'] as const).map(
        (key, i) => (
          <A
            key={key}
            label={
              [
                t('Large text', 'טקסט גדול'),
                t('Reading mode', 'מצב קריאה'),
                t('Reduce motion', 'הפחתת תנועה'),
              ][i]
            }
            selected={key === 'reducedMotion' ? motion : device[key]}
            onPress={() => setDevice({ ...device, [key]: !device[key] })}
          />
        )
      )}
      <T>
        {t(
          'System motion preferences always apply.',
          'הגדרות הפחתת התנועה של המערכת תמיד חלות.'
        )}
      </T>
    </Page>
  );
}
export function Billing() {
  const { t, account, local } = useFlow();
  const [trial, show] = useState(false);
  return (
    <Page title={t('Plan and billing', 'מסלול וחיוב')}>
      <Card>
        <T tone="heading">
          {local
            ? t('Practice', 'תרגול')
            : account?.access?.paid
              ? t('Paid plan', 'מסלול בתשלום')
              : t('Free plan', 'מסלול חינם')}
        </T>
        <Tag
          done={account?.premium}
          label={
            account?.premium
              ? t('Premium active', 'פרימיום פעיל')
              : t('Premium inactive', 'פרימיום לא פעיל')
          }
        />
        <T tone="muted">
          {t(
            'Purchases are unavailable in this preview.',
            'אין רכישות בגרסה זו.'
          )}
        </T>
      </Card>
      {trial ? (
        <T>
          {t(
            'When a trial ends, premium features need an active entitlement. No expiry date is available.',
            'בסיום הניסיון יש צורך בזכאות פעילה לפרימיום. אין תאריך סיום זמין.'
          )}
        </T>
      ) : null}
      <A
        label={
          trial
            ? t('Back to billing', 'חזרה לחיוב')
            : t('Trial status', 'מצב תקופת הניסיון')
        }
        onPress={() => show(!trial)}
      />
    </Page>
  );
}
export function Privacy() {
  const { t, local } = useFlow();
  return (
    <Page title={t('Privacy', 'פרטיות')}>
      <T>
        {t(
          'Learning from your content and anonymous sharing are off. Neither can start without approved policies and consent.',
          'למידה מהתוכן ושיתוף אנונימי כבויים. הפעלה דורשת מדיניות מאושרת והסכמה.'
        )}
      </T>
      <Policies />
      {local ? (
        <T>
          {t(
            'External links are off in practice.',
            'קישורים חיצוניים כבויים בתרגול.'
          )}
        </T>
      ) : null}
      <Go href="/settings/memory" label={t('Manage memory', 'ניהול זיכרון')} />
    </Page>
  );
}
export function Founder() {
  const { t, local } = useFlow();
  const [subject, set] = useState('');
  const [body, write] = useState('');
  const url = founderDraft(subject, body, '');
  return (
    <Page title={t('Ask the founder', 'שאלה למייסד')}>
      <Field
        label={t('Subject', 'נושא')}
        value={subject}
        set={set}
        maxLength={120}
      />
      <Field label={t('Message', 'הודעה')} value={body} set={write} lines />
      {local ? (
        <T>{t('Mail is off in practice.', 'שליחת דואר כבויה בתרגול.')}</T>
      ) : null}
      <A
        primary
        label={t('Open mail draft', 'פתיחת טיוטה בדואר')}
        disabled={local || !url}
        onPress={() => url && Linking.openURL(url)}
      />
    </Page>
  );
}
export function Notifications() {
  const { api, t } = useFlow();
  return (
    <Page title={t('Notifications', 'התראות')}>
      <Read keys={['notifications']}>
        {({ notifications }) =>
          notifications.length ? (
            <>
              <A
                label={t('Mark all read', 'סימון הכול כנקרא')}
                onPress={() => api.read()}
              />
              {notifications.map((n) => (
                <Card key={n._id}>
                  <T tone="heading">{n.title}</T>
                  <T>{n.body}</T>
                  {n.readAt == null ? (
                    <A
                      label={t('Unread · mark read', 'לא נקראה · סימון כנקראה')}
                      onPress={() => api.read(n._id)}
                    />
                  ) : (
                    <T tone="done">{t('Read', 'נקראה')}</T>
                  )}
                </Card>
              ))}
            </>
          ) : (
            <Empty />
          )
        }
      </Read>
    </Page>
  );
}
export function AccountRead({ admin = false }: { admin?: boolean }) {
  const { api, account, t, local, refresh, run } = useFlow();
  const allowed = !admin || (!local && account?.access?.isAdmin);
  const [list, set] = useState<Approval[]>();
  const [value, save] = useState<Connection | null>();
  const [error, failed] = useState(false);
  const [attempt, retry] = useState(0);
  const requestId = allowed ? attempt : null;
  useEffect(() => {
    if (requestId === null) return;
    let active = true;
    failed(false);
    const request = admin
      ? api.approvals().then((items) => {
          if (active) set(items);
        })
      : api.connection().then((state) => {
          if (active) save(state);
        });
    request.catch((e) => {
      if (active) {
        set(undefined);
        failed(true);
        void run(async () => {
          throw e;
        });
      }
    });
    return () => {
      active = false;
    };
  }, [api, admin, requestId, run]);
  const labels: Record<Connection, string> = {
    pending_confirm: t('Pending', 'בהמתנה'),
    connected: t('Connected', 'מחובר'),
    needs_reauth: t('Reconnect needed', 'נדרש חיבור מחדש'),
    unavailable: t('Unavailable', 'לא זמין'),
    revoking: t('Disconnecting', 'בתהליך ניתוק'),
    disconnected: t('Disconnected', 'מנותק'),
  };
  return (
    <Page
      title={
        admin ? t('Approvals', 'אישורי גישה') : t('Integrations', 'חיבורים')
      }
    >
      {!allowed ? (
        <Missing />
      ) : error ? (
        <A
          label={t('Retry', 'ניסיון נוסף')}
          onPress={() => retry(attempt + 1)}
        />
      ) : !admin ? (
        value === undefined ? (
          <Loading />
        ) : (
          <T>Executor · {labels[value ?? 'disconnected']}</T>
        )
      ) : !list ? (
        <Loading />
      ) : !list.length ? (
        <Empty />
      ) : (
        list.map((r) => (
          <Card key={r.id}>
            <T>{r.email ?? t('No address', 'אין כתובת')}</T>
            <T>
              {r.status === 'pending'
                ? t('Pending', 'בהמתנה')
                : r.status === 'approved'
                  ? t('Approved', 'אושר')
                  : t('Revoked', 'בוטל')}
            </T>
            <Row>
              {(['approved', 'revoked'] as const)
                .filter((s) => s !== r.status)
                .map((status) => (
                  <Confirm
                    key={status}
                    label={
                      status === 'approved'
                        ? t('Approve', 'אישור')
                        : t('Revoke', 'ביטול גישה')
                    }
                    action={async () => {
                      set(undefined);
                      try {
                        await refresh();
                        await api.decide(r.id, status);
                      } finally {
                        retry((n) => n + 1);
                      }
                    }}
                  />
                ))}
            </Row>
          </Card>
        ))
      )}
    </Page>
  );
}
