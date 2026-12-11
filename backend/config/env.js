const fs = require("fs");
const path = require("path");
const dotenv = require("dotenv");

const ROOT_DIR = path.resolve(__dirname, "../..");
const FRONTEND_DIR = path.join(ROOT_DIR, "Synapse_6-main");
const ROOT_ENV_PATH = path.join(ROOT_DIR, ".env");
const UNSAFE_FRONTEND_ENV_PATH = path.join(FRONTEND_DIR, ".env");

if (fs.existsSync(UNSAFE_FRONTEND_ENV_PATH)) {
  console.warn(
    "[Security Warning] Found .env inside static frontend directory (Synapse_6-main/.env). Move it to the repository root (.env)."
  );
}

if (fs.existsSync(ROOT_ENV_PATH)) {
  dotenv.config({ path: ROOT_ENV_PATH, quiet: true });
} else if (fs.existsSync(UNSAFE_FRONTEND_ENV_PATH)) {
  dotenv.config({ path: UNSAFE_FRONTEND_ENV_PATH, quiet: true });
}

function isPlaceholder(value) {
  return !value || /^(your-|YOUR_)/i.test(value.trim());
}

const supabaseUrl = (process.env.SUPABASE_URL || "").trim();
const supabaseKey = (
  process.env.SUPABASE_SECRET_KEY ||
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  ""
).trim();

const missing = [];
if (isPlaceholder(supabaseUrl)) missing.push("SUPABASE_URL");
if (isPlaceholder(supabaseKey)) missing.push("SUPABASE_SECRET_KEY");

if (missing.length > 0) {
  throw new Error(
    `Missing required environment variable(s): ${missing.join(", ")}. Configure them in root .env before starting the server.`
  );
}

if (/^sb_publishable_/i.test(supabaseKey)) {
  throw new Error(
    "SUPABASE_SECRET_KEY must be a server secret or service_role key, not a publishable key."
  );
}

try {
  const parsed = new URL(supabaseUrl);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Invalid protocol");
  }
} catch {
  throw new Error("SUPABASE_URL must be a valid http/https URL.");
}

const parsedPort = Number.parseInt(process.env.PORT || "3000", 10);
if (!Number.isInteger(parsedPort) || parsedPort <= 0 || parsedPort > 65535) {
  throw new Error("PORT must be a valid TCP port number between 1 and 65535.");
}

const corsOrigins = (
  process.env.CORS_ORIGIN ||
  `http://127.0.0.1:${parsedPort},http://localhost:${parsedPort},http://127.0.0.1:8000,http://localhost:8000`
)
  .split(",")
  .map(origin => origin.trim())
  .filter(Boolean);

module.exports = {
  port: parsedPort,
  nodeEnv: process.env.NODE_ENV || "development",
  supabaseUrl,
  supabaseKey,
  corsOrigins,
  rootDir: ROOT_DIR,
  frontendDir: FRONTEND_DIR,
};
