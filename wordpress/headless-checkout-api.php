<?php
/**
 * Plugin Name: Headless Checkout REST API (Zibal & BitPay Canary Bridge)
 * Description: Creates or reuses WooCommerce orders from headless cart session and initiates payment via Zibal.ir or BitPay.ir with safe canary rollout (HEADLESS_PAYMENT_GATEWAY + ZIBAL_TEST_PHONES), idempotency, and server-to-server Zibal verification.
 * Version: 2.1.0
 */

if (!defined('ABSPATH')) {
    exit;
}

if (!defined('HEADLESS_ZIBAL_MIN_AMOUNT_RIALS')) {
    define('HEADLESS_ZIBAL_MIN_AMOUNT_RIALS', 1000); // 100 Tomans = 1,000 Rials
}

if (!defined('HEADLESS_ZIBAL_MAX_AMOUNT_RIALS')) {
    define('HEADLESS_ZIBAL_MAX_AMOUNT_RIALS', 1000000000); // 100 Million Tomans = 1,000,000,000 Rials
}

if (!defined('HEADLESS_BITPAY_MIN_AMOUNT_RIALS')) {
    define('HEADLESS_BITPAY_MIN_AMOUNT_RIALS', 50000); // 5,000 Tomans = 50,000 Rials
}

if (!defined('HEADLESS_BITPAY_MAX_AMOUNT_RIALS')) {
    define('HEADLESS_BITPAY_MAX_AMOUNT_RIALS', 400000000); // 40 Million Tomans = 400,000,000 Rials
}

add_action('rest_api_init', function () {
    register_rest_route('headless-checkout/v1', '/order', [
        'methods'             => 'POST',
        'callback'            => 'headless_checkout_create_order',
        'permission_callback' => 'headless_checkout_verify_secret',
    ]);

    register_rest_route('headless-checkout/v1', '/zibal-verify', [
        'methods'             => 'POST',
        'callback'            => 'headless_checkout_verify_zibal',
        'permission_callback' => 'headless_checkout_verify_secret',
    ]);
});

function headless_checkout_verify_secret(WP_REST_Request $request) {
    $secret  = $request->get_header('X-Checkout-Secret');
    $defined = defined('HEADLESS_CHECKOUT_SECRET') ? HEADLESS_CHECKOUT_SECRET : '';
    if (empty($defined) || empty($secret) || !hash_equals($defined, $secret)) {
        return new WP_Error('unauthorized', 'Invalid checkout secret', ['status' => 401]);
    }
    return true;
}

/**
 * Normalizes an Iranian mobile number to 11-digit 09xxxxxxxxx format.
 */
function headless_normalize_iran_mobile($raw_phone) {
    $persian = ['۰','۱','۲','۳','۴','۵','۶','۷','۸','۹'];
    $arabic  = ['٠','١','٢','٣','٤','٥','٦','٧','٨','٩'];
    $english = ['0','1','2','3','4','5','6','7','8','9'];

    $phone = str_replace($persian, $english, (string) $raw_phone);
    $phone = str_replace($arabic, $english, $phone);
    $phone = preg_replace('/\D+/', '', $phone);

    if (substr($phone, 0, 2) === '98' && strlen($phone) === 12) {
        $phone = '0' . substr($phone, 2);
    } elseif (strlen($phone) === 10 && substr($phone, 0, 1) === '9') {
        $phone = '0' . $phone;
    }

    return $phone;
}

/**
 * Resolves which payment gateway ('zibal' or 'bitpay') should handle this checkout.
 *
 * Safe-by-default canary logic:
 *  - Reads HEADLESS_PAYMENT_GATEWAY (wp-config.php constant or env var). Defaults to 'bitpay'
 *    so deploying code never unexpectedly switches live shoppers before verification.
 *  - When HEADLESS_PAYMENT_GATEWAY is 'zibal', all checkouts use Zibal.
 *  - When HEADLESS_PAYMENT_GATEWAY is 'bitpay', shoppers whose billing phone matches an entry
 *    in ZIBAL_TEST_PHONES (comma/space/semicolon-separated) are routed to Zibal for safe live
 *    canary testing while all other shoppers remain on BitPay.
 */
function headless_resolve_payment_gateway($normalized_phone) {
    $default_raw = defined('HEADLESS_PAYMENT_GATEWAY')
        ? (string) HEADLESS_PAYMENT_GATEWAY
        : (string) getenv('HEADLESS_PAYMENT_GATEWAY');

    $default_gateway = strtolower(trim($default_raw));
    if ($default_gateway === 'zibal') {
        return 'zibal';
    }

    $test_phones_raw = defined('ZIBAL_TEST_PHONES')
        ? (string) ZIBAL_TEST_PHONES
        : (string) getenv('ZIBAL_TEST_PHONES');

    if (trim($test_phones_raw) !== '' && $normalized_phone !== '') {
        $entries = preg_split('/[\s,;]+/', trim($test_phones_raw)) ?: [];
        foreach ($entries as $entry) {
            if ($entry === '') {
                continue;
            }
            if (headless_normalize_iran_mobile($entry) === $normalized_phone) {
                return 'zibal';
            }
        }
    }

    return 'bitpay';
}

/**
 * Resolves Zibal gateway configuration.
 *
 * Priority:
 *  1. ZIBAL_SANDBOX constant or env var -> uses Zibal's official test merchant ('zibal').
 *  2. ZIBAL_MERCHANT_ID constant in wp-config.php.
 *  3. ZIBAL_MERCHANT_ID environment variable (e.g. Liara env vars).
 *  4. Fallback to WooCommerce Zibal plugin settings if installed.
 */
