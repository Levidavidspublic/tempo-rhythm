import { createElement } from "../../apps/web/node_modules/react";
import { createRoot } from "../../apps/web/node_modules/react-dom/client";
import {
  AppointmentPreview,
  type AppointmentLine,
} from "../../apps/web/components/flow/AppointmentPreview";

declare global {
  interface Window {
    appointmentLines?: AppointmentLine[];
    mountAppointment(lines: AppointmentLine[]): void;
  }
}

window.print = () => {
  document.body.dataset.printed = "yes";
};
window.mountAppointment = (lines) => {
  const content = document.querySelector(".content");
  const host = content ? document.createElement("div") : document.querySelector("main")!;
  content?.prepend(host);
  createRoot(host).render(createElement(AppointmentPreview, { lines }));
};

if (window.appointmentLines) window.mountAppointment(window.appointmentLines);
else void import("../../apps/web/components/flow/review.fixture");
