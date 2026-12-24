// The one public port. It sends each request to the app or to the InsForge stand-in, and shows the test
// inbox. The browser never needs another port, and never meets the stand-in's own certificate.
import { timingSafeEqual } from "node:crypto";
import { type Server, serve } from "bun";
import type { Inbox } from "./insforge";

export const INBOX_PATH = "/__inbox";
/**
 * The two kinds of InsForge call a browser makes. The SDK drops any path in front of its own, so these keep
 * their real names. The app has no route with these names. Sign-in goes through the app's own server.
 */
export const isInsforgeCall = (method: string, pathname: string) =>
	pathname.startsWith("/api/database/") || (method === "GET" && pathname === "/api/auth/sessions/current");

/**
 * The build holds the stand-in's private address as a text literal. In the browser's files it becomes
 * this page's own origin, so the same build works from localhost and from any forwarded address.
 */
export function toSameOrigin(js: string, address: string) {
	const out = js.replaceAll(new RegExp(`(["'\`])${address.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\1`, "g"), "(location.origin)");
	if (out.includes(address)) throw Error("the build uses the InsForge address in a way the link cannot route");
	return out;
}

/**
 * Runs in the browser. The app and its SDK make their InsForge calls without cookies, because InsForge is on
 * another address in the real product. Here it is this page's own, and a private forwarder answers 404 to a
 * call without its cookie. So those calls take this page's cookies along. Every other call goes on as it is.
 */
function sendOwnCookies(isOurs: typeof isInsforgeCall) {
	const page = globalThis as typeof globalThis & { tempoLinkFetch?: true };
	if (page.tempoLinkFetch) return;
	page.tempoLinkFetch = true;
	const send = page.fetch;
	page.fetch = function (this: unknown, ...args: Parameters<typeof fetch>) {
		const [input, init] = args;
		let ours = false;
		try {
			const request = input instanceof Request ? input : undefined;
			const url = new URL(request?.url ?? String(input), location.href);
			const method = (init?.method ?? request?.method ?? "GET").toUpperCase();
			ours = (init?.credentials ?? request?.credentials) === "omit" && url.origin === location.origin && isOurs(method, url.pathname);
		} catch {} // Not an address. The browser's own fetch says so.
		return send.apply(this, ours ? [input, { ...init, credentials: "same-origin" }] : args);
	} as typeof fetch;
}
/** Goes in front of each file that holds the InsForge address. It carries the rule above itself, not a copy of it. */
const ownCookies = `(${sendOwnCookies})(${isInsforgeCall});\n`;

