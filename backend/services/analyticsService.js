const { fetchAllFilteredRows, fetchFullUnfilteredDataset } = require("./requestsService");
const { dateIssues, unresolvedReview } = require("../utils/dateMetrics");

function countBy(rows, field) {
  const counts = new Map();
  for (const row of rows) {
    const val = row[field];
    if (val) counts.set(val, (counts.get(val) || 0) + 1);
  }
  return [...counts.entries()];
}

function distinctSorted(rows, field) {
  return [...new Set(rows.map(row => row[field]).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

function computeBoroughMetrics(rows) {
  const counts = countBy(rows, "borough").sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

  const resolutionAcc = new Map();
  for (const row of rows) {
    if (!Number.isFinite(row.elapsed)) continue;
    const entry = resolutionAcc.get(row.borough) || { total: 0, count: 0 };
    entry.total += row.elapsed;
    entry.count++;
    resolutionAcc.set(row.borough, entry);
  }

  const resolutionByBorough = [...resolutionAcc.entries()]
    .map(([borough, value]) => ({
      borough,
      meanHours: Number((value.total / value.count).toFixed(2)),
      closedCount: value.count,
    }))
    .sort((a, b) => a.borough.localeCompare(b.borough));

  return {
    counts: counts.map(([borough, count]) => ({ borough, count })),
    resolutionByBorough,
  };
}

async function getOverview(filters = {}) {
  const rows = await fetchAllFilteredRows(filters);
  const totalRequests = rows.length;
  const closedRequests = rows.filter(row => row.status.toLowerCase() === "closed").length;
  const { requests: unresolvedList, ambiguous } = unresolvedReview(rows);
  const openRequests = unresolvedList.length;

  const validElapsed = rows.map(row => row.elapsed).filter(Number.isFinite);
  const avgResolutionHours = validElapsed.length
    ? Number((validElapsed.reduce((sum, val) => sum + val, 0) / validElapsed.length).toFixed(2))
    : null;

  const statusBreakdown = countBy(rows, "status")
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([status, count]) => ({
      status,
      count,
      share: totalRequests ? Number(((count / totalRequests) * 100).toFixed(1)) : 0,
    }));

  const sortedProblems = countBy(rows, "problem").sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const topProblems = sortedProblems.slice(0, 5).map(([problem, count]) => ({
    problem,
    count,
    share: totalRequests ? Number(((count / totalRequests) * 100).toFixed(1)) : 0,
  }));
  const topSum = sortedProblems.slice(0, 5).reduce((sum, [, c]) => sum + c, 0);
  const otherProblemCount = Math.max(0, totalRequests - topSum);

  const days = distinctSorted(rows, "day");

  const hasFilter = Boolean(filters.borough || filters.problem || filters.agency || filters.status || filters.search);
  const facetSource = hasFilter ? await fetchFullUnfilteredDataset() : rows;

  return {
    totalRequests,
    closedRequests,
    closedShare: totalRequests ? Number(((closedRequests / totalRequests) * 100).toFixed(1)) : 0,
    openRequests,
    openShare: totalRequests ? Number(((openRequests / totalRequests) * 100).toFixed(1)) : 0,
    ambiguousRequests: ambiguous,
    avgResolutionHours,
    validClosedCount: validElapsed.length,
    dayCount: days.length,
    days,
    statusBreakdown,
    topProblems,
    otherProblemCount,
    dateIssues: dateIssues(rows),
    facets: {
      boroughs: distinctSorted(facetSource, "borough"),
      problems: distinctSorted(facetSource, "problem"),
      agencies: distinctSorted(facetSource, "agency"),
      statuses: distinctSorted(facetSource, "status"),
    },
  };
}

async function getBoroughs(filters = {}) {
  const rows = await fetchAllFilteredRows(filters);
  return {
    totalRequests: rows.length,
    ...computeBoroughMetrics(rows),
  };
}

async function getTrends(filters = {}) {
  const rows = await fetchAllFilteredRows(filters);
  const daily = countBy(rows, "day")
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, count]) => ({ day, count }));

  const problems = countBy(rows, "problem").sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const topProblems = problems.slice(0, 5).map(([problem, count]) => ({ problem, count }));
  const otherCount = Math.max(0, rows.length - topProblems.reduce((sum, item) => sum + item.count, 0));

  return {
    totalRequests: rows.length,
    daily,
    topProblems,
    otherCount,
  };
}

async function getUnresolved(filters = {}, options = {}) {
  const baseRows = await fetchAllFilteredRows({
    borough: filters.borough || "",
    problem: filters.problem || "",
    agency: options.agency || "",
  });

  const { requests: baseUnresolved, ambiguous } = unresolvedReview(baseRows);

  const status = (options.status || "").trim().toLowerCase();
  const search = (options.search || "").trim().toLowerCase();
  const sort = options.sort === "newest" ? "newest" : "oldest";
  const page = Math.max(1, Number(options.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(options.limit) || 10));

  const filtered = baseUnresolved.filter(row =>
    (!status || row.status.toLowerCase() === status) &&
    (!search || [row.id, row.problem, row.agency, row.borough].some(val => val.toLowerCase().includes(search)))
  );

  if (sort === "newest") {
    filtered.sort((left, right) => {
      if (left.ageHours === null) return right.ageHours === null ? 0 : 1;
      if (right.ageHours === null) return -1;
      return left.ageHours - right.ageHours || left.id.localeCompare(right.id);
    });
  }

  const calculableAges = filtered.map(row => row.ageHours).filter(Number.isFinite);
  const oldestAgeHours = calculableAges.length ? Math.max(...calculableAges) : null;
  const avgAgeHours = calculableAges.length
    ? calculableAges.reduce((sum, age) => sum + age, 0) / calculableAges.length
    : null;

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * limit;

  return {
    totalOpen: total,
    ambiguousCount: ambiguous,
    oldestAgeHours,
    avgAgeHours,
    pagination: {
      page: safePage,
      limit,
      total,
      totalPages,
    },
    items: filtered.slice(start, start + limit),
  };
}

module.exports = {
  getOverview,
  getBoroughs,
  getTrends,
  getUnresolved,
};
