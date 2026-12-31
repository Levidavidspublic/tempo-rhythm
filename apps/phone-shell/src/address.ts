export type Home = {
  href: string;
  origin: string;
  host: string;
  protocol: "https:" | "http:";
};

const LOCAL = new Set(["localhost", "127.0.0.1", "10.0.2.2"]);

export function isLocalHost(host: string): boolean {
  return LOCAL.has(host);
}

export function parseHome(raw: string | undefined, development: boolean): Home {
  const value = raw?.trim();
  if (!value) {
    throw new Error("Missing EXPO_PUBLIC_TEMPO_URL. Set the Tempo address before packing.");
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("EXPO_PUBLIC_TEMPO_URL is not a valid address.");
  }
  if (url.username || url.password) {
    throw new Error("EXPO_PUBLIC_TEMPO_URL must not contain a user or password.");
  }
  const localHttp = development && url.protocol === "http:" && isLocalHost(url.hostname);
  if (url.protocol !== "https:" && !localHttp) {
    throw new Error("Tempo opens only an https address. http is allowed only for a local test address in a development build.");
  }
  return {
    href: url.origin + (url.pathname === "/" ? "" : url.pathname.replace(/\/$/, "")),
    origin: url.origin,
    host: url.host,
    protocol: url.protocol === "http:" ? "http:" : "https:",
  };
}

export type LinkDecision = "inside" | "browser" | "external" | "block";

export function decideLink(target: string, home: Home, development: boolean): LinkDecision {
  let url: URL;
  try {
    url = new URL(target);
  } catch {
    return "block";
  }
  if (url.protocol === "tel:" || url.protocol === "mailto:") return "external";
  if (url.protocol === "about:" && (url.pathname === "blank" || url.href === "about:blank")) return "inside";
  const sameHost = url.host === home.host;
  const httpsOk = url.protocol === "https:";
  const localHttp = development && url.protocol === "http:" && isLocalHost(url.hostname) && home.protocol === "http:";
  if (sameHost && (httpsOk || localHttp) && url.protocol === home.protocol) return "inside";
  if (url.protocol === "http:" || url.protocol === "https:") return "browser";
  return "block";
}

export function isHomeUrl(target: string, home: Home, development: boolean): boolean {
  return decideLink(target, home, development) === "inside" && target !== "about:blank";
}
