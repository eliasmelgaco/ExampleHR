// Routes the client's relative /api/hcm/* fetches to the real Next route handlers,
// so the integration tests run the real client → real handlers → real in-memory
// store path without a server. This is the "hit the mock directly" seam (TRD 6.2).
import * as balance from "@/app/api/hcm/balance/route";
import * as corpus from "@/app/api/hcm/corpus/route";
import * as requests from "@/app/api/hcm/requests/route";
import * as approve from "@/app/api/hcm/requests/[id]/approve/route";
import * as deny from "@/app/api/hcm/requests/[id]/deny/route";
import * as control from "@/app/api/hcm/control/route";

export function installMockServer(): void {
  const handler = async (
    input: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> => {
    const raw =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    const url = new URL(raw, "http://localhost:3000");
    const req = new Request(url, init);
    const method = (init?.method ?? "GET").toUpperCase();
    const path = url.pathname;

    if (path === "/api/hcm/balance") return balance.GET(req);
    if (path === "/api/hcm/corpus") return corpus.GET();
    if (path === "/api/hcm/requests") {
      return method === "POST" ? requests.POST(req) : requests.GET(req);
    }
    if (path === "/api/hcm/control") {
      return method === "POST" ? control.POST(req) : control.GET();
    }

    const approveMatch = path.match(/^\/api\/hcm\/requests\/([^/]+)\/approve$/);
    if (approveMatch) {
      return approve.POST(req, {
        params: Promise.resolve({ id: decodeURIComponent(approveMatch[1]) }),
      });
    }
    const denyMatch = path.match(/^\/api\/hcm\/requests\/([^/]+)\/deny$/);
    if (denyMatch) {
      return deny.POST(req, {
        params: Promise.resolve({ id: decodeURIComponent(denyMatch[1]) }),
      });
    }

    throw new Error(`mock server: unhandled ${method} ${path}`);
  };

  global.fetch = handler as unknown as typeof fetch;
}
