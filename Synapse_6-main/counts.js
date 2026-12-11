const hour = 3600000;

function clock(year, month, day, hours, minutes, seconds) {
  const value = new Date(Date.UTC(year, month - 1, day, hours, minutes, seconds));
  if (value.getUTCFullYear() !== year || value.getUTCMonth() !== month - 1 ||
      value.getUTCDate() !== day || hours > 23 || minutes > 59 || seconds > 59) {
    return null;
  }
  return value.getTime();
}

export function timestamp(text) {
  if (typeof text !== "string") return null;
  text = text.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?$/.exec(text);
  if (iso) return clock(...iso.slice(1).map(part => Number(part || 0)));

  const parts = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*([AP]M))?)?$/i.exec(text);
  if (!parts) return null;
  const [, first, second, year, h, m, s, period] = parts;
  let hours = Number(h || 0);
  if (period) {
    if (hours < 1 || hours > 12) return null;
    hours = hours % 12 + (period.toUpperCase() === "PM" ? 12 : 0);
  }
  return clock(Number(year), Number(first), Number(second), hours, Number(m || 0), Number(s || 0));
}

export function prepare(rows) {
  const now = Date.now();
  return rows.map(row => {
    const start = timestamp(row.created);
    const end = timestamp(row.closed);
    const duration = start === null || end === null ? null : (end - start) / hour;
    const validDuration = row.status.trim().toLowerCase() === "closed" &&
      Number.isFinite(duration) && duration >= 0;
    return {
      ...row,
      borough: row.borough.toUpperCase(),
      status: row.status.trim(),
      createdStamp: start,
      closedStamp: end,
      day: start === null ? "" : new Date(start).toISOString().slice(0, 10),
      elapsed: validDuration ? duration : null,
      ageHours: start !== null && end === null && start <= now
        ? (now - start) / hour : null,
    };
  });
}

export function dateIssues(rows) {
  return {
    invalidCreated: rows.filter(row => row.createdStamp === null).length,
    invalidClosed: rows.filter(row => row.closed && row.closedStamp === null).length,
    negativeDuration: rows.filter(row => row.status.toLowerCase() === "closed" &&
      row.createdStamp !== null && row.closedStamp !== null && row.closedStamp < row.createdStamp).length,
    closedWithoutDate: rows.filter(row => row.status.toLowerCase() === "closed" && !row.closed).length,
  };
}

const activeStatuses = new Set(["open", "in progress", "assigned", "pending"]);

export function unresolvedReview(rows) {
  const unresolved = [];
  let ambiguous = 0;
  for (const row of rows) {
    const status = row.status.trim().toLowerCase();
    const hasClosureDate = Boolean(row.closed);
    const hasValidClosureDate = row.closedStamp !== null;
    if (activeStatuses.has(status) && !hasClosureDate) {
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
  return {requests: unresolved, ambiguous};
}

export function distinct(rows, field) {
  return [...new Set(rows.map(row => row[field]).filter(Boolean))]
    .sort((left, right) => left.localeCompare(right));
}

function countBy(rows, field) {
  const counts = new Map();
  for (const row of rows) {
    const value = row[field];
    if (value) counts.set(value, (counts.get(value) || 0) + 1);
  }
  return [...counts.entries()];
}

export function daily(rows) {
  return countBy(rows, "day").sort(([left], [right]) => left.localeCompare(right));
}

export function byBorough(rows) {
  return countBy(rows, "borough").sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

export function byProblem(rows) {
  return countBy(rows, "problem").sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

export function resolutionByBorough(rows) {
  const values = new Map();
  for (const row of rows) {
    if (!Number.isFinite(row.elapsed)) continue;
    const current = values.get(row.borough) || {total: 0, count: 0};
    current.total += row.elapsed;
    current.count++;
    values.set(row.borough, current);
  }
  return [...values.entries()].map(([name, value]) => [name, {
    mean: value.total / value.count, count: value.count,
  }]).sort((a, b) => a[0].localeCompare(b[0]));
}

export function meanElapsed(rows) {
  const times = rows.map(row => row.elapsed).filter(Number.isFinite);
  return {
    mean: times.length ? times.reduce((sum, time) => sum + time, 0) / times.length : null,
    count: times.length,
  };
}
