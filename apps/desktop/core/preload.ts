import { contextBridge, ipcRenderer } from "electron";

function arg(name: string): string {
	const prefix = `--${name}=`;
	const hit = process.argv.find((item) => item.startsWith(prefix));
	return hit ? hit.slice(prefix.length) : "";
}

contextBridge.exposeInMainWorld("tempoShell", {
	version: arg("tempo-version"),
	platform: arg("tempo-platform"),
	notify(title: string, body: string) {
		return ipcRenderer.invoke("tempo:notify", title, body);
	},
	setBadge(count: number) {
		return ipcRenderer.invoke("tempo:setBadge", count);
	},
});
