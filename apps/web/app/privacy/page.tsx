import type { Metadata } from "next";
import { CONTACT_EMAIL as EMAIL } from "@/lib/contact";
import { TERMS } from "@/lib/first-words";
import { DATA_BACKEND } from "@/lib/backend-flag";
import { publicPageMetadata } from "@/lib/public-metadata";
import { type LegalDoc, LegalDraft } from "./LegalDraft";

/**
 * /privacy: a plain first draft of what Tempo stores and which services it calls,
 * marked "draft, to be reviewed". Every claim matches the code on the day it was written
 * (insforge/migrations, lib/server/ops, lib/access, lib/ai/provider.ts, lib/ai/byok.ts, lib/reach/push.ts,
 * docs/RELEASE.md for the host). What the code can't show (provider terms and server locations,
 * final erasure) is left for review and says so. Amit reviews before release.
 */

export const metadata: Metadata = publicPageMetadata({
  title: "Privacy (draft) — Tempo Flow",
  description:
    "A plain first draft of what Tempo Flow stores, why, and which services handle it. To be reviewed.",
  path: "/privacy",
});

/**
 * What deleting an account really does. On InsForge the account's row goes, and every row that hangs on it
 * (insforge/migrations/20261227130000_person-gone.sql). On the old backend it is still only hidden.
 */
const deleting: readonly string[] =
  DATA_BACKEND === "insforge"
    ? [
        "To delete your account, go to Settings → Privacy → Delete my account. Tempo asks you once. Everything in Tempo is deleted now. If you had connected Executor, a locked key to end that connection can stay until that is done. A key older than 24 hours is erased when the next cleanup runs. You are signed out everywhere. It can’t be undone. If yours is the only admin account, it can’t be deleted this way.",
        "Amit can delete an account in the same way.",
        "What can stay after that: your email address, if it is on the list of people who asked to join or were let in; what a coach reply cost, without your name; and the record of a payment, if you made one. An app you connected keeps what it already received.",
        "The company that runs our database may keep backups for a while. We have not checked for how long yet. We will add it here after review.",
        `While you wait for approval you have no settings screen yet. Write to ${EMAIL} and we delete the account for you.`,
      ]
    : [
        "To delete your account, go to Settings → Privacy → Delete my account. Your pages, tasks, habits, chats, memories and settings leave the app at once, and the coach can no longer read them. If you sign in again within 30 days, the account opens again, empty.",
        "Today, deleting your account hides your data and marks it deleted. It is not yet erased from the database: the job that erases it for good isn't built yet. We will update this section when it is.",
      ];

/** components/flow/Capture.tsx keeps the draft, lib/server/ops/flow/capture.ts makes the cards. */
const BRAIN_DUMP =
  "What you write in a brain dump is kept as a draft in this browser tab by itself. “Review tasks” makes tasks without AI. “Sort it for me” sends your text to Tempo's server. Tempo sets aside the sentences about medicine that it recognizes and makes cards from them without AI. What is left goes to the AI model to be sorted. That can be all of your text. The cards that come back are kept on Tempo's server with the words they come from, also when you turn them down. One card can hold the whole text. If you tick “Also keep the original as a note” and save your tasks, Tempo keeps an extra note with the whole original. A task, an event or a page is made only when you save it or accept its card.";

/** The new backend signs people in with a code, the old one with a link that Resend sends (convex/auth.ts). */
const byCode = DATA_BACKEND === "insforge";

