import type { NextConfig } from "next";
import { config } from "dotenv";
import path from "node:path";

// One .env file for the whole project, in the repo root.
config({ path: path.resolve(process.cwd(), "../../.env"), quiet: true });

const nextConfig: NextConfig = {
  // Produces .next/standalone: the server plus only the files it actually needs, which is what
  // the Docker image copies. Set only when building an image (the Dockerfiles set BUILD_STANDALONE):
  // on Vercel the standalone directory is ignored, and on some versions leaving this on makes the
  // build fail outright.
  ...(process.env.BUILD_STANDALONE === "1" ? { output: "standalone" as const } : {}),
  // The shared packages ship TypeScript source; Next compiles them.
  transpilePackages: ["@radar/adapters", "@radar/db", "@radar/core", "@radar/catalog", "@radar/mail"],
  serverExternalPackages: ["postgres"],
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
          // Ignored over plain http, so it is safe to send in development too.
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
        ],
      },
    ];
  },
};

export default nextConfig;
