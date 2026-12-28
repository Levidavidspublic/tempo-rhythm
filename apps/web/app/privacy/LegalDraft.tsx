"use client";

import { CONTACT_EMAIL } from "@/lib/contact";
import { TERMS } from "@/lib/first-words";
import { BrandMark, Wordmark } from "@tempo/ui/brand";
import Link from "next/link";
import type { ReactNode } from "react";
import { useLocale } from "@/components/providers/LocaleProvider";

/** A paragraph, or a bulleted list when it is an array. */
export type LegalBlock = string | readonly string[];

export type LegalSection = {
  id: string;
  heading: string;
  blocks: readonly LegalBlock[];
};

export type LegalDoc = {
  title: string;
  /** The draft's date line. */
  updated: string;
  lede: string;
  sections: readonly LegalSection[];
};

type Kind = "privacy" | "terms";

const BANNER: Record<"en", { title: string; body: string }> = {
  en: {
    title: "Draft — to be reviewed.",
    body: "This is a plain first draft, not final legal text, and not legal advice. Amit reviews it before release.",
  },
};

const CHROME: Record<
  "en",
  { home: string; back: string; also: string; privacy: string; terms: string }
> = {
  en: {
    home: "Tempo Flow home",
    back: "← Back to the home page",
    also: "Also read:",
    privacy: "Privacy",
    terms: "Terms of use",
  },
};

/** The text with the contact address as a mail link, kept left to right. */
function withEmail(text: string): ReactNode {
  if (text === TERMS) return <a href="https://deepinfra.com/terms" className="underline" target="_blank" rel="noopener noreferrer">{text}</a>;
  if (!CONTACT_EMAIL) return text;
  const at = text.indexOf(CONTACT_EMAIL);
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <a
        href={`mailto:${CONTACT_EMAIL}`}
        dir="ltr"
        className="text-primary underline underline-offset-2"
      >
        {CONTACT_EMAIL}
      </a>
      {withEmail(text.slice(at + CONTACT_EMAIL.length))}
    </>
  );
}

function BannerLine({ lang }: { lang: "en" }) {
  const copy = BANNER[lang];
  return (
    <p lang={lang} dir="ltr">
      <span className="tp-notice__title">{copy.title}</span> <span>{copy.body}</span>
    </p>
  );
}

export function LegalDraft({ kind, docs }: { kind: Kind; docs: Record<"en", LegalDoc> }) {
  const { lang, dir } = useLocale();
  const doc = docs[lang];
  const chrome = CHROME[lang];
  const other: { href: string; label: string } =
    kind === "privacy"
      ? { href: "/terms", label: chrome.terms }
      : { href: "/privacy", label: chrome.privacy };

  return (
    <div
      className="min-h-screen bg-paper text-foreground sm:bg-background sm:p-6 lg:p-10"
      dir={dir}
      lang={lang}
    >
      <div className="mx-auto max-w-5xl bg-paper px-5 py-6 wrap-anywhere sm:rounded-2xl sm:p-10 sm:shadow-raise lg:p-12">
        <nav className="mb-6 flex">
          <Link href="/" className="flex items-center gap-3" aria-label={chrome.home}>
            <BrandMark size={28} />
            <Wordmark size={20} />
          </Link>
        </nav>

        <div className="tp-notice mb-8" data-tone="caution" data-component="Notice" role="note">
          <div className="tp-notice__text">
            <BannerLine lang={lang} />
          </div>
        </div>

        <h1 className="text-4xl md:text-5xl">{doc.title}</h1>
        <p className="mt-2 text-muted-foreground">{doc.updated}</p>
        <p className="mt-5 max-w-3xl text-h3 leading-relaxed">{doc.lede}</p>

        <div className="mt-8">
          {doc.sections.map((section) => (
            <section
              key={section.id}
              aria-labelledby={`legal-${section.id}`}
              className="grid gap-3 border-t border-border py-6 lg:grid-cols-3 lg:gap-10 lg:py-8"
            >
              <h2
                id={`legal-${section.id}`}
                className="scroll-mt-6 text-2xl text-balance"
              >
                {section.heading}
              </h2>
              <div className="space-y-4 lg:col-span-2">
                {section.blocks.map((block) =>
                  typeof block === "string" ? (
                    <p key={block}>{withEmail(block)}</p>
                  ) : (
                    <ul key={block.join("\n")} className="list-outside list-disc space-y-2 ps-6">
                      {block.map((item) => (
                        <li key={item}>{withEmail(item)}</li>
                      ))}
                    </ul>
                  )
                )}
              </div>
            </section>
          ))}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-6">
          <p>
            {chrome.also}{" "}
            <Link href={other.href} className="text-primary hover:underline">
              {other.label}
            </Link>
          </p>
          <Link href="/" className="text-primary hover:underline">
            {chrome.back}
          </Link>
        </footer>
      </div>
    </div>
  );
}
