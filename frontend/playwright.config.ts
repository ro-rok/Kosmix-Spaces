/**
 * Browser tests against the real backend on a disposable database (e2e/stack.py).
 * Headless, one browser at a time. See docs/wp02/WP02_TEST_RESULTS.md.
 *
 * E2E_PYTHON    Python that has the backend's requirements (default: python3)
 * E2E_SERVER    "preview" serves the production build; the default is the dev server
 */
import { randomBytes } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";

const API_PORT = process.env.E2E_API_PORT ?? "8765";
const WEB_PORT = process.env.E2E_WEB_PORT ?? "4765";
const API = `http://127.0.0.1:${API_PORT}`;
const WEB = `http://127.0.0.1:${WEB_PORT}`;
// Made up for each run and shared with the test workers through the environment.
process.env.E2E_ADMIN_PASSWORD ??= randomBytes(18).toString("base64url");
process.env.E2E_API = API;

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  workers: 1,
  fullyParallel: false,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  outputDir: "test-results",
  use: { baseURL: WEB, headless: true, trace: "retain-on-failure" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
  webServer: [
    {
      command: `${process.env.E2E_PYTHON ?? "python3"} e2e/stack.py`,
      url: `${API}/api/health`,
      env: { ...process.env, E2E_API_PORT: API_PORT, E2E_WEB_ORIGIN: WEB } as Record<string, string>,
      reuseExistingServer: false,
      timeout: 90_000,
      gracefulShutdown: { signal: "SIGTERM", timeout: 20_000 },
    },
    {
      command: process.env.E2E_SERVER === "preview"
        ? `npx vite preview --host 127.0.0.1 --port ${WEB_PORT} --strictPort`
        : `npx vite --host 127.0.0.1 --port ${WEB_PORT} --strictPort`,
      url: WEB,
      env: { ...process.env, VITE_API_BASE_URL: API } as Record<string, string>,
      reuseExistingServer: false,
      timeout: 120_000,
      gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 },
    },
  ],
});
