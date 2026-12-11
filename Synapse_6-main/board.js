import {boroughChart, dayChart, donutChart, DONUT_COLORS, resolutionChart, STATUS_COLORS} from "./charts.js";

const byId = id => document.getElementById(id);
const numbers = new Intl.NumberFormat("en-US");
const pageSize = 10;
const reviewPageSize = 10;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const boroughSelects = [byId("borough"), byId("review-borough-filter"), byId("log-borough-filter")];
const problemSelects = [byId("problem"), byId("review-problem-filter"), byId("log-problem-filter")];
const uploadInput = byId("upload");
const dropZone = byId("drop-zone");
const agencyFilter = byId("agency-filter");
const statusFilter = byId("status-filter");
const searchFilter = byId("search-filter");
const reviewAgencyFilter = byId("review-agency-filter");
const reviewStatusFilter = byId("review-status-filter");
const reviewSortSelect = byId("review-sort");
const reviewSearchFilter = byId("review-search-filter");

let apiBase = "";
let activeView = "dashboard";
let currentPage = 0;
let reviewPage = 0;
let sortField = "createdStamp";
let sortDirection = -1;
let selectedRequestId = "";
let selectedLogId = "";
let drawerClosed = false;
let overviewSeq = 0;
let logSeq = 0;
let reviewSeq = 0;
let searchTimer = null;
let reviewSearchTimer = null;
let cachedFacets = {boroughs: [], problems: [], agencies: [], statuses: []};
const uploadHistory = [];

const sortButtons = [...document.querySelectorAll("[data-sort]")];
const pageInfo = {
  dashboard: ["Dashboard", "Overview of service requests, resolution status, and key trends."],
  review: ["Review Queue – Oldest Unresolved Requests", "Open service requests sorted by how long they have been open, to help prioritize follow-up and resolution."],
  log: ["Request Log", "Complete log of service requests from the dataset. Filter, sort, and inspect individual records."],
  analytics: ["Analytics", "Analyze service request patterns, resolution performance, and borough-wise insights."],
  upload: ["Data Upload", "Upload a City 311 service request dataset (CSV) to analyze and review."],
};

async function resolveApiBase() {
  if (apiBase) return apiBase;
  const candidates = window.location.protocol === "file:"
    ? ["http://127.0.0.1:3000"]
    : ["", "http://127.0.0.1:3000"];

  for (const candidate of candidates) {
    try {
      const res = await fetch(`${candidate}/api/health`);
      if (res.ok || res.status === 503) {
        apiBase = candidate;
        return apiBase;
      }
    } catch {
      // Try next candidate
    }
  }
  apiBase = "";
  return apiBase;
}

async function apiFetch(path, options = {}) {
  const base = await resolveApiBase();
  const response = await fetch(`${base}${path}`, options);
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (!response.ok || (payload && payload.ok === false)) {
    const message = payload?.error?.message || `Request failed with status ${response.status}.`;
    throw new Error(message);
  }
  return payload;
}

function buildQuery(params) {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      qs.set(key, String(value));
    }
  }
  const str = qs.toString();
  return str ? `?${str}` : "";
}

function titleCase(text) {
  if (!text) return "";
  return text.toLowerCase().replace(/\b\w/g, letter => letter.toUpperCase());
}

function formatUtcTimestamp(stamp, fallback) {
  if (!Number.isFinite(stamp)) return fallback || "—";
  const d = new Date(stamp);
  const mon = MONTHS[d.getUTCMonth()];
  const day = String(d.getUTCDate()).padStart(2, "0");
  const year = d.getUTCFullYear();
  let hours = d.getUTCHours();
  const minutes = String(d.getUTCMinutes()).padStart(2, "0");
  const period = hours >= 12 ? "PM" : "AM";
  hours = hours % 12 || 12;
  return `${mon} ${day}, ${year} ${String(hours).padStart(2, "0")}:${minutes} ${period}`;
}

function formatLocalNow() {
  const d = new Date();
  const mon = MONTHS[d.getMonth()];
  const day = String(d.getDate()).padStart(2, "0");
  const year = d.getFullYear();
  let hours = d.getHours();
  const minutes = String(d.getMinutes()).padStart(2, "0");
  const period = hours >= 12 ? "PM" : "AM";
  hours = hours % 12 || 12;
  return `${mon} ${day}, ${year} ${String(hours).padStart(2, "0")}:${minutes} ${period}`;
}

function hoursText(hours) {
  return Number.isFinite(hours) ? hours.toFixed(1) + " hrs" : "—";
}

function ageCompact(hours) {
  if (!Number.isFinite(hours)) return "Unavailable";
  const days = Math.floor(hours / 24);
  const remHours = Math.floor(hours % 24);
  return days ? `${days}d ${remHours}h` : `${Math.floor(hours)}h`;
}

function ageWords(hours) {
  if (!Number.isFinite(hours)) return "an unknown duration";
  const days = Math.floor(hours / 24);
  const remHours = Math.floor(hours % 24);
  const dLabel = days === 1 ? "1 day" : `${days} days`;
  const hLabel = remHours === 1 ? "1 hour" : `${remHours} hours`;
  return days ? `${dLabel} ${hLabel}` : hLabel;
}

function statusClass(status) {
  const s = (status || "").trim().toLowerCase();
  if (s === "closed") return "pill-closed";
  if (s === "open") return "pill-open";
  if (s === "in progress") return "pill-progress";
  if (s === "assigned") return "pill-assigned";
  if (s === "pending") return "pill-pending";
  return "pill-other";
}

function statusPill(status) {
  const span = document.createElement("span");
  span.className = "status-pill " + statusClass(status);
  span.textContent = status || "Unknown";
  return span;
}

function svgIcon(paths) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.9");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  for (const d of paths) {
    const p = document.createElementNS(ns, "path");
    p.setAttribute("d", d);
    svg.append(p);
  }
  return svg;
}

function getSelectedBorough() {
  return boroughSelects[0].value;
}

