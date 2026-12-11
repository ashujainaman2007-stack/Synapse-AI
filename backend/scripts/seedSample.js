const fs = require("fs");
const path = require("path");
const env = require("../config/env");
const { ingestCsv } = require("../services/requestsService");

async function main() {
  const samplePath = path.join(env.frontendDir, "data", "requests.csv");
  if (!fs.existsSync(samplePath)) {
    throw new Error(`Sample CSV not found at ${samplePath}`);
  }

  console.log("Reading sample CSV:", samplePath);
  const csvText = fs.readFileSync(samplePath, "utf8");
  const mode = process.argv.includes("--upsert") ? "upsert" : "skip";

  console.log(`Uploading rows into public.service_requests (duplicate mode: ${mode})...`);
  const summary = await ingestCsv(csvText, "requests.csv", mode);

  console.log("Seed completed:", JSON.stringify(summary, null, 2));
}

main().catch(err => {
  console.error("Seed failed:", err.message || err);
  process.exit(1);
});
