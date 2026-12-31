import { useState } from "react";
import { example, type Looks } from "@/lib/parts/looks/model";
import { Button } from "../../flow/ui";
import { useLooks } from "./Provider";

const groups = ["Reading", "Colours", "Sound", "Coach"] as const;
type Group = typeof groups[number];
type Switch = { [K in keyof Looks]: Looks[K] extends boolean ? K : never }[keyof Looks];

export default function Controls() {
  const state = useLooks();
  const [group, choose] = useState<Group>("Reading");
  if (!state) return null;
  const { value, status, busy, local, retry, undo, edit, separate } = state;
  const toggle = (key: Switch, label: string) => (
    <label>
      <input type="checkbox" checked={value[key]} onChange={e => edit({ [key]: e.target.checked })} />
      {label}
    </label>
  );
  return (
    <section className="looks" aria-labelledby="looks-title">
      <h2 id="looks-title">Reading and sound</h2>
      {retry ? (
        <>
          <p role="alert">{status}</p>
          <Button className="primary" onClick={retry} disabled={busy}>Load settings</Button>
        </>
      ) : (
        <>
          <fieldset className="looks-groups" aria-label="Choose what to change">
            {groups.map(name => (
              <Button key={name} aria-pressed={name === group}
                className={name === group ? "primary" : "quiet-button"}
                onClick={() => choose(name)}>{name}</Button>
            ))}
          </fieldset>
          <div className="looks-grid">
            <fieldset aria-busy={busy} aria-disabled={busy}>
              <legend>{group}</legend>
              {group === "Reading" && <>
                {toggle("largerType", "Larger text")}
                {toggle("extraSpacing", "More space between lines")}
                {toggle("friendlyLetters", "Reading font")}
                {toggle("lessMotion", "Less movement")}
              </>}
              {group === "Colours" && <>
                <label>Theme
                  <select value={value.theme} onChange={e => edit({ theme: e.target.value as Looks["theme"] })}>
                    <option value="system">Match system</option>
                    <option value="light">Light</option>
                    <option value="dark">Dark</option>
                  </select>
                </label>
                {toggle("warmPaper", "Warm colours")}
                {toggle("highContrast", "More contrast")}
              </>}
              {group === "Sound" && <>
                {toggle("saveSound", "Sound when settings save")}
                <label>Read aloud speed
                  <select value={value.speechRate} onChange={e => edit({ speechRate: Number(e.target.value) })}>
                    <option value="0.75">Slower</option>
                    <option value="1">Normal</option>
                    <option value="1.25">Faster</option>
                    <option value="1.5">Fastest</option>
                  </select>
                </label>
                <p>Applies when Guide or Coach reads aloud.</p>
              </>}
              {group === "Coach" && <>
                <label>Reply length
                  <select value={value.replyLength} onChange={e => edit({ replyLength: e.target.value as Looks["replyLength"] })}>
                    <option value="short">Short</option>
                    <option value="long">More detail</option>
                  </select>
                </label>
                <label>Tone
                  <select value={value.dial} onChange={e => edit({ dial: Number(e.target.value) })}>
                    {Array.from({ length: 11 }, (_, i) =>
                      <option key={i} value={i}>{i} · {i < 4 ? "Gentle" : i > 6 ? "Direct" : "Friendly"}</option>)}
                  </select>
                </label>
                <label>Questions per reply
                  <select value={value.questionLimit} onChange={e => edit({ questionLimit: Number(e.target.value) })}>
                    <option value="0">None</option>
                    {[1, 2, 3].map(n => <option key={n} value={n}>Up to {n}</option>)}
                  </select>
                </label>
              </>}
            </fieldset>
            <aside aria-label="Live example">
              <strong>Example</strong>
              <p dir="auto" aria-live="polite">{example(value)}</p>
            </aside>
          </div>
          {group === "Coach" ? <p>Coach uses these choices on all devices.</p> :
            <label>
              <input type="checkbox" checked={local} aria-disabled={busy} onChange={e => separate(e.target.checked)} />
              Keep reading, colours and sound separate on this device
            </label>}
          <div className="looks-result">
            <output>{status || (local && group !== "Coach" ? "Changes save here only." : "Changes save on all devices.")}</output>
            {undo && <Button onClick={undo} disabled={busy}>Undo</Button>}
          </div>
        </>
      )}
    </section>
  );
}
