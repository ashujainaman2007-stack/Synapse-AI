const { supabase } = require("../config/supabase");
const AppError = require("../utils/appError");
const { parseCsvRequests } = require("../utils/csvParser");
const { normalizeDbRow, parseTimestampMs, toIsoOrNull } = require("../utils/dateMetrics");

const SELECT_COLUMNS = "id, unique_key, created_date, closed_date, agency, problem, borough, status, imported_at";
const PAGE_FETCH_SIZE = 1000;
const KEY_LOOKUP_BATCH = 200;
const INSERT_BATCH = 500;
const CACHE_TTL_MS = 30000;

const SORT_COLUMN_MAP = {
  createdStamp: "created_date",
  created_date: "created_date",
  closedStamp: "closed_date",
  closed_date: "closed_date",
  status: "status",
  borough: "borough",
  agency: "agency",
  problem: "problem",
  id: "unique_key",
  unique_key: "unique_key",
};

let datasetCache = {
  rows: null,
  expiresAt: 0,
  inFlight: null,
};

function invalidateDatasetCache() {
  datasetCache.rows = null;
  datasetCache.expiresAt = 0;
  datasetCache.inFlight = null;
}

function escapeIlikePattern(value) {
  return String(value || "").replace(/[\\%_]/g, ch => "\\" + ch);
}

