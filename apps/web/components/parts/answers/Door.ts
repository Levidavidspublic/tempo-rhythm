import { lazy } from "react";

export const PartAnswer = process.env.NEXT_PUBLIC_TEMPO_PART_ANSWERS === "1"
  ? lazy(() => import("./Answer")) : null;