function headless_zibal_get_config() {
    $sandbox_raw = defined('ZIBAL_SANDBOX')
        ? ZIBAL_SANDBOX
        : getenv('ZIBAL_SANDBOX');

    $is_sandbox = filter_var($sandbox_raw, FILTER_VALIDATE_BOOLEAN);

    if ($is_sandbox) {
        $merchant = 'zibal';
    } else {
        $merchant = defined('ZIBAL_MERCHANT_ID')
            ? trim((string) ZIBAL_MERCHANT_ID)
            : '';

        if ($merchant === '') {
            $env_merchant = getenv('ZIBAL_MERCHANT_ID');
            if ($env_merchant !== false) {
                $merchant = trim((string) $env_merchant);
            }
        }

        // Optional fallback to WooCommerce Zibal plugin settings if present
        if ($merchant === '') {
            $option_keys = [
                'woocommerce_WC_Zibal_settings',
                'woocommerce_zibal_settings',
                'woocommerce_zibal_payment_gateway_settings',
            ];
            foreach ($option_keys as $opt_key) {
                $settings = get_option($opt_key, []);
                if (!is_array($settings) || empty($settings)) {
                    continue;
                }
                foreach (['merchant', 'merchantcode', 'merchant_id'] as $field) {
                    if (!empty($settings[$field])) {
                        $merchant = trim((string) $settings[$field]);
                        break 2;
                    }
                }
            }
        }
    }

    return [
        'merchant'      => $merchant,
        'is_sandbox'    => $is_sandbox,
        'request_url'   => 'https://gateway.zibal.ir/v1/request',
        'verify_url'    => 'https://gateway.zibal.ir/v1/verify',
        'inquiry_url'   => 'https://gateway.zibal.ir/v1/inquiry',
        'start_pattern' => 'https://gateway.zibal.ir/start/%s',
    ];
}

/**
 * Resolves BitPay gateway configuration from WooCommerce BitPay settings.
 */
function headless_bitpay_get_config() {
    $settings   = get_option('woocommerce_WC_bitpayir2_settings', []);
    $sandbox    = ($settings['sandbox'] ?? 'no');
    $is_sandbox = ($sandbox === 'yes' || $sandbox === '1' || $sandbox === 1);

    if ($is_sandbox) {
        return [
            'is_sandbox'   => true,
            'send_url'     => 'https://bitpay.ir/payment-test/gateway-send',
            'page_pattern' => 'https://bitpay.ir/payment-test/gateway-%s',
            'api_id'       => 'adxcv-zzadq-polkjsad-opp13opoz-1sdf455aadzmck1244567',
        ];
    }

    return [
        'is_sandbox'   => false,
        'send_url'     => 'https://bitpay.ir/payment/gateway-send',
        'page_pattern' => 'https://bitpay.ir/payment/gateway-%s-get',
        'api_id'       => trim((string) ($settings['api'] ?? '')),
    ];
}

/**
 * Sends a JSON POST request to Zibal IPG API and returns the decoded response array or WP_Error.
 */
function headless_zibal_http_post($url, array $payload) {
    $response = wp_remote_post($url, [
        'timeout' => 20,
        'headers' => [
            'Content-Type' => 'application/json',
            'Accept'       => 'application/json',
        ],
        'body'    => wp_json_encode($payload),
    ]);

    if (is_wp_error($response)) {
        return $response;
    }

    $body = wp_remote_retrieve_body($response);
    $data = json_decode((string) $body, true);

    if (!is_array($data)) {
        $http_code = wp_remote_retrieve_response_code($response);
        return new WP_Error(
            'invalid_gateway_response',
            'پاسخ نامعتبر از درگاه پرداخت زیبال دریافت شد (HTTP ' . $http_code . ')'
        );
    }

    return $data;
}

/**
 * Converts a WooCommerce store currency amount to Iranian Rials (IRR).
 */
function headless_order_total_to_rials($order_total) {
    $currency       = function_exists('get_woocommerce_currency') ? get_woocommerce_currency() : 'IRR';
    $currency_upper = strtoupper((string) $currency);

    if (in_array($currency_upper, ['IRT', 'TOMAN', 'TMN'], true)) {
        // Toman to Rial (x10)
        return intval(round($order_total * 10));
    }
    if ($currency_upper === 'IRHR') {
        // Hezar Rial to Rial (x1,000)
        return intval(round($order_total * 1000));
    }
    if ($currency_upper === 'IRHT') {
        // Hezar Toman to Rial (x10,000)
        return intval(round($order_total * 10000));
    }

    // Default: IRR (ریال)
    return intval(round($order_total));
}