/** Compares bytes, not characters: timingSafeEqual throws when the byte lengths differ. */
function same(a: string, b: string) {
	const [left, right] = [Buffer.from(a), Buffer.from(b)];
	return left.length === right.length && timingSafeEqual(left, right);
}
const plain = (text: string, status: number) =>
	new Response(text, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

const mailboxHeaders = (type: string) => ({
	"content-type": type,
	"cache-control": "no-store",
	"referrer-policy": "no-referrer",
	"x-robots-tag": "noindex",
});
const refused = () => new Response("This page needs its key.", { status: 403, headers: mailboxHeaders("text/plain; charset=utf-8") });

/** HMAC-SHA-256 of the address, keyed with the mailbox secret. */
export function personalKey(secret: string, email: string) {
	return new Bun.CryptoHasher("sha256", secret).update(email).digest("hex");
}

/** The address as a personal link writes it, or null. */
function canonical(value: string) {
	const email = value.trim().toLowerCase();
	return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

function codeLine(mail: { code: string; at: number } | null) {
	const minutes = mail ? Math.floor((Date.now() - mail.at) / 60_000) : 0;
	return mail ? `<strong>${mail.code}</strong><small>${minutes ? minutes + " min ago" : "just now"}</small>` : "<small>No code waiting</small>";
}

const inboxStyle =
	"body{font:16px/1.5 system-ui;max-width:34rem;margin:2rem auto;padding:0 1rem;color-scheme:light dark}ul{list-style:none;padding:0}li{border:1px solid #8886;border-radius:12px;padding:1rem;margin:.75rem 0}span{display:block;overflow-wrap:anywhere;user-select:all}strong{font-size:2rem;letter-spacing:.15em;margin-right:1rem;user-select:all}form{margin:1.5rem 0}input,button{font:inherit;padding:.4rem .6rem}";

function inboxPage(inbox: Inbox, ai: string, inboxKey: string) {
	const rows = inbox
		.list()
		.map(({ email, mail }) => `<li><span>${Bun.escapeHTML(email)}</span>${codeLine(mail)}</li>`)
		.join("");
	const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="5"><title>Test inbox</title>
<style>${inboxStyle}</style>
<h1>Test inbox</h1><p>Sign-in codes for the test accounts, and for any address that asked for one. No real email is sent. A code works once, for 10 minutes. This page updates by itself.</p><ul>${rows}</ul>
<form method="post" action="${INBOX_PATH}?key=${encodeURIComponent(inboxKey)}"><label>Personal mailbox <input name="email" type="email" required></label> <button>Make a personal link</button></form>
<p>AI: ${ai}.</p><p><a href="/sign-in" target="_blank" rel="noreferrer">Open sign-in</a></p></html>`;
	return new Response(html, {
		headers: {
			...mailboxHeaders("text/html; charset=utf-8"),
			"content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
		},
	});
}

function personalPage(inbox: Inbox, email: string) {
	const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="5"><title>Your mailbox</title>
<style>${inboxStyle}</style>
<h1>Your mailbox</h1><p>Sign-in codes sent to this address. No real email is sent. A code works once, for 10 minutes. This page updates by itself.</p>
<ul><li><span>${Bun.escapeHTML(email)}</span>${codeLine(inbox.mailFor(email))}</li></ul>
<p><a href="/sign-in" target="_blank" rel="noreferrer">Open sign-in</a></p></html>`;
	return new Response(html, {
		headers: {
			...mailboxHeaders("text/html; charset=utf-8"),
			"content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
		},
	});
}

/** Opens the public port on this machine only. No setting changes that: other devices come through the private forwarder. */
export const openDoor = (port: number, fetch: (req: Request, server: Server<undefined>) => Response | Promise<Response>) =>
	serve({ hostname: "127.0.0.1", port, fetch });

export type FrontOptions = {
	/** The app's private address, http://127.0.0.1:<port>. */
	app: string;
	/** The InsForge address in the build. */
	insforgeAddress: string;
	insforge: (req: Request, url: URL) => Promise<Response>;
	/** The server's own InsForge key. It never works from outside. */
	service: string;
	inbox: Inbox;
	inboxKey: string;
	/** Secret for personal mailbox keys. Separate from the inbox key. */
	mailboxKey: string;
	/** What the inbox says about the model. */
	ai: string;
	/** Only for a forwarder that changes Host and does not say so: the address in the browser's bar. */
	origin?: string;
};

export function makeFront(options: FrontOptions) {
	const scripts = new Map<string, { text: string; type: string }>();
	const internal = new URL(options.app);

	async function toApp(req: Request, url: URL) {
		const script = req.method === "GET" && /^\/_next\/static\/.+\.m?js$/.test(url.pathname);
		const headers = new Headers(req.headers);
		for (const name of ["connection", "keep-alive", "transfer-encoding", "upgrade", "te", "trailer"]) headers.delete(name);
		const outside = options.origin ? new URL(options.origin) : null;
		// Next compares this with the page's Origin before it runs a sign-in action.
		headers.set("x-forwarded-host", outside?.host ?? req.headers.get("x-forwarded-host") ?? url.host);
		// The app would call itself over this protocol, and it only speaks http here. Its cookies are Secure anyway.
		headers.set("x-forwarded-proto", "http");
		if (script) {
			for (const name of ["accept-encoding", "if-none-match", "if-modified-since", "range"]) headers.delete(name);
			headers.set("accept-encoding", "identity");
		}
		const cached = script ? scripts.get(url.pathname) : undefined;
		const answer = cached
			? null
			: await fetch(options.app + url.pathname + url.search, {
					method: req.method,
					headers,
					body: req.method === "GET" || req.method === "HEAD" ? undefined : req.body,
					redirect: "manual",
					signal: req.signal,
					// Pass the bytes through as they are. Slow answers are the app's business, not the link's.
					decompress: false,
					timeout: false,
				} as RequestInit);
		if (cached || (script && answer!.status === 200)) {
			let file = cached;
			if (!file) {
				const built = await answer!.text();
				const text = toSameOrigin(built, options.insforgeAddress);
				file = { text: text === built ? text : ownCookies + text, type: answer!.headers.get("content-type") ?? "text/javascript" };
				scripts.set(url.pathname, file);
			}
			const zip = /\bgzip\b/.test(req.headers.get("accept-encoding") ?? "");
			return new Response(zip ? Bun.gzipSync(file.text) : file.text, {
				headers: {
					"content-type": file.type,
					"cache-control": "public, max-age=31536000, immutable",
					vary: "accept-encoding",
					...(zip && { "content-encoding": "gzip" }),
				},
			});
		}
		const back = new Headers(answer!.headers);
		for (const name of ["connection", "keep-alive", "transfer-encoding"]) back.delete(name);
		const location = back.get("location");
		if (location && /^https?:/.test(location)) {
			const to = new URL(location);
			// The app only knows its private address. Keep the person on the address they opened.
			if (to.port === internal.port && ["127.0.0.1", "localhost"].includes(to.hostname)) back.set("location", to.pathname + to.search + to.hash);
		}
		return new Response(answer!.body, { status: answer!.status, headers: back });
	}

	return async function front(req: Request): Promise<Response> {
		const url = new URL(req.url);
		if (url.pathname === INBOX_PATH) {
			const emails = url.searchParams.getAll("email");
			const keys = url.searchParams.getAll("key");
			const pageOrigin = options.origin ?? url.origin;
			if (req.method === "POST") {
				if (emails.length || keys.length !== 1 || !same(keys[0] ?? "", options.inboxKey)) return refused();
				const typed = new URLSearchParams(await req.text()).getAll("email");
				const email = typed.length === 1 ? canonical(typed[0] ?? "") : null;
				if (!email) return refused();
				const link = `${pageOrigin}${INBOX_PATH}?email=${encodeURIComponent(email)}&key=${personalKey(options.mailboxKey, email)}`;
				return new Response(link, { headers: mailboxHeaders("text/plain; charset=utf-8") });
			}
			if (req.method !== "GET") return plain("Not found", 404);
			if (emails.length) {
				if (emails.length !== 1 || keys.length !== 1) return refused();
				const email = emails[0] ?? "";
				if (canonical(email) !== email) return refused();
				if (!same(keys[0] ?? "", personalKey(options.mailboxKey, email))) return refused();
				return personalPage(options.inbox, email);
			}
			return keys.length === 1 && same(keys[0] ?? "", options.inboxKey) ? inboxPage(options.inbox, options.ai, options.inboxKey) : refused();
		}
		if (isInsforgeCall(req.method, url.pathname)) {
			if (req.headers.get("authorization")?.includes(options.service)) return plain("Forbidden", 403);
			return options.insforge(req, url);
		}
		// The bare link opens the app. The app sends anyone who is not signed in to the sign-in page.
		if (url.pathname === "/" && req.method === "GET") return new Response(null, { status: 307, headers: { location: "/today", "cache-control": "no-store" } });
		try {
			return await toApp(req, url);
		} catch {
			return plain("Tempo is not answering. Try again in a moment.", 502);
		}
	};
}
