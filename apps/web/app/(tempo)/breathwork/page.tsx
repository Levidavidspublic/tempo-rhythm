import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { requestSurface } from "@/lib/surface";

export default async function Page() {
  if (requestSurface(await headers()) !== "invite-beta") notFound();
  return null;
}
