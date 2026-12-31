# WordPress / WooCommerce Setup for Headless Zibal.ir (Zero-Downtime Canary Rollout)

This document outlines the setup required on WordPress / WooCommerce for the Nuxt-native headless checkout with **Zibal.ir** (direct IPG REST API v1 — no third-party WooCommerce Zibal plugin required), including safe **dual-gateway canary rollout** alongside existing BitPay.ir.

---

## 1. Install Companion MU-Plugins

Copy all PHP files in this directory to `wp-content/mu-plugins/` on your WordPress instance (e.g. Liara):

1. **`headless-checkout-api.php`**
   - Provides `POST /wp-json/headless-checkout/v1/order` with dual-gateway routing:
     - Defaults safely to `bitpay` unless `HEADLESS_PAYMENT_GATEWAY` is set to `'zibal'`.
     - Routes specific test mobile numbers (`ZIBAL_TEST_PHONES`) to Zibal while live shoppers remain on BitPay.
   - Provides `POST /wp-json/headless-checkout/v1/zibal-verify` for server-to-server callback verification (`POST https://gateway.zibal.ir/v1/verify` + amount/stale-token/cancelled-order checks) called by Nuxt's `/api/payment/callback`.
   - Enforces Zibal limits (`1,000`–`1,000,000,000` Rials / 100 Tomans – 100 Million Tomans) and BitPay limits (`50,000`–`400,000,000` Rials / 5,000 Tomans – 40 Million Tomans).

2. **`nuxt-payment-redirect.php`**
   - Keeps WordPress dedicated to the admin panel, restores headless carts when needed, rewrites WooCommerce return/cancel URLs back to Nuxt (`/payment/success` and `/payment/failed`), and preserves legacy BitPay callback guards during migration.
   - Ensures WooCommerce "Coming Soon" exclusions work correctly.

3. **`headless-admin-api.php`**
   - Provides the internal `/wp-json/headless-admin/v1/*` endpoints for the Nuxt Headless Admin Portal (`/admin`).
   - Authenticates WordPress `administrator` / `shop_manager` accounts and supports full Product/Variation/Media CRUD, Order Status management, `_zibal_track_id` & legacy `_bitpay_id_get` display, and `_post_tracking_code` updates.

4. **`post-tracking-metabox.php`**
   - Adds the Postal / Tipax tracking code metabox in `wp-admin` orders (`_post_tracking_code`).

---

## 2. Configure `wp-config.php` (or Liara Environment Variables)

### Phase A — Canary Testing (Zero Impact on Live Shoppers)

Keep live customers on BitPay while routing **only your phone number** to Zibal:

```php
// The origin of your Nuxt storefront
define('NUXT_SITE_URL', 'https://shahrsismoony.ir');

// Gateway rollout switch: 'bitpay' (safe default) or 'zibal'
define('HEADLESS_PAYMENT_GATEWAY', 'bitpay');

// Canary allowlist: only checkouts with these mobile numbers use Zibal while default is 'bitpay'
// Accepts comma-separated Iranian numbers, e.g. '09121234567' or '09121234567,09359876543'
define('ZIBAL_TEST_PHONES', '0912xxxxxxx');

// Zibal.ir IPG Merchant ID (from your Zibal dashboard; never commit to Git)
define('ZIBAL_MERCHANT_ID', 'YOUR_ZIBAL_MERCHANT_ID');

// Set true to test against Zibal's built-in sandbox ("zibal"), false for your real Merchant ID
define('ZIBAL_SANDBOX', false);

// Shared secret for headless checkout (must match NUXT_HEADLESS_CHECKOUT_SECRET in Nuxt)
define('HEADLESS_CHECKOUT_SECRET', 'YOUR_CHECKOUT_SECRET_AT_LEAST_32_CHARS');

// Dedicated shared secret for the Headless Admin REST API (required, min 32 chars;
// must match NUXT_HEADLESS_ADMIN_SECRET in Nuxt and be distinct from HEADLESS_CHECKOUT_SECRET)
define('HEADLESS_ADMIN_SECRET', 'YOUR_DEDICATED_ADMIN_SECRET_AT_LEAST_32_CHARS');
```

### Phase B — Full Cutover (Instant 1-Line Switch & 5-Second Rollback)

Once your live canary payment succeeds end-to-end, switch all shoppers to Zibal:

```php
define('HEADLESS_PAYMENT_GATEWAY', 'zibal');
```

In-flight BitPay transactions automatically continue verifying through `/api/payment/callback` (which auto-detects Zibal `trackId` vs BitPay `id_get`/`trans_id`). To roll back immediately if needed, set `HEADLESS_PAYMENT_GATEWAY` back to `'bitpay'`.

> **Alternative (Liara Env Vars):** `headless-checkout-api.php` also reads `HEADLESS_PAYMENT_GATEWAY`, `ZIBAL_TEST_PHONES`, `ZIBAL_MERCHANT_ID`, and `ZIBAL_SANDBOX` from environment variables (`getenv(...)`) if they are not defined in `wp-config.php`.

> **Note (Nuxt env):** Also configure a separate `NUXT_ADMIN_SESSION_SECRET` (min 32 chars, distinct from both WordPress shared secrets) to sign admin session cookies. Generate each secret with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

---

## 3. Zibal Dashboard Checklist

In your [Zibal.ir](https://zibal.ir) merchant panel:

1. **Registered Domain:** Confirm your gateway's registered domain matches your Nuxt storefront domain (`https://shahrsismoony.ir`), because Zibal validates that `callbackUrl` (`https://shahrsismoony.ir/api/payment/callback`) belongs to the registered website.
2. **IP Whitelist (if enabled):** Because `/v1/request` and `/v1/verify` are sent from your WordPress server, either leave IP restriction disabled or whitelist your WordPress server's outbound IP on Liara (otherwise Zibal returns error code `115`).
3. **Gateway Active:** Ensure the gateway status is active and the contract is signed (otherwise Zibal returns error code `103`).

---

## 4. WooCommerce REST API (Read-Only)

Used by Nuxt's `/api/payment/verify` endpoint to confirm order status on the `/payment/success` screen.

In WordPress admin:
**WooCommerce → Settings → Advanced → REST API → Add key**:
- Description: `Nuxt payment verify`
- Permissions: **Read**

Ensure `NUXT_WC_CONSUMER_KEY` and `NUXT_WC_CONSUMER_SECRET` in Nuxt match this API key.
