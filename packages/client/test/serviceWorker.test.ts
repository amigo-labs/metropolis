// The service worker (public/sw.js), run over stand-ins for the worker scope:
// an offline launch has to open the build whose files are in the cache.

import { expect, test } from "bun:test";

const ORIGIN = "https://metropolis.test";
const source = await Bun.file(new URL("../public/sw.js", import.meta.url)).text();

type Listener = (event: unknown) => void;

function boot(fetchImpl: (url: string) => Response) {
  const listeners: Record<string, Listener> = {};
  const store = new Map<string, Response>();
  const path = (r: Request | string): string =>
    new URL(typeof r === "string" ? r : r.url, ORIGIN).href;
  const cache = {
    addAll: async (urls: string[]) => {
      for (const u of urls) store.set(path(u), fetchImpl(path(u)));
    },
    match: async (r: Request | string) => store.get(path(r))?.clone(),
    put: async (r: Request | string, res: Response) => void store.set(path(r), res),
  };
  const caches = { open: async () => cache, keys: async () => [], delete: async () => true };
  const self = {
    addEventListener: (type: string, f: Listener) => {
      listeners[type] = f;
    },
    skipWaiting() {},
    clients: { claim: async () => {} },
  };
  const net = { online: true };
  const fetch = async (r: Request): Promise<Response> => {
    if (!net.online) throw new TypeError("offline");
    return fetchImpl(r.url);
  };
  new Function("self", "caches", "fetch", "location", source)(self, caches, fetch, {
    origin: ORIGIN,
  });
  const install = async (): Promise<void> => {
    const work: Promise<unknown>[] = [];
    listeners.install({ waitUntil: (p: Promise<unknown>) => work.push(p) });
    await Promise.all(work);
  };
  const get = async (url: string, mode: string): Promise<Response> => {
    const work: Promise<unknown>[] = [];
    let answer: Promise<Response> | undefined;
    // A Request of mode "navigate" cannot be constructed.
    const request = { url: ORIGIN + url, method: "GET", mode };
    listeners.fetch({
      request,
      respondWith: (p: Promise<Response>) => {
        answer = p;
      },
      waitUntil: (p: Promise<unknown>) => work.push(p),
    });
    const res = await (answer as Promise<Response>);
    await Promise.all(work);
    return res;
  };
  return { net, install, get };
}

/** A same-origin answer: `type` is "default" on one made by hand. */
function basic(body: string, status = 200): Response {
  const res = new Response(body, { status });
  Object.defineProperty(res, "type", { value: "basic" });
  return res;
}

test("offline opens the page of the last visit, not the one of the install", async () => {
  let build = "A";
  const sw = boot((url) => basic(url.includes("/assets/") ? "js" : `page ${build}`));
  await sw.install();
  build = "B";
  expect(await (await sw.get("/", "navigate")).text()).toBe("page B");
  sw.net.online = false;
  expect(await (await sw.get("/", "navigate")).text()).toBe("page B");
  expect(await (await sw.get("/?warden=3", "navigate")).text()).toBe("page B");
});

test("an error page is never kept as the offline shell", async () => {
  let status = 200;
  const sw = boot(() => basic(status === 200 ? "page" : "error", status));
  await sw.install();
  status = 500;
  expect((await sw.get("/", "navigate")).status).toBe(500);
  sw.net.online = false;
  expect(await (await sw.get("/", "navigate")).text()).toBe("page");
});