function getSelectedProblem() {
  return problemSelects[0].value;
}

function setBoroughFilter(value) {
  for (const select of boroughSelects) select.value = value;
  currentPage = 0;
  reviewPage = 0;
  refreshAllViews();
}

function setProblemFilter(value) {
  for (const select of problemSelects) select.value = value;
  currentPage = 0;
  reviewPage = 0;
  refreshAllViews();
}

function populateSelect(select, values, placeholder, formatLabel = value => value) {
  const prev = select.value;
  select.replaceChildren(new Option(placeholder, ""));
  for (const value of values) select.add(new Option(formatLabel(value), value));
  if (values.includes(prev)) select.value = prev;
}

function syncFacetDropdowns(facets) {
  cachedFacets = facets || {boroughs: [], problems: [], agencies: [], statuses: []};
  for (const select of boroughSelects) {
    populateSelect(select, cachedFacets.boroughs, "All Boroughs", titleCase);
  }
  for (const select of problemSelects) {
    populateSelect(select, cachedFacets.problems, "All Problems");
  }
  populateSelect(agencyFilter, cachedFacets.agencies, "All Agencies");
  populateSelect(reviewAgencyFilter, cachedFacets.agencies, "All Agencies");
  populateSelect(statusFilter, cachedFacets.statuses, "All Status");
}

function updateSortLabels() {
  for (const button of sortButtons) {
    const header = button.closest("th");
    if (button.dataset.sort === sortField) {
      header.setAttribute("aria-sort", sortDirection === 1 ? "ascending" : "descending");
    } else {
      header.removeAttribute("aria-sort");
    }
  }
}

for (const button of sortButtons) {
  button.addEventListener("click", () => {
    const field = button.dataset.sort;
    if (field === sortField) {
      sortDirection *= -1;
    } else {
      sortField = field;
      sortDirection = field === "createdStamp" || field === "closedStamp" ? -1 : 1;
    }
    updateSortLabels();
    currentPage = 0;
    loadRequestLog();
  });
}

function renderPager(container, totalPages, pageIndex, onChange) {
  const nodes = [];
  const prev = document.createElement("button");
  prev.type = "button";
  prev.className = "page-btn";
  prev.setAttribute("aria-label", "Previous page");
  prev.textContent = "‹";
  prev.disabled = pageIndex <= 0;
  prev.addEventListener("click", () => onChange(pageIndex - 1));
  nodes.push(prev);

  const pageNumbers = [];
  if (totalPages <= 7) {
    for (let i = 0; i < totalPages; i++) pageNumbers.push(i);
  } else {
    pageNumbers.push(0);
    const start = Math.max(1, pageIndex - 1);
    const end = Math.min(totalPages - 2, pageIndex + 1);
    if (start > 1) pageNumbers.push("ellipsis-left");
    for (let i = start; i <= end; i++) pageNumbers.push(i);
    if (end < totalPages - 2) pageNumbers.push("ellipsis-right");
    pageNumbers.push(totalPages - 1);
  }

  for (const item of pageNumbers) {
    if (typeof item === "string") {
      const gap = document.createElement("span");
      gap.className = "page-ellipsis";
      gap.textContent = "…";
      nodes.push(gap);
      continue;
    }
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "page-btn" + (item === pageIndex ? " is-active" : "");
    btn.textContent = String(item + 1);
    if (item === pageIndex) btn.setAttribute("aria-current", "page");
    btn.addEventListener("click", () => onChange(item));
    nodes.push(btn);
  }

  const next = document.createElement("button");
  next.type = "button";
  next.className = "page-btn";
  next.setAttribute("aria-label", "Next page");
  next.textContent = "›";
  next.disabled = pageIndex >= totalPages - 1;
  next.addEventListener("click", () => onChange(pageIndex + 1));
  nodes.push(next);

  container.replaceChildren(...nodes);
}

function buildLegend(target, entries, total, palette, onClick) {
  const nodes = entries.map(([name, count], index) => {
    const color = Array.isArray(palette)
      ? palette[index % palette.length]
      : (palette[name] || DONUT_COLORS[index % DONUT_COLORS.length]);

    const row = document.createElement("div");
    row.className = "legend-item" + (onClick ? " is-clickable" : "");

    const left = document.createElement("span");
    left.className = "legend-left";
    const swatch = document.createElement("span");
    swatch.className = "legend-swatch";
    swatch.style.background = color;
    const label = document.createElement("span");
    label.className = "legend-name";
    label.textContent = name;
    label.title = name;
    left.append(swatch, label);

    const val = document.createElement("span");
    val.className = "legend-value";
    const pct = total ? ((count / total) * 100).toFixed(1) + "%" : "0.0%";
    val.textContent = `${numbers.format(count)} (${pct})`;

    row.append(left, val);
    if (onClick && name !== "Other") {
      row.addEventListener("click", () => onClick(name));
    }
    return row;
  });
  target.replaceChildren(...nodes);
}

function renderProblemsTable(target, topProblems, totalCount) {
  const activeProb = getSelectedProblem();
  const table = document.createElement("table");
  table.className = "data-table";
  const head = document.createElement("thead");
  const header = document.createElement("tr");
  for (const label of ["Problem", "Requests", "Share"]) {
    const cell = document.createElement("th");
    cell.textContent = label;
    header.append(cell);
  }
  head.append(header);
  table.append(head);

  const body = document.createElement("tbody");
  for (const item of topProblems) {
    const row = document.createElement("tr");
    row.className = "is-clickable" + (activeProb === item.problem ? " is-active" : "");
    row.title = activeProb === item.problem ? "Click to clear problem filter" : "Click to filter by " + item.problem;
    row.addEventListener("click", () => setProblemFilter(activeProb === item.problem ? "" : item.problem));

    for (const value of [
      item.problem,
      numbers.format(item.count),
      totalCount ? `${item.share.toFixed(1)}%` : "—",
    ]) {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.append(cell);
    }
    body.append(row);
  }

  if (!topProblems.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 3;
    cell.className = "no-data";
    cell.textContent = "No problems in this view.";
    row.append(cell);
    body.append(row);
  }

  table.append(body);
  target.replaceChildren(table);
}

