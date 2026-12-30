import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { requestSurface } from "@/lib/surface";
export default async function Page() {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_WORKSHOP !== "1" || requestSurface(await headers()) !== "invite-beta") notFound();
  return null;
}
