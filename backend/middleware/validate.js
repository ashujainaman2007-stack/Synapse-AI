const AppError = require("../utils/appError");

const ALLOWED_SORTS = new Set([
  "createdStamp",
  "created_date",
  "closedStamp",
  "closed_date",
  "status",
  "elapsed",
  "borough",
  "agency",
  "problem",
  "id",
  "unique_key",
]);

function parsePositiveInt(value, defaultValue, maxValue, fieldName) {
  if (value === undefined || value === "") return defaultValue;
  const parsed = Number.parseInt(String(value), 10);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new AppError(400, `${fieldName} must be a positive integer.`, "INVALID_QUERY_PARAM");
  }
  return Math.min(parsed, maxValue);
}

function parseSharedFilters(query = {}) {
  return {
    borough: typeof query.borough === "string" ? query.borough.trim() : "",
    problem: typeof query.problem === "string" ? query.problem.trim() : "",
    agency: typeof query.agency === "string" ? query.agency.trim() : "",
    status: typeof query.status === "string" ? query.status.trim() : "",
    search: typeof query.search === "string" ? query.search.trim().slice(0, 120) : "",
  };
}

function parseRequestsQuery(query = {}) {
  const filters = parseSharedFilters(query);
  const page = parsePositiveInt(query.page, 1, 100000, "page");
  const limit = parsePositiveInt(query.limit, 10, 100, "limit");

  const sort = typeof query.sort === "string" && query.sort.trim() ? query.sort.trim() : "createdStamp";
  if (!ALLOWED_SORTS.has(sort)) {
    throw new AppError(400, `Unsupported sort field "${sort}".`, "INVALID_SORT_FIELD");
  }

  const order = typeof query.order === "string" && query.order.trim() ? query.order.trim().toLowerCase() : "desc";
  if (order !== "asc" && order !== "desc") {
    throw new AppError(400, 'order must be either "asc" or "desc".', "INVALID_SORT_ORDER");
  }

  return {
    ...filters,
    page,
    limit,
    sort,
    order,
  };
}

function parseUnresolvedQuery(query = {}) {
  const filters = parseSharedFilters(query);
  const page = parsePositiveInt(query.page, 1, 100000, "page");
  const limit = parsePositiveInt(query.limit, 10, 100, "limit");
  const rawSort = typeof query.sort === "string" ? query.sort.trim() : "";
  if (rawSort && rawSort !== "oldest" && rawSort !== "newest") {
    throw new AppError(400, `Unsupported unresolved sort "${rawSort}". Use "oldest" or "newest".`, "INVALID_SORT_FIELD");
  }
  const sort = rawSort || "oldest";

  return {
    ...filters,
    page,
    limit,
    sort,
  };
}

function extractCsvUploadPayload(req) {
  let csvText = "";
  let fileName = "upload.csv";
  let mode = "skip";

  if (typeof req.body === "string") {
    csvText = req.body;
    if (typeof req.query.fileName === "string" && req.query.fileName.trim()) {
      fileName = req.query.fileName.trim();
    }
    if (req.query.mode === "upsert") mode = "upsert";
  } else if (req.body && typeof req.body === "object") {
    csvText = typeof req.body.csvText === "string" ? req.body.csvText : (typeof req.body.csv === "string" ? req.body.csv : "");
    if (typeof req.body.fileName === "string" && req.body.fileName.trim()) {
      fileName = req.body.fileName.trim();
    }
    if (req.body.mode === "upsert" || req.query.mode === "upsert") mode = "upsert";
  }

  if (!csvText || !csvText.trim()) {
    throw new AppError(
      400,
      'Provide CSV text either as raw "text/csv" body or JSON { "fileName": "...", "csvText": "..." }.',
      "MISSING_CSV_BODY"
    );
  }

  const maxBytes = 50 * 1024 * 1024;
  if (Buffer.byteLength(csvText, "utf8") > maxBytes) {
    throw new AppError(413, "CSV payload exceeds the 50 MB limit.", "PAYLOAD_TOO_LARGE");
  }

  return { csvText, fileName, mode };
}

module.exports = {
  parseSharedFilters,
  parseRequestsQuery,
  parseUnresolvedQuery,
  extractCsvUploadPayload,
};
