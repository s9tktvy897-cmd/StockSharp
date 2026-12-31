import { randomBytes, scryptSync } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";

/** A fixed password for the local test server only; the store is a new, empty folder for every run. */
const salt = randomBytes(16);
const hash = scryptSync("alleen-voor-de-test", salt, 32, { N: 16384 });
const PORT = 8899;

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 30_000,
  workers: 4,
  fullyParallel: true,
  use: { baseURL: `http://localhost:${PORT}`, locale: "nl-NL", serviceWorkers: "block" },
  webServer: {
    command: "node scripts/serve.mts",
    port: PORT,
    env: {
      PORT: String(PORT),
      ORBIT_BLOBS_DIR: mkdtempSync(join(tmpdir(), "orbit-e2e-")),
      ORBIT_PASSWORD_HASH: `scrypt:16384:8:1:${salt.toString("base64url")}:${hash.toString("base64url")}`,
      // Never a real source in a test, also when there is an .env file.
      FINNHUB_API_KEY: "", ALPACA_API_KEY_ID: "", ALPACA_API_SECRET_KEY: "", SEC_CONTACT: "",
      ORBIT_SESSION_SECRET: randomBytes(32).toString("base64url"),
    },
  },
});
