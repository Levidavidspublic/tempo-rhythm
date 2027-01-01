import type { Metadata } from "next";
import type { ReactNode } from "react";
import { aboutWords } from "@/lib/about-words";
import { liveViewport } from "@/lib/live-viewport";
import { publicPageMetadata } from "@/lib/public-metadata";

export const viewport = liveViewport;

export const metadata: Metadata = publicPageMetadata({
  title: aboutWords.metaTitle,
  description: aboutWords.p1,
  path: "/about",
});

export default function AboutLayout({ children }: { children: ReactNode }) {
  return children;
}
