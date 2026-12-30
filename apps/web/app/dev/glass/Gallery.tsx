"use client";
import { useState } from "react";
import { BackgroundSetting } from "@/components/flow/glass/Look";
import { Glass } from "@/components/flow/glass/Glass";
import { Lit } from "@/components/flow/glass/Lit";
import { Quiet } from "@/components/flow/glass/Quiet";
import { Row } from "@/components/flow/glass/Row";
import { Sheet } from "@/components/flow/glass/Sheet";
import { Field } from "@/components/flow/glass/Field";
import { Toast } from "@/components/flow/glass/Toast";
import { Orb } from "@/components/flow/glass/Orb";
import { Bubble } from "@/components/flow/glass/Bubble";
import { Dock } from "@/components/flow/glass/Dock";
import { SideMenu } from "@/components/flow/glass/SideMenu";

export function Gallery() {
  const [sheet, show] = useState(false),
    [done, finish] = useState(false),
    [place, go] = useState("Today"),
    [paused, pause] = useState(false);
  const buttons = ["Today", "Focus", "Coach"].map((label) => (
    <Quiet
      key={label}
      aria-current={label === place ? "page" : undefined}
      onClick={() => go(label)}
    >
      {label}
    </Quiet>
  ));
  return (
    <main className="water-gallery">
      <Glass>
        <h1>Liquid glass</h1>
        <BackgroundSetting />
        <SideMenu className="sample-menu" place={place}>
          {buttons}
        </SideMenu>
        <Field label="Task" placeholder="Water the fern" />
        {done ? (
          <Toast>
            Task complete <Quiet onClick={() => finish(false)}>Undo</Quiet>
          </Toast>
        ) : (
          <Row title="Water the fern" onDone={() => finish(true)} />
        )}
        <Lit onClick={() => show(true)}>Add a task</Lit>
        <Quiet disabled>Waiting</Quiet>
        <Lit disabled>Saving</Lit>
      </Glass>
      <Glass>
        <Bubble mine text="I have two minutes." />
        <Bubble key={place} text="Let’s start with one small step." />
        <Orb elapsed={27000} paused={paused}>
          0:27
        </Orb>
        <Quiet onClick={() => pause(!paused)}>
          {paused ? "Resume" : "Pause"}
        </Quiet>
      </Glass>
      <Dock className="sample-menu water-glass" place={place}>
        {buttons}
      </Dock>
      {sheet && (
        <Sheet title="Add a task" close={() => show(false)}>
          <Field label="New task" />
        </Sheet>
      )}
    </main>
  );
}
