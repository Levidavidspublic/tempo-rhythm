import * as SecureStore from "expo-secure-store";
import type { Vault } from "./vault";

import { requireNativeModule } from "expo";
import { Platform } from "react-native";

let ready = false;
function prepare() {
	if (ready || Platform.OS !== "ios") return;
	requireNativeModule<{ prepareInstallation(): void }>(
		"TempoDaily",
	).prepareInstallation();
	ready = true;
}
const key = "tempo.phone.refresh";
export const vault: Vault = {
	read: async () => {
		prepare();
		return SecureStore.getItemAsync(key);
	},
	write: async (value) => {
		prepare();
		return SecureStore.setItemAsync(key, value, {
			keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
		});
	},
	clear: () => SecureStore.deleteItemAsync(key),
};

export const writingStore = {
	get: (key: string) => {
		prepare();
		return SecureStore.getItem(key);
	},
	set: (key: string, value: string) => {
		prepare();
		return SecureStore.setItem(key, value, {
			keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
		});
	},
};