function updateFilterButtonsState() {
  const hasShared = Boolean(getSelectedBorough() || getSelectedProblem());
  byId("clear-shared-filters").hidden = !hasShared;
  const parts = [];
  if (getSelectedBorough()) parts.push(titleCase(getSelectedBorough()));
  if (getSelectedProblem()) parts.push(getSelectedProblem());
  byId("shared-status-note").textContent = parts.length ? `Filtered by: ${parts.join(" · ")}` : "";

  const hasLogFilters = Boolean(
    getSelectedBorough() || getSelectedProblem() || agencyFilter.value || statusFilter.value || searchFilter.value.trim()
  );
  byId("clear-log").hidden = !hasLogFilters;
}

function renderMessageRow(tbody, colSpan, message) {
  const row = document.createElement("tr");
  const cell = document.createElement("td");
  cell.colSpan = colSpan;
  cell.className = "no-data";
  cell.textContent = message;
  row.append(cell);
  tbody.replaceChildren(row);
}

function showSelectedRequest(request) {
  const content = byId("selected-request-content");
  if (!request) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "Select a request in the queue to inspect its details.";
    content.replaceChildren(empty);
    return;
  }

  const idBlock = document.createElement("div");
  idBlock.className = "detail-id-block";

  const idLeft = document.createElement("div");
  const idCaption = document.createElement("span");
  idCaption.className = "detail-id-caption";
  idCaption.textContent = "Request ID";
  const idRow = document.createElement("div");
  idRow.className = "detail-id-row";
  const idStrong = document.createElement("strong");
  idStrong.textContent = request.id;

  const copyBtn = document.createElement("button");
  copyBtn.type = "button";
  copyBtn.className = "copy-id-btn";
  copyBtn.title = "Copy Request ID";
  copyBtn.setAttribute("aria-label", "Copy Request ID");
  copyBtn.append(svgIcon([
    "M9 9h11v11H9z",
    "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1",
  ]));
  const copyFeedback = document.createElement("span");
  copyFeedback.className = "copy-feedback";
  copyFeedback.hidden = true;
  copyFeedback.textContent = "Copied";

  copyBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(request.id);
    } catch {
      // Ignore clipboard permission denials
    }
    copyFeedback.hidden = false;
    setTimeout(() => { copyFeedback.hidden = true; }, 1400);
  });

  idRow.append(idStrong, copyBtn, copyFeedback);
  idLeft.append(idCaption, idRow);
  idBlock.append(idLeft, statusPill(request.status));

  const detailRows = document.createElement("div");
  detailRows.className = "detail-rows";
  const metaItems = [
    [["M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82Z", "M7 7h.01"], "Problem", request.problem],
    [["M3 21h18", "M5 21V7l8-4v18", "M19 21V11l-6-4", "M9 9v.01M9 12v.01M9 15v.01M9 18v.01"], "Agency", request.agency],
    [["M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 1 1 18 0Z", "M12 7a3 3 0 1 0 0 6 3 3 0 1 0 0-6Z"], "Borough", titleCase(request.borough)],
    [["M3 4h18v17H3z", "M16 2v4M8 2v4M3 10h18"], "Created Date", formatUtcTimestamp(request.createdStamp, request.created)],
    [["M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Z", "M12 7v5l3 2"], "Age (Open)", ageCompact(request.ageHours), true],
    [["M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z", "M14 2v6h6"], "Closed Date", request.closed || "No closure date"],
  ];

  for (const [paths, key, val, asPill] of metaItems) {
    const row = document.createElement("div");
    row.className = "detail-row";
    const keyEl = document.createElement("span");
    keyEl.className = "detail-key";
    keyEl.textContent = key;
    const valEl = document.createElement("span");
    valEl.className = "detail-val";
    if (asPill) {
      const pill = document.createElement("span");
      pill.className = "age-pill";
      pill.textContent = val;
      valEl.append(pill);
    } else {
      valEl.textContent = val || "—";
    }
    row.append(svgIcon(paths), keyEl, valEl);
    detailRows.append(row);
  }

  const scopeBox = document.createElement("div");
  scopeBox.className = "scope-box";
  const scopeHead = document.createElement("div");
  scopeHead.className = "scope-box-head";
  scopeHead.append(svgIcon(["M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 1 1 18 0Z", "M12 7a3 3 0 1 0 0 6 3 3 0 1 0 0-6Z"]));
  const scopeTitle = document.createElement("span");
  scopeTitle.textContent = `Borough: ${titleCase(request.borough)}`;
  scopeHead.append(scopeTitle);
  const scopeBody = document.createElement("p");
  scopeBody.textContent = "Street addresses and exact coordinates are omitted in the source extract, so map pins are not rendered.";
  scopeBox.append(scopeHead, scopeBody);

  const whyBox = document.createElement("div");
  whyBox.className = "why-callout";
  const whyHead = document.createElement("div");
  whyHead.className = "why-callout-head";
  whyHead.append(svgIcon(["M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Z", "M12 16v-4M12 8h.01"]));
  const whyTitle = document.createElement("span");
  whyTitle.textContent = "Why is this in the review queue?";
  whyHead.append(whyTitle);
  const whyText = document.createElement("p");
  whyText.textContent = `This request has status "${request.status}" with no recorded closure date and has been open for ${ageWords(request.ageHours)}, placing it among the unresolved requests in this view.`;
  const whyTz = document.createElement("p");
  whyTz.className = "why-tz";
  whyTz.textContent = "Age is approximate because source timestamps contain no timezone.";
  whyBox.append(whyHead, whyText, whyTz);

  content.replaceChildren(idBlock, detailRows, scopeBox, whyBox);
}

