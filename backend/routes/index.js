const express = require("express");
const healthRoutes = require("./healthRoutes");
const requestsRoutes = require("./requestsRoutes");
const uploadsRoutes = require("./uploadsRoutes");
const analyticsRoutes = require("./analyticsRoutes");

const router = express.Router();

router.use("/health", healthRoutes);
router.use("/requests", requestsRoutes);
router.use("/uploads", uploadsRoutes);
router.use("/analytics", analyticsRoutes);

module.exports = router;
