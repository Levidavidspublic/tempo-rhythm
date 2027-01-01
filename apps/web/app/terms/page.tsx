import { CONTACT_EMAIL as EMAIL } from "@/lib/contact";
import { DATA_BACKEND } from "@/lib/backend-flag";
import type { Metadata } from "next";
import { type LegalDoc, LegalDraft } from "../privacy/LegalDraft";

/**
 * /terms: a plain first draft of the beta's terms, marked "draft, to be
 * reviewed". The coach and help lines match lib/ai/crisis.ts and
 * components/coach-crisis/Help.tsx (its two numbers are repeated here); the price line matches the landing page's beta
 * pricing. The limits section is marked for legal review. Amit reviews before release.
 */

export const metadata: Metadata = {
  title: "Terms (draft) — Tempo Flow",
  description:
    "A plain first draft of the rules for using Tempo Flow during the beta. To be reviewed.",
};

/**
 * What happens when someone turns out to be younger. On InsForge an admin can delete one person for good
 * (delete_person, insforge/migrations/20261227150000_access-delete.sql). The old backend only hides an account.
 */
const younger =
  DATA_BACKEND === "insforge"
    ? "If you are younger than 13, you can't have an account. If we learn that someone with an account is younger than 13, we close the account and delete its data. The privacy page says what deleting an account does."
    : "If you are younger than 13, you can't have an account. If we learn that someone with an account is younger than 13, we close the account.";

const en: LegalDoc = {
  title: "Terms of use",
  updated: "Draft of 31 December 2026",
  lede: "The rules for using Tempo Flow during the beta, in plain words.",
  sections: [
    {
      id: "who",
      heading: "Who you're dealing with",
      blocks: [EMAIL ? `Tempo Flow is built and run by one person, Amit. Contact: ${EMAIL}.` : "Tempo Flow is built and run by one person, Amit."],
    },
    {
      id: "age",
      heading: "Who can use Tempo",
      blocks: [
        "Tempo is made for adults. You must be at least 13 years old to use it.",
        younger,
        ...(EMAIL ? [`If you know of an account like that, write to ${EMAIL}.`] : []),
      ],
    },
    {
      id: "beta",
      heading: "Tempo is in beta",
      blocks: [
        [
          "During the beta, testers are 18 or older.",
          "Amit decides by hand who gets in, before or after you sign up. Until your account is approved, you see a waiting screen.",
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
        "When a message to the coach or a brain dump contains clear words of danger, in English or in Hebrew, Tempo doesn't answer with AI. It shows these help lines instead. The check can miss words.",
        [
          "In Israel, call 101 for an emergency.",
          "In Israel, call 1201 for emotional support.",
        ],
        "Outside Israel, call your local emergency number if you are in immediate danger, or search for a suicide or crisis helpline in your country and call or text them.",
        "You can also tell someone you trust: a friend, family member or doctor. You don't have to wait for a good moment.",
        "Don't wait for Tempo: if you are in danger, call your local emergency number now.",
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
          (DATA_BACKEND === "insforge" ? "You sign in with a six-digit code sent to your email." : "You sign in with a link sent to your email.") +
            " Anyone who can read that email can sign in as you, so keep it safe.",
          "Once your account is approved, you can delete it in Settings → Privacy. The only admin account can’t be deleted this way. While you wait for approval, you have no settings screen yet. The privacy page says what you can do then, and what deleting does.",
        ],
      ],
    },
    {
      id: "price",
      heading: "Price",
      blocks: [
        "Tempo is free during the beta. Signing up asks for no card and charges nothing. If paid plans come later, these terms will change first.",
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
      id: "law",
      heading: "Law (to be reviewed)",
      blocks: ["The laws of Israel apply to these terms. This is part of the draft and needs legal review."],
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
      blocks: [EMAIL ? `Questions about these terms: ${EMAIL}.` : "Email contact is currently unavailable."],
    },
  ],
};

export default function TermsPage() {
  return <LegalDraft kind="terms" docs={{ en }} />;
}
