// The worker shares the project's single .env file (loaded by @radar/db).
import { requireEnv } from "@radar/db";

export const DATABASE_URL = requireEnv("DATABASE_URL");
