export interface ShellActions {
	openWindow(): void;
	quickCapture(): void;
	changeServer(): void;
	checkForUpdate(): void;
	showAbout(): void;
	quit(): void;
}

export interface ShellPlatform {
	id: "mac" | "win" | "linux";
	trayIcon: string;
	buildMenu(actions: ShellActions): void;
	canAutoUpdate(): boolean;
}
