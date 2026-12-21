import { NextResponse, type NextRequest } from "next/server";

/**
 * Content Security Policy.
 *
 * What this does and does not do, stated plainly:
 *
 * - It blocks scripts, styles, fonts and connections from anywhere but this origin, so injected
 *   content cannot pull code in from another site, and cannot send anything out to one.
 * - `frame-ancestors 'none'` stops the app being framed, `base-uri 'self'` stops a `<base>` tag
 *   redirecting every relative URL, `form-action 'self'` stops a form posting somewhere else,
 *   and `object-src 'none'` rules out plugins.
 * - It does NOT block inline scripts. The strict form of that needs a per-request nonce on every
 *   `<script>` Next renders, and on this version Next does not put the nonce on its own scripts
 *   for statically prerendered pages — the sign-in pages among them — which would leave those
 *   pages blank in the browser. A policy that breaks the app is worse than one that is honest
 *   about its limits.
 * - Nothing in this app renders HTML from a source: there is no `dangerouslySetInnerHTML`
 *   anywhere, and React escapes every value it prints, which is what keeps injected text inert.
 *
 * Map tiles are the one external origin, and only for images.
 */
function tileHost() {
  const url = process.env.NEXT_PUBLIC_MAP_TILE_URL;
  if (!url) return "https://*.tile.openstreetmap.org";
  try {
    return new URL(url.replace(/\{[sxyz]\}/g, "a")).origin;
  } catch {
    return "https://*.tile.openstreetmap.org";
  }
}

const dev = process.env.NODE_ENV !== "production";

const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' blob: data: ${tileHost()}`,
  "font-src 'self'",
  "connect-src 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
  "upgrade-insecure-requests",
].join("; ");

export function proxy(_request: NextRequest) {
  const response = NextResponse.next();
  response.headers.set("Content-Security-Policy", CSP);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
