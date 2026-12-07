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

## Pricing (x402)

- `/price` and `/prices` are **paid: $0.001 USDC per call** on Base
  (`eip155:8453`), via x402 v2. Without payment they answer HTTP 402
  with the offer in the JSON body and the `PAYMENT-REQUIRED` header.
- Payout wallet: the owner's vAPI-linked EOA
  `0x4EAEbE39788456d82Fb70171f21976C491208a86`.
- Payments are verified/settled through a public facilitator:
  PayAI (`https://facilitator.payai.network`, primary) with Dexter
  (`https://x402.dexter.cash`) as fallback. Override with the
  `FACILITATOR_URL` env var. Note: the public `x402.org` facilitator
  does NOT settle Base mainnet (Base Sepolia only) — do not use it.
- Free routes: `/`, `/health`, `/openapi.json`, `/.well-known/x402`,
  `/favicon.ico`.
- Discovery doc: `/.well-known/x402`. OpenAPI spec: `/openapi.json`
  (each paid operation carries `x-payment-info` + a `402` response).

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
