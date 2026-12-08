// The production build's security headers. Build-time only: vite.config.ts
// imports this, the client bundle does not. It lives under src/ so that
// `bun run typecheck`, the linter and `bun test` cover it.
//
// Two channels, because the client is static files behind Cloudflare's asset
// layer (wrangler.toml [assets]) and no Worker code runs for them:
//
//   - the Content-Security-Policy is a <meta> in the built index.html. It then
//     holds wherever the bundle is served — `vite preview`, the smoke test,
//     the service worker's cached shell offline — not only behind Cloudflare.
//   - everything a <meta> cannot say (framing, sniffing, referrer, …) is the
//     `_headers` file the asset layer reads from the dist root.
//
// The dev server gets neither: Vite's HMR client and the Preact refresh
// preamble are inline scripts, which this policy exists to forbid.

/**
 * Each directive and why it is as wide as it is. Everything is same-origin
 * unless a line says otherwise; there is no CDN, no analytics, no eval and no
 * WebAssembly in the client.
 */
export const CSP_DIRECTIVES: Readonly<Record<string, readonly string[]>> = {
  "default-src": ["'self'"],
  // The bundle and nothing else: no inline script, no eval, no wasm.
  "script-src": ["'self'"],
  // index.html carries an inline <style> (first paint, debug overlay), and the
  // menu and the HUD position their elements with style attributes.
  "style-src": ["'self'", "'unsafe-inline'"],
  // data: — the dialogs' inline SVG glyphs (win9x.css). blob: — GLTFLoader
  // turns a .glb's embedded textures into object URLs; where it cannot use
  // createImageBitmap it loads them through an <img>.
  "img-src": ["'self'", "data:", "blob:"],
  "font-src": ["'self'"],
  // The movies (<video src>); music and effects are fetched and decoded.
  "media-src": ["'self'"],
  // 'self' — assets, /api/*, and the same-origin relay and lobby sockets.
  // blob: — GLTFLoader fetch()es the object URLs of a .glb's textures (the
  // smoke test fails without it).
  // ws: wss: — `?relay=<wsBase>` points the lockstep at another relay host
  // (README "Online 1v1"); browsers that do not match 'self' to wss: need the
  // scheme spelled out as well.
  // localhost — a local relay's HTTP API (`?relay=ws://localhost:8787`) and the
  // verification-pin server (`bun run pin:serve`).
  // WebRTC (the P2P path, TURN included) is not governed by connect-src.
  "connect-src": ["'self'", "blob:", "ws:", "wss:", "http://localhost:*", "http://127.0.0.1:*"],
  // The service worker (public/sw.js).
  "worker-src": ["'self'"],
  "manifest-src": ["'self'"],
  "object-src": ["'none'"],
  "base-uri": ["'none'"],
  "form-action": ["'none'"],
};

/** The policy as one header value. */
export function cspValue(): string {
  return Object.entries(CSP_DIRECTIVES)
    .map(([name, sources]) => `${name} ${sources.join(" ")}`)
    .join("; ");
}

/** The <meta> for the built index.html. */
export function cspMetaTag(): string {
  return `<meta http-equiv="Content-Security-Policy" content="${cspValue()}" />`;
}

/** Headers for every static response (Cloudflare `_headers`, rule `/*`). */
export const STATIC_HEADERS: Readonly<Record<string, string>> = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  // What the game never asks for. Gamepad and fullscreen are NOT listed: the
  // game uses both.
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  // No framing by other sites. frame-ancestors is ignored in a <meta> policy,
  // so it is a header of its own; X-Frame-Options says the same to old browsers.
  "X-Frame-Options": "DENY",
  "Content-Security-Policy": "frame-ancestors 'none'",
  // Cloudflare serves the Worker over HTTPS only. One year, this host only: no
  // includeSubDomains and no preload, which would bind a whole custom domain.
  "Strict-Transport-Security": "max-age=31536000",
};

/**
 * The `_headers` file for the dist root. Vite's own output under /assets/ is
 * content-hashed and may be cached for good; everything else (index.html,
 * sw.js, the models and audio under their plain names) keeps the default and
 * revalidates.
 */
export function headersFile(): string {
  const lines = ["/*"];
  for (const [name, value] of Object.entries(STATIC_HEADERS)) lines.push(`  ${name}: ${value}`);
  lines.push("/assets/*", "  Cache-Control: public, max-age=31536000, immutable");
  return `${lines.join("\n")}\n`;
}
