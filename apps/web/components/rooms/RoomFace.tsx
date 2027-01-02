import { Bot, Feather, MessageCircle, UserRound } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";

export function RoomFace({ handle, human }: { handle?: string | null; human?: boolean }) {
  const Mark = human
    ? UserRound
    : handle === "coach"
      ? MessageCircle
      : handle === "conductor"
        ? Feather
        : Bot;
  return (
    <Avatar
      aria-hidden="true"
      style={
        human
          ? { background: "var(--tp-sakura-chip)", color: "var(--tp-on-sakura-chip)" }
          : {
              background: "linear-gradient(var(--tp-hover), var(--tp-accent-wash))",
              color: "var(--tp-ink)",
            }
      }
      className={
        human
          ? "items-center justify-center"
          : "items-center justify-center rounded-md shadow-raise"
      }
    >
      <Mark size={18} />
    </Avatar>
  );
}
