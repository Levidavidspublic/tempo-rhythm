/**
 * v3 screens: Settings (profile, preferences, privacy, integrations), billing, trial end and onboarding (docs/design/v3/screen-map.md),
 * plus the coach controls on /coach (coachCtl.) and the day timeline on /plan (timeline.).
 * written for these React screens (no backend for the designed action, or copy the HTML lacks).
 */
export const en = {
  // Shared
  "set.retry": "Retry",
  "set.offline": "You're offline. Changes save when you're back.",
  "set.on": "On",
  "set.off": "Off",
  "set.dismiss": "Dismiss",
  "set.close": "Close",
  "set.later": "Coming later",
  "set.notYet": "Not available yet", // new
  "set.saved": "Saved.",
  "set.saving": "Saving…",

  // Settings index (new: the design has the same list in the rail's Settings group)
  "set.hub.title": "Settings",
  "set.hub.sub": "How Tempo works for you, in one place.", // new
  "set.nav.profile": "Profile",
  "set.nav.prefs": "Preferences",
  "set.nav.integ": "Integrations",
  "set.nav.privacy": "Privacy",
  "set.nav.billing": "Plan and billing",
  "set.nav.notif": "Notifications",
  "set.nav.notifSub": "What Tempo told you lately.", // new
  "set.nav.memorySub": "What Tempo remembers about you.", // new
  "set.nav.nagsSub": "Your reminders and the words they use.", // new
  "set.nav.founder": "Ask the founder",
  "set.nav.founderSub": "A person reads every message.",

  // Ask the founder (ask-founder.html; its form has no backend, so the page gives Amit's email)
  "set.founder.title": "Ask the founder",
  "set.founder.sub": "Amit builds Tempo and reads every message himself. Questions, ideas, something that feels off: all welcome.",
  "set.founder.mail": "Write to Amit", // new
  "set.founder.mailHelp": "For now, you can reach him by email.", // new

  // Profile (settings-profile.html)
  "set.profile.title": "Profile",
  "set.profile.sub": "Who you are to Tempo. Change anything, any time.",
  "set.profile.offline": "You can keep editing. Nothing is lost.",
  "set.profile.about": "About you",
  "set.profile.aboutDesc": "Only you and the coach see this.",
  "set.profile.errOne": "One thing needs a look before saving",
  "set.profile.errMany": "A few things need a look before saving", // new
  "set.profile.name": "Full name",
  "set.profile.nameErr": "Add a name. Your first name is enough.",
  "set.profile.email": "Email",
  "set.profile.emailHelp":
    "You sign in with a link sent here. There is no password. Changing your email here isn't available yet.", // new: no email-change backend
  "set.profile.save": "Save changes",
  "set.profile.reset": "Undo my edits",
  "set.profile.saved": "Saved",
  "set.profile.saveError": "Couldn't save your profile. What you typed is still here, so try again.", // new
  "set.profile.signTitle": "Signing in",
  "set.profile.soLabel": "Sign out on this device",
  "set.profile.soHelp": "Your pages stay safe. Sign back in with a link to your email.",
  "set.profile.soBtn": "Sign out",
  "set.profile.soError": "Couldn't sign out. Try again in a moment.", // new
  "set.profile.loading": "Loading your profile",
  "set.profile.errorTitle": "Couldn't load your profile.",
  "set.profile.errorBody": "Your details are safe. Try again in a moment.",

  // Preferences (settings-prefs.html)
  "set.prefs.title": "Preferences",
  "set.prefs.sub": "Make Tempo comfortable to read and to use. Changes save as you go.",
  "set.prefs.offline": "Look and text size change on this device right away.",
  "set.prefs.look": "How Tempo looks",
  "set.prefs.theme": "Theme",
  "set.prefs.themeLight": "Light",
  "set.prefs.themeDark": "Dark",
  "set.prefs.themeSystem": "Match this device",
  "set.prefs.size": "Text size",
  "set.prefs.sizeHelp": "Changes text everywhere in Tempo.",
  "set.prefs.sizeS": "Small",
  "set.prefs.sizeM": "Medium",
  "set.prefs.sizeL": "Large",
  "set.prefs.dys": "Reading font",
  "set.prefs.dysHelp": "A font made for easier reading, with more space between letters. Helpful with dyslexia.",
  "set.prefs.motion": "Less motion",
  "set.prefs.motionHelp":
    "Tempo follows your device. When \"Reduce motion\" is on in your system settings, animations stop and words carry the meaning.",
  "set.prefs.motionBadge": "Follows device",
  "set.prefs.coach": "How the coach works",
  "set.prefs.coachDesc": "This is the starting point for every new chat. You can still change it inside a chat.",
  "set.prefs.dialHelp":
    "Quiet: the coach waits for you to ask. Steady: gentle check-ins. Push: more nudges and firmer plans.",
  "set.prefs.week": "Your week and notices",
  "set.prefs.weekStart": "Week starts on",
  "set.prefs.weekHelp": "Used by the calendar and your weekly page.",
  "set.prefs.sun": "Sunday",
  "set.prefs.mon": "Monday",
  "set.prefs.sat": "Saturday", // new: a stored Saturday start stays visible
  "set.prefs.tz": "Time zone", // new: existing setting, kept
  "set.prefs.tzHelp": "Where your day starts and ends.", // new
  "set.prefs.email": "Email reminders", // new: existing setting, kept
  "set.prefs.emailHelp": "Reminders can also arrive by email.", // new
  "set.prefs.inApp": "Notices in Tempo", // new: existing setting, kept
  "set.prefs.inAppHelp": "Short notices inside Tempo, in Notifications.", // new
  "set.prefs.billing": "Billing notices",
  "set.prefs.billingHelp":
    "Stays on, so a charge never surprises you. Nothing is charged during early access, and these notices aren't built yet.", // adjusted: no notice workflow exists
  "set.prefs.saveError": "That change didn't save. Try again in a moment.", // new
  "set.prefs.loading": "Loading your preferences",
  "set.prefs.errorTitle": "Couldn't load your preferences.",
  "set.prefs.errorBody": "Your settings are safe. Try again in a moment.",

  // Coach dial (settings-prefs.html, onboarding.html)
  "set.dial.label": "How much should the coach push?",
  "set.dial.of": "of 10",
  "set.dial.quiet": "Quiet",
  "set.dial.steady": "Steady",
  "set.dial.push": "Push",

  // Coach controls on /coach (push dial and panic; its own levels: Gentle, Steady, Firm)
  "coachCtl.title": "How the coach pushes",
  "coachCtl.loading": "Loading your coach settings.",
  "coachCtl.hint": "0 is gentle. 10 is firm. Let go of the slider to save.",
  "coachCtl.level.gentle": "Gentle",
  "coachCtl.level.steady": "Steady",
  "coachCtl.level.firm": "Firm",
  "coachCtl.saved": "Saved",
  "coachCtl.saveError": "That didn't save. Try again?",
  "coachCtl.panic": "Panic",
  "coachCtl.panicHint": "One small action, then the coach stays quiet until you clear it.",
  "coachCtl.panicFallback": "Take a breath. Nothing is due right now.",
  "coachCtl.clear": "I’m okay now",
  "coachCtl.minutes.under": "Under a minute left",
  "coachCtl.minutes.one": "1 minute left",
  "coachCtl.minutes.many": "{n} minutes left",

  // Day timeline on /plan ({time} and {range} are filled in the app language's clock)
  "timeline.title": "Day timeline",
  "timeline.insforge.calendarPending": "Calendar events are not available here yet.",
  "timeline.insforge.empty": "No time blocks scheduled for this day.",
  "timeline.insforge.loading": "Loading your schedule…",
  "timeline.insforge.error": "Your schedule could not refresh. Any blocks shown may be out of date.",
  "timeline.signedOut": "Sign in to see this day's blocks and events.",
  "timeline.signIn": "Sign in",
  "timeline.badDate": "That date doesn't look right.",
  "timeline.empty": "Nothing planned yet. Click a time to add a block.",
  "timeline.error": "That didn't stick. You can try again.",
  "timeline.addAt": "Add a block at {time}",
  "timeline.now": "Now",
  "timeline.done": "Done",
  "timeline.letGo": "Let it go",
  "timeline.undo": "Undo",
  "timeline.doneAt": "Done {range}",
  "timeline.letGoAt": "Let it go {range}",
  "timeline.undoAt": "Undo {range}",
  "timeline.status.done": "Done",
  "timeline.status.letGo": "Let go",

  // Time-block dialog on /plan (add or edit a block; {from} and {to} are in the app language's clock)
  "timeBlock.newTitle": "New time block",
  "timeBlock.editTitle": "Edit time block",
  "timeBlock.description": "Set aside a slot for a task, habit or focus time.",
  "timeBlock.close": "Close",
  "timeBlock.field.title": "Title",
  "timeBlock.field.start": "Start time",
  "timeBlock.field.kind": "Type",
  "timeBlock.field.length": "Length (minutes)",
  "timeBlock.field.task": "Link a task",
  "timeBlock.field.habit": "Link a habit",
  "timeBlock.noTask": "No task",
  "timeBlock.noHabit": "No habit",
  "timeBlock.kind.focus": "Focus",
  "timeBlock.kind.task": "Task",
  "timeBlock.kind.habit": "Habit",
  "timeBlock.kind.break": "Break",
  "timeBlock.kind.other": "Other",
  "timeBlock.error.title": "Give this block a name.",
  "timeBlock.error.start": "Pick a start time between {from} and {to}.",
  "timeBlock.error.length": "Use whole minutes, from 5 to 720.",
  "timeBlock.error.pastMidnight": "This block runs past midnight. Shorten it or start earlier.",
  "timeBlock.error.kind": "Pick a type for this block.",
  "timeBlock.error.save": "Could not save that block right now. Try again?",
  "timeBlock.error.delete": "Could not delete that block right now. Try again?",
  "timeBlock.deleteAsk": "Delete this block?",
  "timeBlock.deleteYes": "Yes, delete",
  "timeBlock.deleteKeep": "Keep it",
  "timeBlock.delete": "Delete block",
  "timeBlock.cancel": "Cancel",
  "timeBlock.saving": "Saving…",
  "timeBlock.save": "Save changes",
  "timeBlock.add": "Add block",

  // Privacy (settings-privacy.html)
  "set.privacy.title": "Privacy",
  "set.privacy.sub": "Your data is yours. Take it with you, or take it away.",
  "set.privacy.offline": "Deleting needs a connection, so it waits until you're back.", // adjusted: export is not available yet
  "set.privacy.usage": "Usage data",
  "set.privacy.anLabel": "Help improve Tempo",
  "set.privacy.anHelp":
    "Shares which buttons and screens get used, so Amit can see what's confusing. Never what you write or say. Off unless you turn it on.",
  "set.privacy.anLocked": "Tempo doesn't collect usage data yet, so this stays off for now.", // new
  "set.privacy.data": "Your data",
  "set.privacy.exLabel": "Download a copy of everything",
  "set.privacy.exHelp": "Your pages, tasks, habits, chats and memories, in one ZIP file. This isn't ready yet.", // adjusted
  "set.privacy.polLabel": "Privacy policy",
  "set.privacy.polHelp": "The full details, in plain words.",
  "set.privacy.polBtn": "Read it",
  "set.privacy.leave": "Leave Tempo",
  "set.privacy.delLabel": "Delete my account",
  "set.privacy.delHelp":
    "Your pages, tasks, habits, chats and settings are removed, and your plan ends. Signing in again within 30 days reopens the account, but what was removed doesn't come back.", // what users.deleteMyAccount and signInRestorePatch do: only the account row is restored
  "set.privacy.delBtn": "Delete my account",
  "set.privacy.dsTitle": "Delete your account?",
  "set.privacy.dsBody": "This removes, right away:", // adjusted
  "set.privacy.dsL1": "Your pages, tasks, habits and plans",
  "set.privacy.dsL2": "Your chats with the coach and what Tempo remembers",
  "set.privacy.dsL3": "Your plan. Nothing more is charged.",
  "set.privacy.dsTip": "Signing in again within 30 days reopens the account, empty: the pages, tasks and chats removed here don't come back.", // new: ACCOUNT_RESTORE_GRACE_MS restores the account row only
  "set.privacy.dsOk": "I understand. Delete my account now.", // adjusted
  "set.privacy.dsNeed": "Tick this to turn on the delete button.",
  "set.privacy.dsKeep": "Keep my account",
  "set.privacy.dsConfirm": "Delete my account",
  "set.privacy.deleting": "Deleting…", // new
  "set.privacy.delError": "Couldn't delete the account. Nothing was removed, so you can try again.", // new
  "set.privacy.deletedSignOut": "Your account is deleted. Signing out didn't finish.", // new
  "set.privacy.signOutRetry": "Sign out", // new
  "set.privacy.loading": "Loading your privacy settings",
  "set.privacy.errorTitle": "Couldn't load your privacy settings.",
  "set.privacy.errorBody": "Nothing was changed or shared. Try again in a moment.",

  // Integrations (settings-integrations.html)
  "set.integ.title": "Integrations",
  "set.integ.sub": "Other apps Tempo will be able to work with.",
  "set.integ.offline": "This list is the same online or offline.",
  "set.integ.nTitle": "Nothing is connected yet.",
  "set.integ.nBody": "Connections are coming later. We'd rather tell you that than show a button that doesn't work.",
  "set.integ.soonDesc": "What each one would let Tempo do for you.",
  "set.integ.c1": "See your fixed events next to your plan, so Tempo never books over them.",
  "set.integ.c2": "Spot promises in your email, like \"I'll send it Friday\", and offer them as tasks.",
  "set.integ.c3": "Send a thought to Tempo from a chat and find it in your Inbox.",
  "set.integ.c4": "The same as WhatsApp, for people who use Telegram.",
  "set.integ.c5": "Bring your notes in as Tempo pages. They're Markdown on both sides.",
  "set.integ.c6": "Bring old notes over once, so nothing gets left behind.",
  "set.integ.askLabel": "Want one sooner?", // new
  "set.integ.askHelp": "Tell Amit which one you'd use first. A person reads every message.", // new
  "set.integ.askBtn": "Ask the founder",
  "set.integ.promise": "Our promise for when they arrive",
  "set.integ.p1": "Tempo reads only what you allow, and you can disconnect any time.",
  "set.integ.p2": "Tempo asks you before every change it makes outside the app.",
  "set.integ.p3": "Tempo doesn't keep copies of your messages. It keeps only the tasks or notes you say yes to.",
  "set.integ.now": "Available now",
  "set.integ.memLabel": "Memories from ChatGPT or Claude",
  "set.integ.memHelp":
    "Paste what they remember about you once. You choose what Tempo keeps. This is a one-time import, not a live connection.",
  "set.integ.memBtn": "Import",
  "set.integ.loading": "Loading connections",
  "set.integ.errorTitle": "Couldn't load this page.",
  "set.integ.errorBody": "Nothing changed. Try again in a moment.",

  // MCP tokens on Integrations (existing card; its English copy is unchanged)
  "set.mcp.title": "Connect an AI assistant (MCP)",
  "set.mcp.desc":
    "Let an assistant such as Executor read and add your tasks, notes and calendar. Each token is personal and can be revoked at any time.",
  "set.mcp.pending": "Your account is waiting for approval. You can create MCP tokens once it is approved.",
  "set.mcp.tokenName": "Token name",
  "set.mcp.create": "Create token",
  "set.mcp.once": "You won't see this again. Copy it now.",
  "set.mcp.newToken": "New MCP token",
  "set.mcp.copy": "Copy",
  "set.mcp.copied": "Copied",
  "set.mcp.done": "Done",
  "set.mcp.yours": "Your tokens",
  "set.mcp.loadingTokens": "Loading your tokens.",
  "set.mcp.none": "No tokens yet.",
  "set.mcp.created": "created",
  "set.mcp.lastUsed": "last used",
  "set.mcp.never": "never",
  "set.mcp.revoke": "Revoke",
  "set.mcp.connect": "Connect Executor",
  "set.mcp.connectHelp": "Add an MCP source of type Streamable HTTP with these values:",
  "set.mcp.errMax": "You already have 10 active tokens. Revoke one first.",
  "set.mcp.errName": "Give the token a name first.",
  "set.mcp.errCreate": "We couldn't create that token. Try again in a moment.",
  "set.mcp.errCopy": "Copy didn't work. Select the token and copy it by hand.",
  "set.mcp.errRevoke": "We couldn't revoke that token. Try again in a moment.",

  // Plan and billing (billing.html)
  "set.billing.title": "Plan and billing",
  "set.billing.sub": "Every price, in full, all the time. No surprises.",
  "set.billing.offline": "You can read the prices. Changing your plan needs a connection.",
  "set.billing.current": "Current plan", // new: region name
  "set.billing.earlyTitle": "You were approved early, so you have Max.",
  "set.billing.earlyBody":
    "Everyone approved during early access gets the top tier included. You don't need to choose anything below. The prices are here so you always know them.",
  "set.billing.planTitle": "Your plan is {tier}.", // new
  "set.billing.noneTitle": "You don't have a plan right now.", // new
  "set.billing.pricesBody": "The prices are here so you always know them.",
  "set.billing.tiers": "Plans",
  "set.billing.cycle": "Billing period",
  "set.billing.month": "Monthly",
  "set.billing.year": "Yearly, two months free",
  "set.billing.trial": "Trial",
  "set.billing.trialDesc": "Try everything in Basic first.",
  "set.billing.per3w": "for 3 weeks",
  "set.billing.fBasicAll": "Everything in Basic",
  "set.billing.fTrialThen": "Then Basic at $10 a month, only if you choose it", // adjusted: no automatic conversion exists
  "set.billing.fTrialNote": "Nothing turns into a payment on its own", // adjusted: no reminder or conversion workflow exists
  "set.billing.trialCta": "For new accounts only.",
  "set.billing.basic": "Basic",
  "set.billing.basicDesc": "Pages, plans and the coach in writing.",
  "set.billing.perMonth": "a month",
  "set.billing.perYear": "a year, two months free",
  "set.billing.fPages": "Pages, templates, tasks and habits",
  "set.billing.fCoach": "The coach in chat, with memory you control",
  "set.billing.fPtt": "Push-to-talk voice messages",
  "set.billing.pro": "Pro",
  "set.billing.proDesc": "Talk it through out loud.",
  "set.billing.fLive1": "Live voice calls with the coach,",
  "set.billing.fLive2": "minutes a day",
  "set.billing.max": "Max",
  "set.billing.maxDesc": "The most time to talk.",
  "set.billing.yours": "Your plan",
  "set.billing.maxCta": "Included with your early access.",
  "set.billing.chooseLater": "Choosing a plan opens after early access.", // new: no checkout yet
  "set.billing.bcTitle": "Before any charge",
  "set.billing.bcDesc": "Nothing is charged during early access, and no trial turns into a payment. When paid plans start, the plan is to remind you before any charge:", // adjusted: no reminder workflow exists yet
  "set.billing.bc3d": "days before",
  "set.billing.bc1d": "day before",
  "set.billing.bc1h": "hour before",
  "set.billing.bcWhere": "By email and here in Tempo. These reminders aren't built yet. To cancel, write to the founder from this page; there's no cancel button yet.", // adjusted: no reminder or cancel backend
  "set.billing.payLabel": "How you pay",
  "set.billing.payHelp": "Payments go through Polar, a payment service. Tempo never sees your card number.",
  "set.billing.qLabel": "A question about money?",
  "set.billing.qHelp": "Ask Amit directly. A person reads every message.",
  "set.billing.qBtn": "Ask the founder",
  "set.billing.loading": "Loading your plan",
  "set.billing.errorTitle": "Couldn't load your plan.",
  "set.billing.errorBody": "Nothing was charged or changed. Try again in a moment.",

  // Trial end (trial-end.html)
  "set.trial.title": "Your trial ends soon", // adjusted: the end date is not known here
  "set.trial.lede": "You've had three weeks of Tempo for $1. Here's exactly what happens next, so you can decide calmly.",
  "set.trial.kThen": "If you do nothing",
  "set.trial.vThen": "Nothing changes on its own. A plan starts only when you choose one with the founder.", // adjusted: no automatic conversion exists
  "set.trial.kPrice": "Basic costs",
  "set.trial.vMonth": "a month",
  "set.trial.nyTitle": "Continuing or cancelling here isn't available yet.", // new
  "set.trial.nyBody": "Nothing is charged from this page. Ask Amit and a person will help you.", // new
  "set.trial.plans": "See every plan",
  "set.trial.foot": "Questions first? Ask Amit, the founder. A person reads every message.",
  "set.trial.ask": "Ask the founder",
  "set.trial.noneTitle": "You're not on a trial", // new
  "set.trial.noneEarly":
    "You were approved early, so you have Max. Nothing is charged, and there's nothing to decide here.", // new
  "set.trial.noneBody": "There's nothing to decide here. Your plan page shows every price.", // new
  "set.trial.today": "Back to Today",
  "set.trial.offTitle": "You're offline right now.",
  "set.trial.offBody": "Nothing is charged while you're offline.",
  "set.trial.loading": "Loading your trial details",
  "set.trial.errorTitle": "Couldn't load your trial details.",
  "set.trial.errorBody": "Nothing has been charged. Try again, or see every plan.",

  // Onboarding (onboarding.html)
  "set.onb.step": "Step",
  "set.onb.of": "of",
  "set.onb.offTitle": "You're offline.",
  "set.onb.offBody": "Your choices are kept and save when you're back.",
  "set.onb.errTitle": "Couldn't save this step.",
  "set.onb.errBody": "What you entered is still here. Try Continue again.",
  "set.onb.s1Title": "Welcome. Let's set Tempo up for you.",
  "set.onb.s1Lede": "Five short steps. You can change all of this later in Settings.",
  "set.onb.heHint": "Left to right",
  "set.onb.fontLegend": "Reading font",
  "set.onb.fontStd": "Standard",
  "set.onb.fontStdHint": "Calm, roomy text.",
  "set.onb.fontDys": "Dyslexia-friendly",
  "set.onb.fontDysHint": "Heavier letter bottoms and more space between letters.",
  "set.onb.s2Title": "What should the coach call you?",
  "set.onb.s2Lede": "A first name or a nickname. You can skip this.",
  "set.onb.nameLabel": "Your name",
  "set.onb.optional": "(optional)",
  "set.onb.nameHelp": "Only the coach uses it, to talk to you.",
  "set.onb.s3Title": "How much should the coach push?",
  "set.onb.s3Lede": "Quiet waits for you to ask. Steady checks in now and then. Push nudges more often.",
  "set.onb.dialLabel": "Coach dial",
  "set.onb.dialHelp": "You can change this any time, even in the middle of a chat.",
  "set.onb.s4Title": "What's on your mind right now?",
  "set.onb.s4Lede": "Get it out of your head. Messy is fine. It becomes your first page, and the coach can help sort it.", // adjusted: saved as a page
  "set.onb.dumpLabel": "Brain dump",
  "set.onb.dumpPh": "Call the bank. Reply to Noa. Buy milk. That thing for Thursday…",
  "set.onb.dumpHelp": "One thought per line, or all in one line. Both work.",
  "set.onb.s5Title": "Your privacy",
  "set.onb.s5Lede":
    "Tempo remembers only what helps the coach help you. You can see every memory, forget any of them, and export them all.",
  "set.onb.anLabel": "Share usage analytics",
  "set.onb.anHelp": "Which screens get used, never what you write or say. Off unless you turn it on.",
  "set.onb.s5Note":
    "The coach is not a therapist. If things get very hard, it stops coaching and shows real places to get help.",
  "set.onb.back": "Back",
  "set.onb.skip": "Skip for now",
  "set.onb.next": "Continue",
  "set.onb.finish": "Start using Tempo",
  "set.onb.loading": "Loading your setup", // new
} as const;

export const he = en;
