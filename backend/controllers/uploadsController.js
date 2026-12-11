const { extractCsvUploadPayload } = require("../middleware/validate");
const { ingestCsv } = require("../services/requestsService");

async function uploadCsv(req, res) {
  const { csvText, fileName, mode } = extractCsvUploadPayload(req);
  const summary = await ingestCsv(csvText, fileName, mode);
  res.status(201).json({
    ok: true,
    summary,
  });
}

module.exports = {
  uploadCsv,
};
