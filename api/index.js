// Vercel serverless entry point: every route is served by lib.js.
const { route } = require("../lib");

module.exports = async (req, res) => {
  const proto = req.headers["x-forwarded-proto"] || "https";
  const host = req.headers["x-forwarded-host"] || req.headers.host;
  const url = new URL(req.url, `${proto}://${host}`);
  const r = await route(url, `${proto}://${host}`);
  res.status(r.status).json(r.body);
};
