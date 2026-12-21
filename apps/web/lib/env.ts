import "server-only";
import { z } from "zod";
import { deploymentProblems } from "./deployment-checks";

// Validated once at startup. Secrets live only on the server.
const schema = z.object({
  DATABASE_URL: z.string().url(),
  BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
  BETTER_AUTH_URL: z.string().url(),
  // Only raised for automated browser tests, which create many accounts quickly.
  AUTH_SIGNUP_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).max(1000).default(5),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  // Optional on a laptop, where emails print to the console. Required on a deployed site.
  SMTP_URL: z.string().optional(),
});

const parsed = schema.parse(process.env);

const problems = deploymentProblems({ ...parsed, NEXT_PHASE: process.env.NEXT_PHASE });
if (problems.length) throw new Error(problems.join("\n"));

export const env = parsed;
