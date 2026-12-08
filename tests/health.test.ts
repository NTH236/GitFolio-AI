import { afterEach, describe, expect, it, vi } from "vitest";

const queryRawMock = vi.fn();

vi.mock("@/lib/prisma", () => ({
  prisma: {
    $queryRaw: (...args: unknown[]) => queryRawMock(...args),
  },
}));

import { GET } from "@/app/api/health/route";
import { logger } from "@/lib/logger";

describe("GET /api/health", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("returns 200 OK with db up when PostgreSQL responds", async () => {
    queryRawMock.mockResolvedValueOnce([{ "?column?": 1 }]);

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(body).toMatchObject({
      status: "ok",
      db: "up",
    });
    expect(typeof body.latencyMs).toBe("number");
    expect(body.latencyMs).toBeGreaterThanOrEqual(0);
    expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);
    expect(queryRawMock).toHaveBeenCalledTimes(1);
  });

  it("returns 503 Service Unavailable with db down when PostgreSQL query fails", async () => {
    queryRawMock.mockRejectedValueOnce(new Error("Connection refused"));
    const errorLogSpy = vi.spyOn(logger, "error").mockImplementation(() => undefined);

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(body).toMatchObject({
      status: "degraded",
      db: "down",
    });
    expect(typeof body.latencyMs).toBe("number");
    expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);
    expect(errorLogSpy).toHaveBeenCalledWith(
      "Health check failed: database unreachable",
      expect.objectContaining({
        latencyMs: expect.any(Number),
        error: expect.any(Error),
      })
    );
  });

  it("includes deployed RENDER_GIT_COMMIT SHA when running on Render", async () => {
    const previousCommit = process.env.RENDER_GIT_COMMIT;
    process.env.RENDER_GIT_COMMIT = "1c1b1c4abcdef0123456789abcdef01234567890";
    queryRawMock.mockResolvedValueOnce([{ "?column?": 1 }]);

    try {
      const response = await GET();
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body.commit).toBe("1c1b1c4abcdef0123456789abcdef01234567890");
    } finally {
      if (previousCommit === undefined) {
        delete process.env.RENDER_GIT_COMMIT;
      } else {
        process.env.RENDER_GIT_COMMIT = previousCommit;
      }
    }
  });
});

