// A liveness check for whatever runs this app. Deliberately says almost nothing: whether the
// process is up and whether the database answers. No counts, no versions, no configuration —
// anyone on the internet can call it.
import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await db.execute(sql`select 1`);
    return NextResponse.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    // The reason stays in the server log, not in the response.
    console.error("health check: the database did not answer");
    return NextResponse.json({ status: "degraded" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
