import { NextRequest, NextResponse } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const requireAuthSessionMock = vi.fn();
const getOrHydrateUserPortfolioMock = vi.fn();
const updateUserPortfolioMock = vi.fn();
const renderAtsResumePdfBufferMock = vi.fn();

vi.mock("@/lib/auth-guard", () => ({
  requireAuthSession: (...args: unknown[]) => requireAuthSessionMock(...args),
}));

vi.mock("@/services/portfolio.service", async () => {
  const actual = await vi.importActual<typeof import("@/services/portfolio.service")>(
    "@/services/portfolio.service"
  );
  return {
    ...actual,
    getOrHydrateUserPortfolio: (...args: unknown[]) => getOrHydrateUserPortfolioMock(...args),
    updateUserPortfolio: (...args: unknown[]) => updateUserPortfolioMock(...args),
  };
});

vi.mock("@/components/cv/AtsResumePdf", async () => {
  const actual = await vi.importActual<typeof import("@/components/cv/AtsResumePdf")>(
    "@/components/cv/AtsResumePdf"
  );
  return {
    ...actual,
    renderAtsResumePdfBuffer: (...args: unknown[]) => renderAtsResumePdfBufferMock(...args),
  };
});

import { GET as getPortfolio, PUT as putPortfolio } from "@/app/api/portfolio/route";
import { GET as getCvPdf, POST as postCvPdf } from "@/app/api/portfolio/cv-pdf/route";
import { logger } from "@/lib/logger";
import {
  PortfolioUserNotFoundError,
  PortfolioValidationError,
  type CvData,
} from "@/services/portfolio.service";

function unauthenticatedResult() {
  return {
    session: null,
    response: NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    ),
  };
}

function authenticatedResult() {
  return {
    session: {
      user: {
        id: "user_1",
        username: "nth236",
        name: "Nguyen Thanh Hai",
        email: "hai@example.edu",
        image: null,
      },
      expires: "2026-12-31T00:00:00.000Z",
    },
    response: null,
  };
}

function sampleCvData(): CvData {
  return {
    header: {
      fullName: "Nguyen Thanh Hai",
      headline: "Software Engineering Student",
      email: "hai@example.edu",
      githubUrl: "https://github.com/nth236",
      linkedinUrl: "https://linkedin.com/in/nth236",
    },
    skills: {
      languages: ["TypeScript"],
      frameworks: ["Next.js"],
      devopsAndDb: ["PostgreSQL"],
    },
    projects: [
      {
        repositoryId: "repo_1",
        fullName: "nth236/gitfolio-ai",
        title: "GitFolio AI",
        repoUrl: "https://github.com/nth236/gitfolio-ai",
        techStack: ["TypeScript", "Next.js"],
        highlights: ["Built automated CV & README engine."],
        providerUsed: "GEMINI",
        confidenceScore: 0.91,
        visible: true,
        order: 0,
      },
    ],
    education: [],
    experience: [],
  };
}