function headless_checkout_create_order(WP_REST_Request $request) {
    $params     = $request->get_json_params();
    $session_id = sanitize_text_field($params['session_id'] ?? '');
    $billing    = $params['billing'] ?? [];

    if (empty($session_id)) {
        return new WP_REST_Response([
            'code'    => 'missing_session',
            'message' => 'شناسه سبد خرید الزامی است',
        ], 400);
    }

    // 1. Validation
    $first_name = sanitize_text_field(trim($billing['first_name'] ?? ''));
    $last_name  = sanitize_text_field(trim($billing['last_name'] ?? ''));
    $phone      = sanitize_text_field(trim($billing['phone'] ?? ''));
    $state      = sanitize_text_field(trim($billing['state'] ?? ''));
    $city       = sanitize_text_field(trim($billing['city'] ?? ''));
    $address_1  = sanitize_text_field(trim($billing['address_1'] ?? ''));
    $postcode   = sanitize_text_field(trim($billing['postcode'] ?? ''));

    // Normalize Persian/Arabic digits
    $persian  = ['۰','۱','۲','۳','۴','۵','۶','۷','۸','۹'];
    $arabic   = ['٠','١','٢','٣','٤','٥','٦','٧','٨','٩'];
    $english  = ['0','1','2','3','4','5','6','7','8','9'];
    $phone    = str_replace($persian, $english, $phone);
    $phone    = str_replace($arabic, $english, $phone);
    $postcode = str_replace($persian, $english, $postcode);
    $postcode = str_replace($arabic, $english, $postcode);

    if (mb_strlen($first_name) < 2) {
        return new WP_REST_Response(['code' => 'invalid_field', 'message' => 'نام معتبر نیست', 'field' => 'first_name'], 400);
    }
    if (mb_strlen($last_name) < 2) {
        return new WP_REST_Response(['code' => 'invalid_field', 'message' => 'نام خانوادگی معتبر نیست', 'field' => 'last_name'], 400);
    }
    if (!preg_match('/^09\d{9}$/', $phone)) {
        return new WP_REST_Response(['code' => 'invalid_field', 'message' => 'شماره همراه باید ۱۱ رقم و با ۰۹ شروع شود', 'field' => 'phone'], 400);
    }
    if (empty($state)) {
        return new WP_REST_Response(['code' => 'invalid_field', 'message' => 'انتخاب استان الزامی است', 'field' => 'state'], 400);
    }
    if (empty($city)) {
        return new WP_REST_Response(['code' => 'invalid_field', 'message' => 'انتخاب شهر الزامی است', 'field' => 'city'], 400);
    }
    if (mb_strlen($address_1) < 5) {
        return new WP_REST_Response(['code' => 'invalid_field', 'message' => 'آدرس کامل الزامی است', 'field' => 'address_1'], 400);
    }
    if (empty($postcode) || !preg_match('/^\d{10}$/', $postcode)) {
        return new WP_REST_Response(['code' => 'invalid_field', 'message' => 'کد پستی باید ۱۰ رقم باشد', 'field' => 'postcode'], 400);
    }

    // 2. Load Woo Session & Restore Cart
    $handler      = new WC_Session_Handler();
    $session_data = $handler->get_session($session_id);
    if (empty($session_data) || !is_array($session_data)) {
        return new WP_REST_Response([
            'code'    => 'empty_cart',
            'message' => 'سبد خرید یافت نشد یا منقضی شده است',
        ], 409);
    }

    // In WordPress REST API requests, WooCommerce does not initialize session and cart by default.
    if (is_null(WC()->session)) {
        $session_class = apply_filters('woocommerce_session_handler', 'WC_Session_Handler');
        WC()->session  = new $session_class();
        WC()->session->init();
    }
    if (is_null(WC()->customer)) {
        WC()->customer = new WC_Customer(0, true);
    }
    if (is_null(WC()->cart)) {
        WC()->cart = new WC_Cart();
    }

    foreach ($session_data as $key => $value) {
        WC()->session->set($key, maybe_unserialize($value));
    }
    WC()->cart->get_cart_from_session();
    WC()->cart->calculate_totals();

    if (WC()->cart->is_empty()) {
        return new WP_REST_Response([
            'code'    => 'empty_cart',
            'message' => 'سبد خرید شما خالی است',
        ], 409);
    }

    // 2B. Live Stock Verification (prevents selling out-of-stock or over-requested products)
    $requested_by_product = [];
    foreach (WC()->cart->get_cart() as $cart_item) {
        $variation_id = !empty($cart_item['variation_id']) ? absint($cart_item['variation_id']) : 0;
        $product_id   = !empty($cart_item['product_id']) ? absint($cart_item['product_id']) : 0;
        $target_id    = $variation_id > 0 ? $variation_id : $product_id;
        $qty          = max(0, intval($cart_item['quantity'] ?? 0));

        if ($target_id <= 0 || $qty <= 0) {
            continue;
        }
        if (!isset($requested_by_product[$target_id])) {
            $requested_by_product[$target_id] = 0;
        }
        $requested_by_product[$target_id] += $qty;
    }

    foreach ($requested_by_product as $target_id => $requested_qty) {
        $live_product = wc_get_product($target_id);
        if (!$live_product || !$live_product->exists() || !$live_product->is_purchasable()) {
            return new WP_REST_Response([
                'code'       => 'out_of_stock',
                'product_id' => $target_id,
                'message'    => 'یکی از کالاهای سبد خرید دیگر برای فروش در دسترس نیست. لطفاً سبد خرید را بررسی کنید.',
            ], 409);
        }

        $item_name = $live_product->get_name();

        if (!$live_product->is_in_stock()) {
            return new WP_REST_Response([
                'code'            => 'out_of_stock',
                'product_id'      => $target_id,
                'available_stock' => 0,
                'message'         => sprintf('متأسفانه موجودی کالای «%s» به اتمام رسیده است. لطفاً آن را از سبد خرید حذف کنید.', $item_name),
            ], 409);
        }

        if ($live_product->managing_stock() && !$live_product->backorders_allowed()) {
            $available = intval($live_product->get_stock_quantity());
            if ($available <= 0) {
                return new WP_REST_Response([
                    'code'            => 'out_of_stock',
                    'product_id'      => $target_id,
                    'available_stock' => 0,
                    'message'         => sprintf('متأسفانه موجودی کالای «%s» به اتمام رسیده است. لطفاً آن را از سبد خرید حذف کنید.', $item_name),
                ], 409);
            }
            if ($requested_qty > $available) {
                return new WP_REST_Response([
                    'code'            => 'insufficient_stock',
                    'product_id'      => $target_id,
                    'available_stock' => $available,
                    'requested_qty'   => $requested_qty,
                    'message'         => sprintf('از کالای «%s» تنها %d عدد در انبار موجود است. لطفاً تعداد آن را در سبد خرید اصلاح کنید.', $item_name, $available),
                ], 409);
            }
        }
    }

    // 3. Resolve Active Gateway (Zibal or BitPay) & Validate Gateway Configuration
    $selected_gateway = headless_resolve_payment_gateway($phone);

    $zibal  = null;
    $bitpay = null;

    if ($selected_gateway === 'zibal') {
        $zibal = headless_zibal_get_config();
        if (empty($zibal['merchant'])) {
            return new WP_REST_Response([
                'code'    => 'gateway_not_configured',
                'gateway' => 'zibal',
                'message' => 'درگاه پرداخت زیبال تنظیم نشده است',
            ], 500);
        }
    } else {
        $bitpay = headless_bitpay_get_config();
        if (empty($bitpay['api_id'])) {
            return new WP_REST_Response([
                'code'    => 'gateway_not_configured',
                'gateway' => 'bitpay',
                'message' => 'درگاه پرداخت بیت پی تنظیم نشده است',
            ], 500);
        }
    }

    // 4. Idempotency Check & Order Resolution
    // Calculate current cart total as pure numeric float (never use get_subtotal() which returns formatted HTML)
    $final_total     = headless_get_cart_numeric_total();
    $final_int_total = intval(round($final_total));

    // Look for an existing pending/on-hold order created from this session
    $existing = wc_get_orders([
        'limit'      => 1,
        'status'     => ['pending', 'on-hold'],
        'meta_key'   => '_headless_session_id',
        'meta_value' => $session_id,
        'orderby'    => 'date',
        'order'      => 'DESC',
    ]);

    $order       = null;
    $reuse_order = false;

    if (!empty($existing)) {
        $existing_order   = $existing[0];
        $existing_gateway = ($existing_order->get_payment_method() === 'zibal') ? 'zibal' : 'bitpay';
        $existing_total   = intval(round(floatval($existing_order->get_total())));

        if ($existing_gateway === 'zibal') {
            $active_token = (string) $existing_order->get_meta('_zibal_track_id');
            $initiated_at = intval($existing_order->get_meta('_zibal_initiated_at'));
            $is_failed    = ($existing_order->get_meta('_zibal_failed') === '1');
        } else {
            $active_token = (string) $existing_order->get_meta('_bitpay_id_get');
            $initiated_at = intval($existing_order->get_meta('_bitpay_initiated_at'));
            $is_failed    = ($existing_order->get_meta('_bitpay_failed') === '1');
        }

        $seconds_elapsed = time() - $initiated_at;

        // If gateway changed (e.g. canary switch or phone number changed between test/live),
        // cancel the previous pending order and create a fresh order so gateway metadata/notes never mix.
        if ($existing_gateway !== $selected_gateway) {
            $existing_order->update_status('cancelled', 'لغو سفارش به دلیل تغییر درگاه پرداخت در تلاش جدید');
            $existing_order->save();
            $reuse_order = false;
        } elseif ($active_token !== '' && !$is_failed && $seconds_elapsed < 900 && $existing_total > 0 && $existing_total === $final_int_total) {
            // Same gateway, active session within 15 min, unchanged amount -> return existing payment URL
            $existing_payment_url = ($selected_gateway === 'zibal')
                ? sprintf($zibal['start_pattern'], rawurlencode($active_token))
                : sprintf($bitpay['page_pattern'], $active_token);

            $resp = [
                'payment_url' => $existing_payment_url,
                'order_id'    => $existing_order->get_id(),
                'order_key'   => $existing_order->get_order_key(),
                'gateway'     => $selected_gateway,
            ];
            if ($selected_gateway === 'zibal') {
                $resp['track_id'] = $active_token;
            }
            return new WP_REST_Response($resp, 200);
        } elseif ($active_token !== '' && !$is_failed && $existing_total !== $final_int_total) {
            // Cart content/amount changed while an order was pending -> cancel old order and create a fresh one
            $existing_order->update_status('cancelled', 'لغو سفارش به دلیل تغییر محتویات سبد خرید در تلاش جدید');
            $existing_order->save();
            $reuse_order = false;
        } else {
            // Explicitly failed/cancelled or > 15 min expired -> safe to reuse order with a fresh token
            $order       = $existing_order;
            $reuse_order = true;
        }
    }

    if (!$reuse_order) {
        $order = wc_create_order();
    }

    // 5. Populate / Re-sync Order Data from Current Cart
    if ($reuse_order) {
        $order->remove_order_items();
    }

    foreach (WC()->cart->get_cart() as $cart_item) {
        $order->add_product($cart_item['data'], $cart_item['quantity']);
    }

    $synthetic_email = $phone . '@shahrelavazemsismoni.ir';

    // Map Billing
    $order->set_billing_first_name($first_name);
    $order->set_billing_last_name($last_name);
    $order->set_billing_phone($phone);
    $order->set_billing_email($synthetic_email);
    $order->set_billing_state($state);
    $order->set_billing_city($city);
    $order->set_billing_address_1($address_1);
    $order->set_billing_country('IR');
    if (!empty($postcode)) {
        $order->set_billing_postcode($postcode);
    }

    // Map Shipping
    $order->set_shipping_first_name($first_name);
    $order->set_shipping_last_name($last_name);
    $order->set_shipping_phone($phone);
    $order->set_shipping_state($state);
    $order->set_shipping_city($city);
    $order->set_shipping_address_1($address_1);
    $order->set_shipping_country('IR');
    if (!empty($postcode)) {
        $order->set_shipping_postcode($postcode);
    }

    // Payment method & Zero shipping
    if ($selected_gateway === 'zibal') {
        $order->set_payment_method('zibal');
        $order->set_payment_method_title('پرداخت امن زیبال');
    } else {
        $order->set_payment_method('WC_bitpayir2');
        $order->set_payment_method_title('پرداخت امن بیت پی');
    }
    $order->set_shipping_total(0);

    // Calculate totals automatically from line items
    $order->calculate_totals();

    // Strict products total (subtotal minus discounts)
    if ($final_total > 0) {
        $order->set_total($final_total);
    }

    $order->update_meta_data('_headless_session_id', $session_id);
    $order->save();
    $order_id = $order->get_id();

    // 6. Validate Amount & Build Callback URL
    $order_total = floatval($order->get_total());
    if ($order_total <= 0) {
        $order_total = $final_total;
    }

    if ($order_total <= 0) {
        return new WP_REST_Response([
            'code'    => 'invalid_order_amount',
            'gateway' => $selected_gateway,
            'message' => 'مبلغ سفارش نامعتبر است (صفر یا منفی)',
        ], 400);
    }

    $amount = headless_order_total_to_rials($order_total);

    $callback_param = $request->get_param('callback_url');
    if (!empty($callback_param) && strpos($callback_param, 'localhost') === false && strpos($callback_param, '127.0.0.1') === false) {
        $callback_base = $callback_param;
    } elseif (function_exists('nuxt_redirect_get_base_url') && strpos(nuxt_redirect_get_base_url(), 'localhost') === false && strpos(nuxt_redirect_get_base_url(), '127.0.0.1') === false) {
        $callback_base = trailingslashit(nuxt_redirect_get_base_url()) . 'api/payment/callback';
    } else {
        $callback_base = 'https://shahrsismoony.ir/api/payment/callback';
    }
    $callback_raw = add_query_arg('wc_order', $order_id, $callback_base);

    $mobile    = headless_normalize_iran_mobile($phone);
    $full_name = $first_name . ' ' . $last_name;

    $products = [];
    foreach ($order->get_items() as $item) {
        $products[] = $item->get_name() . ' (' . $item->get_quantity() . ')';
    }
    $description = 'سفارش #' . $order->get_order_number() . ' | ' . implode(' - ', $products) . ' | همراه: ' . $mobile;

    // 7A. Initiate Zibal Payment
    if ($selected_gateway === 'zibal') {
        if ($amount < HEADLESS_ZIBAL_MIN_AMOUNT_RIALS) {
            return new WP_REST_Response([
                'code'        => 'amount_below_minimum',
                'gateway'     => 'zibal',
                'message'     => 'مبلغ سفارش کمتر از حداقل مجاز درگاه اینترنتی زیبال (۱۰۰ تومان / ۱,۰۰۰ ریال) است.',
                'sent_amount' => $amount,
            ], 400);
        }

        if ($amount > HEADLESS_ZIBAL_MAX_AMOUNT_RIALS) {
            return new WP_REST_Response([
                'code'        => 'amount_above_maximum',
                'gateway'     => 'zibal',
                'message'     => 'مبلغ سفارش بیش از سقف مجاز پرداخت اینترنتی (۱۰۰ میلیون تومان / ۱ میلیارد ریال) است. لطفاً تعداد اقلام یا مبلغ سبد خرید را کاهش دهید.',
                'sent_amount' => $amount,
            ], 400);
        }

        $zibal_payload = [
            'merchant'    => $zibal['merchant'],
            'amount'      => $amount,
            'callbackUrl' => $callback_raw,
            'orderId'     => (string) $order_id,
            'description' => $description,
            'mobile'      => $mobile,
        ];

        $response_data = headless_zibal_http_post($zibal['request_url'], $zibal_payload);
        if (is_wp_error($response_data)) {
            return new WP_REST_Response([
                'code'    => 'gateway_network_error',
                'gateway' => 'zibal',
                'message' => 'خطا در ارتباط با درگاه پرداخت زیبال: ' . $response_data->get_error_message(),
            ], 502);
        }

        $result_code = intval($response_data['result'] ?? 0);
        $track_id    = isset($response_data['trackId']) ? trim((string) $response_data['trackId']) : '';

        if ($result_code === 100 && $track_id !== '') {
            $order->update_meta_data('_zibal_track_id', $track_id);
            $order->update_meta_data('_zibal_amount_rials', (string) $amount);
            $order->update_meta_data('_zibal_initiated_at', time());
            $order->delete_meta_data('_zibal_failed');
            $order->add_order_note(sprintf(
                'شناسه تراکنش زیبال (trackId) ایجاد شد: %s%s',
                $track_id,
                $zibal['is_sandbox'] ? ' [حالت آزمایشی]' : ''
            ));
            $order->save();

            return new WP_REST_Response([
                'payment_url' => sprintf($zibal['start_pattern'], rawurlencode($track_id)),
                'order_id'    => $order_id,
                'order_key'   => $order->get_order_key(),
                'track_id'    => $track_id,
                'gateway'     => 'zibal',
            ], 200);
        }

        $error_msg = headless_zibal_request_fault_message($result_code, $amount);
        $order->add_order_note(sprintf(
            'خطا در ایجاد پرداخت زیبال: کد %d - %s | مبلغ ارسالی: %d ریال',
            $result_code,
            $error_msg,
            $amount
        ));
        $order->save();

        $http_status = in_array($result_code, [105, 113], true) ? 400 : 502;
        $error_code  = 'payment_gateway_error';
        if ($result_code === 105) {
            $error_code = 'amount_below_minimum';
        } elseif ($result_code === 113) {
            $error_code = 'amount_above_maximum';
        }

        return new WP_REST_Response([
            'code'        => $error_code,
            'gateway'     => 'zibal',
            'message'     => $error_msg,
            'zibal_code'  => $result_code,
            'sent_amount' => $amount,
        ], $http_status);
    }

    // 7B. Initiate BitPay Payment (Legacy / Default until cutover)
    if ($amount < HEADLESS_BITPAY_MIN_AMOUNT_RIALS) {
        return new WP_REST_Response([
            'code'        => 'amount_below_minimum',
            'gateway'     => 'bitpay',
            'message'     => 'مبلغ سفارش کمتر از حداقل مجاز درگاه اینترنتی بیت‌پی (۵,۰۰۰ تومان / ۵۰,۰۰۰ ریال) است.',
            'sent_amount' => $amount,
        ], 400);
    }

    if ($amount > HEADLESS_BITPAY_MAX_AMOUNT_RIALS) {
        return new WP_REST_Response([
            'code'        => 'amount_above_maximum',
            'gateway'     => 'bitpay',
            'message'     => 'مبلغ سفارش بیش از سقف مجاز پرداخت اینترنتی درگاه بیت‌پی (۴۰ میلیون تومان / ۴۰۰ میلیون ریال) است. لطفاً تعداد اقلام یا مبلغ سبد خرید را کاهش دهید.',
            'sent_amount' => $amount,
        ], 400);
    }

    $callback_encoded = headless_bitpay_encode_url(urlencode($callback_raw));

    $post_fields = sprintf(
        'api=%s&amount=%s&redirect=%s&name=%s&email=%s&description=%s&mobileNum=%s',
        urlencode($bitpay['api_id']),
        urlencode((string) $amount),
        $callback_encoded,
        urlencode($full_name),
        urlencode('-'),
        urlencode($description),
        urlencode($mobile)
    );

    $ch = curl_init();
    curl_setopt($ch, CURLOPT_URL, $bitpay['send_url']);
    curl_setopt($ch, CURLOPT_POSTFIELDS, $post_fields);
    curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_TIMEOUT, 20);

    $result   = curl_exec($ch);
    $curl_err = curl_error($ch);
    curl_close($ch);

    if ($result === false || !empty($curl_err)) {
        return new WP_REST_Response([
            'code'    => 'gateway_network_error',
            'gateway' => 'bitpay',
            'message' => 'خطا در ارتباط با درگاه پرداخت: ' . $curl_err,
        ], 502);
    }

    $result = trim((string) $result);

    if (is_numeric($result) && intval($result) > 0) {
        $id_get = $result;
        $order->update_meta_data('_bitpay_id_get', $id_get);
        $order->update_meta_data('_bitpay_initiated_at', time());
        $order->delete_meta_data('_bitpay_failed');
        $order->add_order_note('شناسه تراکنش بیت پی ایجاد شد: ' . $id_get);
        $order->save();

        return new WP_REST_Response([
            'payment_url' => sprintf($bitpay['page_pattern'], $id_get),
            'order_id'    => $order_id,
            'order_key'   => $order->get_order_key(),
            'gateway'     => 'bitpay',
        ], 200);
    }

    $error_msg = headless_bitpay_fault_message($result, $amount);
    $order->add_order_note('خطا در ایجاد پرداخت بیت پی: کد ' . $result . ' - ' . $error_msg . ' | مبلغ ارسالی: ' . $amount . ' ریال');
    $order->save();

    return new WP_REST_Response([
        'code'        => 'payment_gateway_error',
        'gateway'     => 'bitpay',
        'message'     => $error_msg,
        'bitpay_code' => intval($result),
        'sent_amount' => $amount,
    ], 502);
}

