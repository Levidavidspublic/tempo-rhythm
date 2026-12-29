import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { requestSurface } from "@/lib/surface";

export default async function Page() {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_LECTURE !== "1" || requestSurface(await headers()) !== "invite-beta") notFound();
  return null;
}
