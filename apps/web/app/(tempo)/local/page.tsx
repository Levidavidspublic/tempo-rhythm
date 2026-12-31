import { notFound } from "next/navigation";
export default function Page() {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_LOCAL !== "1") notFound();
  if (process.env.NEXT_PUBLIC_TEMPO_SELF_HOST !== "1" && process.env.NEXT_PUBLIC_TEMPO_DESKTOP !== "1") notFound();
  return null;
}
