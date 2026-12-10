// Renders the app icon (assets/brand/icon.svg) to the PNGs the client ships:
// the PWA manifest's 192 and 512, the apple-touch-icon and the favicon.
//
// Authoring time only, like the other generators: the PNGs under
// packages/client/public/icons/ are the committed output and are not edited by
// hand. Needs a Chromium (CHROMIUM_PATH, else the one `bun run browsers`
// installs); the icon's lettering is the client's own Saira face.
//
// Usage: bun run gen:icons

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CLIENT_DIR, launchBrowser, ROOT } from "../determinism/src/browserLaunch";

const SIZES = [512, 192, 180, 32] as const;
const svg = readFileSync(join(ROOT, "assets", "brand", "icon.svg"), "utf8");
const font = readFileSync(
  join(CLIENT_DIR, "public", "fonts", "saira-semicondensed-800.woff2"),
).toString("base64");

const html = `<!doctype html><style>
@font-face { font-family: "Saira SemiCondensed"; font-weight: 800;
  src: url(data:font/woff2;base64,${font}) format("woff2"); }
html, body { margin: 0; background: transparent; }
svg { display: block; width: 100vw; height: 100vh; }
</style>${svg}`;

const browser = await launchBrowser();
try {
  for (const size of SIZES) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(html);
    await page.evaluate("document.fonts.load('800 16px \"Saira SemiCondensed\"')");
    await page.evaluate("document.fonts.ready");
    const png = await page.screenshot({ type: "png" });
    writeFileSync(join(CLIENT_DIR, "public", "icons", `icon-${size}.png`), png);
    console.log(`wrote icons/icon-${size}.png`);
    await page.close();
  }
} finally {
  await browser.close();
}
