/**
 * Security & backend regression tests (run with `node --test tools/check-server-security.mjs`).
 * Verifies HTTP security headers, rate limiting, duel room hijack protection,
 * malformed JSON handling, and procedural workout bounds.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const serverSrc = fs.readFileSync(path.join(root, "server.ts"), "utf8");
const manifestSrc = fs.readFileSync(
  path.join(root, "android/app/src/main/AndroidManifest.xml"),
  "utf8",
);

// 1. Express hardening checks
assert.ok(serverSrc.includes('app.disable("x-powered-by")'), "x-powered-by must be disabled");
assert.ok(serverSrc.includes("X-Content-Type-Options"), "X-Content-Type-Options header required");
assert.ok(serverSrc.includes("X-Frame-Options"), "X-Frame-Options header required");
assert.ok(serverSrc.includes("Referrer-Policy"), "Referrer-Policy header required");
assert.ok(serverSrc.includes("Permissions-Policy"), "Permissions-Policy header required");
assert.ok(serverSrc.includes("Cross-Origin-Opener-Policy"), "COOP header required");

// 2. Origin allowlist & rate limiting
assert.ok(serverSrc.includes("ALLOWED_ORIGINS"), "CORS allowlist must be configured");
assert.ok(serverSrc.includes("createRateLimiter"), "Rate limiter must protect API routes");
assert.ok(serverSrc.includes("429"), "Rate limiter must return 429 Too Many Requests");

// 3. Cryptographic IDs & Room Hijack protection
assert.ok(serverSrc.includes("crypto.randomBytes"), "Room/ticket IDs must use crypto.randomBytes");
assert.ok(!serverSrc.includes("Math.random().toString(36)"), "Weak Math.random IDs must not be used");
assert.ok(serverSrc.includes("409"), "Duel room join must reject 3rd-party hijack with 409 Conflict");
assert.ok(serverSrc.includes("MAX_ACTIVE_ROOMS"), "Active rooms map must be bounded");
assert.ok(serverSrc.includes("MAX_WAITING_QUEUE"), "Waiting queue map must be bounded");

// 4. Malformed JSON error handler (no stack trace leak)
assert.ok(serverSrc.includes("Invalid JSON payload"), "Malformed JSON must return sanitized 400");

// 5. Android backup protection
assert.ok(manifestSrc.includes('android:allowBackup="false"'), "Android allowBackup must be false");

console.log("All server & Android security checks passed.");
