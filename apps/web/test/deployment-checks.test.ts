import { describe, expect, it } from "vitest";
import { deploymentProblems, isOnThisMachine } from "@/lib/deployment-checks";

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
