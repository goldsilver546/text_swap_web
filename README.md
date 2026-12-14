# TextSwap — AI Font Matching & In-Image Text Replacement

TextSwap detects typography inside your own posters, café menus, flyers, and marketing graphics and replaces selected words while preserving the layout, ink color, alignment, texture, and surface perspective.

## Key Features

- **Responsive Drag-to-Select Editor**: Draw up to 4 selection boxes with pointer events (`requestAnimationFrame`, `%` coordinates), auto-OCR original word detection, two-way `Left / Top / Width / Height %` precision inputs, and plain-language `"Describe edit"` instruction mode.
- **Font Matching & Manual Override (`/api/analyze`)**: Returns top font candidates, confidence scores, classification (`serif`, `sans`, `display`, `mono`), weight, italics, all-caps, tracking, line-height, colors, alignment, and 4-point perspective homography quad, with bundled free font alternatives (`@fontsource/*`).
- **Word-Wrap, Homography & Mask Preservation (`/api/edit`)**:
  - Exemplar patch inpainting (plus optional `HF_TOKEN` open-source SDXL hook) strictly inside the expanded mask.
  - Greedy word-wrap with real canvas metrics, proportional scaling down to 85%, safe downward expansion, and collision warnings with shorter-text suggestions.
  - Projective 2D homography warping and pixel-exact preservation outside all masks.
  - Post-edit OCR verification (up to 2 retries) with automatic credit refund on mismatch.
- **Multi-Resolution & Multi-Format Export (`Original`, `HD 1280`, `Full HD 1920`, `4K 3840` · `PNG / JPG / WebP`)**:
  - Re-renders crisp vector typography at the target export resolution while upscaling the underlying canvas cleanly.
  - Embeds `"edited with AI - Content Credentials provenance"` EXIF metadata in every output.
  - Saves up to 6 recent results per account (`recent_images`).
- **Accounts, Credits & Safeguards**:
  - Signing up awards **20 free credits (1 free edit)** with no card required.
  - One-time credit packs (`Starter Pack`: $9 / 100 credits, `Studio Pack`: $35 / 500 credits) with zero recurring subscriptions.
  - Automated upload document safety screening (`/api/screen-document`) blocks editing on certificates, diplomas, transcripts, government IDs, receipts, invoices, bank statements, and legal contracts while keeping font detection accessible.

---

## Environments & Configuration

TextSwap separates `local`, `staging`, and `production` via environment variables:

| Variable | Description | Local Default |
|---|---|---|
| `NODE_ENV` | `development` or `production` | `development` |
| `APP_ENV` | `local`, `staging`, or `production` | `local` |
| `PORT` | HTTP server port | `3000` |
| `SQLITE_PATH` | SQLite database file path (`users`, `payments`, `credit_transactions`, `recent_images`, `audit_logs`) | `.data/textswap.db` |
| `SESSION_SECRET` | HMAC secret for signing session Bearer tokens | Random per-boot in dev |
| `PAYMENT_WEBHOOK_SECRET` | HMAC-SHA256 secret used to verify `x-textswap-signature` webhooks | `whsec_sandbox_textswap_local_dev` (non-prod) |
| `GEMINI_API_KEY` | Optional Gemini Vision key (gracefully falls back to open-source Tesseract + pixel CV) | — |
| `HF_TOKEN` | Optional Hugging Face token for SDXL inpainting | — |

### Environment Rules
- **Payment Mode**: Automatically uses **`sandbox`** in `local` and `staging`. Switches to **`live`** ONLY when both `NODE_ENV=production` and `APP_ENV=production`.
- **Dev Tools & Endpoints (`/api/dev/*`, `/api/auth/dev-login`)**: Strictly active ONLY when `NODE_ENV !== 'production'`. Any call to `/api/dev/grant-credits` in production returns `403 Forbidden`.

---

## Seeded Test Accounts (Non-Production Only)

When running in `local` or `staging`, SQLite automatically seeds 3 test accounts (password for manual login: `TextSwapDemo!2026`, or switch instantly via the bottom-right **Dev Tools** button):

| Email | Role | Starting Credits | Purpose |
|---|---|---|---|
| `zero@textswap.test` | `user` | `0` | Test insufficient-credit blocking & credit pack purchase |
| `starter@textswap.test` | `user` | `20` | Test 1 free standard edit & automatic OCR refund |
| `tester@textswap.test` | `tester` | `1000` | Test 4K exports, `/api/dev/grant-credits`, and audit log viewer |

---

## Testing Sandbox Payments & Idempotent Webhooks

### Option A — Via the Browser UI (Recommended)
1. Click the bottom-right **Dev Tools** drawer and select `zero@textswap.test` (0 credits) or register a new account (20 free credits).
2. Click **Sign in / Account -> Buy credits** (or **Choose Starter Pack** in Pricing).
3. Click **Pay once — no subscription** to initialize a `pending` sandbox checkout (`sbx_...`).
4. In the **Sandbox payment ready** panel, click **Approve sandbox payment** (or **Simulate failure**).
   - This sends a server-signed HMAC-SHA256 webhook through the verification pipeline, updates the `payments` table to `paid`, grants credits once, and lists the transaction.

### Option B — Direct Signed Webhook Verification via `curl`
1. Sign in via `/api/auth/login` or `/api/auth/dev-login` and create a checkout via `POST /api/payments/checkout` to get `providerPaymentId` (e.g. `sbx_a1b2c3d4`).
2. Generate the HMAC signature over the exact JSON body using your `PAYMENT_WEBHOOK_SECRET` (default `whsec_sandbox_textswap_local_dev`):
   ```bash
   BODY='{"eventId":"evt_manual_001","providerPaymentId":"sbx_a1b2c3d4","status":"paid"}'
   SIG="sha256=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac 'whsec_sandbox_textswap_local_dev' | awk '{print $2}')"

   curl -X POST http://localhost:3000/api/payments/webhook \
     -H "Content-Type: application/json" \
     -H "x-textswap-signature: $SIG" \
     -d "$BODY"
   ```
3. Run the **same** `curl` command a second time (or send a new `eventId` with the same `providerPaymentId`):
   - The server verifies the signature with `crypto.timingSafeEqual`, detects the existing transaction, responds with `"duplicate": true`, and guarantees credits are **never granted twice**.

---

## Running Automated Tests & Build Checks

```bash
# Run all unit & integration tests (upload limits, layout/homography, safety, billing webhooks, auto-refunds, metadata)
npx tsx --test src/utils/uploadValidation.test.ts src/lib/stage234.test.ts src/lib/stage5678.test.ts

# Typecheck & production bundle check
npm run lint
npm run build
```
