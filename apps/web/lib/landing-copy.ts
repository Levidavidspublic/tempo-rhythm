/**
 * The landing page's words (apps/web/app/page.tsx).
 *
 * Every line says what the Workspace does today, checked against components/flow/**:
 * - No testimonials, user counts or screen counts: none of them come from real people or data.
 * - Coach lines and sample pages are labelled as examples.
 * - No App Store or Google Play claim: there is no store listing. The web app runs in a
 *   laptop or phone browser.
 * - Voice is not offered: it does not work yet.
 * - "Free during the beta" is the only price here, and Amit approves each account by hand.
 * - Sign-in is a six-digit code by email (components/auth/SignInForm.tsx), not a link.
 * - A brain dump gives at most 20 cards (MAX_CARDS in lib/server/ops/flow/capture.ts).
 * - Undo is promised for one thing only: a card you accepted, for five minutes (ProposalCard.tsx).
 *   A draft you save from the Coach's own box has none.
 * - Find goes to the sections in components/flow/shell/places.ts, not to every screen.
 */
import type { Lang } from "./i18n";

type Card = { title: string; body: string };

/** One line of the example page. `note` is a muted closing line. */
export type SampleLine = {
  kind: "title" | "heading" | "line" | "note";
  text: string;
  /** A task on the page: ticked or open. */
  done?: boolean;
};

export type LandingCopy = {
  meta: { title: string; description: string };
  nav: {
    label: string;
    home: string;
    features: string;
    coach: string;
    letter: string;
    pricing: string;
    signIn: string;
    join: string;
  };
  hero: {
    badge: string;
    titleStart: string;
    titleEmphasis: string;
    titleEnd: string;
    lede: string;
    note: string;
    dumpLabel: string;
    dump: string;
    coachLabel: string;
    coachBody: string;
    weekLabel: string;
    weekBody: string;
  };
  features: {
    title: string;
    lede: string;
    page: Card & { sampleLabel: string; sample: readonly SampleLine[] };
    brainDump: Card & { orderLabel: string; order: readonly { text: string; tag: string }[] };
    coach: Card & { exampleLabel: string; example: string };
    order: Card;
    today: Card;
    routines: Card;
    find: Card & { keys: string; macKeys: string };
  };
  coach: {
    title: string;
    lede: string;
    points: readonly string[];
    examples: readonly { line: string; caption: string }[];
  };
  letter: { from: string; title: string; paragraphs: readonly string[]; signature: string };
  pricing: { title: string; lede: string; steps: readonly string[]; cta: string };
  footer: {
    label: string;
    tagline: string;
    pricing: string;
    privacy: string;
    terms: string;
    contact: string;
    license: string;
  };
};

