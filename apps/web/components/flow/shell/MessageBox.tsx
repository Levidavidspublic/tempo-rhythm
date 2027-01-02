import { ArrowUp, Mic, Plus } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

const efforts = ["Quick", "Think", "Deep"] as const;
type Effort = (typeof efforts)[number];
type Props = {
  onSend: (text: string, effort: Effort) => void | Promise<void>;
  onAdd?: () => void;
  onMic?: () => void;
};

export function MessageBox({ onSend, onMic, onAdd }: Props) {
  const [text, write] = useState("");
  const [effort, pick] = useState<Effort>("Quick");
  const [busy, wait] = useState(false);
  const [error, warn] = useState(false);
  const off = useId();
  const hint = useId();
  const unavailable = [!onAdd && "Add", !onMic && "Microphone"].filter(Boolean).join(" and ");
  const reason = busy ? "Sending…" : !text.trim() ? "Write a message first" : "";
  return (
    <form
      className="message-box"
      onSubmit={async (event) => {
        event.preventDefault();
        if (reason) return;
        wait(true);
        warn(false);
        try {
          await onSend(text.trim(), effort);
          write((current) => (current === text ? "" : current));
        } catch {
          warn(true);
        } finally {
          wait(false);
        }
      }}
    >
      <Textarea
        aria-label="Message"
        placeholder="Write to your coach"
        rows={1}
        value={text}
        onChange={(event) => write(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
      />
      <div className="message-tools">
        <Button
          type="button"
          variant="ghost"
          size="icon-lg"
          aria-label="Add"
          onClick={onAdd}
          disabled={!onAdd}
          aria-describedby={onAdd ? undefined : off}
        >
          <Plus />
        </Button>
        <Select value={effort} onValueChange={(value) => pick(value as Effort)}>
          <SelectTrigger aria-label="Thinking effort">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {efforts.map((item) => (
              <SelectItem key={item} value={item}>
                {item}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          type="button"
          variant="ghost"
          size="icon-lg"
          aria-label="Microphone"
          onClick={onMic}
          disabled={!onMic}
          aria-describedby={onMic ? undefined : off}
        >
          <Mic />
        </Button>
        <Button
          type="submit"
          className="primary"
          size="icon-lg"
          aria-label="Send"
          disabled={!!reason}
          aria-describedby={reason ? hint : undefined}
        >
          <ArrowUp />
        </Button>
      </div>
      <small aria-live="polite">
        {unavailable && <span id={off}>{unavailable} · Not on yet. </span>}
        <span id={hint}>{error ? "Couldn’t send. Try again." : reason}</span>
      </small>
    </form>
  );
}