/**
 * Server-to-server callback verification endpoint called by Nuxt's /api/payment/callback.
 * Validates order state & active trackId, verifies payment with Zibal /v1/verify,
 * checks paid amount against order amount, and completes the WooCommerce order.
 */
function headless_checkout_verify_zibal(WP_REST_Request $request) {
    $params    = $request->get_json_params();
    $track_id  = sanitize_text_field(trim((string) ($params['track_id'] ?? '')));
    $order_id  = absint($params['order_id'] ?? 0);
    $success   = isset($params['success']) ? trim((string) $params['success']) : '';
    $cb_status = isset($params['status']) && $params['status'] !== '' ? intval($params['status']) : null;

    if ($track_id === '' || !preg_match('/^\d+$/', $track_id)) {
        return new WP_REST_Response([
            'status' => 'failed',
            'reason' => 'invalid_track_id',
        ], 400);
    }

    // Resolve order by order_id or fallback to _zibal_track_id meta lookup
    $order = $order_id > 0 ? wc_get_order($order_id) : null;
    if (!$order) {
        $matched = wc_get_orders([
            'limit'      => 1,
            'meta_key'   => '_zibal_track_id',
            'meta_value' => $track_id,
            'orderby'    => 'date',
            'order'      => 'DESC',
        ]);
        if (!empty($matched)) {
            $order    = $matched[0];
            $order_id = $order->get_id();
        }
    }

    if (!$order) {
        return new WP_REST_Response([
            'status' => 'failed',
            'reason' => 'order_not_found',
        ], 404);
    }

    $order_id        = $order->get_id();
    $order_key       = $order->get_order_key();
    $order_status    = $order->get_status();
    $active_track_id = (string) $order->get_meta('_zibal_track_id');

    // Guard: Already paid order (idempotent callback refresh)
    if (in_array($order_status, ['completed', 'processing'], true)) {
        if ($active_track_id === '' || $track_id !== $active_track_id) {
            return new WP_REST_Response([
                'status'    => 'failed',
                'order_id'  => $order_id,
                'reason'    => 'stale_token',
            ], 200);
        }

        return new WP_REST_Response([
            'status'         => 'paid',
            'order_id'       => $order_id,
            'order_key'      => $order_key,
            'transaction_id' => $order->get_transaction_id() ?: $track_id,
            'track_id'       => $track_id,
        ], 200);
    }

    // Guard: Reject callbacks for cancelled orders
    if ($order_status === 'cancelled') {
        $order->add_order_note(sprintf(
            'تلاش برای بازگشت از درگاه زیبال روی سفارش لغو شده مسدود شد. trackId: %s',
            $track_id
        ));
        $order->save();

        return new WP_REST_Response([
            'status'    => 'failed',
            'order_id'  => $order_id,
            'order_key' => $order_key,
            'reason'    => 'order_cancelled',
        ], 200);
    }

    // Guard: Strict active trackId check (prevents stale tokens or cross-gateway order probing)
    if ($active_track_id === '' || $track_id !== $active_track_id) {
        $order->add_order_note(sprintf(
            'تلاش برای بازگشت از درگاه زیبال با شناسه تراکنش منقضی یا نامعتبر مسدود شد. شناسه دریافتی: %s | شناسه فعال سفارش: %s',
            $track_id,
            $active_track_id !== '' ? $active_track_id : '-'
        ));
        $order->save();

        return new WP_REST_Response([
            'status'    => 'failed',
            'order_id'  => $order_id,
            'reason'    => 'stale_token',
        ], 200);
    }

    // If Zibal explicitly reported unsuccessful/cancelled payment on callback
    if ($success !== '' && $success !== '1') {
        $status_desc = $cb_status !== null ? headless_zibal_status_message($cb_status) : 'پرداخت ناموفق یا لغو شده توسط کاربر';
        $order->update_meta_data('_zibal_failed', '1');
        $order->add_order_note(sprintf(
            'پرداخت در درگاه زیبال تکمیل نشد. trackId: %s | وضعیت (%s): %s',
            $track_id,
            $cb_status !== null ? (string) $cb_status : '-',
            $status_desc
        ));
        $order->save();

        return new WP_REST_Response([
            'status'       => 'failed',
            'order_id'     => $order_id,
            'order_key'    => $order_key,
            'reason'       => ($cb_status === 3) ? 'payment_cancelled' : 'payment_failed',
            'zibal_status' => $cb_status,
        ], 200);
    }

    // Call Zibal /v1/verify
    $zibal    = headless_zibal_get_config();
    $merchant = $zibal['merchant'];

    if (empty($merchant)) {
        return new WP_REST_Response([
            'status'    => 'failed',
            'order_id'  => $order_id,
            'order_key' => $order_key,
            'reason'    => 'gateway_not_configured',
        ], 500);
    }

    $track_id_param = (PHP_INT_SIZE >= 8 && ctype_digit($track_id)) ? intval($track_id) : $track_id;

    $verify_data = headless_zibal_http_post($zibal['verify_url'], [
        'merchant' => $merchant,
        'trackId'  => $track_id_param,
    ]);

    if (is_wp_error($verify_data)) {
        $order->add_order_note('خطای شبکه هنگام تایید تراکنش زیبال: ' . $verify_data->get_error_message());
        $order->save();

        return new WP_REST_Response([
            'status'    => 'failed',
            'order_id'  => $order_id,
            'order_key' => $order_key,
            'reason'    => 'gateway_network_error',
        ], 502);
    }

    $result_code = intval($verify_data['result'] ?? 0);

    // Handle 201 (already verified previously) when order is still unpaid: confirm via /v1/inquiry
    if ($result_code === 201 && empty($verify_data['amount'])) {
        $inquiry_data = headless_zibal_http_post($zibal['inquiry_url'], [
            'merchant' => $merchant,
            'trackId'  => $track_id_param,
        ]);
        if (!is_wp_error($inquiry_data) && intval($inquiry_data['result'] ?? 0) === 100 && intval($inquiry_data['status'] ?? 0) === 1) {
            $verify_data = array_merge($verify_data, $inquiry_data);
        }
    }

    if ($result_code === 100 || $result_code === 201) {
        // Verify orderId binding if returned by Zibal
        $returned_order_id = isset($verify_data['orderId']) ? trim((string) $verify_data['orderId']) : '';
        if ($returned_order_id !== '' && $returned_order_id !== (string) $order_id) {
            $order->update_meta_data('_zibal_failed', '1');
            $order->add_order_note(sprintf(
                'عدم تطابق شماره سفارش در تایید زیبال. سفارش فعلی: %d | سفارش بازگشتی: %s | trackId: %s',
                $order_id,
                $returned_order_id,
                $track_id
            ));
            $order->save();

            return new WP_REST_Response([
                'status'    => 'failed',
                'order_id'  => $order_id,
                'order_key' => $order_key,
                'reason'    => 'order_mismatch',
            ], 200);
        }

        // Verify paid amount matches expected order amount (Rials)
        $expected_rials = intval($order->get_meta('_zibal_amount_rials'));
        if ($expected_rials <= 0) {
            $expected_rials = headless_order_total_to_rials(floatval($order->get_total()));
        }
        $verified_amount = isset($verify_data['amount']) ? intval($verify_data['amount']) : 0;

        if ($verified_amount <= 0 || ($expected_rials > 0 && $verified_amount !== $expected_rials)) {
            $order->update_meta_data('_zibal_failed', '1');
            $order->add_order_note(sprintf(
                'عدم تطابق مبلغ تاییدشده زیبال. مبلغ مورد انتظار: %d ریال | مبلغ تاییدشده: %d ریال | trackId: %s',
                $expected_rials,
                $verified_amount,
                $track_id
            ));
            $order->save();

            return new WP_REST_Response([
                'status'    => 'failed',
                'order_id'  => $order_id,
                'order_key' => $order_key,
                'reason'    => 'amount_mismatch',
            ], 200);
        }

        $ref_number  = isset($verify_data['refNumber']) && $verify_data['refNumber'] !== ''
            ? (string) $verify_data['refNumber']
            : $track_id;
        $card_number = sanitize_text_field((string) ($verify_data['cardNumber'] ?? ''));
        $paid_at     = sanitize_text_field((string) ($verify_data['paidAt'] ?? ''));

        $order->update_meta_data('_zibal_ref_number', $ref_number);
        if ($card_number !== '') {
            $order->update_meta_data('_zibal_card_number', $card_number);
        }
        if ($paid_at !== '') {
            $order->update_meta_data('_zibal_paid_at', $paid_at);
        }
        $order->delete_meta_data('_zibal_failed');

        if ($order->needs_payment()) {
            $order->payment_complete($ref_number);
            if (function_exists('wc_maybe_reduce_stock_levels')) {
                wc_maybe_reduce_stock_levels($order_id);
            }
        }

        $note_parts = [
            'پرداخت با موفقیت از طریق زیبال تایید شد.',
            'trackId: ' . $track_id,
            'refNumber: ' . $ref_number,
        ];
        if ($card_number !== '') {
            $note_parts[] = 'کارت: ' . $card_number;
        }
        $order->add_order_note(implode(' | ', $note_parts));
        $order->save();

        return new WP_REST_Response([
            'status'         => 'paid',
            'order_id'       => $order_id,
            'order_key'      => $order_key,
            'transaction_id' => $ref_number,
            'track_id'       => $track_id,
        ], 200);
    }

    // Verification failed
    $verify_err = headless_zibal_verify_fault_message($result_code);
    $order->update_meta_data('_zibal_failed', '1');
    $order->add_order_note(sprintf(
        'تایید پرداخت زیبال ناموفق بود. کد %d - %s | trackId: %s',
        $result_code,
        $verify_err,
        $track_id
    ));
    $order->save();

    return new WP_REST_Response([
        'status'     => 'failed',
        'order_id'   => $order_id,
        'order_key'  => $order_key,
        'reason'     => 'verify_failed',
        'zibal_code' => $result_code,
    ], 200);
}

