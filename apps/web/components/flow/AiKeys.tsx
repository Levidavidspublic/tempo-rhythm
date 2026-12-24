import { AiKeys as SavedKeys } from "@/components/settings/AiKeys";
import { Empty, useFlow } from "./ui";

/** Settings, "AI providers". Shows the existing key form until the keys branch builds the provider list. */
export function AiKeys() {
  const { mock } = useFlow();
  return mock ? <Empty>AI providers are off in practice.</Empty> : <SavedKeys />;
}
