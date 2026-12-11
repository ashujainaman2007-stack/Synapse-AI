const express = require("express");
const { uploadCsv } = require("../controllers/uploadsController");

const router = express.Router();
router.post("/csv", uploadCsv);

module.exports = router;
