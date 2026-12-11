const { parseRequestsQuery } = require("../middleware/validate");
const { getRequestById, listRequests } = require("../services/requestsService");

async function getRequests(req, res) {
  const params = parseRequestsQuery(req.query);
  const result = await listRequests(params);
  res.json({
    ok: true,
    ...result,
  });
}

async function getRequest(req, res) {
  const item = await getRequestById(req.params.id);
  res.json({
    ok: true,
    item,
  });
}

module.exports = {
  getRequests,
  getRequest,
};
