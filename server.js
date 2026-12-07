// Standalone Node server (for plain VPS / Altare). Run: node server.js
// Listens on PORT (default 3000).
const http = require("http");
const { route } = require("./lib");

const port = Number(process.env.PORT || 3000);

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const host = `http://${req.headers.host || `localhost:${port}`}`;
    const r = await route(url, host);
    res.writeHead(r.status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(r.body));
  } catch (e) {
    res.writeHead(500, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: String(e && e.message ? e.message : e) }));
  }
});

server.listen(port, "0.0.0.0", () => {
  console.log(`Siboy Price API listening on :${port}`);
});
