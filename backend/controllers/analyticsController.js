const { parseSharedFilters, parseUnresolvedQuery } = require("../middleware/validate");
const { getBoroughs, getOverview, getTrends, getUnresolved } = require("../services/analyticsService");

async function overview(req, res) {
  const filters = parseSharedFilters(req.query);
  const data = await getOverview(filters);
  res.json({ ok: true, ...data });
}

async function boroughs(req, res) {
  const filters = parseSharedFilters(req.query);
  const data = await getBoroughs(filters);
  res.json({ ok: true, ...data });
}

async function trends(req, res) {
  const filters = parseSharedFilters(req.query);
  const data = await getTrends(filters);
  res.json({ ok: true, ...data });
}

async function unresolved(req, res) {
  const options = parseUnresolvedQuery(req.query);
  const data = await getUnresolved(options, options);
  res.json({ ok: true, ...data });
}

module.exports = {
  overview,
  boroughs,
  trends,
  unresolved,
};
