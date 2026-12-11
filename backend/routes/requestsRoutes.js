const express = require("express");
const { getRequest, getRequests } = require("../controllers/requestsController");

const router = express.Router();
router.get("/", getRequests);
router.get("/:id", getRequest);

module.exports = router;
