import * as SecureStore from "expo-secure-store";
import type { Vault } from "./vault";

const key = "tempo.phone.refresh";
export const vault: Vault = {
  read: () => SecureStore.getItemAsync(key),
  write: value => SecureStore.setItemAsync(key, value, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  }),
  clear: () => SecureStore.deleteItemAsync(key),
};
