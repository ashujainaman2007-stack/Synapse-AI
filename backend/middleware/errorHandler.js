const env = require("../config/env");

function apiNotFound(req, res) {
  res.status(404).json({
    ok: false,
    error: {
      code: "NOT_FOUND",
      message: `Route ${req.method} ${req.originalUrl} does not exist.`,
    },
  });
}

function sanitizeErrorMessage(message) {
  if (!message || typeof message !== "string") return "An unexpected server error occurred.";
  return message
    .replace(/https?:\/\/[a-z0-9-]+\.supabase\.co/gi, "[supabase-url]")
    .replace(/sb_[a-z0-9_-]+/gi, "[redacted]")
    .replace(/eyJ[a-zA-Z0-9._-]+/g, "[redacted]");
}

function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  if (err && err.type === "entity.too.large") {
    return res.status(413).json({
      ok: false,
      error: {
        code: "PAYLOAD_TOO_LARGE",
        message: "Request body exceeds the 50 MB limit.",
      },
    });
  }

  if (err && err instanceof SyntaxError && "body" in err) {
    return res.status(400).json({
      ok: false,
      error: {
        code: "INVALID_JSON",
        message: "Malformed JSON request body.",
      },
    });
  }

  const statusCode = err && Number.isInteger(err.statusCode) ? err.statusCode : 500;
  const code = err && err.code ? err.code : "INTERNAL_SERVER_ERROR";
  const isOperational = Boolean(err && err.isOperational);

  if (statusCode >= 500) {
    console.error(`[API Error ${statusCode}]`, req.method, req.originalUrl, err?.code || "", err?.message || err);
  }

  const publicMessage = isOperational
    ? sanitizeErrorMessage(err.message)
    : "Internal server error. Please check server logs for details.";

  return res.status(statusCode).json({
    ok: false,
    error: {
      code,
      message: publicMessage,
      ...(env.nodeEnv === "development" && !isOperational ? { hint: sanitizeErrorMessage(err?.message) } : {}),
    },
  });
}

module.exports = {
  apiNotFound,
  errorHandler,
};