function sanitizeSearchTerm(value) {
  return String(value || "").replace(/[(),\\"*]/g, " ").trim();
}

function applyDbFilters(query, filters = {}) {
  let q = query;
  if (filters.borough) {
    q = q.ilike("borough", escapeIlikePattern(filters.borough.trim()));
  }
  if (filters.problem) {
    q = q.eq("problem", filters.problem.trim());
  }
  if (filters.agency) {
    q = q.eq("agency", filters.agency.trim());
  }
  if (filters.status) {
    q = q.ilike("status", escapeIlikePattern(filters.status.trim()));
  }
  const search = sanitizeSearchTerm(filters.search);
  if (search) {
    const escaped = escapeIlikePattern(search);
    q = q.or(
      `unique_key.ilike.%${escaped}%,problem.ilike.%${escaped}%,agency.ilike.%${escaped}%,borough.ilike.%${escaped}%`
    );
  }
  return q;
}

function applyInMemoryFilters(rows, filters = {}) {
  const borough = (filters.borough || "").trim().toUpperCase();
  const problem = (filters.problem || "").trim();
  const agency = (filters.agency || "").trim();
  const status = (filters.status || "").trim().toLowerCase();
  const search = sanitizeSearchTerm(filters.search).toLowerCase();

  if (!borough && !problem && !agency && !status && !search) {
    return rows;
  }

  return rows.filter(row => {
    if (borough && row.borough.toUpperCase() !== borough) return false;
    if (problem && row.problem !== problem) return false;
    if (agency && row.agency !== agency) return false;
    if (status && row.status.toLowerCase() !== status) return false;
    if (search) {
      const haystacks = [row.unique_key, row.problem, row.agency, row.borough];
      if (!haystacks.some(v => v.toLowerCase().includes(search))) return false;
    }
    return true;
  });
}

function handleSupabaseError(error, fallbackMessage) {
  if (error instanceof AppError) throw error;
  console.error("[Supabase Error]", error?.code || "UNKNOWN", error?.message || fallbackMessage);
  throw new AppError(502, fallbackMessage, "DATABASE_ERROR");
}

async function fetchFullUnfilteredDataset() {
  const now = Date.now();
  if (datasetCache.rows && now < datasetCache.expiresAt) {
    return datasetCache.rows;
  }

  if (datasetCache.inFlight) {
    return datasetCache.inFlight;
  }

  datasetCache.inFlight = (async () => {
    try {
      const rawRows = [];
      let offset = 0;

      while (true) {
        const { data, error } = await supabase
          .from("service_requests")
          .select(SELECT_COLUMNS)
          .order("id", { ascending: true })
          .range(offset, offset + PAGE_FETCH_SIZE - 1);

        if (error) handleSupabaseError(error, "Unable to query service requests from the database.");
        if (!data || !data.length) break;

        rawRows.push(...data);
        if (data.length < PAGE_FETCH_SIZE) break;
        offset += PAGE_FETCH_SIZE;
      }

      const normNow = Date.now();
      const normalized = rawRows.map(row => normalizeDbRow(row, normNow));
      datasetCache.rows = normalized;
      datasetCache.expiresAt = Date.now() + CACHE_TTL_MS;
      return normalized;
    } finally {
      datasetCache.inFlight = null;
    }
  })();

  return datasetCache.inFlight;
}

async function fetchAllFilteredRows(filters = {}) {
  const allRows = await fetchFullUnfilteredDataset();
  return applyInMemoryFilters(allRows, filters);
}

async function listRequests(params) {
  const {
    borough = "",
    problem = "",
    agency = "",
    status = "",
    search = "",
    sort = "created_date",
    order = "desc",
    page = 1,
    limit = 10,
  } = params;

  const filters = { borough, problem, agency, status, search };
  const ascending = String(order).toLowerCase() === "asc";

  // Resolution time (`elapsed`) is computed from closed_date - created_date for valid Closed rows
  if (sort === "elapsed") {
    const allNormalized = [...(await fetchAllFilteredRows(filters))];
    const dir = ascending ? 1 : -1;
    allNormalized.sort((left, right) => {
      const a = left.elapsed;
      const b = right.elapsed;
      if (a === b) return left.id.localeCompare(right.id);
      if (a === null) return 1;
      if (b === null) return -1;
      return (a - b) * dir;
    });

    const total = allNormalized.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const start = (page - 1) * limit;
    const items = start < total ? allNormalized.slice(start, start + limit) : [];

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    };
  }

  const dbSortCol = SORT_COLUMN_MAP[sort] || "created_date";
  const start = (page - 1) * limit;
  const end = start + limit - 1;

  let query = supabase
    .from("service_requests")
    .select(SELECT_COLUMNS, { count: "exact" })
    .order(dbSortCol, { ascending, nullsFirst: false })
    .order("unique_key", { ascending: true })
    .range(start, end);

  query = applyDbFilters(query, filters);

  const { data, count, error } = await query;

  // PostgREST returns PGRST103 ("Requested range not satisfiable") when start >= total rows
  if (error && error.code === "PGRST103") {
    let countQuery = supabase
      .from("service_requests")
      .select("id", { count: "exact", head: true });
    countQuery = applyDbFilters(countQuery, filters);
    const { count: exactTotal, error: countError } = await countQuery;
    if (countError) handleSupabaseError(countError, "Unable to retrieve service requests from the database.");

    const total = typeof exactTotal === "number" ? exactTotal : 0;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    return {
      items: [],
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    };
  }

  if (error) handleSupabaseError(error, "Unable to retrieve service requests from the database.");

  const total = typeof count === "number" ? count : 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const nowMs = Date.now();

  return {
    items: (data || []).map(row => normalizeDbRow(row, nowMs)),
    pagination: {
      page,
      limit,
      total,
      totalPages,
    },
  };
}

async function getRequestById(idParam) {
  const key = String(idParam || "").trim();
  if (!key) {
    throw new AppError(400, "Request ID is required.", "INVALID_ID");
  }

  let { data, error } = await supabase
    .from("service_requests")
    .select(SELECT_COLUMNS)
    .eq("unique_key", key)
    .limit(1)
    .maybeSingle();

  if (error) handleSupabaseError(error, "Unable to fetch the requested service record.");

  if (!data && /^\d+$/.test(key)) {
    const numericId = Number(key);
    if (Number.isSafeInteger(numericId)) {
      const byPk = await supabase
        .from("service_requests")
        .select(SELECT_COLUMNS)
        .eq("id", numericId)
        .limit(1)
        .maybeSingle();
      if (byPk.error) handleSupabaseError(byPk.error, "Unable to fetch the requested service record.");
      data = byPk.data;
    }
  }

  if (!data) {
    throw new AppError(404, `Service request "${key}" was not found.`, "REQUEST_NOT_FOUND");
  }

  return normalizeDbRow(data, Date.now());
}

async function findExistingKeys(uniqueKeys) {
  const existingMap = new Map();
  for (let i = 0; i < uniqueKeys.length; i += KEY_LOOKUP_BATCH) {
    const chunk = uniqueKeys.slice(i, i + KEY_LOOKUP_BATCH);
    const { data, error } = await supabase
      .from("service_requests")
      .select("id, unique_key")
      .in("unique_key", chunk);

    if (error) handleSupabaseError(error, "Unable to check existing request keys in Supabase.");
    for (const row of data || []) {
      existingMap.set(String(row.unique_key), row.id);
    }
  }
  return existingMap;
}

async function tryAtomicUpsert(prepared, duplicateMode) {
  const isUpsert = duplicateMode === "upsert";
  let affectedCount = 0;

  for (let i = 0; i < prepared.length; i += INSERT_BATCH) {
    const chunk = prepared.slice(i, i + INSERT_BATCH);
    const { data, error } = await supabase
      .from("service_requests")
      .upsert(chunk, {
        onConflict: "unique_key",
        ignoreDuplicates: !isUpsert,
      })
      .select("id");

    if (error) {
      if (error.code === "42P10") {
        return null; // Table does not yet have UNIQUE (unique_key) constraint
      }
      handleSupabaseError(error, "Failed while writing CSV records into Supabase.");
    }
    affectedCount += (data || []).length;
  }

  return {
    atomic: true,
    insertedCount: isUpsert ? null : affectedCount,
    updatedCount: isUpsert ? affectedCount : 0,
    skippedDuplicates: isUpsert ? 0 : Math.max(0, prepared.length - affectedCount),
  };
}

async function ingestCsv(csvText, fileName = "upload.csv", duplicateMode = "skip") {
  const { totalRows, inFileDuplicates, rows } = parseCsvRequests(csvText);

  let negativeDuration = 0;
  let closedWithoutDate = 0;

  const prepared = rows.map(row => {
    const createdMs = parseTimestampMs(row.created);
    if (createdMs === null) {
      throw new AppError(
        400,
        `Invalid Created Date "${row.created}" for Unique Key "${row.id}". Use US MM/DD/YYYY or ISO format.`,
        "INVALID_CREATED_DATE"
      );
    }

    let closedIso = null;
    if (row.closed) {
      const closedMs = parseTimestampMs(row.closed);
      if (closedMs === null) {
        throw new AppError(
          400,
          `Invalid Closed Date "${row.closed}" for Unique Key "${row.id}". Use US MM/DD/YYYY or ISO format.`,
          "INVALID_CLOSED_DATE"
        );
      }
      closedIso = new Date(closedMs).toISOString();
      if (row.status.trim().toLowerCase() === "closed" && closedMs < createdMs) {
        negativeDuration++;
      }
    } else if (row.status.trim().toLowerCase() === "closed") {
      closedWithoutDate++;
    }

    return {
      unique_key: row.id,
      created_date: new Date(createdMs).toISOString(),
      closed_date: closedIso,
      agency: row.agency.trim(),
      problem: row.problem.trim(),
      borough: row.borough.trim().toUpperCase(),
      status: row.status.trim(),
    };
  });

  // Prefer atomic DB ON CONFLICT when UNIQUE(unique_key) migration is applied
  const atomicResult = await tryAtomicUpsert(prepared, duplicateMode);
  let insertedCount = 0;
  let updatedCount = 0;
  let skippedDuplicates = 0;
  let usedAtomicConstraint = false;

  if (atomicResult) {
    usedAtomicConstraint = true;
    insertedCount = atomicResult.insertedCount ?? prepared.length;
    updatedCount = atomicResult.updatedCount;
    skippedDuplicates = atomicResult.skippedDuplicates;
  } else {
    // Fallback when unique_key constraint has not yet been migrated in Supabase
    const existingByKey = await findExistingKeys(prepared.map(r => r.unique_key));
    const toInsert = [];
    const toUpdate = [];

    for (const record of prepared) {
      const existingPk = existingByKey.get(record.unique_key);
      if (existingPk !== undefined) {
        toUpdate.push({ id: existingPk, ...record });
      } else {
        toInsert.push(record);
      }
    }

    for (let i = 0; i < toInsert.length; i += INSERT_BATCH) {
      const chunk = toInsert.slice(i, i + INSERT_BATCH);
      const { error } = await supabase.from("service_requests").insert(chunk);
      if (error) handleSupabaseError(error, "Failed while inserting CSV records into Supabase.");
      insertedCount += chunk.length;
    }

    skippedDuplicates = toUpdate.length;
    if (duplicateMode === "upsert" && toUpdate.length > 0) {
      skippedDuplicates = 0;
      for (let i = 0; i < toUpdate.length; i += INSERT_BATCH) {
        const chunk = toUpdate.slice(i, i + INSERT_BATCH);
        const { error } = await supabase
          .from("service_requests")
          .upsert(chunk, { onConflict: "id" });
        if (error) handleSupabaseError(error, "Failed while updating duplicate CSV records in Supabase.");
        updatedCount += chunk.length;
      }
    }
  }

  invalidateDatasetCache();

  return {
    fileName,
    totalRowsInCsv: totalRows,
    uniqueRowsInCsv: prepared.length,
    inFileDuplicates,
    insertedCount,
    updatedCount,
    skippedDuplicates,
    usedAtomicConstraint,
    dateIssues: {
      invalidCreated: 0,
      invalidClosed: 0,
      negativeDuration,
      closedWithoutDate,
    },
  };
}

module.exports = {
  escapeIlikePattern,
  sanitizeSearchTerm,
  invalidateDatasetCache,
  fetchFullUnfilteredDataset,
  fetchAllFilteredRows,
  listRequests,
  getRequestById,
  ingestCsv,
};