const en: LandingCopy = {
  meta: {
    title: "Tempo Flow — a planner that won't shame you",
    description:
      "A planner and coach for adults with ADHD, autism or learning disabilities. Type what's on your mind, get a card for each task, event and note, and start with one small step. Free during the beta.",
  },
  nav: {
    label: "Main",
    home: "Tempo Flow home",
    features: "What it does",
    coach: "The coach",
    letter: "Amit's letter",
    pricing: "Pricing",
    signIn: "Sign in",
    join: "Join the free beta",
  },
  hero: {
    badge: "In beta. Amit approves each account by hand.",
    titleStart: "A planner that won't ",
    titleEmphasis: "shame",
    titleEnd: " you.",
    lede: "Tempo Flow is a planner and coach for adults with ADHD, autism or learning disabilities. Type everything that's on your mind. Tempo turns it into tasks, events and notes, and helps you start with one small step. Nothing goes on your list until you say yes.",
    note: "Free during the beta. No card and no password. Use it in the browser on a laptop or a phone.",
    dumpLabel: "Example: what you type",
    dump: "Reply to Dana about Saturday. Dentist on Tuesday at 10. Pay the electricity bill by Sunday. The tax form is stressing me out.",
    coachLabel: "Example: when you're stuck",
    coachBody: "Open the tax form and read the first line. Two minutes. That's all for now.",
    weekLabel: "Example: a habit",
    weekBody: "3 of 5 days this week. There is no streak to lose.",
  },
  features: {
    title: "Less to hold in your head.",
    lede: "Tasks, calendar, pages, habits and a coach, in one place.",
    page: {
      title: "A page for each day",
      body: "Write in plain pages and link one to another. Each day has its own page, with the tasks you planned for that day already on it.",
      sampleLabel: "Example: a daily page",
      sample: [
        { kind: "title", text: "Thursday" },
        { kind: "heading", text: "Tasks for this day" },
        { kind: "line", text: "Pay the electricity bill", done: true },
        { kind: "line", text: "Reply to Dana about Saturday", done: false },
        { kind: "heading", text: "Notes" },
        { kind: "note", text: "Tax form after lunch. Last year's papers are in the blue folder." },
      ],
    },
    brainDump: {
      title: "Empty your head",
      body: "Type it all in one messy pile. Tempo makes a card for each thing it finds, up to 20 at a time. You accept, edit or reject each card.",
      orderLabel: "Example: what Tempo makes of it",
      order: [
        { text: "Reply to Dana about Saturday", tag: "Task" },
        { text: "Dentist", tag: "Event, Tuesday 10:00" },
        { text: "Pay the electricity bill", tag: "Task, due Sunday" },
        { text: "Look at the tax form", tag: "Task" },
      ],
    },
    coach: {
      title: "Nudges in your own words",
      body: "The coach can write first: a morning plan, a nudge when a block starts and an evening wrap-up. You choose the hours, and you can pause it.",
      exampleLabel: "Example: a sentence you wrote yourself",
      example: "“Teapot on? Then Dana. Ten minutes, tops.”",
    },
    order: {
      title: "Break it down",
      body: "Ask for steps when a task is too big. You choose the size, from a few big ones to tiny ones.",
    },
    today: {
      title: "Three things today",
      body: "Today shows three things and your day beside them. Say that you feel low, and it shrinks to one small thing.",
    },
    routines: {
      title: "Habits and routines",
      body: "Habits have no streak counter. A routine shows you one step at a time.",
    },
    find: {
      title: "Find a section",
      body: "Type a few letters of its name and go there.",
      keys: "Ctrl K",
      macKeys: "⌘ K",
    },
  },
  coach: {
    title: "It suggests. You decide.",
    lede: "Whatever the coach wants to add or remember comes as a card. Nothing is saved until you say yes, and an accepted card has an Undo for five minutes.",
    points: [
      "You set how much it pushes, from 0 to 10.",
      "You can read, correct and forget everything it remembers about you.",
      "Your chats are kept, and you can search them.",
    ],
    examples: [
      {
        line: "“Shall I remember that mornings are hard for you?”",
        caption: "Example: a memory that waits for your yes",
      },
    ],
  },
  letter: {
    from: "A letter from Amit",
    title: "Why Tempo exists.",
    paragraphs: [
      "Tempo started as a tool I needed for my own brain. Most planners are made for people who already start, switch and remember on their own. When that is the hard part, a long list is one more thing to feel bad about.",
      "So Tempo keeps your day on one calm page, sorts the mess with you, and has a coach that suggests changes. It changes nothing until you say yes, and you can undo an accepted card for five minutes.",
      "It is a coach, not a therapist. It is also a small beta: I approve each account by hand, so I can listen and fix things fast.",
      "If it works for you, that is enough. The beta is free while it is open. If it does not fit, you can leave it there.",
    ],
    signature: "— Amit",
  },
  pricing: {
    title: "Free during the beta.",
    lede: "No card, and no trial clock. Amit approves each account by hand, so the first time takes a little patience.",
    steps: [
      "Sign up with your email. We send you a six-digit code, so there is no password.",
      "Amit approves your account. No email is sent when that happens.",
      "Is the page still open? Then Tempo opens by itself. If not, come back and sign in with the same email.",
    ],
    cta: "Join the free beta",
  },
  footer: {
    label: "Footer",
    tagline: "A coach, not a therapist.",
    pricing: "Pricing",
    privacy: "Privacy",
    terms: "Terms",
    contact: "Contact",
    license: "© 2026 Tempo Flow · MIT",
  },
};

export function getLandingCopy(_lang: Lang): LandingCopy {
  return en;
}
