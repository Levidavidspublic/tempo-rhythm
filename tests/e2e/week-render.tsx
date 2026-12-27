// Local integration fixture for the two hooks held by the Calendar and Today owners.
import { createRoot } from "../../apps/web/node_modules/react-dom/client";
import { Drafts, openDrafts } from "../../apps/web/components/flow/Pages";
import { Dock, PageTitle, Rail, TopBar } from "../../apps/web/components/flow/Zen";
import { Calendar } from "../../apps/web/components/flow/Calendar";
import { Context, type View } from "../../apps/web/components/flow/ui";
import { Planner } from "../../apps/web/components/calendar/Planner";
import { LocaleProvider } from "../../apps/web/components/providers/LocaleProvider";
import { calendar } from "../../apps/web/lib/insforge/flow/dates";

const cal = calendar("UTC");
const query = new URLSearchParams(location.search);
const view = {
  uid: "fixture", cal, day: cal.date(), prefs: {}, screen: "calendar", mock: true,
  rows: { calendar_events: [], time_blocks: [], tasks: [], day_plans: [] },
  client: { list: async () => [] },
} as unknown as View;
const root = createRoot(document.getElementById("app")!);
const drafts = openDrafts(view.uid);
const nav = { screen: "calendar" as const, go: () => { location.hash = "away"; } };
function navigate() {
  root.render(location.hash === "#away" ? <h1>Tasks</h1> : (
  <Drafts.Provider value={drafts}>
  <LocaleProvider>
    <Context.Provider value={view}>
      <div className="tf" data-tempo-flow="" data-zen-theme={query.get("theme")} data-screen="calendar">
        <Rail {...nav} />
        <div className="workspace-panes h-full">
        <main>
          <TopBar waiting={false} intro={false} name="" mock go={nav.go} exit={nav.go} />
          <div className="content">
            <PageTitle screen="calendar" day={view.day} />
            <fieldset>
              {query.has("before") ? <Planner EventEditor={() => null} /> : <Calendar />}
            </fieldset>
          </div>
        </main>
        </div>
        <Dock {...nav} />
      </div>
    </Context.Provider>
  </LocaleProvider>
  </Drafts.Provider>
  ));
}
window.addEventListener("hashchange", navigate);
navigate();
