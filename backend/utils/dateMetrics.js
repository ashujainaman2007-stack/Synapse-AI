const HOUR_MS = 3600000;
const ACTIVE_STATUSES = new Set(["open", "in progress", "assigned", "pending"]);

function utcClockMs(year, month, day, hours, minutes, seconds) {
  const date = new Date(Date.UTC(year, month - 1, day, hours, minutes, seconds));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day ||
    hours > 23 ||
    minutes > 59 ||
    seconds > 59
  ) {
    return null;
  }
  return date.getTime();
}

function parseTimestampMs(text) {
  if (text === null || text === undefined) return null;
  const trimmed = String(text).trim();
  if (!trimmed) return null;

  // ISO with optional fractional seconds and Z or ±HH:MM offset
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/i.exec(trimmed);
  if (isoMatch) {
    const [, yStr, mStr, dStr, hStr, minStr, sStr, tz] = isoMatch;
    const year = Number(yStr);
    const month = Number(mStr);
    const day = Number(dStr);
    const hours = Number(hStr || 0);
    const minutes = Number(minStr || 0);
    const seconds = Number(sStr || 0);
    if (utcClockMs(year, month, day, hours, minutes, seconds) === null) return null;
    if (!tz) return utcClockMs(year, month, day, hours, minutes, seconds);
    const normalized = trimmed.replace(" ", "T");
    const ms = Date.parse(normalized);
    return Number.isFinite(ms) ? ms : null;
  }

  // US MM/DD/YYYY [HH:MM[:SS] [AM|PM]]
  const parts = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*([AP]M))?)?$/i.exec(trimmed);
  if (!parts) return null;

  const [, monthStr, dayStr, yearStr, hourStr, minStr, secStr, period] = parts;
  let hours = Number(hourStr || 0);
  if (period) {
    if (hours < 1 || hours > 12) return null;
    hours = (hours % 12) + (period.toUpperCase() === "PM" ? 12 : 0);
  }
  return utcClockMs(Number(yearStr), Number(monthStr), Number(dayStr), hours, Number(minStr || 0), Number(secStr || 0));
}

function toIsoOrNull(text) {
  const ms = parseTimestampMs(text);
  return ms === null ? null : new Date(ms).toISOString();
}

function formatUtcDisplay(ms) {
  if (!Number.isFinite(ms)) return "";
  const d = new Date(ms);
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const yyyy = d.getUTCFullYear();
  let hours = d.getUTCHours();
  const min = String(d.getUTCMinutes()).padStart(2, "0");
  const sec = String(d.getUTCSeconds()).padStart(2, "0");
  const period = hours >= 12 ? "PM" : "AM";
  hours = hours % 12 || 12;
  return `${mm}/${dd}/${yyyy} ${String(hours).padStart(2, "0")}:${min}:${sec} ${period}`;
}

function normalizeDbRow(dbRow, nowMs = Date.now()) {
  const createdStamp = parseTimestampMs(dbRow.created_date);
  const closedStamp = parseTimestampMs(dbRow.closed_date);
  const status = (dbRow.status || "").trim();
  const statusLower = status.toLowerCase();
  const hasClosed = Boolean(dbRow.closed_date);
  const duration = createdStamp === null || closedStamp === null ? null : (closedStamp - createdStamp) / HOUR_MS;
  const validDuration = statusLower === "closed" && Number.isFinite(duration) && duration >= 0;

  return {
    dbId: dbRow.id,
    id: String(dbRow.unique_key),
    unique_key: String(dbRow.unique_key),
    created: createdStamp !== null ? formatUtcDisplay(createdStamp) : (dbRow.created_date || ""),
    closed: closedStamp !== null ? formatUtcDisplay(closedStamp) : (dbRow.closed_date || ""),
    created_date: dbRow.created_date || null,
    closed_date: dbRow.closed_date || null,
    agency: (dbRow.agency || "").trim(),
    problem: (dbRow.problem || "").trim(),
    borough: (dbRow.borough || "").trim().toUpperCase(),
    status,
    imported_at: dbRow.imported_at || null,
    createdStamp,
    closedStamp,
    day: createdStamp === null ? "" : new Date(createdStamp).toISOString().slice(0, 10),
    elapsed: validDuration ? duration : null,
    ageHours: createdStamp !== null && !hasClosed && createdStamp <= nowMs
      ? (nowMs - createdStamp) / HOUR_MS
      : null,
  };
}

function dateIssues(rows) {
  return {
    invalidCreated: rows.filter(row => row.createdStamp === null).length,
    invalidClosed: rows.filter(row => Boolean(row.closed_date) && row.closedStamp === null).length,
    negativeDuration: rows.filter(
      row =>
        row.status.toLowerCase() === "closed" &&
        row.createdStamp !== null &&
        row.closedStamp !== null &&
        row.closedStamp < row.createdStamp
    ).length,
    closedWithoutDate: rows.filter(row => row.status.toLowerCase() === "closed" && !row.closed_date).length,
  };
}

function unresolvedReview(rows) {
  const unresolved = [];
  let ambiguous = 0;

  for (const row of rows) {
    const status = row.status.trim().toLowerCase();
    const hasClosureDate = Boolean(row.closed_date);
    const hasValidClosureDate = row.closedStamp !== null;

    if (ACTIVE_STATUSES.has(status) && !hasClosureDate) {
      unresolved.push(row);
    } else if (status !== "closed" || !hasValidClosureDate) {
      ambiguous++;
    }
  }

  unresolved.sort((left, right) => {
    if (left.ageHours === null) return right.ageHours === null ? 0 : 1;
    if (right.ageHours === null) return -1;
    return right.ageHours - left.ageHours || left.id.localeCompare(right.id);
  });

  return { requests: unresolved, ambiguous };
}

module.exports = {
  ACTIVE_STATUSES,
  parseTimestampMs,
  toIsoOrNull,
  normalizeDbRow,
  dateIssues,
  unresolvedReview,
};
