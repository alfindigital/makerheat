// The replay demo must survive a dead shared store, and live scans must stop
// before spending credits when the quota ledger cannot be read.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { availableGroups, findReplay, replayGroup } from "../src/lib/replay";

const FIX = path.resolve(__dirname, "../fixtures");
const STORE = "https://store.invalid";
const calls: string[] = [];

const post = (body: unknown) =>
  new NextRequest("http://localhost/api/scan", { method: "POST", body: JSON.stringify(body) });

beforeEach(() => {
  calls.length = 0;
  vi.resetModules();
  vi.stubEnv("UPSTASH_REDIS_REST_URL", STORE);
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "test");
  vi.stubEnv("CMC_API_KEY", "test");
  vi.stubGlobal("fetch", async (url: string | URL | Request) => {
    calls.push(String(url instanceof Request ? url.url : url));
    return Response.json({ error: "Your database has been temporarily rate-limited" }, { status: 429 });
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("replay without the shared store", () => {
  it("scans a committed capture", async () => {
    const { POST } = await import("../app/api/scan/route");
    const res = await POST(post({ replay: "jup-solana-keyless" }));
    expect(res.status).toBe(200);
    const { observation, meta } = await res.json();
    expect(meta.mode).toBe("replay");
    expect(observation.id).toBe(replayGroup(FIX, "jup-solana-keyless").id);
  });

  it("resolves the permalink id from the capture itself", async () => {
    const id = replayGroup(FIX, "jup-solana-keyless").id;
    expect(findReplay(FIX, id)?.id).toBe(id);
    expect(findReplay(FIX, "0000000000000000")).toBeNull();
    const { GET } = await import("../app/api/scan/route");
    const res = await GET(new NextRequest(`http://localhost/api/scan?id=${id}`));
    expect(res.status).toBe(200);
    expect((await res.json()).observation.id).toBe(id);
  });
});

describe("stored live permalink", () => {
  it("still opens when the bundled captures are missing", async () => {
    const live = { ...replayGroup(FIX, "jup-solana-keyless"), id: "live000000000001", mode: "live" };
    vi.stubGlobal("fetch", async () => Response.json({ result: JSON.stringify(live) }));
    vi.spyOn(process, "cwd").mockReturnValue(mkdtempSync(path.join(tmpdir(), "makerheat-")));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { loadObservation } = await import("../src/server/store");
    expect((await loadObservation(live.id))?.id).toBe(live.id);
  });
});

describe("live scan without the shared store", () => {
  it("answers 503 and never reaches the paid provider", async () => {
    const { POST } = await import("../app/api/scan/route");
    const res = await POST(post({ chain: "Solana", address: "abc", tier: "quick" }));
    expect(res.status).toBe(503);
    expect((await res.json()).replayAvailable).toContain("jup-solana-now");
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((u) => u.startsWith(STORE))).toBe(true);
  });
});

describe("offered examples", () => {
  it("lists only groups whose bodies ship", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "makerheat-"));
    writeFileSync(path.join(dir, "manifest.json"), JSON.stringify({
      fixtures: [
        { file: "a-p1.json", kind: "transactions", group: "a" },
        { file: "b-p1.json", kind: "transactions", group: "b" },
        { file: "b-p2.json", kind: "transactions", group: "b" },
        { file: "token.json", kind: "token", group: "c" },
      ],
    }));
    writeFileSync(path.join(dir, "a-p1.json"), "{}");
    writeFileSync(path.join(dir, "b-p1.json"), "{}");
    writeFileSync(path.join(dir, "token.json"), "{}");
    expect(availableGroups(dir)).toEqual(["a"]);
  });
});
