// Browser walk only. The real planner supplies the selected day, workspace clock and schedule.
import { createRoot } from "react-dom/client";
import { calendar } from "../../../lib/insforge/flow/dates";
import Calendars from "./index";
const cal = calendar("UTC"),
  day = cal.date();
createRoot(document.getElementById("root")!).render(
  <Calendars
    uid="example"
    cal={cal}
    day={day}
    items={[
      {
        id: "plan",
        title: "Read",
        localDate: day,
        version: 1,
        startsAtMs: cal.at(day, "10:15"),
        endsAtMs: cal.at(day, "10:45"),
      },
    ]}
  />
);
