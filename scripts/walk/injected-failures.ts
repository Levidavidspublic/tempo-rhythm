import type { Page, Request, Route } from "@playwright/test";

type Fault = "failed" | "internetdisconnected" | ({ status: number } & Parameters<Route["fulfill"]>[0]);

// One instance per area step. A retry is a different Request, even at the same URL.
export class InjectedFailures {
  private requests = new Map<Request, number | string>();
  private resources: { page: Page; url: string; error: string }[] = [];

  failRoute = (route: Route, fault: Fault) => {
    const error = typeof fault === "string"
      ? fault === "failed" ? "net::ERR_FAILED" : "net::ERR_INTERNET_DISCONNECTED"
      : fault.status;
    this.requests.set(route.request(), error);
    return typeof fault === "string" ? route.abort(fault) : route.fulfill(fault);
  };

  consume(request: Request, error: number | string | undefined) {
    if (error === undefined || this.requests.get(request) !== error) return false;
    this.requests.delete(request);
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
