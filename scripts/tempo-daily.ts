// Run the eight daily steps on a fresh account through the production walk harness.
process.env.TEMPO_DAILY_WALK = "1";
process.env.TEMPO_WALK_AREAS = "capture";
await import("./tempo-walk");
export {};