/**
 * Accurately extracts the numeric cart total from WooCommerce cart.
 * Avoids WC_Cart::get_subtotal() because it returns formatted HTML (wc_price)
 * which evaluates to 0 in PHP arithmetic operations.
 */
function headless_get_cart_numeric_total() {
    if (!function_exists('WC') || !WC()->cart) {
        return 0.0;
    }

    // 1. Check raw total float on WC_Cart (calculated by calculate_totals)
    $cart_total = floatval(WC()->cart->total);
    if ($cart_total > 0) {
        return $cart_total;
    }

    // 2. Try raw unformatted total via get_total('edit')
    if (method_exists(WC()->cart, 'get_total')) {
        $edit_total = WC()->cart->get_total('edit');
        if (is_numeric($edit_total) && floatval($edit_total) > 0) {
            return floatval($edit_total);
        }
    }

    // 3. Fallback: raw subtotal property minus discount total
    $subtotal = isset(WC()->cart->subtotal) ? floatval(WC()->cart->subtotal) : 0.0;
    $discount = method_exists(WC()->cart, 'get_discount_total') ? floatval(WC()->cart->get_discount_total()) : 0.0;
    if ($subtotal > 0) {
        return max(0.0, $subtotal - $discount);
    }

    // 4. Fallback: iterate over cart items directly
    $item_sum = 0.0;
    $items    = method_exists(WC()->cart, 'get_cart') ? WC()->cart->get_cart() : [];
    foreach ($items as $item) {
        if (!empty($item['line_total'])) {
            $item_sum += floatval($item['line_total']);
        } elseif (!empty($item['data']) && is_object($item['data']) && method_exists($item['data'], 'get_price')) {
            $item_sum += floatval($item['data']->get_price()) * intval($item['quantity'] ?? 1);
        }
    }

    return $item_sum;
}

