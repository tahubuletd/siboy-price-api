// Vercel serverless entry point: every route is served by lib.js.
const { route } = require("../lib");

module.exports = async (req, res) => {
  const proto = req.headers["x-forwarded-proto"] || "https";
  const host = req.headers["x-forwarded-host"] || req.headers.host;
  const base = `${proto}://${host}`;

  // CORS preflight for browser-based x402 clients.
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "PAYMENT-SIGNATURE, Content-Type",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Expose-Headers": "PAYMENT-REQUIRED, PAYMENT-RESPONSE",
    });
    res.end();
    return;
  }

  const url = new URL(req.url, base);
  const headers = {};
  for (const [k, v] of Object.entries(req.headers || {})) headers[k.toLowerCase()] = v;
  const r = await route(url, base, headers);
  for (const [k, v] of Object.entries(r.headers || {})) res.setHeader(k, v);
  if (r.contentType) {
    res.writeHead(r.status, { "Content-Type": r.contentType });
    res.end(r.body);
  } else {
    res.status(r.status).json(r.body);
  }
};
