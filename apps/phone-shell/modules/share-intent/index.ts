import { NativeModules } from "react-native";
import type { SharePayload } from "../../src/share";

export async function takeShare(): Promise<SharePayload | null> {
  const native = NativeModules.TempoShareIntent as
    | { takeShare?: () => Promise<SharePayload | null> }
    | undefined;
  if (!native?.takeShare) return null;
  return native.takeShare();
}
