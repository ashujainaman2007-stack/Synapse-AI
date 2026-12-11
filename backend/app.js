const express = require("express");
const cors = require("cors");
const env = require("./config/env");
const apiRoutes = require("./routes");
const AppError = require("./utils/appError");
const { apiNotFound, errorHandler } = require("./middleware/errorHandler");

function isAllowedOrigin(origin) {
  if (!origin) return true;
  if (env.corsOrigins.includes(origin)) return true;
  if (env.nodeEnv !== "production" && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) {
    return true;
  }
  return false;
}

const app = express();

app.disable("x-powered-by");

app.use(
  cors({
    origin(origin, callback) {
      if (isAllowedOrigin(origin)) {
        callback(null, true);
      } else {
        callback(new AppError(403, "Origin not allowed by CORS.", "CORS_FORBIDDEN"));
      }
    },
    methods: ["GET", "POST", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

app.use(express.json({ limit: "50mb" }));
app.use(express.text({ type: ["text/csv", "text/plain"], limit: "50mb" }));

// Block encoded or literal dotfiles (including .env) and traversal segments before static serving
app.use((req, res, next) => {
  let decodedPath = req.path;
  try {
    decodedPath = decodeURIComponent(req.path);
  } catch {
    return res.status(400).json({
      ok: false,
      error: { code: "INVALID_PATH", message: "Malformed request path." },
    });
  }
  if (/\/\./.test(decodedPath) || /(?:^|\/)\.\.(?:\/|$)/.test(decodedPath)) {
    return res.status(404).end();
  }
  return next();
});

app.use("/api", apiRoutes);
app.use("/api", apiNotFound);

app.use(
  express.static(env.frontendDir, {
    dotfiles: "deny",
    index: "index.html",
  })
);

app.use(errorHandler);

module.exports = app;
