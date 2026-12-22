// The Worker's public routes (index.ts): what the internet may reach of the
// two singletons, whose Durable Objects also answer internal POSTs by path.

import { describe, expect, it } from "bun:test";
import worker, { DirectoryDO, type Env, GatekeeperDO } from "../src/index";

function memoryCtx(): DurableObjectState {
  const kv = new Map<string, unknown>();
  return {
    blockConcurrencyWhile: (fn: () => Promise<unknown>) => fn(),
    storage: {
      get: async (k: string) => kv.get(k),
      put: async (k: string, v: unknown) => void kv.set(k, v),
    },
  } as unknown as DurableObjectState;
}

const namespace = (object: unknown): DurableObjectNamespace =>
  ({ idFromName: (n: string) => n, get: () => object }) as unknown as DurableObjectNamespace;

function call(env: Env, path: string, method = "GET", body?: unknown): Promise<Response> {
  const init = { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) };
  const request = new Request(`https://game.test${path}`, init);
  return worker.fetch(request as unknown as Parameters<typeof worker.fetch>[0], env);
}

const newEnv = (): Env =>
  ({
    DIRECTORY: namespace(new DirectoryDO(memoryCtx())),
    GATEKEEPER: namespace(new GatekeeperDO(memoryCtx())),
  }) as unknown as Env;

describe("the Worker's public api routes", () => {
  it("serves the budget and the lobby list", async () => {
    const env = newEnv();
    expect(await (await call(env, "/api/budget")).json()).toMatchObject({ available: true });
    expect(await (await call(env, "/api/lobbies")).json()).toEqual({ lobbies: [] });
  });

  it("lets nobody spend or refund the day's budget from outside", async () => {
    const env = newEnv();
    for (const path of ["/api/budget/reserve", "/api/budget/reconcile", "/api/budget//reserve"]) {
      expect((await call(env, path, "POST", {})).status).toBe(404);
    }
    expect((await call(env, "/api/budget", "POST", {})).status).toBe(405);
    expect(await (await call(env, "/api/budget")).json()).toMatchObject({ dayUsedFraction: 0 });
  });

  it("lets nobody list or delist a lobby from outside", async () => {
    const env = newEnv();
    const fake = { lobbyId: "FAKE1", name: "spam", hasPassword: false };
    for (const path of ["/api/lobbies/register", "/api/lobbies/unregister"]) {
      expect((await call(env, path, "POST", fake)).status).toBe(404);
    }
    expect(await (await call(env, "/api/lobbies")).json()).toEqual({ lobbies: [] });
  });
});