function headless_bitpay_encode_url($url) {
    $encoded = '';
    $length  = mb_strlen($url);
    for ($i = 0; $i < $length; $i++) {
        $encoded .= '%' . wordwrap(bin2hex(mb_substr($url, $i, 1)), 2, '%', true);
    }
    return $encoded;
}

function headless_bitpay_fault_message($err_code, $amount = 0) {
    switch ((string) $err_code) {
        case '-1':  return 'API وارد شده صحیح نمی باشد.';
        case '-2':
            if ($amount > HEADLESS_BITPAY_MAX_AMOUNT_RIALS) {
                return 'مبلغ سفارش بیش از سقف مجاز پرداخت درگاه بیت‌پی (۴۰ میلیون تومان / ۴۰۰ میلیون ریال) است. لطفاً تعداد اقلام را کاهش دهید.';
            }
            if ($amount > 0 && $amount < HEADLESS_BITPAY_MIN_AMOUNT_RIALS) {
                return 'مبلغ سفارش کمتر از حداقل مجاز درگاه بیت‌پی (۵,۰۰۰ تومان / ۵۰,۰۰۰ ریال) است.';
            }
            return 'مبلغ ارسالی معتبر نیست (حداقل ۵ هزار تومان و حداکثر ۴۰ میلیون تومان).';
        case '-3':  return 'شناسه تراکنش معتبر نمی باشد.';
        case '-4':  return 'آدرس درگاه با دامنه هماهنگ نیست.';
        case '-11': return 'API ارسالی با نوع API تعریف شده سازگار نیست.';
        case '-21': return 'مبلغ کمتر از حداقل مجاز است.';
        case '-31': return 'آدرس بازگشت نامعتبر است.';
        case '-41': return 'درگاه غیرفعال یا در انتظار تایید است.';
        default:    return 'خطا در اتصال به درگاه پرداخت (' . $err_code . ')';
    }
}

