import type { ReactNode } from "react";
import { liveViewport } from "@/lib/live-viewport";

export const viewport = liveViewport;

export default function SignInLayout({ children }: { children: ReactNode }) {
  return children;
}
