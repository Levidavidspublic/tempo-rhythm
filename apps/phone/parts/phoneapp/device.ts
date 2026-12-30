import { reminderLifecycle } from "./checkins";
import { writingStore } from "../../vault";
import { requireOptionalNativeModule } from "expo";
import { Platform, PermissionsAndroid } from "react-native";
import { clearDevice, forOwner, type Scheduler } from "./schedule";

interface Device extends Scheduler {
	addListener?(
		event: "keyboardInset",
		fn: (event: { top: number }) => void,
	): { remove(): void };
	restore(): Promise<void>;
	uuid(): string;
	listen(): Promise<string>;
}
const device = requireOptionalNativeModule<Device>("TempoDaily");
export const uuid = () => device?.uuid() ?? crypto.randomUUID();
export const listen =
	Platform.OS === "android" && device ? () => device.listen() : undefined;
export function reminders(owner: string) {
	return forOwner(
		owner,
		device,
		uuid,
		async () => {
			if (Platform.OS !== "android" || Number(Platform.Version) < 33)
				return true;
			return (
				(await PermissionsAndroid.request(
					PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
				)) === "granted"
			);
		},
		clearReminders.forget,
	);
}

export const clearReminders = reminderLifecycle(device, writingStore, () =>
	clearDevice(device),
);
export const restoreReminders = () =>
	Platform.OS === "android" ? device?.restore() : undefined;

export function watchKeyboard(change: (top: number) => void) {
	if (Platform.OS !== "android" || Number(Platform.Version) < 30) return;
	const sub = device?.addListener?.("keyboardInset", ({ top }) => change(top));
	return () => sub?.remove();
}
