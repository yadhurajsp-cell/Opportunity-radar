import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import path from "node:path";

// Load the single `.env` file in the project root, whichever folder a script runs from.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
config({ path: path.join(root, ".env"), quiet: true });

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing environment variable ${name}. Copy .env.example to .env and fill it in.`);
  }
  return value;
}
