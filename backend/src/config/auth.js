if (process.env.NODE_ENV === "production" && !process.env.JWT_SECRET) {
  throw new Error("JWT_SECRET environment variable must be set in production.")
}

const JWT_SECRET =
  process.env.JWT_SECRET ||
  "REMOTE_EXAM_DEVELOPMENT_SECRET_CHANGE_IN_PRODUCTION"

const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "8h"

const ENABLE_DEMO_MODE =
  process.env.NODE_ENV !== "production" &&
  process.env.ENABLE_DEMO_MODE === "true"

module.exports = {
  JWT_SECRET,
  JWT_EXPIRES_IN,
  ENABLE_DEMO_MODE,
}
