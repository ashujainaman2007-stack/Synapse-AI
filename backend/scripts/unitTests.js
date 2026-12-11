const assert = require("assert");
const { parseCsvRequests } = require("../utils/csvParser");
const { parseTimestampMs, normalizeDbRow, unresolvedReview, dateIssues } = require("../utils/dateMetrics");
const { parseRequestsQuery, parseUnresolvedQuery, extractCsvUploadPayload } = require("../middleware/validate");
const { escapeIlikePattern, sanitizeSearchTerm } = require("../services/requestsService");

function run() {
  // 1. csvParser tests
  const bomCsv = "\uFEFFunique_key,created_date,closed_date,agency,complaint_type,borough,status\r\n" +
    '1001,08/04/2026 12:00:00 AM,08/04/2026 02:30:00 AM,NYPD,"Noise, ""Street""",brooklyn,Closed\r\n' +
    "1001,08/04/2026 12:00:00 AM,,NYPD,Noise,brooklyn,Open\r\n";

  const parsed = parseCsvRequests(bomCsv);
  assert.strictEqual(parsed.totalRows, 2);
  assert.strictEqual(parsed.inFileDuplicates, 1);
  assert.strictEqual(parsed.rows.length, 1);
  assert.strictEqual(parsed.rows[0].id, "1001");
  assert.strictEqual(parsed.rows[0].status, "Open");

  assert.throws(() => parseCsvRequests(""), /empty/i);
  assert.throws(() => parseCsvRequests("Unique Key,Agency\n1,NYPD"), /Missing required CSV column/i);
  assert.throws(
    () => parseCsvRequests("Unique Key,Created Date,Closed Date,Agency,Problem,Borough,Status\n1,, ,NYPD,Noise,BRONX,Open"),
    /missing a value/i
  );

  // 2. dateMetrics tests
  assert.strictEqual(parseTimestampMs("08/04/2026 12:00:00 AM"), Date.UTC(2026, 7, 4, 0, 0, 0));
  assert.strictEqual(parseTimestampMs("08/04/2026 12:00:00 PM"), Date.UTC(2026, 7, 4, 12, 0, 0));
  assert.strictEqual(parseTimestampMs("2026-02-29"), null); // 2026 not a leap year
  assert.strictEqual(parseTimestampMs("2024-02-29"), Date.UTC(2024, 1, 29, 0, 0, 0));
  assert.strictEqual(parseTimestampMs("31/08/2026 01:00:00 PM"), null); // Invalid month 31
  assert.strictEqual(parseTimestampMs("not-a-date"), null);

  const now = Date.UTC(2026, 7, 5, 0, 0, 0);
  const closedRow = normalizeDbRow({
    id: 1,
    unique_key: "A1",
    created_date: "2026-08-04T00:00:00.000Z",
    closed_date: "2026-08-04T06:00:00.000Z",
    agency: "DOT",
    problem: "Pothole",
    borough: "queens",
    status: "Closed",
  }, now);
  assert.strictEqual(closedRow.elapsed, 6);
  assert.strictEqual(closedRow.ageHours, null);
  assert.strictEqual(closedRow.borough, "QUEENS");

  const openRow = normalizeDbRow({
    id: 2,
    unique_key: "A2",
    created_date: "2026-08-04T00:00:00.000Z",
    closed_date: null,
    agency: "DHS",
    problem: "Encampment",
    borough: "manhattan",
    status: "In Progress",
  }, now);
  assert.strictEqual(openRow.elapsed, null);
  assert.strictEqual(openRow.ageHours, 24);

  const ambiguousRow = normalizeDbRow({
    id: 3,
    unique_key: "A3",
    created_date: "2026-08-04T00:00:00.000Z",
    closed_date: "2026-08-04T01:00:00.000Z",
    agency: "NYPD",
    problem: "Noise",
    borough: "bronx",
    status: "Open",
  }, now);

  const negRow = normalizeDbRow({
    id: 4,
    unique_key: "A4",
    created_date: "2026-08-04T10:00:00.000Z",
    closed_date: "2026-08-04T05:00:00.000Z",
    agency: "NYPD",
    problem: "Noise",
    borough: "bronx",
    status: "Closed",
  }, now);
  assert.strictEqual(negRow.elapsed, null);

  const issues = dateIssues([closedRow, openRow, ambiguousRow, negRow]);
  assert.strictEqual(issues.negativeDuration, 1);

  const review = unresolvedReview([closedRow, openRow, ambiguousRow, negRow]);
  assert.strictEqual(review.requests.length, 1);
  assert.strictEqual(review.requests[0].id, "A2");
  assert.strictEqual(review.ambiguous, 1); // ambiguousRow (Open + closed_date)

  // 3. ILIKE & query validation tests
  assert.strictEqual(escapeIlikePattern("100%_test\\x"), "100\\%\\_test\\\\x");
  assert.strictEqual(sanitizeSearchTerm("a(b),c*d"), "a b  c d");

  assert.throws(() => parseRequestsQuery({ page: "0" }), /positive integer/i);
  assert.throws(() => parseRequestsQuery({ sort: "bad_col" }), /Unsupported sort/i);
  assert.throws(() => parseUnresolvedQuery({ sort: "invalid" }), /Unsupported unresolved sort/i);
  assert.strictEqual(parseUnresolvedQuery({ sort: "newest" }).sort, "newest");

  const payload = extractCsvUploadPayload({ body: "a,b\n1,2", query: { fileName: "demo.csv" } });
  assert.strictEqual(payload.fileName, "demo.csv");
  assert.throws(() => extractCsvUploadPayload({ body: {}, query: {} }), /Provide CSV text/i);

  console.log("ALL UNIT TESTS PASSED.");
}

run();
