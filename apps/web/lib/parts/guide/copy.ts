import { truth } from "./honest";

export const copy = {
  en: {
    open: "Open Tavi, the guide", away: "Send Tavi away", smaller: "Make Tavi small", call: "Show Tavi, the guide",
    callHint: "A drawn figure that shows you the way. Kept on this device only.",
    who: "Drawn figure of Tempo, a computer program",
    hello: "Hello, I’m Tavi. I can show you how something works, or read you an answer.",
    how: "Show me how", ask: "Ask the Coach", field: "Your question", send: "Ask and listen", stop: "Stop the voice", hear: "Hear it", sound: "Tavi’s voice", device: "Use this device’s voice",
    think: "One moment…", failed: "That didn’t work just now. Your words are still here. Try again when you like.",
    notice: "First, the Coach shows you how AI works here. Then I can ask for you.", coach: "Open the Coach", quiet: "There is no voice on this device. The words are here.",
    back: "Back", skip: "Skip", end: "Stop", again: "Look again", close: "Close", step: (n: number, of: number) => `Step ${n} of ${of}`,
    lost: "I can’t find that button here. That’s all right, nothing is lost. We can stop, or look again.",
    done: "That’s it. You did it yourself.", more: "Another one",
    truth: truth.en, spoken: "Coach", limit: "This is long. 4000 characters fit.",
  },
  he: {
    open: "לפתוח את טאבי, המדריך", away: "להסתיר את טאבי", smaller: "להקטין את טאבי", call: "להציג את טאבי, המדריך",
    callHint: "דמות מצוירת שמראה את הדרך. נשמר רק במכשיר הזה.",
    who: "דמות מצוירת של Tempo, תוכנת מחשב",
    hello: "שלום, אני טאבי. אפשר להיעזר בי כדי לראות איך משהו עובד, או לשמוע תשובה.",
    how: "איך עושים את זה?", ask: "שאלה למאמן", field: "השאלה שלך", send: "לשאול ולהקשיב", stop: "לעצור את הקול", hear: "להשמיע", sound: "הקול של טאבי", device: "להשמיע בקול של המכשיר",
    think: "רגע אחד…", failed: "זה לא הצליח כרגע. המילים עדיין כאן. אפשר לנסות שוב מתי שנוח.",
    notice: "קודם המאמן מסביר איך הבינה המלאכותית עובדת כאן. אחר כך אפשר לשאול דרכי.", coach: "לפתוח את המאמן", quiet: "אין קול במכשיר הזה. המילים כתובות כאן.",
    back: "חזרה", skip: "דילוג", end: "עצירה", again: "לחפש שוב", close: "סגירה", step: (n: number, of: number) => `שלב ${n} מתוך ${of}`,
    lost: "הכפתור הזה לא נמצא כאן. זה בסדר, שום דבר לא הלך לאיבוד. אפשר לעצור או לחפש שוב.",
    done: "זהו. עשית את זה בעצמך.", more: "עוד אחד",
    truth: truth.he, spoken: "המאמן", limit: "זה ארוך. נכנסים עד 4000 תווים.",
  },
} as const;
