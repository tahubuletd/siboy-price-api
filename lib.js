// Siboy Price API — dependency-free logic shared by the Vercel
// serverless handler (api/index.js) and the standalone server (server.js).
// Data source: Binance public API (no key needed).
//
// Paid routes (/price, /prices) are protected by x402 v2: without a valid
// payment they answer HTTP 402 with the payment offer in both the JSON
// body and the PAYMENT-REQUIRED header. Payments are USDC on Base
// (eip155:8453), verified/settled via a public facilitator (PayAI primary,
// Dexter fallback). Free routes: /, /health, /openapi.json,
// /.well-known/x402, /favicon.ico.

const BINANCE = "https://data-api.binance.vision/api/v3/ticker/price";
const BASE_URL = "https://siboy-price-api.vercel.app";
const REPO_URL = "https://github.com/tahubuletd/siboy-price-api";

// x402 payment config — decided by the owner (2026-12-08):
// $0.001 USDC per call; USDC has 6 decimals, so 1000 atomic units.
// Payout wallet: the owner's vAPI-linked EOA.
const PAY_TO = "0x4EAEbE39788456d82Fb70171f21976C491208a86";
const USDC_BASE = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const PRICE_ATOMIC = "1000"; // $0.001 USDC
const FACILITATORS = [
  process.env.FACILITATOR_URL || "https://facilitator.payai.network",
  "https://x402.dexter.cash",
];

function acceptsFor() {
  return {
    scheme: "exact",
    network: "eip155:8453",
    amount: PRICE_ATOMIC,
    asset: USDC_BASE,
    payTo: PAY_TO,
    maxTimeoutSeconds: 120,
    extra: { name: "USD Coin", version: "2" },
  };
}

function offerFor(requestUrl, description) {
  return {
    x402Version: 2,
    error: "Payment required",
    resource: {
      url: requestUrl,
      description,
      mimeType: "application/json",
      serviceName: "Siboy Price API",
    },
    accepts: [acceptsFor()],
  };
}

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Expose-Headers": "PAYMENT-REQUIRED, PAYMENT-RESPONSE",
  };
}

function respond402(offer) {
  const b64 = Buffer.from(JSON.stringify(offer), "utf8").toString("base64");
  return {
    status: 402,
    body: offer,
    headers: { ...corsHeaders(), "PAYMENT-REQUIRED": b64 },
  };
}

function json(status, body, extraHeaders) {
  return { status, body, headers: { ...corsHeaders(), ...(extraHeaders || {}) } };
}

