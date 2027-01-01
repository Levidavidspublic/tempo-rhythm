/** Off unless the switch is exactly the character 1. */
export function talkOn(env: Record<string, string | undefined> = process.env) {
  return env.NEXT_PUBLIC_TEMPO_PART_AGENTTALK === "1";
}
