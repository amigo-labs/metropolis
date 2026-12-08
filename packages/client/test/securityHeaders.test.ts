import { describe, expect, test } from "bun:test";
import {
  CSP_DIRECTIVES,
  cspMetaTag,
  cspValue,
  headersFile,
  STATIC_HEADERS,
} from "../src/build/securityHeaders";

describe("content security policy", () => {
  test("scripts come from the bundle only", () => {
    expect(CSP_DIRECTIVES["script-src"]).toEqual(["'self'"]);
    expect(cspValue()).not.toContain("unsafe-eval");
    expect(cspValue()).not.toContain("https:");
    expect(cspValue()).not.toContain(" *");
  });

  test("the fallback, plugins, <base> and forms are locked down", () => {
    expect(CSP_DIRECTIVES["default-src"]).toEqual(["'self'"]);
    expect(CSP_DIRECTIVES["object-src"]).toEqual(["'none'"]);
    expect(CSP_DIRECTIVES["base-uri"]).toEqual(["'none'"]);
    expect(CSP_DIRECTIVES["form-action"]).toEqual(["'none'"]);
  });

  test("what the client needs stays allowed", () => {
    // GLTFLoader's object URLs, the relay override, the service worker.
    expect(CSP_DIRECTIVES["img-src"]).toContain("blob:");
    expect(CSP_DIRECTIVES["connect-src"]).toContain("blob:");
    expect(CSP_DIRECTIVES["connect-src"]).toContain("wss:");
    expect(CSP_DIRECTIVES["worker-src"]).toEqual(["'self'"]);
  });

  test("the meta tag carries the whole policy and no directive a meta ignores", () => {
    expect(cspMetaTag()).toContain(`content="${cspValue()}"`);
    expect(cspValue()).not.toContain('"');
    expect(cspValue()).not.toContain("frame-ancestors");
    expect(cspValue()).not.toContain("report-uri");
    expect(cspValue()).not.toContain("sandbox");
  });
});

describe("_headers", () => {
  test("every static header is under the catch-all rule", () => {
    const file = headersFile();
    expect(file.startsWith("/*\n")).toBe(true);
    for (const [name, value] of Object.entries(STATIC_HEADERS)) {
      expect(file).toContain(`  ${name}: ${value}\n`);
    }
  });

  test("framing is refused both ways and gamepad stays usable", () => {
    expect(STATIC_HEADERS["X-Frame-Options"]).toBe("DENY");
    expect(STATIC_HEADERS["Content-Security-Policy"]).toBe("frame-ancestors 'none'");
    expect(STATIC_HEADERS["Permissions-Policy"]).not.toContain("gamepad");
    expect(STATIC_HEADERS["Permissions-Policy"]).not.toContain("fullscreen");
  });

  test("only the content-hashed bundle is cached for good", () => {
    const file = headersFile();
    expect(file).toContain("/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n");
    expect(file.match(/Cache-Control/g)).toHaveLength(1);
  });
});
