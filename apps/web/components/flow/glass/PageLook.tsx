"use client";
import { usePathname } from "next/navigation";
import { Look } from "./Look";

/** The look follows the person from a public page into the app and back. */
export function PageLook() {
  return <Look path={usePathname()} />;
}