function syncDrawerVisibility(hasSelection) {
  const layout = byId("review-layout");
  const drawer = byId("details-drawer");
  const toggleBtn = byId("toggle-details-btn");
  const shouldHide = drawerClosed || !hasSelection;
  drawer.hidden = shouldHide;
  layout.classList.toggle("drawer-closed", shouldHide);
  toggleBtn.hidden = !drawerClosed;
}

async function inspectSourceById(requestId) {
  const dialog = byId("source-dialog");
  const fields = byId("source-fields");

  function setStatusRow(label, text) {
    const term = document.createElement("dt");
    term.textContent = label;
    const desc = document.createElement("dd");
    desc.textContent = text;
    fields.replaceChildren(term, desc);
  }

  setStatusRow("Status", "Loading record from database…");
  if (typeof dialog.showModal === "function" && !dialog.open) dialog.showModal();

  try {
    const data = await apiFetch(`/api/requests/${encodeURIComponent(requestId)}`);
    const request = data.item;
    const source = [
      ["Unique Key", request.id],
      ["Created Date", request.created],
      ["Closed Date", request.closed],
      ["Agency", request.agency],
      ["Problem", request.problem],
      ["Borough", request.borough],
      ["Status", request.status],
      ["Resolution Time", hoursText(request.elapsed)],
    ];
    fields.replaceChildren(...source.flatMap(([label, value]) => {
      const term = document.createElement("dt");
      term.textContent = label;
      const description = document.createElement("dd");
      description.textContent = value || "Blank in source record";
      return [term, description];
    }));
  } catch (error) {
    setStatusRow("Error", error.message);
  }
}

function renderRequestLogTable(items, pagination) {
  const tbody = byId("requests");
  if (!items.length) {
    const hasFilters = Boolean(
      getSelectedBorough() || getSelectedProblem() || agencyFilter.value || statusFilter.value || searchFilter.value.trim()
    );
    renderMessageRow(
      tbody,
      9,
      hasFilters
        ? "No requests match the current filters."
        : "No service requests in the database yet. Upload a CSV file on Data Upload to get started."
    );
    byId("page-label").textContent = "Showing 0 records";
    renderPager(byId("log-pager"), 1, 0, () => {});
    return;
  }

  const first = (pagination.page - 1) * pagination.limit;
  const rows = items.map((request, idx) => {
    const row = document.createElement("tr");
    row.className = "is-clickable" + (request.id === selectedLogId ? " selected-row" : "");
    row.addEventListener("click", () => {
      selectedLogId = request.id;
      for (const r of tbody.querySelectorAll("tr")) r.classList.remove("selected-row");
      row.classList.add("selected-row");
      inspectSourceById(request.id);
    });

    const rowNum = document.createElement("td");
    rowNum.className = "num-cell";
    rowNum.textContent = numbers.format(first + idx + 1);

    const idCell = document.createElement("td");
    idCell.className = "num-cell";
    const idBtn = document.createElement("button");
    idBtn.type = "button";
    idBtn.className = "id-link";
    idBtn.textContent = request.id;
    idCell.append(idBtn);

    const boroCell = document.createElement("td");
    boroCell.textContent = titleCase(request.borough) || "—";

    const agencyCell = document.createElement("td");
    agencyCell.textContent = request.agency || "—";

    const probCell = document.createElement("td");
    probCell.textContent = request.problem || "—";

    const createdCell = document.createElement("td");
    createdCell.className = "num-cell";
    createdCell.textContent = formatUtcTimestamp(request.createdStamp, request.created);
    createdCell.title = request.created || "";

    const closedCell = document.createElement("td");
    closedCell.className = "num-cell";
    closedCell.textContent = request.closed
      ? formatUtcTimestamp(request.closedStamp, request.closed)
      : "—";
    if (request.closed) closedCell.title = request.closed;

    const statusCell = document.createElement("td");
    statusCell.append(statusPill(request.status));

    const elapsedCell = document.createElement("td");
    elapsedCell.className = "num-cell";
    elapsedCell.textContent = hoursText(request.elapsed);

    row.append(rowNum, idCell, boroCell, agencyCell, probCell, createdCell, closedCell, statusCell, elapsedCell);
    return row;
  });

  tbody.replaceChildren(...rows);
  byId("page-label").textContent =
    `Showing ${numbers.format(first + 1)} – ${numbers.format(first + items.length)} of ${numbers.format(pagination.total)} records`;

  renderPager(byId("log-pager"), pagination.totalPages, pagination.page - 1, nextPage => {
    currentPage = nextPage;
    loadRequestLog();
  });
}

function renderDashboardPreview(items, totalOpen, ambiguousCount) {
  byId("dashboard-open-pill").textContent = `${numbers.format(totalOpen)} open requests`;
  byId("dashboard-review-summary").textContent =
    `${numbers.format(totalOpen)} eligible unresolved records (${numbers.format(ambiguousCount)} ambiguous status/closure combinations excluded). Click a row to inspect in Review Queue.`;

  const tbody = byId("dashboard-unresolved");
  if (!items.length) {
    renderMessageRow(tbody, 8, "No unresolved requests meet the review criteria.");
    return;
  }

  const rows = items.slice(0, 5).map((request, idx) => {
    const row = document.createElement("tr");
    row.className = "is-clickable";
    row.addEventListener("click", () => {
      selectedRequestId = request.id;
      drawerClosed = false;
      reviewPage = 0;
      reviewAgencyFilter.value = "";
      reviewStatusFilter.value = "";
      reviewSearchFilter.value = "";
      reviewSortSelect.value = "oldest";
      openView("review");
      loadReviewQueue();
    });

    const numCell = document.createElement("td");
    numCell.className = "num-cell";
    numCell.textContent = String(idx + 1);

    const idCell = document.createElement("td");
    idCell.className = "num-cell";
    const idBtn = document.createElement("button");
    idBtn.type = "button";
    idBtn.className = "id-link";
    idBtn.textContent = request.id;
    idCell.append(idBtn);

    const boroCell = document.createElement("td");
    boroCell.textContent = titleCase(request.borough) || "—";

    const agencyCell = document.createElement("td");
    agencyCell.textContent = request.agency || "—";

    const probCell = document.createElement("td");
    probCell.textContent = request.problem || "—";

    const createdCell = document.createElement("td");
    createdCell.className = "num-cell";
    createdCell.textContent = formatUtcTimestamp(request.createdStamp, request.created);

    const statusCell = document.createElement("td");
    statusCell.append(statusPill(request.status));

    const ageCell = document.createElement("td");
    ageCell.className = "num-cell";
    const agePill = document.createElement("span");
    agePill.className = "age-pill";
    agePill.textContent = ageCompact(request.ageHours);
    ageCell.append(agePill);

    row.append(numCell, idCell, boroCell, agencyCell, probCell, createdCell, statusCell, ageCell);
    return row;
  });

  tbody.replaceChildren(...rows);
}

