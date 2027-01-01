// The practice workspace with the print behind it, as the app shows it. Open a page with window.reviewFixture.open(path).
import { createRoot } from "react-dom/client";
import { Sea } from "../flow/glass/Sea";
import "../flow/review.fixture";

const print = document.createElement("div");
document.documentElement.append(print);
createRoot(print).render(<Sea still />);
// Here the print lies beside the body, not in it. The body must let it through.
document.body.style.setProperty("background", "none", "important");
