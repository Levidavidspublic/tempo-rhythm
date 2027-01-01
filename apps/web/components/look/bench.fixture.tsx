// The bench as a page of its own. `?theme=dark` is night, `?locale=he` is Hebrew, `?size=200` doubles the letters.
import { createRoot } from "react-dom/client";
import { Sea } from "../flow/glass/Sea";
import { Bench } from "./Bench";
import "./bench.css";

const asked = new URLSearchParams(location.search);
const theme = asked.get("theme") === "dark" ? "dark" : "light";
const locale = asked.get("locale") === "he" ? "he" : "en";
document.documentElement.toggleAttribute("data-newlook", true);
document.documentElement.dataset.theme = theme;
document.documentElement.style.fontSize = (asked.get("size") ?? "100") + "%";
const home = document.createElement("div");
document.body.append(home);
// The same house as a screen has in the app, so the rules round it are the real ones.
createRoot(home).render(
  <>
    <Sea still />
    <div className="tf" data-tempo-flow data-zen-theme={theme}>
      <div className="content"><fieldset><Bench locale={locale} /></fieldset></div>
    </div>
  </>,
);
