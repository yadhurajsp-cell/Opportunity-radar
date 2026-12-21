-- Extensions needed by the schema: PostGIS for geography, pg_trgm for fuzzy title matching.
CREATE EXTENSION IF NOT EXISTS postgis;
--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS pg_trgm;