function renderReviewQueueTable(data) {
  const {totalOpen, ambiguousCount, oldestAgeHours, avgAgeHours, pagination, items} = data;

  byId("review-open-metric").textContent = numbers.format(totalOpen);
  byId("review-oldest-metric").textContent = Number.isFinite(oldestAgeHours) ? ageCompact(oldestAgeHours) : "—";
  byId("review-average-metric").textContent = Number.isFinite(avgAgeHours) ? ageCompact(avgAgeHours) : "—";
  byId("review-ambiguous-inline").textContent = `${numbers.format(ambiguousCount)} ambiguous excluded`;
  byId("ambiguous-count").textContent =
    `Showing Open, In Progress, Assigned, or Pending requests without a Closed Date (${numbers.format(ambiguousCount)} ambiguous records excluded).`;

  if (items.length && (!selectedRequestId || !items.some(r => r.id === selectedRequestId))) {
    selectedRequestId = items[0].id;
  } else if (!items.length) {
    selectedRequestId = "";
  }

  const tbody = byId("unresolved-requests");
  if (!items.length) {
    renderMessageRow(tbody, 8, "No requests meet the unresolved review criteria in this view.");
    byId("review-page-label").textContent = "Showing 0 records";
    renderPager(byId("review-pager"), 1, 0, () => {});
    showSelectedRequest(null);
    syncDrawerVisibility(false);
    return;
  }

  const pageStart = (pagination.page - 1) * pagination.limit;
  const rows = items.map((request, idx) => {
    const row = document.createElement("tr");
    row.className = "is-clickable" + (request.id === selectedRequestId ? " selected-row" : "");
    row.addEventListener("click", () => {
      selectedRequestId = request.id;
      drawerClosed = false;
      for (const r of tbody.querySelectorAll("tr")) r.classList.remove("selected-row");
      row.classList.add("selected-row");
      showSelectedRequest(request);
      syncDrawerVisibility(true);
    });

    const numCell = document.createElement("td");
    numCell.className = "num-cell";
    numCell.textContent = numbers.format(pageStart + idx + 1);

    const idCell = document.createElement("td");
    idCell.className = "num-cell";
    const idStrong = document.createElement("span");
    idStrong.style.fontWeight = "600";
    idStrong.textContent = request.id;
    idCell.append(idStrong);

    const boroCell = document.createElement("td");
    boroCell.textContent = titleCase(request.borough) || "—";

    const agencyCell = document.createElement("td");
    agencyCell.textContent = request.agency || "—";

    const probCell = document.createElement("td");
    probCell.textContent = request.problem || "—";

    const createdCell = document.createElement("td");
    createdCell.className = "num-cell";
    createdCell.textContent = formatUtcTimestamp(request.createdStamp, request.created);
    createdCell.title = request.created || "";

    const statusCell = document.createElement("td");
    statusCell.append(statusPill(request.status));

    const ageCell = document.createElement("td");
    ageCell.className = "num-cell";
    ageCell.textContent = ageCompact(request.ageHours);

    row.append(numCell, idCell, boroCell, agencyCell, probCell, createdCell, statusCell, ageCell);
    return row;
  });

  tbody.replaceChildren(...rows);
  byId("review-page-label").textContent =
    `Showing ${numbers.format(pageStart + 1)} – ${numbers.format(pageStart + items.length)} of ${numbers.format(pagination.total)}`;

  renderPager(byId("review-pager"), pagination.totalPages, pagination.page - 1, nextPage => {
    reviewPage = nextPage;
    loadReviewQueue();
  });

  const selected = items.find(row => row.id === selectedRequestId) || null;
  showSelectedRequest(selected);
  syncDrawerVisibility(Boolean(selected));
}

