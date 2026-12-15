import { useState } from "react";
import { Linking } from "react-native";
import {
  catalog,
  categories,
  founderDraft,
  founderEmail,
  listings,
  titles,
} from "@/lib/v3/explore";
import { usePrefs } from "./prefs";
import { Button, Card, Row, SectionHead, T, TextField, TouchRow } from "./primitives";

type Go = (view: keyof typeof titles, id?: string) => void;
type Pair = readonly [string, string];

function useLabels() {
  const { lang } = usePrefs();
  return (en: string, he: string) => (lang === "he" ? he : en);
}

function Choices<V extends string | number>({
  title,
  options,
  value,
  choose,
}: {
  title: string;
  options: readonly (readonly [V, string])[];
  value: V;
  choose: (next: V) => void;
}) {
  return (
    <>
      <SectionHead title={title} />
      <Row wrap accessibilityRole="radiogroup" accessibilityLabel={title} style={{ gap: 8 }}>
        {options.map(([key, label]) => (
          <Button
            key={key}
            label={label}
            accessibilityRole="radio"
            accessibilityState={{ checked: key === value }}
            variant={key === value ? "ink" : "secondary"}
            onPress={() => choose(key)}
          />
        ))}
      </Row>
    </>
  );
}

export function AskFounder() {
  const t = useLabels();
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [priority, setPriority] = useState(1);
  const [failed, setFailed] = useState(false);
  const [opening, setOpening] = useState(false);
  const urgency = [t("Low", "נמוכה"), t("Medium", "בינונית"), t("High", "גבוהה")];
  async function openDraft() {
    setOpening(true);
    setFailed(false);
    try {
      const url = founderDraft(
        subject,
        message,
        t("Priority", "דחיפות") + " · " + urgency[priority]
      );
      if (url) await Linking.openURL(url);
    } catch {
      setFailed(true);
    } finally {
      setOpening(false);
    }
  }
  return (
    <>
      <T>{t("Amit builds Tempo and reads every message.", "עמית בונה את Tempo וקורא כל הודעה.")}</T>
      <Card style={{ gap: 12 }}>
        <TextField
          user
          label={t("Subject", "נושא")}
          maxLength={120}
          value={subject}
          onChangeText={setSubject}
        />
        <TextField
          user
          multiline
          minHeight={112}
          label={t("Message", "הודעה")}
          value={message}
          onChangeText={setMessage}
        />
        <Choices
          title={t("How soon does this matter?", "מה רמת הדחיפות?")}
          options={urgency.map((label, i) => [i, label] as const)}
          value={priority}
          choose={setPriority}
        />
        <T tone="muted">
          {t(
            "Review and send in your email app. Only your subject, message and priority go into the draft.",
            "אפשר לבדוק ולשלוח באפליקציית הדוא״ל. רק הנושא, ההודעה ורמת הדחיפות יועתקו לטיוטה."
          )}
        </T>
        <T selectable ltr>
          {founderEmail}
        </T>
        {failed && (
          <T accessibilityRole="alert">
            {t(
              "Couldn’t open email. Copy the address and your message into your email app.",
              "לא ניתן לפתוח דוא״ל. אפשר להעתיק את הכתובת וההודעה לאפליקציית הדוא״ל."
            )}
          </T>
        )}
        <Button
          disabled={opening || !message.trim() || !subject.trim()}
          onPress={openDraft}
          label={t("Open email draft", "פתיחת טיוטה בדוא״ל")}
        />
      </Card>
    </>
  );
}

// Only built-in modules are available. No user drafts or job mutations are exposed.
const builtIns = {
  daily: ["A page for today’s notes and plans.", "דף להערות ולתוכניות של היום."],
  weekly: ["One page for each week, starting Monday.", "דף לכל שבוע, החל מיום שני."],
  projects: [
    "See related tasks together, in a list or on a board.",
    "משימות קשורות ברשימה או בלוח.",
  ],
} as const;

