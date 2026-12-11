const assert = require("assert");
const http = require("http");
const app = require("../app");
const { fetchFullUnfilteredDataset } = require("../services/requestsService");

function request(port, method, path, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { hostname: "127.0.0.1", port, method, path, headers },
      res => {
        let raw = "";
        res.on("data", chunk => { raw += chunk; });
        res.on("end", () => {
          let json = null;
          try { json = JSON.parse(raw); } catch {}
          resolve({ status: res.statusCode, raw, json });
        });
      }
    );
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

async function run() {
  const server = await new Promise(resolve => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const port = server.address().port;

  try {
    console.log(`Running API integration verification on http://127.0.0.1:${port}`);

    // 1. Health & Supabase connectivity
    const health = await request(port, "GET", "/api/health");
    assert.strictEqual(health.status, 200, `Expected 200 on /api/health, got ${health.status}`);
    assert.strictEqual(health.json.ok, true);
    assert.strictEqual(health.json.database.connected, true);
    console.log("GET /api/health -> OK, totalRows:", health.json.database.totalRows);

    // 2. Dotfile & path traversal protection
    for (const dotPath of ["/.env", "/%2eenv", "/%2e%2e/.env", "/.gitignore"]) {
      const res = await request(port, "GET", dotPath);
      assert.strictEqual(res.status, 404, `Expected 404 on ${dotPath}, got ${res.status}`);
    }
    console.log("Dotfile & traversal protections -> 404 OK");

    // 3. CORS disallowed origin returns 403 (not 500)
    const corsFail = await request(port, "GET", "/api/health", null, { Origin: "https://evil.example" });
    assert.strictEqual(corsFail.status, 403, `Expected 403 on disallowed CORS origin, got ${corsFail.status}`);
    assert.strictEqual(corsFail.json.error.code, "CORS_FORBIDDEN");
    console.log("Disallowed CORS origin -> 403 CORS_FORBIDDEN OK");

    // 4. Requests pagination, out-of-range page, and ILIKE wildcard escaping
    const reqs = await request(port, "GET", "/api/requests?page=1&limit=10");
    assert.strictEqual(reqs.status, 200);
    assert.strictEqual(reqs.json.ok, true);
    assert(Array.isArray(reqs.json.items));

    const outOfRange = await request(port, "GET", "/api/requests?page=99999&limit=10");
    assert.strictEqual(outOfRange.status, 200, `Expected 200 on out-of-range page, got ${outOfRange.status}`);
    assert.deepStrictEqual(outOfRange.json.items, []);
    assert.strictEqual(outOfRange.json.pagination.total, reqs.json.pagination.total);
    console.log("Out-of-range pagination -> 200 empty items OK");

    const wildcardUnderscore = await request(port, "GET", "/api/requests?search=311_0");
    assert.strictEqual(wildcardUnderscore.status, 200);
    assert.strictEqual(wildcardUnderscore.json.pagination.total, 0, "Expected literal _ search to not act as SQL wildcard");

    const wildcardPercent = await request(port, "GET", "/api/requests?search=100%25");
    assert.strictEqual(wildcardPercent.status, 200);
    assert.strictEqual(wildcardPercent.json.pagination.total, 0, "Expected literal % search to not act as SQL wildcard");
    console.log("ILIKE wildcard escaping (% and _) -> OK");

    const sortElapsed = await request(port, "GET", "/api/requests?sort=elapsed&order=desc&limit=5");
    assert.strictEqual(sortElapsed.status, 200);
    assert(sortElapsed.json.items.length <= 5);
    console.log("GET /api/requests?sort=elapsed -> 200 OK");

    // 5. Analytics consistency
    const [overview, boroughs, trends, unresolved] = await Promise.all([
      request(port, "GET", "/api/analytics/overview"),
      request(port, "GET", "/api/analytics/boroughs"),
      request(port, "GET", "/api/analytics/trends"),
      request(port, "GET", "/api/analytics/unresolved"),
    ]);
    assert.strictEqual(overview.status, 200);
    assert.strictEqual(boroughs.status, 200);
    assert.strictEqual(trends.status, 200);
    assert.strictEqual(unresolved.status, 200);
    assert.strictEqual(overview.json.totalRequests, health.json.database.totalRows);
    assert.strictEqual(boroughs.json.totalRequests, overview.json.totalRequests);
    assert.strictEqual(trends.json.totalRequests, overview.json.totalRequests);
    console.log("Analytics endpoints consistent with DB count:", overview.json.totalRequests);

    // 6. Unresolved invalid sort validation
    const badUnresolvedSort = await request(port, "GET", "/api/analytics/unresolved?sort=invalid");
    assert.strictEqual(badUnresolvedSort.status, 400);
    assert.strictEqual(badUnresolvedSort.json.error.code, "INVALID_SORT_FIELD");
    console.log("Invalid unresolved sort -> 400 OK");

    // 7. CSV Upload validation (invalid headers & invalid dates rejected cleanly)
    const badHeaders = await request(
      port,
      "POST",
      "/api/uploads/csv",
      JSON.stringify({ fileName: "bad.csv", csvText: "foo,bar\n1,2" }),
      { "Content-Type": "application/json" }
    );
    assert.strictEqual(badHeaders.status, 400);

    const badCreatedDate = await request(
      port,
      "POST",
      "/api/uploads/csv?fileName=baddate.csv",
      "Unique Key,Created Date,Closed Date,Agency,Problem,Borough,Status\nBAD_1,31/08/2026 01:00:00 PM,,NYPD,Noise,BROOKLYN,Open",
      { "Content-Type": "text/csv" }
    );
    assert.strictEqual(badCreatedDate.status, 400);
    assert.strictEqual(badCreatedDate.json.error.code, "INVALID_CREATED_DATE");

    const badClosedDate = await request(
      port,
      "POST",
      "/api/uploads/csv?fileName=badclose.csv",
      "Unique Key,Created Date,Closed Date,Agency,Problem,Borough,Status\nBAD_2,08/04/2026 01:00:00 PM,not-a-date,NYPD,Noise,BROOKLYN,Closed",
      { "Content-Type": "text/csv" }
    );
    assert.strictEqual(badClosedDate.status, 400);
    assert.strictEqual(badClosedDate.json.error.code, "INVALID_CLOSED_DATE");
    console.log("CSV header & invalid date rejections -> 400 OK");

    // 8. Missing request ID -> 404
    const missing = await request(port, "GET", "/api/requests/DOES_NOT_EXIST_99999999");
    assert.strictEqual(missing.status, 404);
    assert.strictEqual(missing.json.ok, false);
    console.log("GET /api/requests/DOES_NOT_EXIST_99999999 -> 404 OK");

    // 9. Verify zero duplicate unique_key values in database before migration
    const dataset = await fetchFullUnfilteredDataset();
    const seen = new Set();
    let dupCount = 0;
    for (const row of dataset) {
      if (seen.has(row.unique_key)) dupCount++;
      seen.add(row.unique_key);
    }
    assert.strictEqual(dupCount, 0, `Found ${dupCount} duplicate unique_key values in DB`);
    console.log("Zero duplicate unique_keys verified across", dataset.length, "rows.");

    console.log("ALL INTEGRATION VERIFICATION CHECKS PASSED.");
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

run().catch(err => {
  console.error("Verification failed:", err);
  process.exit(1);
});
