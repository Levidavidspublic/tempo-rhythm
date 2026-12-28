import { CONTACT_EMAIL as EMAIL } from "@/lib/contact";
import { TERMS } from "@/lib/first-words";
import type { Metadata } from "next";
import { DATA_BACKEND } from "@/lib/backend-flag";
import { type LegalDoc, LegalDraft } from "./LegalDraft";

/**
 * /privacy: a plain first draft of what Tempo stores and which services it calls,
 * marked "draft, to be reviewed". Every claim matches the code on the day it was written
 * (convex/schema.ts, convex/lib/accountDeletion.ts, convex/lib/ai_router.ts, convex/voice.ts,
 * convex/auth.ts, convex/mcp.ts). What the code can't show (provider terms and server locations,
 * a minimum age, final erasure) is left for review and says so. Amit reviews before release.
 */

export const metadata: Metadata = {
  title: "Privacy (draft) — Tempo Flow",
  description:
    "A plain first draft of what Tempo Flow stores, why, and which services handle it. To be reviewed.",
};

/**
 * What deleting an account really does. On InsForge the account's row goes, and every row that hangs on it
 * (insforge/migrations/20261227130000_person-gone.sql). On the old backend it is still only hidden.
 */
const deleting: readonly string[] =
  DATA_BACKEND === "insforge"
    ? [
        "To delete your account, go to Settings → Privacy → Delete my account. Tempo asks you once. Everything in Tempo is deleted now. If you had connected Executor, a locked key to end that connection can stay up to 24 hours. Then it is gone too. You are signed out everywhere. It can’t be undone.",
        "What can stay after that: your email address, if it is on the list of people who asked to join or were let in; what a coach reply cost, without your name; and the record of a payment, if you made one. An app you connected keeps what it already received.",
        "The company that runs our database may keep backups for a while. We have not checked for how long yet. We will add it here after review.",
        EMAIL ? `While you wait for approval you have no settings screen yet. Write to ${EMAIL} and we delete the account for you.` : "While you wait for approval you have no settings screen yet. Email contact is currently unavailable.",
      ]
    : [
        "To delete your account, go to Settings → Privacy → Delete my account. Your pages, tasks, habits, chats, memories and settings leave the app at once, and the coach can no longer read them. If you sign in again within 30 days, the account opens again, empty.",
        "Today, deleting your account hides your data and marks it deleted. It is not yet erased from the database: the job that erases it for good isn't built yet. We will update this section when it is.",
      ];

const en: LegalDoc = {
  title: "Privacy",
  updated: "Draft of 25 December 2026",
  lede: "What Tempo Flow keeps about you, why, and who else handles it. This page describes the app as it is built today.",
  sections: [
    {
      id: "who",
      heading: "Who runs Tempo",
      blocks: [
        EMAIL ? `Tempo Flow is built and run by one person, Amit. For anything on this page, write to ${EMAIL}.` : "Tempo Flow is built and run by one person, Amit.",
      ],
    },
    {
      id: "stores",
      heading: "What Tempo stores",
      blocks: [
        "Tempo keeps what it needs to run the app for you:",
        [
          "Your account: your email address, the name you give, when you joined, and whether your account is approved.",
          "What you make: pages and notes, tasks and their steps, habits and check-ins, goals, day plans and time blocks, focus sessions, calendar events, templates, and reminders with their words.",
          "Your chats with the coach: what you write, what the coach answers, and the suggestions you accepted or turned down.",
          "What Tempo remembers about you: short notes you added or imported yourself.",
          "Your settings: theme, language, the day your week starts, your time zone, the coach's style and similar choices.",
          "Voice: how long each voice session lasted. Never the audio. What you say becomes text and is saved in the chat, like a typed message.",
          "Connection keys: if you make a personal key for another app, Tempo keeps only a fingerprint (hash) of it, never the key itself.",
          "Signing in: your sign-in sessions (you stay signed in for up to 30 days) and one-time sign-in links.",
        ],
      ],
    },
    {
      id: "never",
      heading: "What Tempo does not do",
      blocks: [
        [
          "No usage tracking. Tempo does not record which screens or buttons you use. The setting for it stays off and locked.",
          "No ads, and we don't sell your data.",
          "A brain dump isn't kept as you wrote it. The text goes to the AI model to be sorted, and Tempo saves only what you choose to keep, as a page or as tasks.",
          "If a message to the coach or a brain dump contains certain crisis words, Tempo doesn't send it to the AI model. It shows a help card instead.",
        ],
      ],
    },
    {
      id: "services",
      heading: "Who else handles your data",
      blocks: [
        "Tempo uses these services to run:",
        [
          "Convex stores everything listed above and runs Tempo's server code.",
          "Vercel hosts the website. Like any web host, it receives your requests, including your IP address.",
          "Resend sends the sign-in email. It receives your email address and the sign-in link.",
          "DeepInfra runs the AI model. For a coach reply it receives your message, the recent messages in that chat, today's open tasks and the page you have open beside the coach. It also receives a brain dump's text when you sort one, and a reminder's words when you ask for suggestions.",
          TERMS,
          "Voice, only when it is switched on: your microphone audio goes straight from your browser to Deepgram, which turns it into text, and DeepInfra reads the coach's replies aloud.",
          "An app you connect yourself: if you give a personal key (Settings → Integrations) to another AI app, that app can read and change your tasks, pages and calendar in Tempo. You can revoke the key at any time.",
        ],
        "Each service has its own terms about what it keeps and for how long, and its own server locations. We will add links and locations here after review.",
      ],
    },
    {
      id: "approval",
      heading: "Who sees your account",
      blocks: [
        "Amit approves each new account by hand. To do that, he sees your email address, your name and when you signed up. Until your account is approved, you see a waiting screen and the AI features stay off.",
      ],
    },
    {
      id: "control",
      heading: "Undo, download and delete",
      blocks: [
        [
          "Deleting a task or a page shows Undo for 5 minutes, and so does a coach change you accepted. Deleted tasks and pages are hidden and kept, so they can come back. Deleting a goal or a habit erases it at once.",
          "Settings → Memory shows everything Tempo remembers. You can forget any of it, or download it all as a Markdown file.",
          EMAIL ? `A download of all your data isn't built yet. Until it is, write to ${EMAIL} to ask for a copy.` : "A download of all your data isn’t available.",
          ...deleting,
        ],
      ],
    },
    {
      id: "device",
      heading: "Cookies and your device",
      blocks: [
        [
          "Tempo sets sign-in cookies to keep you signed in. It uses no advertising or tracking cookies.",
          "Your browser keeps a few settings for this device in its local storage, such as theme, language, text size and the reading font. They stay on the device.",
          "The fonts come with the website itself, so loading a page doesn't contact a font service.",
        ],
      ],
    },
    {
      id: "children",
      heading: "Children",
      blocks: [
        "Tempo is made for adults. A minimum age isn't set yet. We will add it here after review.",
      ],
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
      blocks: [EMAIL ? `Questions, a request for your data, or something here that looks wrong: ${EMAIL}.` : "Email contact is currently unavailable."],
    },
  ],
};

export default function PrivacyPage() {
  return <LegalDraft kind="privacy" docs={{ en }} />;
}
