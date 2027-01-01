import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ComingSoon } from "../components/coming-soon/ComingSoon";

const SETTINGS = {
  TEMPO_SURFACE: "invite-beta",
  BETA_ALLOWLIST_EMAILS: "tester@example.com",
  NEXT_PUBLIC_DATA_BACKEND: "insforge",
};

/** Test helper: the HTML of the whole start page as a signed-out visitor of the beta gets it. */
export function betaStartPage(): string {
  const before = Object.keys(SETTINGS).map((key) => [key, process.env[key]] as const);
  try {
    Object.assign(process.env, SETTINGS);
    return renderToStaticMarkup(createElement(ComingSoon, { trialHref: null })).replaceAll("&#x27;", "'");
  } finally {
    for (const [key, value] of before) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}
