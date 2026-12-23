import { describe, expect, it } from "vitest";
import { deploymentOrigins, deploymentProblems, googleCredentials, isOnThisMachine } from "@/lib/deployment-checks";

const SOUND = {
  NODE_ENV: "production",
  BETTER_AUTH_URL: "https://radar.example.com",
  BETTER_AUTH_SECRET: "P0y3kq9Xr2Lm8Tc4Vb7Nz1Qw6Ea5Rt3Yu0Io9Pl8Kj7Hg6Fd5S",
  AUTH_SIGNUP_LIMIT_PER_MINUTE: 5,
  SMTP_URL: "smtp://user:pass@mail.example.com:587",
};

describe("deployment checks", () => {
  it("passes a properly configured deployment", () => {
    expect(deploymentProblems(SOUND)).toEqual([]);
  });

  it("refuses http, a missing mail provider, and the test sign-up limit on a real host", () => {
    expect(deploymentProblems({ ...SOUND, BETTER_AUTH_URL: "http://radar.example.com" })[0]).toMatch(/must be https/);
    expect(deploymentProblems({ ...SOUND, SMTP_URL: undefined })[0]).toMatch(/SMTP_URL is not set/);
    expect(deploymentProblems({ ...SOUND, AUTH_SIGNUP_LIMIT_PER_MINUTE: 200 })[0]).toMatch(/raised for browser tests/);
    // All at once: every problem is reported, not just the first.
    expect(deploymentProblems({ ...SOUND, BETTER_AUTH_URL: "http://radar.example.com", SMTP_URL: undefined, AUTH_SIGNUP_LIMIT_PER_MINUTE: 200 })).toHaveLength(3);
  });

  it("refuses a placeholder secret anywhere in production, localhost included", () => {
    for (const secret of ["change-me-change-me-change-me-change", "example-secret-example-secret-exam", "0".repeat(40)]) {
      expect(deploymentProblems({ ...SOUND, BETTER_AUTH_SECRET: secret })[0]).toMatch(/looks like the example value/);
      expect(deploymentProblems({ ...SOUND, BETTER_AUTH_SECRET: secret, BETTER_AUTH_URL: "http://localhost:3100" })[0]).toMatch(/example value/);
    }
  });

  it("leaves a production build and a local production run alone", () => {
    // `next build` on a laptop, with a localhost URL in .env.
    expect(deploymentProblems({ ...SOUND, BETTER_AUTH_URL: "http://localhost:3000", SMTP_URL: undefined, NEXT_PHASE: "phase-production-build" })).toEqual([]);
    // `pnpm start` locally, and the end-to-end run with its raised sign-up limit.
    expect(deploymentProblems({ ...SOUND, BETTER_AUTH_URL: "http://localhost:3100", SMTP_URL: undefined, AUTH_SIGNUP_LIMIT_PER_MINUTE: 200 })).toEqual([]);
    // Development, whatever is set.
    expect(deploymentProblems({ ...SOUND, NODE_ENV: "development", BETTER_AUTH_URL: "http://anything", SMTP_URL: undefined })).toEqual([]);
  });

  it("knows which hosts are this machine", () => {
    for (const u of ["http://localhost:3000", "http://127.0.0.1:3100", "https://radar.localhost"]) expect(isOnThisMachine(u)).toBe(true);
    for (const u of ["https://radar.example.com", "http://192.168.1.10:3000", "not a url"]) expect(isOnThisMachine(u)).toBe(false);
  });
});

describe("deployment origins", () => {
  it("turns Vercel's per-deployment hosts into origins, without duplicates", () => {
    expect(
      deploymentOrigins({
        VERCEL_URL: "opportunity-radar-4gitbh3je-yadhurajsp-2053.vercel.app",
        VERCEL_BRANCH_URL: "opportunity-radar-git-master-yadhurajsp-2053.vercel.app",
        VERCEL_PROJECT_PRODUCTION_URL: "opportunity-radar-sigma-neon.vercel.app",
      }),
    ).toEqual([
      "https://opportunity-radar-4gitbh3je-yadhurajsp-2053.vercel.app",
      "https://opportunity-radar-git-master-yadhurajsp-2053.vercel.app",
      "https://opportunity-radar-sigma-neon.vercel.app",
    ]);
  });

  it("is empty off Vercel, and never invents an origin", () => {
    expect(deploymentOrigins({})).toEqual([]);
    expect(deploymentOrigins({ VERCEL_URL: "", VERCEL_BRANCH_URL: undefined })).toEqual([]);
  });

  it("does not trust every site on the platform", () => {
    const origins = deploymentOrigins({ VERCEL_URL: "mine.vercel.app" });
    expect(origins).toEqual(["https://mine.vercel.app"]);
    expect(origins.some((o) => o.includes("*"))).toBe(false);
  });

  it("leaves a host that already has a scheme alone, and drops repeats", () => {
    expect(deploymentOrigins({ VERCEL_URL: "https://a.vercel.app", VERCEL_PROJECT_PRODUCTION_URL: "a.vercel.app" })).toEqual([
      "https://a.vercel.app",
    ]);
  });
});

describe("google sign-in configuration", () => {
  it("is on only when both halves are present, and an empty value counts as absent", () => {
    expect(googleCredentials({ GOOGLE_CLIENT_ID: "id.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "s" })).toEqual({
      clientId: "id.apps.googleusercontent.com",
      clientSecret: "s",
    });
    expect(googleCredentials({})).toBeUndefined();
    expect(googleCredentials({ GOOGLE_CLIENT_ID: "id" })).toBeUndefined();
    expect(googleCredentials({ GOOGLE_CLIENT_SECRET: "s" })).toBeUndefined();
    // A platform that passes an unset variable through as "" must not switch the button on.
    expect(googleCredentials({ GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" })).toBeUndefined();
    expect(googleCredentials({ GOOGLE_CLIENT_ID: "  ", GOOGLE_CLIENT_SECRET: "s" })).toBeUndefined();
  });

  it("refuses to deploy with only half of it set", () => {
    const half = { ...SOUND, GOOGLE_CLIENT_ID: "id.apps.googleusercontent.com" };
    expect(deploymentProblems(half)[0]).toMatch(/needs both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.*only the id/);
    expect(deploymentProblems({ ...SOUND, GOOGLE_CLIENT_SECRET: "s" })[0]).toMatch(/only the secret/);
    // Both, or neither, is fine.
    expect(deploymentProblems({ ...SOUND, GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "s" })).toEqual([]);
    expect(deploymentProblems(SOUND)).toEqual([]);
  });
});
