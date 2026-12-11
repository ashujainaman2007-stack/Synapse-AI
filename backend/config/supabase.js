const { createClient } = require("@supabase/supabase-js");
const env = require("./env");

const supabase = createClient(env.supabaseUrl, env.supabaseKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
});

async function checkDatabaseConnectivity() {
  const start = Date.now();
  const { count, error } = await supabase
    .from("service_requests")
    .select("id", { count: "exact", head: true });

  if (error) {
    throw new Error("Database connectivity check failed.");
  }

  return {
    connected: true,
    table: "public.service_requests",
    totalRows: typeof count === "number" ? count : 0,
    latencyMs: Date.now() - start,
  };
}

module.exports = {
  supabase,
  checkDatabaseConnectivity,
};
