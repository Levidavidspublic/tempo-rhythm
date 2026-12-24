// The link's ports. A test can move them by name, so it never meets a link that is running.
const names = { front: "TEMPO_LINK_PORT", app: "TEMPO_LINK_APP_PORT", insforge: "TEMPO_LINK_INSFORGE_PORT", postgres: "TEMPO_LINK_PG_PORT" } as const;
const usual = { front: 3200, app: 47301, insforge: 47300, postgres: 55600 };

const read = (name: keyof typeof names) => Number(process.env[names[name]] || usual[name]);
export const ports = { front: read("front"), app: read("app"), insforge: read("insforge"), postgres: read("postgres") };
export const portsMoved = Object.entries(usual).some(([name, port]) => ports[name as keyof typeof ports] !== port);

/** What is wrong with the ports, or null. */
export function portProblem() {
	for (const [name, port] of Object.entries(ports)) if (!Number.isInteger(port) || port < 1024 || port > 65535) return `${names[name as keyof typeof names]} is not a port`;
	return new Set(Object.values(ports)).size < 4 ? "two of the ports are the same" : null;
}
