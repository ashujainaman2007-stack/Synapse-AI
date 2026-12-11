const express = require("express");
const { boroughs, overview, trends, unresolved } = require("../controllers/analyticsController");

const router = express.Router();
router.get("/overview", overview);
router.get("/boroughs", boroughs);
router.get("/trends", trends);
router.get("/unresolved", unresolved);

module.exports = router;