async function loadSharedAnalytics() {
  const seq = ++overviewSeq;
  const activeBoro = getSelectedBorough();
  const activeProb = getSelectedProblem();
  const qs = buildQuery({borough: activeBoro, problem: activeProb});

  updateFilterButtonsState();

  try {
    const [overview, boroughsData, trendsData] = await Promise.all([
      apiFetch(`/api/analytics/overview${qs}`),
      apiFetch(`/api/analytics/boroughs${qs}`),
      apiFetch(`/api/analytics/trends${qs}`),
    ]);

    if (seq !== overviewSeq) return;

    syncFacetDropdowns(overview.facets);
    for (const select of boroughSelects) select.value = activeBoro;
    for (const select of problemSelects) select.value = activeProb;

    const totalCount = overview.totalRequests;
    const closedCount = overview.closedRequests;
    const openCount = overview.openRequests;
    const closedShare = totalCount ? `${overview.closedShare.toFixed(1)}% of matching` : "No records";
    const openShare = totalCount ? `${overview.openShare.toFixed(1)}% active, no close date` : "No records";
    const elapsedSub = `${numbers.format(overview.validClosedCount)} closed records`;

    // Dashboard metrics
    byId("count").textContent = numbers.format(totalCount);
    byId("closed-count").textContent = numbers.format(closedCount);
    byId("closed-share").textContent = closedShare;
    byId("open-count").textContent = numbers.format(openCount);
    byId("open-share").textContent = openShare;
    byId("elapsed").textContent = hoursText(overview.avgResolutionHours);
    byId("elapsed-count").textContent = elapsedSub;

    // Request Log metrics
    byId("log-count").textContent = numbers.format(totalCount);
    byId("log-closed-count").textContent = numbers.format(closedCount);
    byId("log-closed-share").textContent = closedShare;
    byId("log-open-count").textContent = numbers.format(openCount);
    byId("log-open-share").textContent = openShare;
    byId("log-elapsed").textContent = hoursText(overview.avgResolutionHours);
    byId("log-elapsed-count").textContent = elapsedSub;

    // Analytics metrics
    byId("analytics-total").textContent = numbers.format(totalCount);
    byId("analytics-scope").textContent = activeBoro || activeProb ? "Filtered view" : "Supabase database";
    byId("analytics-closed").textContent = numbers.format(closedCount);
    byId("analytics-closed-share").textContent = closedShare;
    byId("analytics-open").textContent = numbers.format(openCount);
    byId("analytics-open-share").textContent = openShare;
    byId("analytics-elapsed").textContent = hoursText(overview.avgResolutionHours);
    byId("analytics-elapsed-count").textContent = elapsedSub;

    // Header pill & sidebar note
    const dayCount = overview.dayCount;
    byId("dataset-label").textContent =
      `Dataset: ${numbers.format(dayCount)} ${dayCount === 1 ? "day" : "days"} (${numbers.format(totalCount)} records)`;
    byId("source-name").textContent = "Supabase · public.service_requests";
    byId("sidebar-disclaimer").textContent = totalCount
      ? `Connected to Supabase (${numbers.format(totalCount)} matching records across ${dayCount} ${dayCount === 1 ? "date" : "dates"}). Figures reflect stored records only.`
      : "Connected to Supabase (public.service_requests is currently empty). Upload a CSV file on Data Upload to populate records.";

    const issues = overview.dateIssues || {};
    const warnings = [];
    if (issues.invalidCreated) warnings.push(`${numbers.format(issues.invalidCreated)} invalid creation dates`);
    if (issues.invalidClosed) warnings.push(`${numbers.format(issues.invalidClosed)} invalid closure dates`);
    if (issues.negativeDuration) warnings.push(`${numbers.format(issues.negativeDuration)} negative close durations`);
    if (issues.closedWithoutDate) warnings.push(`${numbers.format(issues.closedWithoutDate)} Closed records without closure dates`);

    byId("status").textContent = `${numbers.format(totalCount)} requests loaded from Supabase` +
      (warnings.length ? `. Data quality notes: ${warnings.join(", ")}; excluded from affected calculations.` : ". No date parsing issues detected.");
    byId("alert-dot").hidden = warnings.length === 0;

    // Charts
    const boroughEntries = boroughsData.counts.map(item => [item.borough, item.count]);
    const onBoroughBarClick = name => setBoroughFilter(activeBoro === name ? "" : name);
    boroughChart(byId("borough-chart"), boroughEntries, {activeBorough: activeBoro, onSelect: onBoroughBarClick});
    boroughChart(byId("analytics-borough-chart"), boroughEntries, {activeBorough: activeBoro, onSelect: onBoroughBarClick});

    const dayEntries = trendsData.daily.map(item => [item.day, item.count]);
    dayChart(byId("day-chart"), dayEntries);
    dayChart(byId("analytics-day-chart"), dayEntries);

    const statuses = overview.statusBreakdown.map(item => [item.status, item.count]);
    donutChart(byId("status-chart"), statuses, totalCount, "Requests", STATUS_COLORS);
    buildLegend(byId("status-legend"), statuses, totalCount, STATUS_COLORS);

    renderProblemsTable(byId("problem-summary"), overview.topProblems, totalCount);

    const problemSlices = [
      ...trendsData.topProblems.map(item => [item.problem, item.count]),
      ...(trendsData.otherCount > 0 ? [["Other", trendsData.otherCount]] : []),
    ];
    donutChart(byId("analytics-problem-chart"), problemSlices, totalCount, "Requests", DONUT_COLORS);
    buildLegend(byId("analytics-problem-legend"), problemSlices, totalCount, DONUT_COLORS, name => {
      setProblemFilter(activeProb === name ? "" : name);
    });

    const resolutionEntries = boroughsData.resolutionByBorough.map(item => [
      item.borough,
      {mean: item.meanHours, count: item.closedCount},
    ]);
    resolutionChart(byId("resolution-borough-chart"), resolutionEntries);
    byId("api-error-banner").hidden = true;
  } catch (error) {
    if (seq !== overviewSeq) return;
    byId("dataset-label").textContent = "Database unavailable";
    byId("status").textContent = `Backend error: ${error.message}`;
    byId("alert-dot").hidden = false;
    byId("api-error-text").textContent = `Unable to load service request metrics from backend: ${error.message}`;
    byId("api-error-banner").hidden = false;
  }
}

async function loadRequestLog() {
  const seq = ++logSeq;
  updateFilterButtonsState();

  const tbody = byId("requests");
  renderMessageRow(tbody, 9, "Loading service requests…");

  const qs = buildQuery({
    borough: getSelectedBorough(),
    problem: getSelectedProblem(),
    agency: agencyFilter.value,
    status: statusFilter.value,
    search: searchFilter.value.trim(),
    sort: sortField,
    order: sortDirection === 1 ? "asc" : "desc",
    page: currentPage + 1,
    limit: pageSize,
  });

  try {
    const data = await apiFetch(`/api/requests${qs}`);
    if (seq !== logSeq) return;
    currentPage = Math.max(0, data.pagination.page - 1);
    renderRequestLogTable(data.items, data.pagination);
  } catch (error) {
    if (seq !== logSeq) return;
    renderMessageRow(tbody, 9, `Failed to load requests: ${error.message}`);
    byId("page-label").textContent = "Error loading records";
  }
}

