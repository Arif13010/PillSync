# PillSync Stateless Proxy (Cloudflare Worker)

Stateless proxy for PillSync's three Gemini endpoints so **end users never have to enter a Gemini API key**, while keeping `GEMINI_API_KEY` out of the Android APK and web bundle.

Reuses [`../src/services/geminiPrompts.ts`](../src/services/geminiPrompts.ts) directly (single source of truth for the two-pass clinical OCR prompt, schemas, and model fallback chain).

## Privacy (DPDP Act 2023)

- Zero storage: no KV, D1, R2, or database writes.
- Zero content logging: structured logs record only route path, HTTP status, model name, and latency — never prescription images, medicine names, patient info, or prompts.
- Responses include `Cache-Control: no-store`.

## Protections Included

- Native Cloudflare Workers `ratelimits` bindings (`10 req/60s` per IP for OCR, `30 req/60s` per IP for translate/food timing).
- Bounded streaming request body limits (`14 MB` OCR, `256 KB` translate, `32 KB` food timing).
- Configurable CORS allowlist via `ALLOWED_ORIGINS` in `wrangler.jsonc`.
- Secret management via Wrangler (`GEMINI_API_KEY` is never committed or bundled).

## Deploy in 4 Commands

```bash
cd worker
npm install
npx wrangler login
npx wrangler secret put GEMINI_API_KEY
npx wrangler deploy
```

Wrangler will output your Worker URL, e.g. `https://pillsync-proxy.<your-subdomain>.workers.dev`.

## Wire PillSync Web / Android APK to the Proxy

1. Verify health:
   ```bash
   curl https://pillsync-proxy.<your-subdomain>.workers.dev/api/health
   ```
   Confirm `"hasGeminiKey": true`.

2. Set `VITE_PILLSYNC_SERVER_URL` in the root `.env.local` (or CI build env) and rebuild:
   ```env
   VITE_PILLSYNC_SERVER_URL="https://pillsync-proxy.<your-subdomain>.workers.dev"
   ```
   ```bash
   cd ..
   npm run build
   npx cap sync android
   ```

3. For public Play Store launches, tighten `ALLOWED_ORIGINS` in `wrangler.jsonc` (e.g. `"https://localhost,capacitor://localhost,https://your-web-domain"`) and redeploy. You can also layer Cloudflare Turnstile (web) or Google Play Integrity verification (Android) later if traffic grows.