function headless_zibal_request_fault_message($result_code, $amount = 0) {
    switch (intval($result_code)) {
        case 102: return 'شناسه پذیرنده (merchant) در زیبال یافت نشد.';
        case 103: return 'درگاه پرداخت زیبال غیرفعال است یا قرارداد آن تایید نشده است.';
        case 104: return 'شناسه پذیرنده (merchant) زیبال نامعتبر است.';
        case 105: return 'مبلغ سفارش کمتر از حداقل مجاز درگاه زیبال (۱۰۰ تومان / ۱,۰۰۰ ریال) است.';
        case 106: return 'آدرس بازگشت (callbackUrl) نامعتبر است یا با دامنه ثبت‌شده در زیبال مطابقت ندارد.';
        case 113:
            if ($amount > HEADLESS_ZIBAL_MAX_AMOUNT_RIALS) {
                return 'مبلغ سفارش بیش از سقف مجاز پرداخت اینترنتی (۱۰۰ میلیون تومان / ۱ میلیارد ریال) است. لطفاً تعداد اقلام را کاهش دهید.';
            }
            return 'مبلغ تراکنش از سقف مجاز درگاه زیبال بیشتر است.';
        case 115: return 'آی‌پی سرور در پنل زیبال مجاز نشده است.';
        case 117: return 'طول آدرس بازگشت بیش از حد مجاز است.';
        case 140: return 'آدرس بازگشت (callbackUrl) ارسال نشده است.';
        default:  return 'خطا در اتصال به درگاه پرداخت زیبال (کد ' . intval($result_code) . ')';
    }
}