export function Modules({ preview, id, go }: { preview: boolean; id?: string; go: Go }) {
  const t = useLabels();
  const local = (pair: Pair) => t(...pair);
  if (preview) {
    const key = id === "daily" || id === "weekly" || id === "projects" ? id : null;
    return (
      <Card style={{ gap: 16 }}>
        {key ? (
          <>
            <SectionHead title={local(titles[key])} />
            <T tone="muted">{t("Built in · Always on", "מובנה · פעיל תמיד")}</T>
            <T>{local(builtIns[key])}</T>
            <T>
              {t(
                "Opening this view won’t change your pages or tasks.",
                "פתיחת התצוגה לא תשנה את הדפים או המשימות שלך."
              )}
            </T>
            <Button
              label={t("Open", "פתיחה") + " · " + local(titles[key])}
              onPress={() => go(key)}
            />
          </>
        ) : (
          <T>{t("There’s nothing to preview here.", "אין כאן תצוגה מקדימה.")}</T>
        )}
        <TouchRow
          role="link"
          label={t("Back to Modules", "חזרה למודולים")}
          onPress={() => go("modules")}
        />
      </Card>
    );
  }
  return (
    <>
      <Card style={{ gap: 8 }}>
        <SectionHead title={t("Your modules", "המודולים שלך")} />
        <T tone="muted">
          {t(
            "Custom modules, Plain mode and scheduled jobs aren’t available yet.",
            "מודולים אישיים, מצב פשוט ופעולות מתוזמנות עדיין אינם זמינים."
          )}
        </T>
      </Card>
      <Card>
        <SectionHead title={t("Built in", "מובנים")} count="3" />
        {(["daily", "weekly", "projects"] as const).map((key) => (
          <TouchRow
            key={key}
            role="link"
            label={local(titles[key])}
            value={t("Always on", "פעיל תמיד")}
            onPress={() => go("preview", key)}
          />
        ))}
      </Card>
      <TouchRow role="link" label={local(titles.marketplace)} onPress={() => go("marketplace")} />
    </>
  );
}

export function Marketplace({ detail, id, go }: { detail: boolean; id?: string; go: Go }) {
  const t = useLabels();
  const local = (pair: Pair) => t(...pair);
  const [category, setCategory] = useState(0);
  const [sort, setSort] = useState<"popular" | "recent">("popular");
  if (detail) {
    const item = catalog.find((entry) => entry.slug === id);
    return (
      <>
        {item ? (
          <>
            <Card style={{ gap: 12 }}>
              <T tone="muted">
                {t("Sample plugin", "תוסף לדוגמה") + " · " + local(categories[item.category])}
              </T>
              <T size="2xl" serif accessibilityRole="header">
                {local(item.name)}
              </T>
              {item.slug === "weekly-reset" && (
                <T>{t("By North Studio · Version 1.2", "מאת North Studio · גרסה 1.2")}</T>
              )}
              <SectionHead title={t("What this plugin does", "מה עושה התוסף")} />
              <T>
                {item.slug === "weekly-reset"
                  ? t(
                      "Opens a short Sunday page with the week ahead and adds three lines to Today.",
                      "פותח דף קצר לתחילת השבוע עם המבט קדימה, ומוסיף שלוש שורות לדף היום."
                    )
                  : local(item.description)}
              </T>
            </Card>
            <Card style={{ gap: 10 }}>
              <SectionHead title={t("Permissions", "הרשאות")} />
              {item.permissions.length ? (
                item.permissions.map((pair) => <T key={pair[0]}>{local(pair)}</T>)
              ) : (
                <T>
                  {t("This sample does not specify permissions.", "לא פורטו הרשאות בדוגמה הזאת.")}
                </T>
              )}
              <T tone="muted">
                {t(
                  "Installation is unavailable. No permissions are granted.",
                  "התקנה לא זמינה. לא ניתנות הרשאות."
                )}
              </T>
            </Card>
          </>
        ) : (
          <T>{t("Listing not found.", "התוסף לא נמצא.")}</T>
        )}
        <TouchRow role="link" label={local(titles.marketplace)} onPress={() => go("marketplace")} />
      </>
    );
  }
  const results = listings(category, sort);
  return (
    <>
      <T tone="muted">
        {t(
          "Sample listings from the design. Installation is unavailable.",
          "דוגמאות מהעיצוב. אין התקנה של תוספים."
        )}
      </T>
      <Card style={{ gap: 12 }}>
        <Choices
          title={t("Categories", "קטגוריות")}
          options={categories.map((pair, i) => [i, local(pair)] as const)}
          value={category}
          choose={setCategory}
        />
        <Choices<"popular" | "recent">
          title={t("Sort", "מיון")}
          options={[
            ["popular", t("Popular", "פופולרי")],
            ["recent", t("Recent", "אחרונים")],
          ]}
          value={sort}
          choose={setSort}
        />
      </Card>
      <T accessibilityLiveRegion="polite">{t("Plugins", "תוספים") + " · " + results.length}</T>
      {!results.length && (
        <Button
          variant="secondary"
          label={t("Show all categories", "הצגת כל הקטגוריות")}
          onPress={() => setCategory(0)}
        />
      )}
      {results.map((item) => (
        <Card key={item.slug}>
          <TouchRow role="link" label={local(item.name)} onPress={() => go("plugin", item.slug)} />
          <T>{local(item.description)}</T>
        </Card>
      ))}
    </>
  );
}
