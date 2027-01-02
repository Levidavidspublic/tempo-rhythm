// The top bar with the parts that move into the menu behind the person: the feeling and the report. For tests only.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ThemeProvider } from "@/components/providers/ThemeProvider";
import { BesideDate, MoodPick } from "@/components/today/MoodPick";
import { PageTitle, TopBar } from "../flow/Zen";
import Launcher from "../parts/feedback/Launcher";

const told: string[] = [];
declare global {
  interface Window { told: string[] }
}
window.told = told;
const tell = (words: string) => () => { told.push(words); };
/** With ?late the first steps stand first, and the menu comes after the page. */
function Bar() {
  const [intro, set] = useState(location.search === "?late");
  return <>
    {intro && <button type="button" onClick={() => set(false)}>Done with the first steps</button>}
    <TopBar name="Alex Example" intro={intro} waiting mock={false} go={(screen) => { told.push("go " + screen); }} exit={tell("exit")}
      more={tell("more")} find={tell("find")} counts={{ notifications: 2 }} />
  </>;
}
/** With ?away the page is made first and comes into the document a moment later. */
const place = location.search === "?away" ? document.createElement("div") : document.body;
if (place !== document.body) setTimeout(() => document.body.append(place), 400);
createRoot(place).render(
  <ThemeProvider>
    <div className="tf" data-tempo-flow="" data-screen="today" data-zen-theme="light">
      <main>
        <Bar />
        <div className="content">
          <PageTitle screen="today" day="2027-01-01" hour={19} name="Alex" />
          <fieldset>
            <BesideDate>
              <MoodPick mood={null} note="Only you see this." warn={false} editing={false} choose={(mood) => { told.push("mood " + mood); }} />
            </BesideDate>
          </fieldset>
        </div>
      </main>
      <Launcher uid="u" page="today" requested={false} onOpen={tell("report")} />
    </div>
  </ThemeProvider>,
);
