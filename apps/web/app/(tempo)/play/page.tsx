import { notFound } from "next/navigation";
export default function Page() { if (process.env.NEXT_PUBLIC_TEMPO_PART_PLAY !== "1") notFound(); return null; }
