"use client";

import { useQuery } from "convex/react";
import { type FunctionArgs, makeFunctionReference } from "convex/server";

type CoachSettings = {
  dial: number;
  taskLoad: number;
  panicUntil: number | null;
  acceptedStreak: number;
};

const getCoachSettings = makeFunctionReference<"query", Record<string, never>, CoachSettings>(
  "coach:getSettings"
);

/** Step A seam; step B adds Firebase by changing only this file. */
export function makeUseCoachSettings(useQueryImpl: typeof useQuery<typeof getCoachSettings>) {
  return function useCoachSettings(args: FunctionArgs<typeof getCoachSettings> | "skip") {
    return useQueryImpl(getCoachSettings, args);
  };
}

export const useCoachSettings = makeUseCoachSettings(useQuery);
