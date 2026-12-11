const { checkDatabaseConnectivity } = require("../config/supabase");
const AppError = require("../utils/appError");

async function getHealth(req, res) {
  try {
    const db = await checkDatabaseConnectivity();
    res.json({
      ok: true,
      service: "city-311-api",
      timestamp: new Date().toISOString(),
      database: db,
    });
  } catch (error) {
    console.error("[Health Check Failed]", error?.message || error);
    throw new AppError(503, "Backend is running, but Supabase database check failed.", "DATABASE_UNAVAILABLE");
  }
}

module.exports = {
  getHealth,
};