const en: LegalDoc = {
  title: "Privacy",
  updated: "Draft of 31 December 2026",
  lede: "What Tempo Flow keeps about you, why, and who else handles it. This page describes the app as it is built today.",
  sections: [
    {
      id: "who",
      heading: "Who runs Tempo",
      blocks: [
        `Tempo Flow is built and run by one person, Amit. For anything on this page, write to ${EMAIL}.`,
      ],
    },
    {
      id: "stores",
      heading: "What Tempo stores",
      blocks: [
        "Tempo keeps what it needs to run the app for you:",
        [
          "Your account: your email address, the name you give, when you joined, and whether your account is approved.",
          ...(byCode
            ? [
                "Your age: only that you said you are at least 13 years old, and when. If you closed that question instead, only that you closed it. Never your birth date or your age. At sign-up your yes is kept under a fingerprint of your email address until you enter the code. One that is older than a day is erased at the next sign-up.",
              ]
            : []),
          "What you make: pages and notes, tasks and their steps, habits and check-ins, goals, day plans and time blocks, focus sessions, calendar events, templates, and reminders with their words.",
          "Your chats with the coach: what you write, what the coach answers, and the suggestions you accepted or turned down.",
          "What Tempo remembers about you: short notes you added or imported yourself.",
          "Your files and links: the text Tempo reads from a file you upload or a link you add. The file itself is not kept.",
          "Your settings: theme, the day your week starts, your time zone, the coach's style and similar choices.",
          "Your own AI key, if you add one: it is stored encrypted, and Tempo shows you only its last 4 characters.",
          "Connection keys: if you make a personal key for another app, Tempo keeps a fingerprint (hash) of it and its first characters, never the whole key.",
          byCode
            ? "Signing in: you get a six-digit code by email and stay signed in for up to 30 days. When you ask for a code or type one, Tempo counts the try under a fingerprint of your email address and your network address. A count older than a day is erased at the next try."
            : "Signing in: you get a link by email. It works for 30 minutes, and you stay signed in for up to 30 days.",
        ],
      ],
    },
    {
      id: "never",
      heading: "What Tempo does not do",
      blocks: [
        [
          "No usage tracking. Tempo keeps no record on its server of the screens and buttons you use. So that you find words again that you have not saved, your browser remembers which screen they are on.",
          "No ads, and we don't sell your data.",
          BRAIN_DUMP,
          "If a message to the coach or a brain dump contains clear words of danger, in English or in Hebrew, Tempo doesn't send it to the AI model. It shows help lines instead: in Israel, 101 for an emergency and 1201 for emotional support. The check can miss words.",
        ],
      ],
    },
    {
      id: "services",
      heading: "Who else handles your data",
      blocks: [
        "Tempo uses these services to run:",
        [
          ...(byCode
            ? ["InsForge stores what is listed above. It also handles signing in, so it receives your email address and checks the code."]
            : [
                "Convex stores what is listed above.",
                "Resend sends the sign-in email. It receives your email address and the link.",
              ]),
          "Hostinger hosts the website and runs Tempo's server code. Like any web host, it receives your requests, including your IP address.",
          "DeepInfra runs the AI model, unless you use your own key. For a coach reply it receives your message, the recent messages in that chat, your open tasks, your calendar (today, and other days when the coach looks them up), the feeling you chose for the day, what Tempo remembers about you, your own words and rules, the titles of pages that match, and matching passages from your files, links and past chats.",
          "When you plan your day with the coach, DeepInfra receives what you write that morning, your open tasks, the calendar of that day, what Tempo remembers about you, your own words and rules, and the skills that fit. When you ask Tempo to suggest your day, it receives your open tasks.",
          "When you sort a brain dump, DeepInfra receives what is left of it after the sentences about medicine are set aside, possibly all of it, and the titles of your projects. It also receives a task when you ask for small steps, and a page when you ask for a draft of it.",
          "For a job, it receives the goal, when it counts as done, the plan, the results so far, and matching passages from your files, links and past chats. For a room, it receives the new message, messages from before, the room's summary, the role and instructions of the agent, and the names of the tools it may ask for. For the Guide, it receives your question, the steps you have done, the step you are at, and the picture.",
          TERMS,
          "Together is a second company for the AI model. It is used only when it is set up, and when DeepInfra is not set up, is busy or does not answer. Then it receives the same text instead. It never receives a picture this way.",
          "If you add your own AI key, you choose where the same text goes when you use one of its models: DeepInfra, Together, OpenAI, Anthropic, Google, Mistral, Groq, xAI, Kimi, MiniMax, Z.ai, Meta, Ollama Cloud, or an address that you type in yourself. Tempo does not check who runs that address.",
          "Voice, only when you use it: your browser turns speech into text and reads text aloud. Tempo doesn't receive the audio. Your browser may use a service outside your device for this.",
          "Browser messages, only when you turn them on: they reach you through the message service of your browser, from Google, Mozilla, Microsoft or Apple.",
          "Executor, only if you connect it: Tempo reaches the apps you chose there through it.",
          "An app you connect yourself: if you give a personal key (Settings → Integrations) to another AI app, that app can read and change your tasks, pages and calendar in Tempo. You can revoke the key at any time.",
          "Whop and Google, only when payment notices are set up: Whop sends Tempo a notice when a membership starts, changes or ends. Tempo stores it in Google's database (Firestore): the numbers of the membership, the plan, the product and your Whop account, the kind of notice, the status, whether the membership is about to end, and the times. Tempo does not store your name, your email address or a card from it.",
        ],
        "Each service has its own terms about what it keeps and for how long, and its own server locations. We will add links and locations here after review.",
      ],
    },
    {
      id: "approval",
      heading: "Who sees your account",
      blocks: [
        "Amit decides by hand who gets in, before or after you sign up. To do that, he sees your email address and when you signed up. Until your account is approved, you see a waiting screen and the AI features stay off.",
      ],
    },
    {
      id: "control",
      heading: "Undo, download and delete",
      blocks: [
        [
          "Deleting a task or a page shows Undo for 5 minutes, and so does a coach change you accepted. Deleted tasks, pages, goals, habits, calendar events and memories are hidden, not erased.",
          "Settings → Memory shows the facts the coach remembers. You can forget any of it, or download it all as a Markdown file.",
          `A download of all your data isn't built yet. Until it is, write to ${EMAIL} to ask for a copy.`,
          ...deleting,
        ],
      ],
    },
    {
      id: "device",
      heading: "Cookies and your device",
      blocks: [
        [
          "Tempo sets sign-in cookies to keep you signed in. The form for the waiting list sets one for a day, to limit repeats. Tempo uses no advertising or tracking cookies.",
          "Your browser keeps a few settings for this device in its local storage, such as theme, text size, the reading font and names you give to chats. When you are signed in, display choices from Settings are saved with your account too.",
          "Your browser also keeps some words you have not saved yet, for example on a page, so that a reload doesn't lose them. If your browser allows it, it also keeps your answer to the age question until that is saved.",
          ...(byCode
            ? [
                "If you tick the box about your age on the sign-in page, your browser can remember that for up to 90 days, so that you need not tick it each time. It keeps a fingerprint of your email address for that, not the address. It goes when you sign out, take the tick away or choose “Use a different email”.",
              ]
            : []),
          "The fonts come with the website itself, so loading a page doesn't contact a font service.",
        ],
      ],
    },
    {
      id: "children",
      heading: "Children",
      blocks: [
        "Tempo is made for adults. It is not meant for children under 13, and we do not knowingly collect their data.",
        DATA_BACKEND === "insforge"
          ? "If we learn that someone with an account is younger than 13, we close the account and delete its data, as described under “Undo, download and delete”."
          : "If we learn that someone with an account is younger than 13, we close the account.",
        `If you think a child under 13 uses Tempo, write to ${EMAIL}.`,
      ],
    },
    {
      id: "law",
      heading: "Law (to be reviewed)",
      blocks: ["The laws of Israel apply to this page. This is part of the draft and needs legal review."],
    },
    {
      id: "changes",
      heading: "Changes to this page",
      blocks: [
        "This page will change as Tempo changes. The date at the top shows the latest version.",
      ],
    },
    {
      id: "contact",
      heading: "Contact",
      blocks: [`Questions, a request for your data, or something here that looks wrong: ${EMAIL}.`],
    },
  ],
};

export default function PrivacyPage() {
  return <LegalDraft kind="privacy" docs={{ en }} />;
}