describe("API routes: /api/portfolio & /api/portfolio/cv-pdf", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("enforces 401 Unauthorized + Cache-Control: no-store across GET/PUT /api/portfolio and GET/POST /api/portfolio/cv-pdf", async () => {
    requireAuthSessionMock.mockResolvedValue(unauthenticatedResult());

    const r1 = await getPortfolio();
    const r2 = await putPortfolio(
      new NextRequest("http://localhost:3000/api/portfolio", {
        method: "PUT",
        body: JSON.stringify({ resetFromAi: true }),
      })
    );
    const r3 = await getCvPdf();
    const r4 = await postCvPdf(
      new NextRequest("http://localhost:3000/api/portfolio/cv-pdf", {
        method: "POST",
        body: JSON.stringify({ cvData: sampleCvData() }),
      })
    );

    for (const res of [r1, r2, r3, r4]) {
      expect(res.status).toBe(401);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
    expect(getOrHydrateUserPortfolioMock).not.toHaveBeenCalled();
    expect(updateUserPortfolioMock).not.toHaveBeenCalled();
    expect(renderAtsResumePdfBufferMock).not.toHaveBeenCalled();
  });

  it("GET /api/portfolio returns 200 payload with no-store and maps 404/500 safely", async () => {
    vi.spyOn(logger, "error").mockImplementation(() => undefined);
    const cvData = sampleCvData();
    requireAuthSessionMock.mockResolvedValue(authenticatedResult());

    getOrHydrateUserPortfolioMock.mockResolvedValueOnce({
      portfolio: {
        id: "port_1",
        userId: "user_1",
        slug: "nth236",
        theme: "MINIMAL_LIGHT",
        status: "DRAFT",
        cvDataJson: cvData,
        publishedAt: null,
        updatedAt: "2026-12-09T09:00:00.000Z",
      },
      cvData,
      analyzedRepoCount: 1,
      isAutoHydrated: false,
    });

    const okRes = await getPortfolio();
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("cache-control")).toBe("no-store");
    const okJson = await okRes.json();
    expect(okJson.analyzedRepoCount).toBe(1);
    expect(okJson.cvData.header.fullName).toBe("Nguyen Thanh Hai");
    expect(getOrHydrateUserPortfolioMock).toHaveBeenCalledWith("user_1");

    getOrHydrateUserPortfolioMock.mockRejectedValueOnce(new PortfolioUserNotFoundError("user_1"));
    const notFoundRes = await getPortfolio();
    expect(notFoundRes.status).toBe(404);

    getOrHydrateUserPortfolioMock.mockRejectedValueOnce(new Error("db connection lost"));
    const errRes = await getPortfolio();
    expect(errRes.status).toBe(500);
    expect(await errRes.json()).not.toMatchObject({ error: expect.stringContaining("connection") });
  });

  it("PUT /api/portfolio validates strict Zod payloads (400) and saves strictly for authenticated session.user.id (200)", async () => {
    vi.spyOn(logger, "error").mockImplementation(() => undefined);
    requireAuthSessionMock.mockResolvedValue(authenticatedResult());

    // Malformed JSON -> 400
    const badJsonRes = await putPortfolio(
      new NextRequest("http://localhost:3000/api/portfolio", {
        method: "PUT",
        body: "{broken",
      })
    );
    expect(badJsonRes.status).toBe(400);

    // Extra field (IDOR attempt passing userId) -> 400 strict schema rejection
    const extraFieldRes = await putPortfolio(
      new NextRequest("http://localhost:3000/api/portfolio", {
        method: "PUT",
        body: JSON.stringify({ userId: "victim_user", resetFromAi: true }),
      })
    );
    expect(extraFieldRes.status).toBe(400);

    // Valid update -> 200 scoped to session.user.id
    const cvData = sampleCvData();
    updateUserPortfolioMock.mockResolvedValueOnce({
      portfolio: {
        id: "port_1",
        userId: "user_1",
        slug: "nth236",
        theme: "MINIMAL_LIGHT",
        status: "DRAFT",
        cvDataJson: cvData,
        publishedAt: null,
        updatedAt: "2026-12-09T09:00:00.000Z",
      },
      cvData,
      analyzedRepoCount: 1,
    });

    const okRes = await putPortfolio(
      new NextRequest("http://localhost:3000/api/portfolio", {
        method: "PUT",
        body: JSON.stringify({ cvDataJson: cvData }),
      })
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("cache-control")).toBe("no-store");
    expect(updateUserPortfolioMock).toHaveBeenCalledWith("user_1", { cvDataJson: cvData });

    // Validation error -> 400
    updateUserPortfolioMock.mockRejectedValueOnce(
      new PortfolioValidationError("Cannot publish without projects.")
    );
    const valRes = await putPortfolio(
      new NextRequest("http://localhost:3000/api/portfolio", {
        method: "PUT",
        body: JSON.stringify({ status: "PUBLISHED" }),
      })
    );
    expect(valRes.status).toBe(400);

    // Missing user -> 404
    updateUserPortfolioMock.mockRejectedValueOnce(new PortfolioUserNotFoundError("user_1"));
    const nfRes = await putPortfolio(
      new NextRequest("http://localhost:3000/api/portfolio", {
        method: "PUT",
        body: JSON.stringify({ resetFromAi: true }),
      })
    );
    expect(nfRes.status).toBe(404);

    // Unexpected error -> 500
    updateUserPortfolioMock.mockRejectedValueOnce(new Error("internal error"));
    const srvRes = await putPortfolio(
      new NextRequest("http://localhost:3000/api/portfolio", {
        method: "PUT",
        body: JSON.stringify({ resetFromAi: true }),
      })
    );
    expect(srvRes.status).toBe(500);
  });

  it("GET and POST /api/portfolio/cv-pdf stream binary PDF with security headers and reject invalid POST payloads", async () => {
    const infoSpy = vi.spyOn(logger, "info").mockImplementation(() => undefined);
    vi.spyOn(logger, "error").mockImplementation(() => undefined);
    requireAuthSessionMock.mockResolvedValue(authenticatedResult());

    const fakePdf = Buffer.from("%PDF-1.3\n%mock-pdf-content\n%%EOF", "utf8");
    const cvData = sampleCvData();
    getOrHydrateUserPortfolioMock.mockResolvedValueOnce({
      portfolio: {},
      cvData,
      analyzedRepoCount: 1,
      isAutoHydrated: false,
    });
    renderAtsResumePdfBufferMock.mockResolvedValue(fakePdf);

    const getRes = await getCvPdf();
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get("content-type")).toBe("application/pdf");
    expect(getRes.headers.get("content-disposition")).toBe(
      'attachment; filename="GitFolio-CV-nth236.pdf"'
    );
    expect(getRes.headers.get("cache-control")).toBe("no-store");
    expect(getRes.headers.get("x-content-type-options")).toBe("nosniff");
    const getBytes = Buffer.from(await getRes.arrayBuffer());
    expect(getBytes.subarray(0, 5).toString("utf8")).toBe("%PDF-");

    // POST valid unsaved CV data
    const postRes = await postCvPdf(
      new NextRequest("http://localhost:3000/api/portfolio/cv-pdf", {
        method: "POST",
        body: JSON.stringify({ cvData }),
      })
    );
    expect(postRes.status).toBe(200);
    expect(postRes.headers.get("content-type")).toBe("application/pdf");
    expect(infoSpy).toHaveBeenCalledWith(
      "Generated ATS CV PDF export",
      expect.objectContaining({
        userId: "user_1",
        sizeBytes: fakePdf.byteLength,
      })
    );

    // POST invalid JSON & extra fields -> 400
    const badJson = await postCvPdf(
      new NextRequest("http://localhost:3000/api/portfolio/cv-pdf", {
        method: "POST",
        body: "not-json",
      })
    );
    expect(badJson.status).toBe(400);

    const extraField = await postCvPdf(
      new NextRequest("http://localhost:3000/api/portfolio/cv-pdf", {
        method: "POST",
        body: JSON.stringify({ cvData, extra: 123 }),
      })
    );
    expect(extraField.status).toBe(400);

    // GET missing user -> 404; POST render failure -> 500
    getOrHydrateUserPortfolioMock.mockRejectedValueOnce(new PortfolioUserNotFoundError("user_1"));
    const getNotFound = await getCvPdf();
    expect(getNotFound.status).toBe(404);

    renderAtsResumePdfBufferMock.mockRejectedValueOnce(new Error("renderer crash"));
    const postErr = await postCvPdf(
      new NextRequest("http://localhost:3000/api/portfolio/cv-pdf", {
        method: "POST",
        body: JSON.stringify({ cvData }),
      })
    );
    expect(postErr.status).toBe(500);
  });
});

