import type { BrowserContext, Page, Request, Route } from "@playwright/test";

type Fault = "abortOnReload" | { abortAfter: Promise<void> } | "failed" | "internetdisconnected" | ({ status: number } & Parameters<Route["fulfill"]>[0]);

// One instance per area step. A retry is a different Request, even at the same URL.
export class InjectedFailures {
  private requests = new Map<Request, number | string>();
  private resources: { page: Page; url: string; error: string }[] = [];

  private expected: {
    page: Page;
    method: string;
    url: URL;
    error: number | string;
    op?: string;
    navigation?: boolean;
    candidates: WeakSet<Request>;
  }[] = [];

  expectNavigation(page: Page, url: string, status: number) {
    this.expected.push({ page, method: "GET", url: new URL(url), error: status, navigation: true, candidates: new WeakSet() });
  }

  // Only requests started after registration can satisfy an expectation.
  expectFailure = (page: Page, method: string, path: string, error: number | string, op?: string) => {
    const item = { page, method, url: new URL(path, page.url()), error, op, candidates: new WeakSet<Request>() };
    this.expected.push(item);
    // Either writer can win a race. Retire the unused expectation once both finish.
    return () => {
      const index = this.expected.indexOf(item);
      if (index >= 0) this.expected.splice(index, 1);
    };
  };

  bind(page: Page, request: Request) {
    if (!this.expected.length) return;
    const url = new URL(request.url());
    for (const item of this.expected) {
      if (item.page !== page || item.method !== request.method() ||
          item.url.origin !== url.origin || item.url.pathname !== url.pathname) continue;
      if (item.navigation && (!request.isNavigationRequest() || item.url.href !== url.href)) continue;
      if (item.op) {
        try {
          if (request.postDataJSON()?.op !== item.op) continue;
        } catch {
          continue;
        }
      }
      item.candidates.add(request);
    }
  }

  failRoute = (route: Route, fault: Fault) => {
    if (fault === "abortOnReload") {
      // Navigation itself ends this route. A second abort after reload would fail.
      this.requests.set(route.request(), "net::ERR_ABORTED");
      return Promise.resolve();
    }
    if (typeof fault === "object" && "abortAfter" in fault) {
      // A reload can cancel the request before the held route is released.
      this.requests.set(route.request(), "net::ERR_ABORTED");
      return fault.abortAfter.then(() => route.abort("aborted"));
    }
    const error = typeof fault === "string"
      ? fault === "failed" ? "net::ERR_FAILED" : "net::ERR_INTERNET_DISCONNECTED"
      : fault.status;
    this.requests.set(route.request(), error);
    return typeof fault === "string" ? route.abort(fault) : route.fulfill(fault);
  };

  consume(request: Request, error: number | string | undefined) {
    if (error === undefined) return false;
    if (this.requests.has(request)) {
      if (this.requests.get(request) !== error) return false;
      this.requests.delete(request);
    } else {
      const index = this.expected.findIndex(item => item.error === error && item.candidates.has(request));
      if (index < 0) return false;
      this.expected.splice(index, 1);
    }
    // Chromium also reports a resource error, without a request identifier.
    this.resources.push({
      page: request.frame().page(), url: request.url(),
      error: typeof error === "number" ? "status of " + error : error,
    });
    return true;
  }

  consumeResource(page: Page, url: string, text: string) {
    if (!text.startsWith("Failed to load resource:")) return false;
    const error = text.match(/status of \d+|net::ERR_[A-Z_]+/)?.[0];
    const index = this.resources.findIndex(r => r.page === page && r.url === url && r.error === error);
    if (index < 0) return false;
    this.resources.splice(index, 1);
    return true;
  }
}

// Listen before navigation, including popups created by the site. The same
// context can supply several area steps, each with its own expectations.
export function pageRecorder(
  record: (event: string) => void,
  current: () => InjectedFailures | undefined,
) {
  const contexts = new WeakSet<BrowserContext>();
  const pages = new WeakSet<Page>();
  function watch(p: Page) {
    if (pages.has(p)) return;
    pages.add(p);
    // Never persist bodies, query strings, credential values or arbitrary console text.
    const path = (url: string) => (url.startsWith("http") ? new URL(url).pathname : "inline");
    p.on("request", request => current()?.bind(p, request));
    p.on("console", (m) => {
      if (m.type() === "error") {
        if (current()?.consumeResource(p, m.location().url, m.text())) return;
        const status = m.text().match(/status of \d+/)?.[0] ?? "error";
        record(`console ${path(m.location().url)} ${status}`);
      }
    });
    p.on("pageerror", () => record(`page error ${path(p.url())}`));
    p.on("response", (r) => {
      if (r.status() >= 400 && !current()?.consume(r.request(), r.status())) record(`${r.status()} ${path(r.url())}`);
    });
    p.on("requestfailed", (r) => {
      const error = r.failure()?.errorText;
      if (!current()?.consume(r, error)) record(`failed ${path(r.url())} ${error}`);
    });
  }
  async function newPage(context: BrowserContext) {
    if (!contexts.has(context)) {
      context.on("page", watch);
      contexts.add(context);
    }
    const page = await context.newPage();
    watch(page);
    return page;
  }
  return { newPage, watch };
}
