// Standalone Node server (for plain VPS / Altare). Run: node server.js
// Listens on PORT (default 3000).
const http = require("http");
const { route } = require("./lib");

const port = Number(process.env.PORT || 3000);

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const host = `http://${req.headers.host || `localhost:${port}`}`;
    const headers = {};
    for (const [k, v] of Object.entries(req.headers || {})) headers[k.toLowerCase()] = v;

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

    const r = await route(url, host, headers);
    const outHeaders = { ...(r.headers || {}) };
    if (r.contentType) outHeaders["Content-Type"] = r.contentType;
    else outHeaders["Content-Type"] = "application/json";
    res.writeHead(r.status, outHeaders);
    res.end(r.contentType ? r.body : JSON.stringify(r.body));
  } catch (e) {
    res.writeHead(500, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: String(e && e.message ? e.message : e) }));
  }
});

server.listen(port, "0.0.0.0", () => {
  console.log(`Siboy Price API listening on :${port}`);
});
