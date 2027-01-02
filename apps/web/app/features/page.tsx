import Image from "next/image";
import Link from "next/link";
import { PublicSite, pageMeta } from "@/components/marketing-pages/PublicSite";

export const metadata = pageMeta("Features — Tempo Flow", "See how to choose a starting point in Today and plan work in Tasks, with examples from Tempo Flow.");

export default function Features() {
  return (
    <PublicSite>
      <div className="print-wrap">
        <div className="print-actions"><h1>Inside Tempo Flow</h1></div>
        <section className="print-row">
          <div><p className="print-kicker">Today</p><h2>Start with one thing.</h2>
            <p>See a task, how long you’ve set aside and a first step. Press Start when you’re ready. Tick the task when it’s done.</p>
            <p>Here, sending an invoice starts with opening the last one.</p>
          </div>
          <figure>
            <Image preload unoptimized src="/tempo-today.webp" width={1160} height={820} alt="Today shows Invoice, a first step and a Start button above two more tasks." />
            <figcaption>Today with example tasks</figcaption>
          </figure>
        </section>
        <section className="print-row">
          <div><p className="print-kicker">Tasks</p><h2>Give a task a day.</h2>
            <p>Type a task in Quick add and pick the day you want to work on it. Check off the task to move it from Open to Completed.</p>
            <Link className="print-cta" href="/sign-up">Join the free beta</Link>
          </div>
          <figure>
            <Image unoptimized src="/tempo-tasks.webp" width={1160} height={820} alt="Tasks shows a date picker, Quick add and an open list including Water the basil." />
            <figcaption>Tasks with an example list</figcaption>
          </figure>
        </section>
      </div>
    </PublicSite>
  );
}
