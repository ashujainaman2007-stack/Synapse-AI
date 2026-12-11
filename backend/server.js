const env = require("./config/env");
const app = require("./app");

const server = app.listen(env.port, "127.0.0.1", () => {
  console.log(`City 311 backend & dashboard running at http://127.0.0.1:${env.port}`);
  console.log(`Health check: http://127.0.0.1:${env.port}/api/health`);
});

function shutdown(signal) {
  console.log(`Received ${signal}, shutting down server...`);
  server.close(() => {
    process.exit(0);
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
