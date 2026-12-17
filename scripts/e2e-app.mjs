// Starts the built app for Playwright with a fresh copy of tests/e2e/config and an empty data dir,
// so editor tests can write freely. Requires `npm run build` first: it never builds on its own.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const configDir = path.join(root, "tests", "e2e", ".config");
const dataDir = path.join(root, "tests", "e2e", ".data");
const standalone = path.join(root, ".next", "standalone");

/** What the build is made from: a change to any of these means the build is out of date. */
const SOURCES = ["src", "package.json", "next.config.ts", "tsconfig.json"];

/** The newest modification time of a file, or of any file under a folder. */
function newest(p) {
  if (!fs.existsSync(p)) return { time: 0 };
  const stat = fs.statSync(p);
  if (!stat.isDirectory()) return { time: stat.mtimeMs, file: p };
  let found = { time: 0 };
  for (const entry of fs.readdirSync(p, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = path.join(entry.parentPath, entry.name);
    const time = fs.statSync(file).mtimeMs;
    if (time > found.time) found = { time, file };
  }
  return found;
}

/** Stops with a clear message when there is no build, or when the sources changed after it. */
function checkBuild() {
  const buildId = path.join(root, ".next", "BUILD_ID");
  const server = path.join(standalone, "server.js");
  if (!fs.existsSync(buildId) || !fs.existsSync(server)) {
    console.error("\n[e2e] No build found. Run `npm run build` first, then run the tests again.\n");
    process.exit(1);
  }
  const built = fs.statSync(buildId).mtimeMs;
  const changed = SOURCES.map((s) => newest(path.join(root, s))).reduce((a, b) => (b.time > a.time ? b : a));
  if (changed.time > built) {
    console.error(
      `\n[e2e] The build is older than the sources (${path.relative(root, changed.file)} changed after it).\n` +
        "[e2e] Run `npm run build` first, then run the tests again.\n",
    );
    process.exit(1);
  }
}

/** The standalone server needs the static files and public/ next to it, as the Dockerfile places them. */
function placeAssets() {
  for (const [from, to] of [
    [path.join(root, ".next", "static"), path.join(standalone, ".next", "static")],
    [path.join(root, "public"), path.join(standalone, "public")],
  ]) {
    fs.rmSync(to, { recursive: true, force: true });
    if (fs.existsSync(from)) fs.cpSync(from, to, { recursive: true });
  }
}

checkBuild();
placeAssets();

fs.rmSync(configDir, { recursive: true, force: true });
fs.rmSync(dataDir, { recursive: true, force: true });
fs.cpSync(path.join(root, "tests", "e2e", "config"), configDir, { recursive: true });

const port = process.env.E2E_PORT ?? "3300";
// The standalone server, as the Docker image runs it (`next start` doesn't support standalone output).
const child = spawn(process.execPath, [path.join(standalone, "server.js")], {
  cwd: standalone,
  stdio: "inherit",
  env: {
    ...process.env,
    NODE_ENV: "production",
    PORT: port,
    // Every interface, IPv4 and IPv6, like `next start`: "localhost" may resolve to either.
    HOSTNAME: "::",
    HOMEPAGE_CONFIG_DIR: configDir,
    HOMEPAGE_DATA_DIR: dataDir,
    HOMEPAGE_SECRET: "e2e-secret-e2e-secret-e2e-secret",
    // Creates the "admin" account on first start (see bootstrap in src/lib/auth).
    HOMEPAGE_ADMIN_PASSWORD: "e2e-admin-pw",
    // Update checks go to the mock GitHub API.
    DASHBOARD_UPDATE_FEED: "http://localhost:4010/gh",
    DASHBOARD_REPO: "test/page",
    // City search for the travel log.
    DASHBOARD_GEOCODER_URL: "http://localhost:4010/geo",
    // Book search for the watchlist.
    DASHBOARD_OPENLIBRARY_URL: "http://localhost:4010/ol",
    DASHBOARD_OPENLIBRARY_COVERS_URL: "http://localhost:4010/ol-covers",
    // Prices and company figures for the Stocks app.
    DASHBOARD_YAHOO_URL: "http://localhost:4010/yahoo",
    // Investors' 13F reports, and the contact e-mail the SEC asks for.
    DASHBOARD_SEC_URL: "http://localhost:4010/sec",
    DASHBOARD_SEC_DATA_URL: "http://localhost:4010/sec-data",
    DASHBOARD_SEC_CONTACT: "e2e@example.com",
  },
});
const stop = () => child.kill();
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
child.on("exit", (code) => process.exit(code ?? 0));
