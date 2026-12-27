"use client";

import { GuideBody } from "./GuideBody";
import { HelpLink } from "./HelpLink";
import { GUIDE_FILE, GUIDE_TITLE, HELP_SCREENS, guideText, parseGuide } from "./text";
import "./help.css";

export function StartHere() {
  const start = parseGuide(guideText("start-here"));
  return (
    <section className="help-start" data-guide="start-here">
      <h2>{start.title}</h2>
      <GuideBody name="start-here" />
      <ol>
        {HELP_SCREENS.map((screen) => {
          const name = GUIDE_FILE[screen];
          return (
            <li key={screen}>
              <HelpLink name={name}>{GUIDE_TITLE[name]}</HelpLink>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