async function loadReviewQueue() {
  const seq = ++reviewSeq;
  const tbody = byId("unresolved-requests");
  renderMessageRow(tbody, 8, "Loading unresolved queue…");

  const activeBoro = getSelectedBorough();
  const activeProb = getSelectedProblem();

  const queueQs = buildQuery({
    borough: activeBoro,
    problem: activeProb,
    agency: reviewAgencyFilter.value,
    status: reviewStatusFilter.value,
    search: reviewSearchFilter.value.trim(),
    sort: reviewSortSelect.value,
    page: reviewPage + 1,
    limit: reviewPageSize,
  });

  const hasSubFilters = Boolean(
    reviewAgencyFilter.value || reviewStatusFilter.value || reviewSearchFilter.value.trim() || reviewSortSelect.value !== "oldest" || reviewPage > 0
  );

  try {
    const queueData = await apiFetch(`/api/analytics/unresolved${queueQs}`);
    if (seq !== reviewSeq) return;

    reviewPage = Math.max(0, queueData.pagination.page - 1);
    renderReviewQueueTable(queueData);

    if (!hasSubFilters) {
      renderDashboardPreview(queueData.items, queueData.totalOpen, queueData.ambiguousCount);
    } else {
      const previewQs = buildQuery({borough: activeBoro, problem: activeProb, sort: "oldest", page: 1, limit: 5});
      const previewData = await apiFetch(`/api/analytics/unresolved${previewQs}`);
      if (seq === reviewSeq) {
        renderDashboardPreview(previewData.items, previewData.totalOpen, previewData.ambiguousCount);
      }
    }
  } catch (error) {
    if (seq !== reviewSeq) return;
    renderMessageRow(tbody, 8, `Failed to load review queue: ${error.message}`);
    renderMessageRow(byId("dashboard-unresolved"), 8, `Failed to load unresolved requests: ${error.message}`);
  }
}

function refreshAllViews() {
  return Promise.all([
    loadSharedAnalytics(),
    loadReviewQueue(),
    loadRequestLog(),
  ]);
}

function renderUploadHistory() {
  const tbody = byId("upload-history-body");
  if (!uploadHistory.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 5;
    cell.className = "no-data";
    cell.textContent = "No CSV uploads in this browser session yet.";
    row.append(cell);
    tbody.replaceChildren(row);
    return;
  }

  const rows = uploadHistory.map((item, idx) => {
    const row = document.createElement("tr");
    const num = document.createElement("td");
    num.className = "num-cell";
    num.textContent = String(idx + 1);

    const name = document.createElement("td");
    name.textContent = item.fileName;

    const count = document.createElement("td");
    count.className = "num-cell";
    count.textContent = item.records !== null ? numbers.format(item.records) : "—";

    const time = document.createElement("td");
    time.className = "num-cell";
    time.textContent = item.time;

    const status = document.createElement("td");
    const pill = document.createElement("span");
    pill.className = "status-pill " + (item.ok ? "pill-closed" : "pill-open");
    pill.textContent = item.ok ? "Processed" : "Failed";
    status.append(pill);

    row.append(num, name, count, time, status);
    return row;
  });
  tbody.replaceChildren(...rows);
}

function showUploadFeedback(message, isSuccess) {
  const box = byId("upload-feedback");
  box.hidden = false;
  box.className = "upload-feedback " + (isSuccess ? "is-success" : "is-error");
  box.textContent = message;
}

function openView(name) {
  if (!pageInfo[name]) return;
  activeView = name;
  if (location.hash.replace(/^#/, "") !== name) {
    history.replaceState(null, "", "#" + name);
  }
  for (const page of document.querySelectorAll("[data-page]")) {
    page.hidden = page.dataset.page !== name;
  }
  for (const button of document.querySelectorAll(".primary-nav [data-view]")) {
    if (button.dataset.view === name) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
  byId("page-title").textContent = pageInfo[name][0];
  byId("page-description").textContent = pageInfo[name][1];

  byId("filters").hidden = name !== "dashboard" && name !== "analytics";
  byId("header-actions").hidden = name === "upload";
}

window.addEventListener("hashchange", () => {
  const target = location.hash.replace(/^#/, "");
  if (pageInfo[target] && target !== activeView) openView(target);
});

function resetAllFilters() {
  for (const select of boroughSelects) select.value = "";
  for (const select of problemSelects) select.value = "";
  agencyFilter.value = "";
  statusFilter.value = "";
  searchFilter.value = "";
  reviewAgencyFilter.value = "";
  reviewStatusFilter.value = "";
  reviewSortSelect.value = "oldest";
  reviewSearchFilter.value = "";
  currentPage = 0;
  reviewPage = 0;
  refreshAllViews();
}

// Event Wiring
byId("filters").addEventListener("submit", event => event.preventDefault());
byId("filters").addEventListener("reset", event => {
  event.preventDefault();
  for (const select of boroughSelects) select.value = "";
  for (const select of problemSelects) select.value = "";
  currentPage = 0;
  reviewPage = 0;
  refreshAllViews();
});

for (const select of boroughSelects) {
  select.addEventListener("change", () => setBoroughFilter(select.value));
}
for (const select of problemSelects) {
  select.addEventListener("change", () => setProblemFilter(select.value));
}

agencyFilter.addEventListener("change", () => { currentPage = 0; loadRequestLog(); });
statusFilter.addEventListener("change", () => { currentPage = 0; loadRequestLog(); });
searchFilter.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    currentPage = 0;
    loadRequestLog();
  }, 220);
});

byId("clear-log").addEventListener("click", () => {
  for (const select of boroughSelects) select.value = "";
  for (const select of problemSelects) select.value = "";
  agencyFilter.value = "";
  statusFilter.value = "";
  searchFilter.value = "";
  currentPage = 0;
  reviewPage = 0;
  refreshAllViews();
});

