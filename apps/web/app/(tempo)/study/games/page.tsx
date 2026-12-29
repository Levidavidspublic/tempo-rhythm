import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { requestSurface } from "@/lib/surface";

export default async function Page() {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_GAMES !== "1") notFound();
  if (requestSurface(await headers()) !== "invite-beta") notFound();
  // The layout renders Study through Workspace. This page gates direct visits.
  return null;
}
