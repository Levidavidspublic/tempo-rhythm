import { Copy, ThumbsDown, ThumbsUp } from "lucide-react";
import { useState } from "react";
import { usageLabel } from "../../../lib/parts/modes/display";

export default function Usage({ meta, text }: { meta: unknown; text: string }) {
  const [notice, set] = useState("");
  const [rating, rate] = useState("");
  return <div className="mode-actions">
    <button type="button" aria-label="Copy answer" onClick={async () => {
      try { await navigator.clipboard.writeText(text); set("Copied"); }
      catch { set("Select the answer to copy it."); }
    }}><Copy aria-hidden="true" size={20} /></button>
    {(["Helpful", "Not helpful"] as const).map(label => {
      const Icon = label === "Helpful" ? ThumbsUp : ThumbsDown;
      return <button type="button" key={label} aria-label={label} aria-pressed={rating === label}
        onClick={() => { rate(rating === label ? "" : label); set(rating === label ? "Rating cleared" : "Marked for this chat"); }}>
        <Icon aria-hidden="true" size={20} />
      </button>;
    })}
    <output>{notice}</output>
    {meta != null && <p className="mode-usage" dir="auto">{usageLabel(meta)}</p>}
  </div>;
}
