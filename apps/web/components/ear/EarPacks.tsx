"use client";

// Settings: what was downloaded for speaking, and a way to delete it.
import { useEffect, useState } from "react";
import { deletePack, type EarLang, hasPack, packSize, packs } from "@/lib/ear/packs";
import { stopListening } from "@/lib/ear/listen";

const all = Object.keys(packs) as EarLang[];
export default function EarPacks() {
  const [here, set] = useState<EarLang[]>();
  const [said, say] = useState("");
  useEffect(() => {
    void Promise.all(all.map(hasPack)).then((kept) => set(all.filter((_, i) => kept[i])));
  }, []);
  return (
    <section className="set-card">
      <h2>Speaking</h2>
      <p>Your words are written on this device. The sound never leaves it and is not kept.</p>
      {here?.length === 0 && <p>Nothing is downloaded. The first tap on a microphone offers it.</p>}
      {here?.map((lang) => (
        <p key={lang} className="line">
          <span><bdi>{packs[lang].name}</bdi>, {packSize(lang)} MB on this device</span>
          <button type="button" className="text" onClick={async () => {
            stopListening();
            try {
              await deletePack(lang);
              set(here.filter((other) => other !== lang));
              say("Deleted. You can download it again at any time.");
            } catch {
              say("It could not be deleted. Try again in a moment.");
            }
          }}>Delete <bdi>{packs[lang].name}</bdi></button>
        </p>
      ))}
      <output>{said}</output>
    </section>
  );
}