// POST {facilitator}/verify or /settle. Tries the primary facilitator;
// on fetch failure/timeout falls back to the next. A facilitator HTTP
// response (any status) is used as-is — only transport failure falls back.
async function facilitatorCall(path, payload) {
  for (const base of FACILITATORS) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
      const res = await fetch(`${base}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      const body = await res.json().catch(() => ({}));
      return { ok: res.ok, status: res.status, body };
    } catch (e) {
      clearTimeout(timer);
      // transport failure — try the next facilitator
    }
  }
  return { ok: false, status: 0, body: { error: "facilitator unreachable" } };
}

// Guard for a paid route: 402 without payment, 400 on a malformed
// payment payload, verify → work → settle → 200 with PAYMENT-RESPONSE.
// On settlement failure the data is NOT served (502).
async function paidRoute(url, headers, description, work) {
  const offer = offerFor(url.toString(), description);
  const sig = headers["payment-signature"];
  if (!sig) return respond402(offer);
  let payment;
  try {
    payment = JSON.parse(Buffer.from(sig, "base64").toString("utf8"));
  } catch (e) {
    return json(400, { error: "Invalid payment" });
  }
  const req = {
    x402Version: 2,
    paymentPayload: payment,
    paymentRequirements: offer.accepts[0],
  };
  const v = await facilitatorCall("/verify", req);
  if (!v.ok || !v.body.isValid) return respond402(offer);
  const data = await work();
  if (data.error) return json(502, { error: data.error });
  const st = await facilitatorCall("/settle", req);
  if (!st.ok || !st.body.success) {
    return json(502, { error: "Payment settlement failed" });
  }
  const respB64 = Buffer.from(JSON.stringify(st.body), "utf8").toString("base64");
  return json(200, data.body, { "PAYMENT-RESPONSE": respB64 });
}

function spec(baseUrl) {
  const payInfo = acceptsFor();
  return {
    openapi: "3.0.3",
    info: {
      title: "Siboy Price API",
      version: "1.0.0",
      description:
        "Simple live crypto price lookup, paid $0.001 USDC per call on Base (x402). Returns the current price of a symbol from the Binance public market data feed.",
    },
    servers: [{ url: baseUrl || BASE_URL }],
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
          "x-payment-info": payInfo,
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
            "402": {
              description: "Payment required",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/PaymentRequired" },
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
          "x-payment-info": payInfo,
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
            "402": {
              description: "Payment required",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/PaymentRequired" },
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
        PaymentRequired: {
          type: "object",
          properties: {
            x402Version: { type: "integer", example: 2 },
            error: { type: "string", example: "Payment required" },
            resource: {
              type: "object",
              properties: {
                url: { type: "string" },
                description: { type: "string" },
                mimeType: { type: "string", example: "application/json" },
                serviceName: { type: "string", example: "Siboy Price API" },
              },
            },
            accepts: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  scheme: { type: "string", example: "exact" },
                  network: { type: "string", example: "eip155:8453" },
                  amount: { type: "string", example: "1000" },
                  asset: { type: "string" },
                  payTo: { type: "string" },
                  maxTimeoutSeconds: { type: "integer", example: 120 },
                },
              },
            },
          },
        },
      },
    },
  };
}

function wellKnown(baseUrl) {
  return {
    x402Version: 2,
    kind: "resource-server",
    name: "Siboy Price API",
    description: "Simple live crypto price lookup, paid $0.001 USDC per call on Base (x402).",
    resources: [
      { url: `${baseUrl}/price`, method: "GET", description: "Current price of one symbol" },
      { url: `${baseUrl}/prices`, method: "GET", description: "Current prices of several symbols" },
    ],
    docs: REPO_URL,
    updated: new Date().toISOString(),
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

// 1x1 transparent PNG (served at /favicon.ico so scanners don't warn).
const FAVICON_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=",
  "base64"
);

// Route a request. `url` is a WHATWG URL, `host` is the public base URL,
// `headers` is a lowercase-keyed header map. Returns
// { status, body, headers, contentType? } — body is a JSON-able object
// unless contentType is set, in which case body is a Buffer/string.
async function route(url, host, headers) {
  const path = url.pathname.replace(/\/$/, "") || "/";
  if (path === "/" || path === "") {
    return json(200, {
      name: "Siboy Price API",
      version: "1.0.0",
      description: "Simple live crypto price lookup from the Binance public feed. Paid routes: /price, /prices ($0.001 USDC per call, x402 on Base).",
      endpoints: ["/health", "/price?symbol=BTCUSDT", "/prices?symbols=BTCUSDT,BNBUSDT", "/openapi.json"],
    });
  }
  if (path === "/health") {
    return json(200, { status: "ok", time: new Date().toISOString() });
  }
  if (path === "/openapi.json") {
    return json(200, spec(host));
  }
  if (path === "/.well-known/x402") {
    return json(200, wellKnown(host));
  }
  if (path === "/favicon.ico") {
    return { status: 200, body: FAVICON_PNG, headers: corsHeaders(), contentType: "image/png" };
  }
  if (path === "/price") {
    const symbol = cleanSymbol(url.searchParams.get("symbol"), "BTCUSDT");
    if (!symbol) return json(400, { error: "invalid symbol" });
    return paidRoute(url, headers, "Current price of one symbol, live from Binance.", async () => {
      const r = await fetchPrices([symbol]);
      if (r.error) return { error: r.error };
      return { body: r.prices[0] };
    });
  }
  if (path === "/prices") {
    const raw = url.searchParams.get("symbols") || "BTCUSDT,BNBUSDT,ETHUSDT";
    const symbols = raw.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 10);
    const cleaned = symbols.map((s) => cleanSymbol(s));
    if (cleaned.some((s) => !s)) return json(400, { error: "invalid symbol in list" });
    return paidRoute(url, headers, "Current prices of several symbols, live from Binance.", async () => {
      const r = await fetchPrices(cleaned);
      if (r.error) return { error: r.error };
      return { body: { prices: r.prices, time: new Date().toISOString() } };
    });
  }
  return json(404, { error: "not found" });
}

module.exports = { route, spec, wellKnown, acceptsFor };