function headless_zibal_verify_fault_message($result_code) {
    switch (intval($result_code)) {
        case 102: return 'شناسه پذیرنده (merchant) یافت نشد.';
        case 103: return 'درگاه زیبال غیرفعال است.';
        case 104: return 'شناسه پذیرنده (merchant) نامعتبر است.';
        case 115: return 'آی‌پی سرور در پنل زیبال ثبت نشده است.';
        case 201: return 'تراکنش قبلاً تایید شده است.';
        case 202: return 'سفارش پرداخت نشده یا ناموفق بوده است.';
        case 203: return 'شناسه پیگیری (trackId) نامعتبر است.';
        default:  return 'خطای تایید درگاه زیبال (کد ' . intval($result_code) . ')';
    }
}

function headless_zibal_status_message($status) {
    switch (intval($status)) {
        case -1: return 'در انتظار پرداخت';
        case -2: return 'خطای داخلی درگاه';
        case 1:  return 'پرداخت شده - تاییدشده';
        case 2:  return 'پرداخت شده - تاییدنشده';
        case 3:  return 'لغوشده توسط کاربر';
        case 4:  return 'شماره کارت نامعتبر است';
        case 5:  return 'موجودی حساب کافی نیست';
        case 6:  return 'رمز واردشده اشتباه است';
        case 7:  return 'تعداد درخواست‌ها بیش از حد مجاز است';
        case 8:  return 'تعداد پرداخت اینترنتی روزانه بیش از حد مجاز است';
        case 9:  return 'مبلغ پرداخت اینترنتی روزانه بیش از حد مجاز است';
        case 10: return 'صادرکننده کارت نامعتبر است';
        case 11: return 'خطای سوییچ بانکی';
        case 12: return 'کارت قابل دسترسی نیست';
        case 15: return 'تراکنش استرداد شده است';
        case 16: return 'تراکنش در حال استرداد است';
        case 18: return 'تراکنش ریورس شده است';
        case 21: return 'پذیرنده نامعتبر است';
        default: return 'وضعیت نامشخص (' . intval($status) . ')';
    }
}
