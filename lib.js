// Siboy Price API — dependency-free logic shared by the Vercel
// serverless handler (api/index.js) and the standalone server (server.js).
// Data source: Binance public API (no key needed).

const BINANCE = "https://data-api.binance.vision/api/v3/ticker/price";

function spec(baseUrl) {
  return {
    openapi: "3.0.3",
    info: {
      title: "Siboy Price API",
      version: "1.0.0",
      description:
        "Simple live crypto price lookup. Returns the current price of a symbol from the Binance public market data feed. No API key required to call.",
    },
    servers: [{ url: baseUrl || "https://REPLACE-WITH-DEPLOYED-URL" }],
    paths: {
      "/": {
        get: {
          summary: "API info",
          operationId: "getInfo",
          responses: {
            "200": {
              description: "API information",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/Info" },
                },
              },
            },
          },
        },
      },
      "/health": {
        get: {
          summary: "Health check",
          operationId: "getHealth",
          responses: {
            "200": {
              description: "Service is up",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/Health" },
                },
              },
            },
          },
        },
      },
      "/price": {
        get: {
          summary: "Current price of one symbol",
          operationId: "getPrice",
          parameters: [
            {
              name: "symbol",
              in: "query",
              required: false,
              description: "Trading pair symbol, e.g. BTCUSDT. Defaults to BTCUSDT.",
              schema: { type: "string", default: "BTCUSDT", example: "BTCUSDT" },
            },
          ],
          responses: {
            "200": {
              description: "Current price",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/Price" },
                },
              },
            },
            "400": { description: "Invalid symbol" },
            "502": { description: "Upstream price feed unavailable" },
          },
        },
      },
      "/prices": {
        get: {
          summary: "Current prices of several symbols",
          operationId: "getPrices",
          parameters: [
            {
              name: "symbols",
              in: "query",
              required: false,
              description: "Comma-separated symbols, e.g. BTCUSDT,BNBUSDT. Defaults to BTCUSDT,BNBUSDT,ETHUSDT. Max 10.",
              schema: { type: "string", default: "BTCUSDT,BNBUSDT,ETHUSDT", example: "BTCUSDT,BNBUSDT" },
            },
          ],
          responses: {
            "200": {
              description: "Current prices",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/Prices" },
                },
              },
            },
            "400": { description: "Invalid symbol in list" },
            "502": { description: "Upstream price feed unavailable" },
          },
        },
      },
    },
    components: {
      schemas: {
        Info: {
          type: "object",
          properties: {
            name: { type: "string", example: "Siboy Price API" },
            version: { type: "string", example: "1.0.0" },
            description: { type: "string" },
            endpoints: { type: "array", items: { type: "string" } },
          },
        },
        Health: {
          type: "object",
          properties: {
            status: { type: "string", example: "ok" },
            time: { type: "string", format: "date-time" },
          },
        },
        Price: {
          type: "object",
          properties: {
            symbol: { type: "string", example: "BTCUSDT" },
            price: { type: "string", example: "45926.22" },
            price_usd: { type: "number", example: 45926.22 },
            source: { type: "string", example: "binance" },
            time: { type: "string", format: "date-time" },
          },
        },
        Prices: {
          type: "object",
          properties: {
            prices: { type: "array", items: { $ref: "#/components/schemas/Price" } },
            time: { type: "string", format: "date-time" },
          },
        },
      },
    },
  };
}

function cleanSymbol(raw, fallback) {
  const s = String(raw || fallback || "").trim().toUpperCase();
  if (!/^[A-Z0-9]{3,20}$/.test(s)) return null;
  return s;
}

async function fetchPrices(symbols) {
  const out = [];
  for (const symbol of symbols) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    try {
      const res = await fetch(
        `${BINANCE}?symbol=${encodeURIComponent(symbol)}`,
        { signal: ctrl.signal }
      );
      if (!res.ok) return { error: `upstream ${res.status} for ${symbol}` };
      const data = await res.json();
      out.push({
        symbol: data.symbol,
        price: data.price,
        price_usd: Number(data.price),
        source: "binance",
        time: new Date().toISOString(),
      });
    } catch (e) {
      return { error: `upstream failed for ${symbol}: ${e.message}` };
    } finally {
      clearTimeout(timer);
    }
  }
  return { prices: out };
}

// Route a request. `url` is a WHATWG URL, `host` is the public base URL
// for the OpenAPI servers entry. Returns { status, body }.
async function route(url, host) {
  const path = url.pathname.replace(/\/$/, "") || "/";
  if (path === "/" || path === "") {
    return {
      status: 200,
      body: {
        name: "Siboy Price API",
        version: "1.0.0",
        description: "Simple live crypto price lookup from the Binance public feed.",
        endpoints: ["/health", "/price?symbol=BTCUSDT", "/prices?symbols=BTCUSDT,BNBUSDT", "/openapi.json"],
      },
    };
  }
  if (path === "/health") {
    return { status: 200, body: { status: "ok", time: new Date().toISOString() } };
  }
  if (path === "/openapi.json") {
    return { status: 200, body: spec(host) };
  }
  if (path === "/price") {
    const symbol = cleanSymbol(url.searchParams.get("symbol"), "BTCUSDT");
    if (!symbol) return { status: 400, body: { error: "invalid symbol" } };
    const r = await fetchPrices([symbol]);
    if (r.error) return { status: 502, body: { error: r.error } };
    return { status: 200, body: r.prices[0] };
  }
  if (path === "/prices") {
    const raw = url.searchParams.get("symbols") || "BTCUSDT,BNBUSDT,ETHUSDT";
    const symbols = raw.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 10);
    const cleaned = symbols.map((s) => cleanSymbol(s));
    if (cleaned.some((s) => !s)) return { status: 400, body: { error: "invalid symbol in list" } };
    const r = await fetchPrices(cleaned);
    if (r.error) return { status: 502, body: { error: r.error } };
    return { status: 200, body: { prices: r.prices, time: new Date().toISOString() } };
  }
  return { status: 404, body: { error: "not found" } };
}

module.exports = { route, spec };
