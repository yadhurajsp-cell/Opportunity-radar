// City search for the "Add a location" box. Signed-in users only; reads the local city list.
import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { searchPlaces } from "@/lib/places/search";

export async function GET(req: NextRequest) {
  if (!(await getSession())) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const q = (req.nextUrl.searchParams.get("q") ?? "").slice(0, 80);
  return NextResponse.json({ places: await searchPlaces(db, q) }, { headers: { "Cache-Control": "private, max-age=300" } });
}
