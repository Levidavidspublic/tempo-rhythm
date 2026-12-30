import { lazy } from "react";

export const MapKit = process.env.NEXT_PUBLIC_TEMPO_PART_MAP === "1"
  ? lazy(() => import("./MapKit")) : null;