reviewAgencyFilter.addEventListener("change", () => { reviewPage = 0; loadReviewQueue(); });
reviewStatusFilter.addEventListener("change", () => { reviewPage = 0; loadReviewQueue(); });
reviewSortSelect.addEventListener("change", () => { reviewPage = 0; loadReviewQueue(); });
reviewSearchFilter.addEventListener("input", () => {
  clearTimeout(reviewSearchTimer);
  reviewSearchTimer = setTimeout(() => {
    reviewPage = 0;
    loadReviewQueue();
  }, 220);
});

byId("close-details-btn").addEventListener("click", () => {
  drawerClosed = true;
  syncDrawerVisibility(true);
});

byId("toggle-details-btn").addEventListener("click", () => {
  drawerClosed = false;
  syncDrawerVisibility(Boolean(selectedRequestId));
});

byId("close-source").addEventListener("click", () => byId("source-dialog").close());
byId("about-button").addEventListener("click", () => {
  byId("info-menu").open = false;
  byId("about-dialog").showModal();
});
for (const button of document.querySelectorAll("[data-close-about]")) {
  button.addEventListener("click", () => byId("about-dialog").close());
}

byId("reset-all-button").addEventListener("click", () => {
  byId("info-menu").open = false;
  resetAllFilters();
});

const SESSION_KEY = "city311_session";

function loadSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function syncAuthMenu() {
  const session = loadSession();
  const nameEl = byId("profile-name");
  const emailEl = byId("profile-email");
  const actionLabel = byId("auth-action-label");
  if (session && session.email) {
    nameEl.textContent = session.name || "Signed-in Analyst";
    emailEl.textContent = session.email;
    actionLabel.textContent = "Sign Out";
  } else {
    nameEl.textContent = "Guest Session";
    emailEl.textContent = "Local browser review";
    actionLabel.textContent = "Sign In";
  }
}

byId("auth-action-btn").addEventListener("click", () => {
  byId("info-menu").open = false;
  const session = loadSession();
  if (session) {
    sessionStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(SESSION_KEY);
  }
  window.location.href = "signin.html";
});

syncAuthMenu();

// Alerts popover toggle
const alertsButton = byId("alerts-button");
const alertsPopover = byId("alerts-popover");
function toggleAlertsPopover(forceState) {
  const nextOpen = typeof forceState === "boolean" ? forceState : alertsPopover.hidden;
  alertsPopover.hidden = !nextOpen;
  alertsButton.setAttribute("aria-expanded", String(nextOpen));
}
alertsButton.addEventListener("click", event => {
  event.stopPropagation();
  byId("info-menu").open = false;
  toggleAlertsPopover();
});
byId("dataset-pill").addEventListener("click", event => {
  event.stopPropagation();
  byId("info-menu").open = false;
  toggleAlertsPopover();
});
document.addEventListener("click", event => {
  if (!alertsPopover.hidden && !event.target.closest(".header-menu-wrap") && !event.target.closest("#dataset-pill")) {
    toggleAlertsPopover(false);
  }
  const infoMenu = byId("info-menu");
  if (infoMenu.open && !event.target.closest("#info-menu")) {
    infoMenu.open = false;
  }
});

// Navigation triggers
for (const button of document.querySelectorAll("[data-view]")) {
  button.addEventListener("click", () => openView(button.dataset.view));
}
for (const link of document.querySelectorAll("[data-view-link]")) {
  link.addEventListener("click", event => {
    event.preventDefault();
    openView(link.dataset.viewLink);
  });
}
for (const button of document.querySelectorAll("[data-go-upload]")) {
  button.addEventListener("click", () => {
    byId("info-menu").open = false;
    openView("upload");
  });
}

byId("api-retry-btn").addEventListener("click", () => {
  byId("api-error-banner").hidden = true;
  refreshAllViews();
});

// File upload & Drag-and-drop -> POST /api/uploads/csv
async function handleUploadedFile(file) {
  if (!file) return;
  showUploadFeedback(`Uploading "${file.name}" to Supabase…`, true);
  try {
    const csvText = await file.text();
    const res = await apiFetch(`/api/uploads/csv${buildQuery({fileName: file.name})}`, {
      method: "POST",
      headers: {"Content-Type": "text/csv"},
      body: csvText,
    });

    const s = res.summary;
    const parts = [
      `${numbers.format(s.insertedCount)} new ${s.insertedCount === 1 ? "record" : "records"} inserted`,
    ];
    if (s.skippedDuplicates) parts.push(`${numbers.format(s.skippedDuplicates)} existing duplicates skipped`);
    if (s.inFileDuplicates) parts.push(`${numbers.format(s.inFileDuplicates)} in-file duplicates deduplicated`);

    uploadHistory.unshift({
      fileName: file.name,
      records: s.insertedCount,
      time: formatLocalNow(),
      ok: true,
    });
    renderUploadHistory();
    showUploadFeedback(`Uploaded "${file.name}" (${parts.join(", ")}). Refreshing views…`, true);
    await refreshAllViews();
  } catch (error) {
    uploadHistory.unshift({
      fileName: file.name,
      records: null,
      time: formatLocalNow(),
      ok: false,
    });
    renderUploadHistory();
    showUploadFeedback(`${error.message} Existing database records remain unchanged.`, false);
  }
}

uploadInput.addEventListener("change", () => {
  const file = uploadInput.files[0];
  uploadInput.value = "";
  handleUploadedFile(file);
});

dropZone.addEventListener("dragover", event => {
  event.preventDefault();
  dropZone.classList.add("is-dragover");
});

dropZone.addEventListener("dragleave", () => {
  dropZone.classList.remove("is-dragover");
});

dropZone.addEventListener("drop", event => {
  event.preventDefault();
  dropZone.classList.remove("is-dragover");
  const file = event.dataTransfer && event.dataTransfer.files[0];
  if (file) handleUploadedFile(file);
});

const initialHash = location.hash.replace(/^#/, "");
openView(pageInfo[initialHash] ? initialHash : activeView);
renderUploadHistory();
updateSortLabels();
refreshAllViews();
