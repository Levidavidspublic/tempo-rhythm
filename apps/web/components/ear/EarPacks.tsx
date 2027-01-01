"use client";

// Settings: what was downloaded for speaking, and a way to delete it.
import { useEffect, useState } from "react";
import { deletePack, type EarLang, hasPack, packSize, packs } from "@/lib/ear/packs";
import { Button } from "@/components/flow/ui";
import { stopListening } from "@/lib/ear/listen";

const all = Object.keys(packs) as EarLang[];
export function EarPacks() {
  const [here, set] = useState<EarLang[]>();
  const [said, say] = useState("");
  useEffect(() => {
    void Promise.all(all.map(hasPack)).then((kept) => set(all.filter((_, i) => kept[i])));
  }, []);
  return (
    <>
      {here?.length === 0 && <p>Nothing is downloaded. The first tap on a microphone offers it.</p>}
      {here?.map((lang) => (
        <p key={lang} className="line">
          <span><bdi>{packs[lang].name}</bdi>, {packSize(lang)} MB on this device</span>
          <Button onClick={async () => {
            stopListening();
            try {
              await deletePack(lang);
              set(here.filter((other) => other !== lang));
              say("Deleted. You can download it again at any time.");
            } catch {
              say("It could not be deleted. Try again in a moment.");
            }
          }}>Delete <bdi>{packs[lang].name}</bdi></Button>
        </p>
      ))}
      <output>{said}</output>
    </>
  );
}
