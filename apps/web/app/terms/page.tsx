import type { Metadata } from "next";
import { CONTACT_EMAIL as EMAIL } from "@/lib/contact";
import { publicPageMetadata } from "@/lib/public-metadata";
import { type LegalDoc, LegalDraft } from "../privacy/LegalDraft";

/**
 * /terms: a plain first draft of the beta's terms, marked "draft, to be
 * reviewed". The coach and crisis lines match convex/coach.ts and convex/lib/crisisWords.ts (the
 * help card's three resources are repeated here); the price line matches the landing page's beta
 * pricing. The limits section is marked for legal review. Amit reviews before release.
 */

export const metadata: Metadata = publicPageMetadata({
  title: "Terms (draft) — Tempo Flow",
  description:
    "A plain first draft of the rules for using Tempo Flow during the beta. To be reviewed.",
  path: "/terms",
});

const en: LegalDoc = {
  title: "Terms of use",
  updated: "Draft of 31 December 2026",
  lede: "The rules for using Tempo Flow during the beta, in plain words.",
  sections: [
    {
      id: "who",
      heading: "Who you're dealing with",
      blocks: [`Tempo Flow is built and run by one person, Amit. Contact: ${EMAIL}.`],
    },
    {
      id: "beta",
      heading: "Tempo is in beta",
      blocks: [
        [
          "Amit approves each new account by hand. Until yours is approved, you see a waiting screen.",
          "Features may change, move or go away, and things may break. Keep your own copy of anything important.",
          "Amit can pause or close an account, for example when these rules are broken.",
        ],
      ],
    },
    {
      id: "coach",
      heading: "The coach suggests, you decide",
      blocks: [
        [
          "The coach only suggests. Nothing changes in your tasks, pages or templates until you press Accept.",
          "After you accept, Undo stays available for 5 minutes.",
          "The coach is an AI and can be wrong. Check a suggestion before you rely on it.",
          "If you give a personal key to another app, that app acts for you and can change your tasks, pages and calendar directly.",
        ],
      ],
    },
    {
      id: "care",
      heading: "Not therapy, not an emergency service",
      blocks: [
        "Tempo is a coach, not a therapist or counselor. It doesn't diagnose or treat any condition, and it is not an emergency service.",
        "When a message to the coach or a brain dump contains certain crisis words, Tempo doesn't answer with AI. It shows a help card with the same resources as here:",
        [
          "Emergency services: call your local emergency number if you are in immediate danger.",
          "A crisis line near you: search for a suicide or crisis helpline in your country and call or text them.",
          "Someone you trust: tell a friend, family member or doctor how you feel. You don't have to wait for a good moment.",
        ],
        "Tempo doesn't show a helpline number for your country yet, and for now the word check knows English words only. Don't wait for Tempo: if you are in danger, call your local emergency number now.",
      ],
    },
    {
      id: "use",
      heading: "Using Tempo fairly",
      blocks: [
        [
          "Use Tempo for your own planning and notes.",
          "Don't use it to break the law or to hurt anyone.",
          "Don't try to get into other people's accounts, break the service, overload it or get around its limits.",
          "Keep your sign-in email and your personal keys to yourself.",
        ],
      ],
    },
    {
      id: "content",
      heading: "Your words stay yours",
      blocks: [
        "What you write in Tempo is yours. You let Tempo store it and send it to the services named on the privacy page, only to run the app for you.",
      ],
    },
    {
      id: "account",
      heading: "Your account",
      blocks: [
        [
          "You sign in with a link sent to your email. Anyone who can read that email can sign in as you, so keep it safe.",
          "You can delete your account at any time in Settings → Privacy. The privacy page says what happens then.",
        ],
      ],
    },
    {
      id: "price",
      heading: "Price",
      blocks: [
        "Tempo is free during the beta. Signing up asks for no card and charges nothing. When it opens to everyone, there are three plans. These terms will change first.",
      ],
    },
    {
      id: "limits",
      heading: "Limits (to be reviewed)",
      blocks: [
        "This part needs legal review most of all.",
        [
          "Tempo is offered as it is, during a beta. There's no promise that it will always work, be available or never lose data.",
          "As far as the law allows, Amit isn't responsible for losses that come from using Tempo or from relying on what the coach suggests.",
        ],
      ],
    },
    {
      id: "changes",
      heading: "Changes",
      blocks: [
        "These terms will change during the beta. The date at the top shows the latest version.",
      ],
    },
    {
      id: "contact",
      heading: "Contact",
      blocks: [`Questions about these terms: ${EMAIL}.`],
    },
  ],
};

export default function TermsPage() {
  return <LegalDraft kind="terms" docs={{ en }} />;
}
