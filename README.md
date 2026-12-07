# Siboy Price API

Simple live crypto price lookup, built to be listed on vAPI Call
(quest "List your API on vAPI", +500 pts).

- `GET /` — API info
- `GET /health` — health check
- `GET /price?symbol=BTCUSDT` — current price of one symbol
- `GET /prices?symbols=BTCUSDT,BNBUSDT` — current prices of several symbols
- `GET /openapi.json` — OpenAPI 3.0 spec (server URL filled in automatically)

Data: Binance public market feed (`data-api.binance.vision`), no key needed.
Stack: plain Node.js (>= 18), zero dependencies.

## Run locally / on a VPS

```bash
node server.js          # listens on :3000 (or $PORT)
curl localhost:3000/price?symbol=BTCUSDT
```

## Deploy on Vercel (recommended — free, stays up)

1. Push this folder to a GitHub repo.
2. In Vercel: Add New Project → import the repo.
3. Deploy. Every route is served by `api/index.js` (see `vercel.json`).
4. The public URL becomes the API base URL, e.g.
   `https://siboy-price-api.vercel.app`. Update `openapi.yaml` servers
   entry with it (the live `/openapi.json` fills it in by itself).

## List on vAPI Call

1. Open https://api.vapinetwork.ai/call/my-apis/new
2. Discover step: paste the deployed base URL as Endpoint URL
   (or the OpenAPI spec URL: `<base>/openapi.json`), then Check endpoint.
3. Describe step: name, description, price per call.
4. Payout step: payout destination.
5. Save → API goes live → quest "List your API on vAPI" completes
   automatically (+500 pts).
