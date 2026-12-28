export interface ShellActions {
	openWindow(): void;
	quickCapture(): void;
	changeServer(): void;
	showAbout(): void;
	checkForUpdate(): void;
	quit(): void;
}

export interface ShellPlatform {
	id: "mac" | "win" | "linux";
	trayIcon: string;
	buildMenu(actions: ShellActions): void;
	canAutoUpdate(): boolean;
}
