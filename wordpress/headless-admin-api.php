<?php
/**
 * Plugin Name: Headless WooCommerce Admin REST API
 * Description: Secure REST API for the Nuxt Headless Admin Portal to manage products, variations, media, orders, and postal tracking codes.
 * Version: 1.0.0
 */

if (!defined('ABSPATH')) {
    exit;
}

add_action('rest_api_init', function () {
    $ns = 'headless-admin/v1';

    // Authentication
    register_rest_route($ns, '/auth/login', [
        'methods'             => 'POST',
        'callback'            => 'headless_admin_login',
        'permission_callback' => 'headless_admin_verify_secret',
    ]);

    register_rest_route($ns, '/auth/me', [
        'methods'             => 'GET',
        'callback'            => 'headless_admin_auth_me',
        'permission_callback' => 'headless_admin_verify_admin_request',
    ]);

    register_rest_route($ns, '/auth/logout', [
        'methods'             => 'POST',
        'callback'            => 'headless_admin_auth_logout',
        'permission_callback' => 'headless_admin_verify_admin_request',
    ]);

    // Dashboard & Store Metadata
    register_rest_route($ns, '/dashboard', [
        'methods'             => 'GET',
        'callback'            => 'headless_admin_get_dashboard',
        'permission_callback' => 'headless_admin_verify_admin_request',
    ]);

    register_rest_route($ns, '/meta', [
        'methods'             => 'GET',
        'callback'            => 'headless_admin_get_meta',
        'permission_callback' => 'headless_admin_verify_admin_request',
    ]);

    // Media Upload
    register_rest_route($ns, '/media', [
        'methods'             => 'POST',
        'callback'            => 'headless_admin_upload_media',
        'permission_callback' => 'headless_admin_verify_admin_request',
    ]);

    // Products CRUD
    register_rest_route($ns, '/products', [
        [
            'methods'             => 'GET',
            'callback'            => 'headless_admin_list_products',
            'permission_callback' => 'headless_admin_verify_admin_request',
        ],
        [
            'methods'             => 'POST',
            'callback'            => 'headless_admin_create_product',
            'permission_callback' => 'headless_admin_verify_admin_request',
        ],
    ]);

    register_rest_route($ns, '/products/(?P<id>\d+)', [
        [
            'methods'             => 'GET',
            'callback'            => 'headless_admin_get_product',
            'permission_callback' => 'headless_admin_verify_admin_request',
        ],
        [
            'methods'             => 'PATCH',
            'callback'            => 'headless_admin_update_product',
            'permission_callback' => 'headless_admin_verify_admin_request',
        ],
        [
            'methods'             => 'DELETE',
            'callback'            => 'headless_admin_delete_product',
            'permission_callback' => 'headless_admin_verify_admin_request',
        ],
    ]);

    // Orders CRUD
    register_rest_route($ns, '/orders', [
        'methods'             => 'GET',
        'callback'            => 'headless_admin_list_orders',
        'permission_callback' => 'headless_admin_verify_admin_request',
    ]);

    register_rest_route($ns, '/orders/(?P<id>\d+)', [
        [
            'methods'             => 'GET',
            'callback'            => 'headless_admin_get_order',
            'permission_callback' => 'headless_admin_verify_admin_request',
        ],
        [
            'methods'             => 'PATCH',
            'callback'            => 'headless_admin_update_order',
            'permission_callback' => 'headless_admin_verify_admin_request',
        ],
    ]);

    register_rest_route($ns, '/orders/(?P<id>\d+)/notes', [
        'methods'             => 'POST',
        'callback'            => 'headless_admin_add_order_note',
        'permission_callback' => 'headless_admin_verify_admin_request',
    ]);
});

/**
 * Bump persistent admin session version on password resets, role changes, or explicit logout.
 */
function headless_admin_bump_session_version($user_id): void {
    $uid = absint($user_id);
    if ($uid <= 0) {
        return;
    }
    $current = (int) get_user_meta($uid, '_ha_session_ver', true);
    update_user_meta($uid, '_ha_session_ver', $current + 1);
}

add_action('wp_set_password', function ($password, $user_id) {
    headless_admin_bump_session_version($user_id);
}, 10, 2);

add_action('after_password_reset', function ($user) {
    if ($user instanceof WP_User) {
        headless_admin_bump_session_version($user->ID);
    }
}, 10, 1);

add_action('set_user_role', function ($user_id) {
    headless_admin_bump_session_version($user_id);
}, 10, 1);

add_action('add_user_role', function ($user_id) {
    headless_admin_bump_session_version($user_id);
}, 10, 1);

add_action('remove_user_role', function ($user_id) {
    headless_admin_bump_session_version($user_id);
}, 10, 1);

/**
 * Resolves the dedicated HEADLESS_ADMIN_SECRET (min 32 chars, no checkout fallback).
 */
function headless_admin_get_configured_secret(): string {
    if (!defined('HEADLESS_ADMIN_SECRET')) {
        return '';
    }
    $defined = trim((string) HEADLESS_ADMIN_SECRET);
    return strlen($defined) >= 32 ? $defined : '';
}

/**
 * Computes a deterministic session signature bound to user ID, password hash, roles, and revocation version.
 */
function headless_admin_compute_session_sig(WP_User $user): string {
    $secret = headless_admin_get_configured_secret();
    $ver    = (int) get_user_meta($user->ID, '_ha_session_ver', true);
    $roles  = array_values((array) $user->roles);
    sort($roles);
    $material = $user->ID . '|' . (string) $user->user_pass . '|' . implode(',', $roles) . '|' . $ver;
    return substr(hash_hmac('sha256', $material, $secret), 0, 32);
}

function headless_admin_serialize_user(WP_User $user): array {
    return [
        'id'          => (int) $user->ID,
        'username'    => $user->user_login,
        'displayName' => $user->display_name ?: $user->user_login,
        'email'       => $user->user_email,
        'roles'       => array_values((array) $user->roles),
    ];
}

/**
 * Strict dedicated shared-secret verification (HEADLESS_ADMIN_SECRET via X-Admin-Secret only).
 */
function headless_admin_verify_secret(WP_REST_Request $request) {
    $defined = headless_admin_get_configured_secret();
    if ($defined === '') {
        return new WP_Error('admin_secret_not_configured', 'کلید امنیتی سرویس مدیریت روی وردپرس تنظیم نشده است', ['status' => 500]);
    }

    $secret = trim((string) ($request->get_header('X-Admin-Secret') ?: ''));
    if ($secret === '' || !hash_equals($defined, $secret)) {
        return new WP_Error('unauthorized', 'دسترسی غیرمجاز به سرویس مدیریت', ['status' => 401]);
    }

    if (!class_exists('WooCommerce')) {
        return new WP_Error('woocommerce_inactive', 'افزونه ووکامرس فعال نیست', ['status' => 500]);
    }

    return true;
}

/**
 * Stricter permission callback for all authenticated admin routes:
 * verifies dedicated shared secret, live WordPress user, WooCommerce capabilities,
 * and live session signature (invalidated on password reset, role change, or logout).
 */
function headless_admin_verify_admin_request(WP_REST_Request $request) {
    $secret_check = headless_admin_verify_secret($request);
    if (is_wp_error($secret_check)) {
        return $secret_check;
    }

    $user_id = absint($request->get_header('X-Admin-User-Id') ?: 0);
    if ($user_id <= 0) {
        return new WP_Error('unauthorized_user', 'شناسه کاربر مدیر ارسال نشده است', ['status' => 401]);
    }

    $user = get_userdata($user_id);
    if (!$user) {
        return new WP_Error('invalid_user', 'حساب کاربری مدیر معتبر نیست', ['status' => 401]);
    }

    if (!user_can($user, 'manage_woocommerce') && !user_can($user, 'manage_options')) {
        return new WP_Error('forbidden_role', 'این حساب کاربری مجوز مدیریت فروشگاه را ندارد', ['status' => 403]);
    }

    $provided_sig = trim((string) ($request->get_header('X-Admin-Session-Sig') ?: ''));
    $expected_sig = headless_admin_compute_session_sig($user);
    if ($provided_sig === '' || !hash_equals($expected_sig, $provided_sig)) {
        return new WP_Error('session_invalidated', 'نشست کاربری شما منقضی یا لغو شده است. لطفاً دوباره وارد شوید.', ['status' => 401]);
    }

    wp_set_current_user($user_id);
    return true;
}

/**
 * Live verification endpoint for the currently authenticated admin user.
 */
function headless_admin_auth_me() {
    $user = wp_get_current_user();
    if (!($user instanceof WP_User) || $user->ID <= 0) {
        return new WP_REST_Response([
            'code'    => 'invalid_user',
            'message' => 'حساب کاربری مدیر معتبر نیست',
        ], 401);
    }

    return new WP_REST_Response([
        'user' => headless_admin_serialize_user($user),
    ], 200);
}

/**
 * Persistently revokes active headless sessions for the authenticated admin user.
 */
function headless_admin_auth_logout() {
    $user_id = get_current_user_id();
    if ($user_id > 0) {
        headless_admin_bump_session_version($user_id);
    }
    return new WP_REST_Response(['ok' => true], 200);
}

/**
 * Authenticates a WordPress administrator or shop manager with balanced IP + account rate limits.
 */
function headless_admin_login(WP_REST_Request $request) {
    $params    = $request->get_json_params() ?: [];
    $username  = sanitize_text_field(trim((string) ($params['username'] ?? '')));
    $password  = (string) ($params['password'] ?? '');
    $client_ip = sanitize_text_field(trim((string) ($params['client_ip'] ?? $_SERVER['REMOTE_ADDR'] ?? 'unknown')));
    if ($client_ip === '') {
        $client_ip = 'unknown';
    }

    if ($username === '' || $password === '') {
        return new WP_REST_Response([
            'code'    => 'missing_credentials',
            'message' => 'نام کاربری و رمز عبور الزامی است',
        ], 400);
    }

    // Unify username and email into a single canonical account key without leaking existence
    $resolved_user = get_user_by('login', $username);
    if (!$resolved_user && strpos($username, '@') !== false) {
        $resolved_user = get_user_by('email', $username);
    }
    $canonical_account = ($resolved_user instanceof WP_User)
        ? ('uid:' . (int) $resolved_user->ID)
        : ('raw:' . strtolower($username));

    $ip_only_key   = 'ha_login_ip_' . md5($client_ip);
    $pair_rate_key = 'ha_login_pair_' . md5($canonical_account . '|' . $client_ip);
    $acct_rate_key = 'ha_login_acct_' . md5($canonical_account);

    $ip_only_attempts = (int) get_transient($ip_only_key);
    $pair_attempts    = (int) get_transient($pair_rate_key);
    $acct_attempts    = (int) get_transient($acct_rate_key);

    if ($ip_only_attempts >= 20 || $pair_attempts >= 8 || $acct_attempts >= 50) {
        return new WP_REST_Response([
            'code'    => 'too_many_attempts',
            'message' => 'تعداد تلاش‌های ناموفق بیش از حد مجاز است. لطفاً ۱۵ دقیقه دیگر دوباره امتحان کنید.',
        ], 429);
    }

    $user = wp_authenticate($username, $password);
    $is_permitted = !is_wp_error($user) && ($user instanceof WP_User) && (user_can($user, 'manage_woocommerce') || user_can($user, 'manage_options'));

    if (!$is_permitted) {
        set_transient($ip_only_key, $ip_only_attempts + 1, 15 * MINUTE_IN_SECONDS);
        set_transient($pair_rate_key, $pair_attempts + 1, 15 * MINUTE_IN_SECONDS);
        set_transient($acct_rate_key, $acct_attempts + 1, HOUR_IN_SECONDS);
        return new WP_REST_Response([
            'code'    => 'invalid_credentials',
            'message' => 'نام کاربری یا رمز عبور نادرست است',
        ], 401);
    }

    delete_transient($ip_only_key);
    delete_transient($pair_rate_key);
    delete_transient($acct_rate_key);

    return new WP_REST_Response([
        'user'       => headless_admin_serialize_user($user),
        'sessionSig' => headless_admin_compute_session_sig($user),
    ], 200);
}

/**
 * Dashboard KPIs and actionable summaries.
 */
function headless_admin_get_dashboard() {
    global $wpdb;

    $currency = function_exists('get_woocommerce_currency') ? get_woocommerce_currency() : 'IRR';
    $tz       = wp_timezone();
    $now      = new DateTimeImmutable('now', $tz);
    $today_utc = gmdate('Y-m-d H:i:s', $now->setTime(0, 0, 0)->getTimestamp());
    $month_utc = gmdate('Y-m-d H:i:s', $now->modify('-30 days')->setTime(0, 0, 0)->getTimestamp());

    $use_hpos = class_exists('\Automattic\WooCommerce\Utilities\OrderUtil')
        && \Automattic\WooCommerce\Utilities\OrderUtil::custom_orders_table_usage_is_enabled();

    if ($use_hpos) {
        $orders_table = $wpdb->prefix . 'wc_orders';
        $today_row = $wpdb->get_row(
            $wpdb->prepare(
                "SELECT
                    COUNT(*) AS total_count,
                    COALESCE(SUM(CASE WHEN status IN ('wc-processing', 'wc-completed') THEN 1 ELSE 0 END), 0) AS paid_count,
                    COALESCE(SUM(CASE WHEN status IN ('wc-processing', 'wc-completed') THEN total_amount ELSE 0 END), 0) AS paid_revenue
                 FROM {$orders_table}
                 WHERE type = 'shop_order'
                   AND status IN ('wc-processing', 'wc-completed', 'wc-on-hold', 'wc-pending')
                   AND date_created_gmt >= %s",
                $today_utc
            )
        );
        $month_row = $wpdb->get_row(
            $wpdb->prepare(
                "SELECT
                    COUNT(*) AS month_count,
                    COALESCE(SUM(total_amount), 0) AS month_revenue
                 FROM {$orders_table}
                 WHERE type = 'shop_order'
                   AND status IN ('wc-processing', 'wc-completed')
                   AND date_created_gmt >= %s",
                $month_utc
            )
        );
    } else {
        $today_row = $wpdb->get_row(
            $wpdb->prepare(
                "SELECT
                    COUNT(*) AS total_count,
                    COALESCE(SUM(CASE WHEN p.post_status IN ('wc-processing', 'wc-completed') THEN 1 ELSE 0 END), 0) AS paid_count,
                    COALESCE(SUM(CASE WHEN p.post_status IN ('wc-processing', 'wc-completed') THEN CAST(COALESCE(pm.meta_value, '0') AS DECIMAL(20, 4)) ELSE 0 END), 0) AS paid_revenue
                 FROM {$wpdb->posts} p
                 LEFT JOIN {$wpdb->postmeta} pm ON pm.post_id = p.ID AND pm.meta_key = '_order_total'
                 WHERE p.post_type = 'shop_order'
                   AND p.post_status IN ('wc-processing', 'wc-completed', 'wc-on-hold', 'wc-pending')
                   AND p.post_date_gmt >= %s",
                $today_utc
            )
        );
        $month_row = $wpdb->get_row(
            $wpdb->prepare(
                "SELECT
                    COUNT(*) AS month_count,
                    COALESCE(SUM(CAST(COALESCE(pm.meta_value, '0') AS DECIMAL(20, 4))), 0) AS month_revenue
                 FROM {$wpdb->posts} p
                 LEFT JOIN {$wpdb->postmeta} pm ON pm.post_id = p.ID AND pm.meta_key = '_order_total'
                 WHERE p.post_type = 'shop_order'
                   AND p.post_status IN ('wc-processing', 'wc-completed')
                   AND p.post_date_gmt >= %s",
                $month_utc
            )
        );
    }

    $today_orders_count = (int) ($today_row->total_count ?? 0);
    $today_paid_count   = (int) ($today_row->paid_count ?? 0);
    $today_revenue      = (float) ($today_row->paid_revenue ?? 0);
    $month_orders_count = (int) ($month_row->month_count ?? 0);
    $month_revenue      = (float) ($month_row->month_revenue ?? 0);

    $processing_count = function_exists('wc_orders_count') ? (int) wc_orders_count('processing') : 0;
    $completed_count  = function_exists('wc_orders_count') ? (int) wc_orders_count('completed') : 0;
    $pending_count    = function_exists('wc_orders_count') ? (int) wc_orders_count('pending') : 0;
    $on_hold_count    = function_exists('wc_orders_count') ? (int) wc_orders_count('on-hold') : 0;

    // Recent actionable orders (processing & on-hold first)
    $recent_orders_raw = wc_get_orders([
        'type'    => 'shop_order',
        'limit'   => 8,
        'orderby' => 'date',
        'order'   => 'DESC',
        'status'  => ['processing', 'on-hold', 'pending', 'completed'],
    ]);
    $recent_orders = array_values(array_map(
        'headless_admin_serialize_order_summary',
        array_filter($recent_orders_raw, function ($o) {
            return $o instanceof WC_Order;
        })
    ));

    // Out of stock & low stock products (including variable products via wc_product_meta_lookup)
    $out_of_stock_res = wc_get_products([
        'limit'        => 8,
        'paginate'     => true,
        'status'       => ['publish', 'private'],
        'stock_status' => 'outofstock',
    ]);
    $out_of_stock_total  = (int) ($out_of_stock_res->total ?? 0);
    // Align admin low-stock warning with storefront low-stock visibility (< 10 units)
    $low_stock_threshold = 9;
    $lookup_table        = $wpdb->prefix . 'wc_product_meta_lookup';

    $low_stock_parent_ids = array_values(array_filter(array_map('absint', (array) $wpdb->get_col(
        $wpdb->prepare(
            "SELECT
                CASE
                    WHEN p.post_type = 'product_variation' AND p.post_parent > 0 THEN p.post_parent
                    ELSE p.ID
                END AS parent_id
             FROM {$lookup_table} l
             INNER JOIN {$wpdb->posts} p ON p.ID = l.product_id
             INNER JOIN {$wpdb->posts} parent ON parent.ID = (
                CASE
                    WHEN p.post_type = 'product_variation' AND p.post_parent > 0 THEN p.post_parent
                    ELSE p.ID
                END
             )
             WHERE l.stock_status = 'instock'
               AND l.stock_quantity IS NOT NULL
               AND l.stock_quantity > 0
               AND l.stock_quantity <= %d
               AND p.post_type IN ('product', 'product_variation')
               AND p.post_status IN ('publish', 'private')
               AND parent.post_type = 'product'
               AND parent.post_status IN ('publish', 'private')
             GROUP BY parent_id
             ORDER BY MIN(l.stock_quantity) ASC, MAX(parent.post_modified_gmt) DESC",
            $low_stock_threshold
        )
    ))));
    $low_stock_total = count($low_stock_parent_ids);

    $attention_products = [];
    $seen_ids = [];
    foreach (($out_of_stock_res->products ?? []) as $p) {
        if ($p) {
            $attention_products[] = headless_admin_serialize_product($p, false);
            $seen_ids[$p->get_id()] = true;
        }
    }

    if (count($attention_products) < 8 && !empty($low_stock_parent_ids)) {
        $remaining_ids = [];
        foreach ($low_stock_parent_ids as $pid) {
            if (!isset($seen_ids[$pid])) {
                $remaining_ids[] = $pid;
                if (count($remaining_ids) >= (8 - count($attention_products))) {
                    break;
                }
            }
        }

        if (!empty($remaining_ids)) {
            $low_stock_products = wc_get_products([
                'include' => $remaining_ids,
                'limit'   => count($remaining_ids),
                'status'  => ['publish', 'private'],
                'orderby' => 'include',
            ]);
            foreach ($low_stock_products as $p) {
                if ($p && !isset($seen_ids[$p->get_id()])) {
                    $attention_products[] = headless_admin_serialize_product($p, false);
                    $seen_ids[$p->get_id()] = true;
                }
            }
        }
    }

    $total_products_counts = wp_count_posts('product');
    $published_products = (int) ($total_products_counts->publish ?? 0);
    $draft_products     = (int) ($total_products_counts->draft ?? 0);

    return new WP_REST_Response([
        'currency' => $currency,
        'kpis'     => [
            'todayOrdersCount'   => $today_orders_count,
            'todayPaidCount'     => $today_paid_count,
            'todayRevenue'       => $today_revenue,
            'monthOrdersCount'   => $month_orders_count,
            'monthRevenue'       => $month_revenue,
            'processingOrders'   => $processing_count,
            'completedOrders'    => $completed_count,
            'pendingOrders'      => $pending_count + $on_hold_count,
            'publishedProducts'  => $published_products,
            'draftProducts'      => $draft_products,
            'outOfStockCount'    => $out_of_stock_total,
            'lowStockCount'      => $low_stock_total,
        ],
        'recentOrders'      => $recent_orders,
        'attentionProducts' => array_slice($attention_products, 0, 8),
    ], 200);
}

/**
 * Store metadata: currency, categories, global attributes, and order statuses.
 */
function headless_admin_get_meta() {
    $currency = function_exists('get_woocommerce_currency') ? get_woocommerce_currency() : 'IRR';

    $terms = get_terms([
        'taxonomy'   => 'product_cat',
        'hide_empty' => false,
        'orderby'    => 'name',
        'order'      => 'ASC',
    ]);

    $categories = [];
    if (!is_wp_error($terms) && is_array($terms)) {
        foreach ($terms as $term) {
            $categories[] = [
                'id'     => (int) $term->term_id,
                'name'   => $term->name,
                'slug'   => urldecode($term->slug),
                'parent' => (int) $term->parent,
                'count'  => (int) $term->count,
            ];
        }
    }

    $attributes = [];
    if (function_exists('wc_get_attribute_taxonomies')) {
        foreach (wc_get_attribute_taxonomies() as $tax) {
            $taxonomy_name = wc_attribute_taxonomy_name($tax->attribute_name);
            $attr_terms = get_terms([
                'taxonomy'   => $taxonomy_name,
                'hide_empty' => false,
            ]);
            $options = [];
            if (!is_wp_error($attr_terms) && is_array($attr_terms)) {
                foreach ($attr_terms as $t) {
                    $options[] = [
                        'id'   => (int) $t->term_id,
                        'name' => $t->name,
                        'slug' => urldecode($t->slug),
                    ];
                }
            }
            $attributes[] = [
                'id'       => (int) $tax->attribute_id,
                'name'     => $tax->attribute_label,
                'slug'     => $taxonomy_name,
                'options'  => $options,
            ];
        }
    }

    return new WP_REST_Response([
        'currency'   => $currency,
        'categories' => $categories,
        'attributes' => $attributes,
    ], 200);
}

/**
 * Upload product image to WordPress Media Library.
 */
function headless_admin_upload_media(WP_REST_Request $request) {
    require_once ABSPATH . 'wp-admin/includes/file.php';
    require_once ABSPATH . 'wp-admin/includes/image.php';
    require_once ABSPATH . 'wp-admin/includes/media.php';

    $files = $request->get_file_params();
    $file  = $files['file'] ?? null;

    if (empty($file) || !is_array($file) || empty($file['tmp_name'])) {
        return new WP_REST_Response([
            'code'    => 'missing_file',
            'message' => 'فایل تصویر ارسال نشده است',
        ], 400);
    }

    if (!empty($file['error'])) {
        return new WP_REST_Response([
            'code'    => 'upload_error',
            'message' => 'خطا در دریافت فایل تصویر (کد ' . intval($file['error']) . ')',
        ], 400);
    }

    $max_bytes = 8 * 1024 * 1024; // 8 MB
    if ((int) ($file['size'] ?? 0) > $max_bytes) {
        return new WP_REST_Response([
            'code'    => 'file_too_large',
            'message' => 'حجم تصویر نباید بیشتر از ۸ مگابایت باشد',
        ], 400);
    }

    $allowed_mimes = [
        'jpg|jpeg|jpe' => 'image/jpeg',
        'png'          => 'image/png',
        'webp'         => 'image/webp',
        'gif'          => 'image/gif',
    ];

    $checked = wp_check_filetype_and_ext($file['tmp_name'], $file['name'], $allowed_mimes);
    if (empty($checked['type']) || empty($checked['ext'])) {
        return new WP_REST_Response([
            'code'    => 'invalid_file_type',
            'message' => 'فقط فرمت‌های تصویری JPG، PNG، WebP و GIF مجاز هستند',
        ], 400);
    }

    $upload = wp_handle_upload($file, [
        'test_form' => false,
        'mimes'     => $allowed_mimes,
    ]);

    if (!empty($upload['error'])) {
        error_log('[headless-admin] media upload error: ' . (string) $upload['error']);
        return new WP_REST_Response([
            'code'    => 'wp_upload_failed',
            'message' => 'خطا در ذخیره‌سازی تصویر روی سرور',
        ], 500);
    }

    $author_id = absint($request->get_header('X-Admin-User-Id') ?: 0);
    $attachment = [
        'post_mime_type' => $upload['type'],
        'post_title'     => sanitize_file_name(pathinfo($upload['file'], PATHINFO_FILENAME)),
        'post_content'   => '',
        'post_status'    => 'inherit',
        'post_author'    => $author_id,
    ];

    $attach_id = wp_insert_attachment($attachment, $upload['file']);
    if (is_wp_error($attach_id) || !$attach_id) {
        if (!empty($upload['file']) && file_exists($upload['file'])) {
            @unlink($upload['file']);
        }
        return new WP_REST_Response([
            'code'    => 'attachment_failed',
            'message' => 'خطا در ثبت تصویر در کتابخانه رسانه',
        ], 500);
    }

    $attach_data = wp_generate_attachment_metadata($attach_id, $upload['file']);
    wp_update_attachment_metadata($attach_id, $attach_data);

    return new WP_REST_Response([
        'id'            => (int) $attach_id,
        'url'           => wp_get_attachment_url($attach_id),
        'thumbnail_url' => wp_get_attachment_image_url($attach_id, 'woocommerce_thumbnail') ?: wp_get_attachment_url($attach_id),
    ], 201);
}

/**
 * List products with search, category, stock, status, and type filters.
 */
function headless_admin_list_products(WP_REST_Request $request) {
    global $wpdb;

    $page         = max(1, absint($request->get_param('page') ?: 1));
    $per_page     = min(50, max(1, absint($request->get_param('per_page') ?: 20)));
    $search       = sanitize_text_field(trim((string) ($request->get_param('search') ?? '')));
    $category     = sanitize_text_field(trim((string) ($request->get_param('category') ?? '')));
    $status       = sanitize_key((string) ($request->get_param('status') ?? 'any'));
    $stock_status = sanitize_key((string) ($request->get_param('stock_status') ?? ''));
    $type         = sanitize_key((string) ($request->get_param('type') ?? ''));

    $allowed_statuses = ['publish', 'draft', 'pending', 'private'];
    $query_statuses   = in_array($status, $allowed_statuses, true) ? [$status] : $allowed_statuses;

    $args = [
        'limit'    => $per_page,
        'page'     => $page,
        'paginate' => true,
        'orderby'  => 'date',
        'order'    => 'DESC',
        'status'   => $query_statuses,
    ];

    if ($category !== '') {
        if (is_numeric($category)) {
            $term = get_term(absint($category), 'product_cat');
            if ($term && !is_wp_error($term)) {
                $args['category'] = [$term->slug];
            }
        } else {
            $args['category'] = [$category];
        }
    }

    $low_stock_ids = null;
    if ($stock_status === 'lowstock') {
        $lookup_table  = $wpdb->prefix . 'wc_product_meta_lookup';
        $low_stock_ids = array_values(array_filter(array_map('absint', (array) $wpdb->get_col(
            "SELECT
                CASE
                    WHEN p.post_type = 'product_variation' AND p.post_parent > 0 THEN p.post_parent
                    ELSE p.ID
                END AS parent_id
             FROM {$lookup_table} l
             INNER JOIN {$wpdb->posts} p ON p.ID = l.product_id
             INNER JOIN {$wpdb->posts} parent ON parent.ID = (
                CASE
                    WHEN p.post_type = 'product_variation' AND p.post_parent > 0 THEN p.post_parent
                    ELSE p.ID
                END
             )
             WHERE l.stock_status = 'instock'
               AND l.stock_quantity IS NOT NULL
               AND l.stock_quantity > 0
               AND l.stock_quantity < 10
               AND p.post_type IN ('product', 'product_variation')
               AND p.post_status IN ('publish', 'draft', 'pending', 'private')
               AND parent.post_type = 'product'
               AND parent.post_status IN ('publish', 'draft', 'pending', 'private')
             GROUP BY parent_id
             ORDER BY MIN(l.stock_quantity) ASC"
        ))));

        if (empty($low_stock_ids)) {
            $currency = function_exists('get_woocommerce_currency') ? get_woocommerce_currency() : 'IRR';
            return new WP_REST_Response([
                'items'       => [],
                'total'       => 0,
                'total_pages' => 1,
                'page'        => $page,
                'per_page'    => $per_page,
                'currency'    => $currency,
            ], 200);
        }
        $args['include'] = $low_stock_ids;
    } elseif (in_array($stock_status, ['instock', 'outofstock', 'onbackorder'], true)) {
        $args['stock_status'] = $stock_status;
    }

    if (in_array($type, ['simple', 'variable'], true)) {
        $args['type'] = $type;
    }

    if ($search !== '') {
        // Also resolve direct SKU match so searching by SKU always finds the item
        $sku_product_id = wc_get_product_id_by_sku($search);
        if ($sku_product_id > 0) {
            $sku_product = wc_get_product($sku_product_id);
            if ($sku_product && $sku_product->is_type('variation') && $sku_product->get_parent_id()) {
                $sku_product_id = $sku_product->get_parent_id();
            }
            if (is_array($low_stock_ids)) {
                $intersect = array_values(array_intersect($low_stock_ids, [$sku_product_id]));
                if (empty($intersect)) {
                    $currency = function_exists('get_woocommerce_currency') ? get_woocommerce_currency() : 'IRR';
                    return new WP_REST_Response([
                        'items'       => [],
                        'total'       => 0,
                        'total_pages' => 1,
                        'page'        => $page,
                        'per_page'    => $per_page,
                        'currency'    => $currency,
                    ], 200);
                }
                $args['include'] = $intersect;
            } else {
                $args['include'] = [$sku_product_id];
            }
        } else {
            $args['s'] = $search;
        }
    }

    $result = wc_get_products($args);
    $items  = array_map(function ($product) {
        return headless_admin_serialize_product($product, false);
    }, $result->products ?? []);

    $currency = function_exists('get_woocommerce_currency') ? get_woocommerce_currency() : 'IRR';

    return new WP_REST_Response([
        'items'       => $items,
        'total'       => (int) ($result->total ?? 0),
        'total_pages' => (int) ($result->max_num_pages ?? 1),
        'page'        => $page,
        'per_page'    => $per_page,
        'currency'    => $currency,
    ], 200);
}

/**
 * Get single product details (including attributes & variations).
 */
function headless_admin_get_product(WP_REST_Request $request) {
    $id      = absint($request['id']);
    $product = wc_get_product($id);

    if (!$product || $product->is_type('variation') || $product->get_status() === 'trash') {
        return new WP_REST_Response([
            'code'    => 'not_found',
            'message' => 'محصول مورد نظر یافت نشد',
        ], 404);
    }

    return new WP_REST_Response([
        'product'  => headless_admin_serialize_product($product, true),
        'currency' => function_exists('get_woocommerce_currency') ? get_woocommerce_currency() : 'IRR',
    ], 200);
}

/**
 * Create a new Simple or Variable product.
 */
function headless_admin_create_product(WP_REST_Request $request) {
    $params = $request->get_json_params() ?: [];
    $name   = sanitize_text_field(trim((string) ($params['name'] ?? '')));
    $type   = sanitize_key((string) ($params['type'] ?? 'simple'));

    if ($name === '') {
        return new WP_REST_Response([
            'code'    => 'missing_name',
            'message' => 'نام محصول الزامی است',
        ], 400);
    }

    if (!in_array($type, ['simple', 'variable'], true)) {
        $type = 'simple';
    }

    $product = ($type === 'variable') ? new WC_Product_Variable() : new WC_Product_Simple();
    $res = headless_admin_apply_and_save_product($product, $params, true, $type);

    if (is_wp_error($res)) {
        $err_data = $res->get_error_data();
        return new WP_REST_Response([
            'code'    => $res->get_error_code(),
            'message' => $res->get_error_message(),
        ], is_array($err_data) && isset($err_data['status']) ? $err_data['status'] : 400);
    }

    return new WP_REST_Response([
        'product'  => headless_admin_serialize_product($res, true),
        'currency' => function_exists('get_woocommerce_currency') ? get_woocommerce_currency() : 'IRR',
    ], 201);
}

/**
 * Update existing product (supports partial quick-edit and full edit with variations).
 */
function headless_admin_update_product(WP_REST_Request $request) {
    $id      = absint($request['id']);
    $product = wc_get_product($id);

    if (!$product || $product->is_type('variation') || $product->get_status() === 'trash') {
        return new WP_REST_Response([
            'code'    => 'not_found',
            'message' => 'محصول مورد نظر یافت نشد',
        ], 404);
    }

    $params      = $request->get_json_params() ?: [];
    $target_type = isset($params['type']) ? sanitize_key((string) $params['type']) : $product->get_type();
    if (!in_array($target_type, ['simple', 'variable'], true)) {
        $target_type = $product->get_type();
    }

    $res = headless_admin_apply_and_save_product($product, $params, false, $target_type);
    if (is_wp_error($res)) {
        $err_data = $res->get_error_data();
        return new WP_REST_Response([
            'code'    => $res->get_error_code(),
            'message' => $res->get_error_message(),
        ], is_array($err_data) && isset($err_data['status']) ? $err_data['status'] : 400);
    }

    return new WP_REST_Response([
        'product'  => headless_admin_serialize_product($res, true),
        'currency' => function_exists('get_woocommerce_currency') ? get_woocommerce_currency() : 'IRR',
    ], 200);
}

/**
 * Trash (or permanently delete with force=1) a product.
 */
function headless_admin_delete_product(WP_REST_Request $request) {
    $id      = absint($request['id']);
    $force   = ($request->get_param('force') === '1' || $request->get_param('force') === 'true');
    $product = wc_get_product($id);

    if (!$product || $product->is_type('variation')) {
        return new WP_REST_Response([
            'code'    => 'not_found',
            'message' => 'محصول مورد نظر یافت نشد',
        ], 404);
    }

    $deleted = $product->delete($force);
    if (!$deleted) {
        return new WP_REST_Response([
            'code'    => 'delete_failed',
            'message' => 'حذف محصول انجام نشد',
        ], 500);
    }

    return new WP_REST_Response([
        'deleted' => true,
        'id'      => $id,
    ], 200);
}

/**
 * Defensively resolves a global WooCommerce product attribute taxonomy from raw or decoded slugs
 * (handles non-ASCII/Persian taxonomy slugs like `pa_%d8%b1%d9%86%da%af` and `pa_رنگ`).
 */
function headless_admin_resolve_global_attribute_taxonomy(string $raw_slug, string $raw_name = ''): array {
    $seed = $raw_slug !== '' ? $raw_slug : $raw_name;
    if ($seed === '') {
        return ['tax_id' => 0, 'taxonomy' => ''];
    }

    $decoded = urldecode($seed);
    $bare_raw = preg_replace('/^pa_/', '', $seed);
    $bare_dec = preg_replace('/^pa_/', '', $decoded);

    $candidates = array_values(array_unique(array_filter([
        $seed,
        $decoded,
        $bare_raw,
        $bare_dec,
        sanitize_title($bare_dec),
        'pa_' . sanitize_title($bare_dec),
        function_exists('wc_attribute_taxonomy_slug') ? wc_attribute_taxonomy_slug($seed) : '',
        function_exists('wc_attribute_taxonomy_slug') ? wc_attribute_taxonomy_slug($decoded) : '',
    ])));

    foreach ($candidates as $cand) {
        if (function_exists('wc_attribute_taxonomy_id_by_name')) {
            $tax_id = (int) wc_attribute_taxonomy_id_by_name($cand);
            if ($tax_id > 0) {
                $full_taxonomy = '';
                if (function_exists('wc_attribute_taxonomy_name_by_id')) {
                    $full_taxonomy = (string) wc_attribute_taxonomy_name_by_id($tax_id);
                }
                if ($full_taxonomy === '' || !taxonomy_exists($full_taxonomy)) {
                    $full_taxonomy = taxonomy_exists($cand)
                        ? $cand
                        : (function_exists('wc_attribute_taxonomy_name') ? wc_attribute_taxonomy_name($cand) : $cand);
                }
                if ($full_taxonomy !== '' && taxonomy_exists($full_taxonomy)) {
                    return ['tax_id' => $tax_id, 'taxonomy' => $full_taxonomy];
                }
            }
        }
        if (strpos($cand, 'pa_') === 0 && taxonomy_exists($cand)) {
            $tax_id = function_exists('wc_attribute_taxonomy_id_by_name')
                ? (int) wc_attribute_taxonomy_id_by_name($cand)
                : 0;
            return ['tax_id' => $tax_id, 'taxonomy' => $cand];
        }
    }

    return ['tax_id' => 0, 'taxonomy' => ''];
}

/**
 * Shared product save logic: runs ALL validations BEFORE any DB mutations (type switch, parent/variation saves)
 * and wraps WooCommerce data setters/saves in WC_Data_Exception handling to prevent partial writes.
 */
function headless_admin_apply_and_save_product(WC_Product $product, array $params, bool $is_create, string $target_type = '') {
    $existing_id    = (int) $product->get_id();
    $effective_type = in_array($target_type, ['simple', 'variable'], true) ? $target_type : $product->get_type();

    // --- PHASE 1: Pure pre-validation (zero DB mutations) ---
    if (array_key_exists('name', $params)) {
        $name = sanitize_text_field(trim((string) $params['name']));
        if ($name === '') {
            return new WP_Error('invalid_name', 'نام محصول نمی‌تواند خالی باشد', ['status' => 400]);
        }
    }

    $effective_parent_sku = (string) $product->get_sku();
    if (array_key_exists('sku', $params)) {
        $sku = sanitize_text_field(trim((string) $params['sku']));
        if ($sku !== '') {
            $owner_id = wc_get_product_id_by_sku($sku);
            if ($owner_id && (int) $owner_id !== $existing_id) {
                return new WP_Error('duplicate_sku', 'این کد کالا (SKU) قبلاً برای محصول دیگری ثبت شده است', ['status' => 400]);
            }
        }
        $effective_parent_sku = $sku;
    }

    if ($effective_type === 'simple') {
        $has_reg_param  = array_key_exists('regular_price', $params);
        $has_sale_param = array_key_exists('sale_price', $params);
        if ($has_reg_param && $params['regular_price'] !== '' && $params['regular_price'] !== null) {
            if (!is_numeric($params['regular_price']) || floatval($params['regular_price']) < 0) {
                return new WP_Error('invalid_regular_price', 'قیمت عادی نامعتبر است', ['status' => 400]);
            }
        }
        if ($has_sale_param && $params['sale_price'] !== '' && $params['sale_price'] !== null) {
            if (!is_numeric($params['sale_price']) || floatval($params['sale_price']) < 0) {
                return new WP_Error('invalid_sale_price', 'قیمت فروش ویژه نامعتبر است', ['status' => 400]);
            }
        }
        $effective_reg = $has_reg_param
            ? (($params['regular_price'] === '' || $params['regular_price'] === null) ? 0.0 : floatval($params['regular_price']))
            : floatval($product->get_regular_price());
        $effective_sale = $has_sale_param
            ? (($params['sale_price'] === '' || $params['sale_price'] === null || floatval($params['sale_price']) <= 0) ? 0.0 : floatval($params['sale_price']))
            : floatval($product->get_sale_price());

        if ($effective_sale > 0 && ($effective_reg <= 0 || $effective_sale >= $effective_reg)) {
            return new WP_Error('invalid_sale_price', 'برای ثبت قیمت فروش ویژه، ابتدا قیمت عادی معتبر وارد کنید و قیمت ویژه باید کمتر از قیمت عادی باشد', ['status' => 400]);
        }
    }

    $existing_child_ids = ($existing_id > 0 && $product->is_type('variable'))
        ? array_map('intval', $product->get_children())
        : [];

    if ($effective_type === 'variable' && array_key_exists('variations', $params) && is_array($params['variations'])) {
        $seen_v_skus = [];
        $parent_sku_lower = strtolower($effective_parent_sku);

        foreach ($params['variations'] as $var_input) {
            if (!is_array($var_input)) {
                continue;
            }
            $v_id         = absint($var_input['id'] ?? 0);
            $owned_var_id = ($v_id > 0 && in_array($v_id, $existing_child_ids, true)) ? $v_id : 0;
            $v_sku        = sanitize_text_field(trim((string) ($var_input['sku'] ?? '')));

            if ($v_sku !== '') {
                $v_sku_lower = strtolower($v_sku);
                if ($parent_sku_lower !== '' && $v_sku_lower === $parent_sku_lower) {
                    return new WP_Error('duplicate_variation_sku', 'کد SKU تنوع («' . $v_sku . '») نمی‌تواند با کد SKU محصول اصلی یکسان باشد', ['status' => 400]);
                }
                if (in_array($v_sku_lower, $seen_v_skus, true)) {
                    return new WP_Error('duplicate_variation_sku', 'کد SKU تنوع («' . $v_sku . '») در لیست تکراری است', ['status' => 400]);
                }
                $seen_v_skus[] = $v_sku_lower;
                $sku_owner = wc_get_product_id_by_sku($v_sku);
                if ($sku_owner && (int) $sku_owner !== $owned_var_id) {
                    return new WP_Error('duplicate_variation_sku', 'کد SKU تنوع («' . $v_sku . '») قبلاً ثبت شده است', ['status' => 400]);
                }
            }

            $v_has_reg  = array_key_exists('regular_price', $var_input);
            $v_has_sale = array_key_exists('sale_price', $var_input);
            if ($v_has_reg && $var_input['regular_price'] !== '' && $var_input['regular_price'] !== null) {
                if (!is_numeric($var_input['regular_price']) || floatval($var_input['regular_price']) < 0) {
                    return new WP_Error('invalid_variation_price', 'قیمت عادی تنوع نامعتبر است', ['status' => 400]);
                }
            }
            if ($v_has_sale && $var_input['sale_price'] !== '' && $var_input['sale_price'] !== null) {
                if (!is_numeric($var_input['sale_price']) || floatval($var_input['sale_price']) < 0) {
                    return new WP_Error('invalid_variation_sale_price', 'قیمت فروش ویژه تنوع نامعتبر است', ['status' => 400]);
                }
            }

            $existing_var_reg = 0.0;
            if (!$v_has_reg && $owned_var_id > 0) {
                $existing_var = wc_get_product($owned_var_id);
                if ($existing_var) {
                    $existing_var_reg = floatval($existing_var->get_regular_price());
                }
            }
            $v_reg = $v_has_reg
                ? (($var_input['regular_price'] === '' || $var_input['regular_price'] === null) ? 0.0 : floatval($var_input['regular_price']))
                : $existing_var_reg;
            $v_sale = $v_has_sale
                ? (($var_input['sale_price'] === '' || $var_input['sale_price'] === null || floatval($var_input['sale_price']) <= 0) ? 0.0 : floatval($var_input['sale_price']))
                : 0.0;

            if ($v_sale > 0 && ($v_reg <= 0 || $v_sale >= $v_reg)) {
                return new WP_Error('invalid_variation_sale_price', 'برای ثبت قیمت فروش ویژه تنوع، ابتدا قیمت عادی معتبر وارد کنید و قیمت ویژه باید کمتر از قیمت عادی باشد', ['status' => 400]);
            }
        }
    }

    // --- PHASE 2: Apply validated changes atomically with exception handling ---
    $orphaned_children_to_clean = [];
    if (!$is_create && $effective_type !== $product->get_type()) {
        if ($product->is_type('variable') && $effective_type === 'simple') {
            $orphaned_children_to_clean = $existing_child_ids;
        }
        wp_set_object_terms($existing_id, $effective_type, 'product_type');
        wc_delete_product_transients($existing_id);
        $reloaded_product = wc_get_product($existing_id);
        if (!$reloaded_product) {
            return new WP_Error('save_failed', 'خطا در تغییر نوع محصول در ووکامرس', ['status' => 500]);
        }
        $product = $reloaded_product;
    }

    try {
        if (array_key_exists('name', $params)) {
            $product->set_name(sanitize_text_field(trim((string) $params['name'])));
        }

        if (array_key_exists('slug', $params)) {
            $slug = sanitize_title((string) $params['slug']);
            if ($slug !== '') {
                $product->set_slug($slug);
            }
        }

        if (array_key_exists('sku', $params)) {
            $product->set_sku($effective_parent_sku);
        }
        if (($is_create || array_key_exists('sku', $params)) && $product->get_sku() === '') {
            // Generate clean fallback SKU because the storefront product route resolves by SKU
            $product->set_sku('SKU-' . strtoupper(substr(md5(uniqid('', true)), 0, 8)));
        }

        if (array_key_exists('status', $params)) {
            $status = sanitize_key((string) $params['status']);
            if (in_array($status, ['publish', 'draft', 'pending', 'private'], true)) {
                $product->set_status($status);
            }
        } elseif ($is_create) {
            $product->set_status('publish');
        }

        if (array_key_exists('featured', $params)) {
            $product->set_featured((bool) $params['featured']);
        }

        if (array_key_exists('description', $params)) {
            $product->set_description(wp_kses_post((string) $params['description']));
        }

        if (array_key_exists('short_description', $params)) {
            $product->set_short_description(wp_kses_post((string) $params['short_description']));
        }

        if (array_key_exists('category_ids', $params) && is_array($params['category_ids'])) {
            $cat_ids = array_values(array_filter(array_map('absint', $params['category_ids'])));
            $product->set_category_ids($cat_ids);
        }

        if (array_key_exists('image_id', $params)) {
            $img_id = absint($params['image_id']);
            $product->set_image_id($img_id > 0 ? $img_id : '');
        }

        if (array_key_exists('gallery_image_ids', $params) && is_array($params['gallery_image_ids'])) {
            $gallery_ids = array_values(array_filter(array_map('absint', $params['gallery_image_ids'])));
            $product->set_gallery_image_ids($gallery_ids);
        }

        // Simple product pricing & inventory (also safe if quick-editing)
        if ($product->is_type('simple')) {
            if (array_key_exists('regular_price', $params)) {
                $reg = ($params['regular_price'] === '' || $params['regular_price'] === null) ? '' : (string) max(0, floatval($params['regular_price']));
                $product->set_regular_price($reg);
            }
            if (array_key_exists('sale_price', $params)) {
                $sale = ($params['sale_price'] === '' || $params['sale_price'] === null || floatval($params['sale_price']) <= 0)
                    ? ''
                    : (string) floatval($params['sale_price']);
                $product->set_sale_price($sale);
            }
            if (array_key_exists('manage_stock', $params)) {
                $manage_stock = (bool) $params['manage_stock'];
                $product->set_manage_stock($manage_stock);
                if (!$manage_stock) {
                    $product->set_stock_quantity(null);
                }
            }
            if ($product->managing_stock()) {
                if (array_key_exists('stock_quantity', $params) && $params['stock_quantity'] !== '' && $params['stock_quantity'] !== null) {
                    $qty = max(0, intval($params['stock_quantity']));
                    $product->set_stock_quantity($qty);
                    $product->set_stock_status($qty > 0 ? 'instock' : 'outofstock');
                } elseif (array_key_exists('stock_status', $params)) {
                    $ss = sanitize_key((string) $params['stock_status']);
                    if (in_array($ss, ['instock', 'outofstock', 'onbackorder'], true)) {
                        $product->set_stock_status($ss);
                    }
                }
            } elseif (array_key_exists('stock_status', $params)) {
                $ss = sanitize_key((string) $params['stock_status']);
                if (in_array($ss, ['instock', 'outofstock', 'onbackorder'], true)) {
                    $product->set_stock_status($ss);
                }
            }
        }

        // Variable product attributes
        if ($product->is_type('variable') && array_key_exists('attributes', $params) && is_array($params['attributes'])) {
            $wc_attributes = [];
            $position = 0;

            foreach ($params['attributes'] as $attr_input) {
                if (!is_array($attr_input)) {
                    continue;
                }
                $raw_name = trim((string) ($attr_input['name'] ?? ''));
                $raw_slug = trim((string) ($attr_input['slug'] ?? ''));
                $options  = array_values(array_filter(array_map(function ($opt) {
                    return sanitize_text_field(trim((string) $opt));
                }, (array) ($attr_input['options'] ?? []))));

                if (($raw_name === '' && $raw_slug === '') || empty($options)) {
                    continue;
                }

                $attr     = new WC_Product_Attribute();
                $resolved = headless_admin_resolve_global_attribute_taxonomy($raw_slug, $raw_name);
                $tax_id   = (int) $resolved['tax_id'];
                $full_tax = (string) $resolved['taxonomy'];

                if ($tax_id > 0 && $full_tax !== '') {
                    $term_ids = [];
                    foreach ($options as $opt_name) {
                        $term = get_term_by('name', $opt_name, $full_tax);
                        if (!$term) {
                            $term = get_term_by('slug', sanitize_title($opt_name), $full_tax);
                        }
                        if (!$term) {
                            $inserted = wp_insert_term($opt_name, $full_tax);
                            if (!is_wp_error($inserted) && !empty($inserted['term_id'])) {
                                $term_ids[] = (int) $inserted['term_id'];
                            }
                        } else {
                            $term_ids[] = (int) $term->term_id;
                        }
                    }
                    $attr->set_id($tax_id);
                    $attr->set_name($full_tax);
                    $attr->set_options($term_ids);
                } else {
                    $attr->set_id(0);
                    $attr->set_name(sanitize_text_field($raw_name ?: $raw_slug));
                    $attr->set_options($options);
                }

                $attr->set_position($position++);
                $attr->set_visible(true);
                $attr->set_variation(true);
                $wc_attributes[] = $attr;
            }

            $product->set_attributes($wc_attributes);
        }

        $product_id = $product->save();
        if (!$product_id) {
            return new WP_Error('save_failed', 'خطا در ذخیره‌سازی محصول در ووکامرس', ['status' => 500]);
        }
    } catch (WC_Data_Exception $e) {
        return new WP_Error($e->getErrorCode() ?: 'invalid_product_data', $e->getMessage(), ['status' => 400]);
    }

    // Clean up orphaned child variations if converted from variable -> simple
    if ($product->is_type('simple') && !empty($orphaned_children_to_clean)) {
        foreach ($orphaned_children_to_clean as $orphan_id) {
            $orphan_var = wc_get_product($orphan_id);
            if ($orphan_var && $orphan_var->is_type('variation')) {
                $orphan_var->delete(true);
            }
        }
    }

    // Save variations if provided for variable products
    if ($product->is_type('variable') && array_key_exists('variations', $params) && is_array($params['variations'])) {
        $current_child_ids = array_map('intval', $product->get_children());
        $kept_child_ids    = [];

        try {
            foreach ($params['variations'] as $var_input) {
                if (!is_array($var_input)) {
                    continue;
                }
                $var_id    = absint($var_input['id'] ?? 0);
                $variation = ($var_id > 0 && in_array($var_id, $current_child_ids, true))
                    ? new WC_Product_Variation($var_id)
                    : new WC_Product_Variation();

                $variation->set_parent_id($product_id);
                $variation->set_status('publish');

                if (array_key_exists('sku', $var_input)) {
                    $v_sku = sanitize_text_field(trim((string) $var_input['sku']));
                    if ($v_sku !== '') {
                        $sku_owner = wc_get_product_id_by_sku($v_sku);
                        if ($sku_owner && (int) $sku_owner !== (int) $variation->get_id()) {
                            throw new WC_Data_Exception('duplicate_variation_sku', 'کد SKU تنوع («' . $v_sku . '») تکراری است');
                        }
                    }
                    $variation->set_sku($v_sku);
                }

                if (array_key_exists('regular_price', $var_input)) {
                    $v_reg = ($var_input['regular_price'] === '' || $var_input['regular_price'] === null) ? '' : (string) max(0, floatval($var_input['regular_price']));
                    $variation->set_regular_price($v_reg);
                }
                if (array_key_exists('sale_price', $var_input)) {
                    $v_sale = ($var_input['sale_price'] === '' || $var_input['sale_price'] === null || floatval($var_input['sale_price']) <= 0)
                        ? ''
                        : (string) floatval($var_input['sale_price']);
                    $variation->set_sale_price($v_sale);
                }
                if (array_key_exists('manage_stock', $var_input)) {
                    $v_manage_stock = (bool) $var_input['manage_stock'];
                    $variation->set_manage_stock($v_manage_stock);
                    if (!$v_manage_stock) {
                        $variation->set_stock_quantity(null);
                    }
                }
                if ($variation->managing_stock()) {
                    if (array_key_exists('stock_quantity', $var_input) && $var_input['stock_quantity'] !== '' && $var_input['stock_quantity'] !== null) {
                        $v_qty = max(0, intval($var_input['stock_quantity']));
                        $variation->set_stock_quantity($v_qty);
                        $variation->set_stock_status($v_qty > 0 ? 'instock' : 'outofstock');
                    } elseif (array_key_exists('stock_status', $var_input)) {
                        $v_ss = sanitize_key((string) $var_input['stock_status']);
                        if (in_array($v_ss, ['instock', 'outofstock', 'onbackorder'], true)) {
                            $variation->set_stock_status($v_ss);
                        }
                    }
                } elseif (array_key_exists('stock_status', $var_input)) {
                    $v_ss = sanitize_key((string) $var_input['stock_status']);
                    if (in_array($v_ss, ['instock', 'outofstock', 'onbackorder'], true)) {
                        $variation->set_stock_status($v_ss);
                    }
                }
                if (array_key_exists('image_id', $var_input)) {
                    $v_img = absint($var_input['image_id']);
                    $variation->set_image_id($v_img > 0 ? $v_img : '');
                }

                if (array_key_exists('attributes', $var_input) && is_array($var_input['attributes'])) {
                    $mapped_attrs = [];
                    foreach ($var_input['attributes'] as $attr_key => $attr_val) {
                        $raw_key     = (string) $attr_key;
                        $decoded_key = urldecode($raw_key);
                        $clean_key   = sanitize_title($decoded_key);
                        $val_str     = sanitize_text_field(trim((string) $attr_val));
                        $resolved    = headless_admin_resolve_global_attribute_taxonomy($raw_key);
                        $full_tax    = (string) $resolved['taxonomy'];

                        if ($full_tax !== '' && taxonomy_exists($full_tax)) {
                            $term = get_term_by('name', $val_str, $full_tax)
                                ?: get_term_by('slug', sanitize_title($val_str), $full_tax);
                            $mapped_attrs[$full_tax] = $term ? $term->slug : sanitize_title($val_str);
                        } else {
                            $mapped_attrs[$clean_key] = $val_str;
                        }
                    }
                    $variation->set_attributes($mapped_attrs);
                }

                $saved_var_id = $variation->save();
                if ($saved_var_id) {
                    $kept_child_ids[] = (int) $saved_var_id;
                }
            }
        } catch (WC_Data_Exception $e) {
            if ($is_create && $product_id > 0) {
                $created_parent = wc_get_product($product_id);
                if ($created_parent) {
                    foreach ($kept_child_ids as $created_vid) {
                        $cv = wc_get_product($created_vid);
                        if ($cv) {
                            $cv->delete(true);
                        }
                    }
                    $created_parent->delete(true);
                }
            }
            return new WP_Error($e->getErrorCode() ?: 'invalid_variation_data', $e->getMessage(), ['status' => 400]);
        }

        if (!empty($params['sync_variations'])) {
            foreach ($current_child_ids as $old_id) {
                if (!in_array((int) $old_id, $kept_child_ids, true)) {
                    $old_var = wc_get_product($old_id);
                    if ($old_var) {
                        $old_var->delete(true);
                    }
                }
            }
        }

        WC_Product_Variable::sync($product_id);
    }

    wc_delete_product_transients($product_id);
    return wc_get_product($product_id);
}

/**
 * Serialize WC_Product into clean admin DTO.
 */
function headless_admin_serialize_product(WC_Product $product, bool $with_details = false): array {
    $image_id = (int) $product->get_image_id();
    $image    = $image_id ? [
        'id'  => $image_id,
        'url' => wp_get_attachment_image_url($image_id, 'woocommerce_thumbnail') ?: wp_get_attachment_url($image_id),
    ] : null;

    $gallery = [];
    foreach ($product->get_gallery_image_ids() as $gid) {
        $gid = (int) $gid;
        $url = wp_get_attachment_image_url($gid, 'woocommerce_thumbnail') ?: wp_get_attachment_url($gid);
        if ($url) {
            $gallery[] = ['id' => $gid, 'url' => $url];
        }
    }

    $cats = [];
    $post_terms = wp_get_post_terms($product->get_id(), 'product_cat');
    if (!is_wp_error($post_terms) && is_array($post_terms)) {
        foreach ($post_terms as $term) {
            $cats[] = [
                'id'   => (int) $term->term_id,
                'name' => $term->name,
                'slug' => urldecode($term->slug),
            ];
        }
    }

    $data = [
        'id'            => (int) $product->get_id(),
        'type'          => $product->get_type(),
        'name'          => $product->get_name(),
        'slug'          => urldecode($product->get_slug()),
        'sku'           => $product->get_sku(),
        'status'        => $product->get_status(),
        'featured'      => (bool) $product->is_featured(),
        'regular_price' => $product->get_regular_price(),
        'sale_price'    => $product->get_sale_price(),
        'price'         => $product->get_price(),
        'manage_stock'  => (bool) $product->managing_stock(),
        'stock_quantity'=> $product->get_stock_quantity(),
        'stock_status'  => $product->get_stock_status(),
        'categories'    => $cats,
        'image'         => $image,
        'gallery'       => $gallery,
        'date_modified' => $product->get_date_modified() ? $product->get_date_modified()->date('c') : null,
    ];

    if ($product->is_type('variable')) {
        $child_ids = $product->get_children();
        $data['variation_count'] = count($child_ids);
        $data['min_price'] = $product->get_variation_price('min', false);
        $data['max_price'] = $product->get_variation_price('max', false);

        $parent_manages = (bool) $product->managing_stock();
        $total_stock = 0;
        $has_managed = $parent_manages;
        $min_var_stock = null;
        $low_var_count = 0;
        $oos_var_count = 0;

        if ($parent_manages) {
            $parent_qty = max(0, intval($product->get_stock_quantity()));
            $total_stock = $parent_qty;
            $min_var_stock = $parent_qty;
            if ($parent_qty > 0 && $parent_qty < 10) {
                $low_var_count = 1;
            } elseif ($parent_qty <= 0) {
                $oos_var_count = count($child_ids);
            }
        } else {
            foreach ($child_ids as $vid) {
                $v = wc_get_product($vid);
                if (!$v || !($v instanceof WC_Product_Variation)) {
                    continue;
                }
                $v_status = $v->get_stock_status();
                if ($v->managing_stock()) {
                    $has_managed = true;
                    $v_qty = max(0, intval($v->get_stock_quantity()));
                    $total_stock += $v_qty;
                    if ($min_var_stock === null || $v_qty < $min_var_stock) {
                        $min_var_stock = $v_qty;
                    }
                    if ($v_status === 'outofstock' || $v_qty <= 0) {
                        $oos_var_count++;
                    } elseif ($v_qty < 10) {
                        $low_var_count++;
                    }
                } elseif ($v_status === 'outofstock') {
                    $oos_var_count++;
                }
            }
        }

        $data['has_managed_stock']           = $has_managed;
        $data['total_stock_quantity']        = $has_managed ? $total_stock : null;
        $data['min_variation_stock']         = $min_var_stock;
        $data['low_stock_variation_count']   = $low_var_count;
        $data['out_of_stock_variation_count'] = $oos_var_count;
    }

    if ($with_details) {
        $data['short_description'] = $product->get_short_description();
        $data['description']       = $product->get_description();

        if ($product->is_type('variable')) {
            $attrs = [];
            foreach ($product->get_attributes() as $attr) {
                $opts = [];
                if ($attr->is_taxonomy()) {
                    foreach (($attr->get_terms() ?: []) as $t) {
                        $opts[] = $t->name;
                    }
                    $label = wc_attribute_label($attr->get_name());
                    // Preserve canonical taxonomy slug verbatim (matches get_meta and variation keys for Persian pa_* slugs)
                    $slug  = (string) $attr->get_name();
                } else {
                    $opts  = array_values((array) $attr->get_options());
                    $label = $attr->get_name();
                    $slug  = urldecode((string) sanitize_title($attr->get_name()));
                }
                $attrs[] = [
                    'name'    => $label,
                    'slug'    => $slug,
                    'options' => $opts,
                ];
            }
            $data['attributes'] = $attrs;

            $variations = [];
            foreach ($product->get_children() as $vid) {
                $v = wc_get_product($vid);
                if (!$v || !($v instanceof WC_Product_Variation)) {
                    continue;
                }
                $v_attrs = [];
                foreach ($v->get_attributes() as $a_key => $a_val) {
                    if (taxonomy_exists($a_key)) {
                        $term = get_term_by('slug', $a_val, $a_key);
                        $v_attrs[$a_key] = $term ? $term->name : urldecode((string) $a_val);
                    } else {
                        $v_attrs[urldecode((string) $a_key)] = (string) $a_val;
                    }
                }
                $v_img_id = (int) $v->get_image_id();
                $variations[] = [
                    'id'             => (int) $v->get_id(),
                    'sku'            => $v->get_sku(),
                    'regular_price'  => $v->get_regular_price(),
                    'sale_price'     => $v->get_sale_price(),
                    'price'          => $v->get_price(),
                    'manage_stock'   => (bool) $v->managing_stock(),
                    'stock_quantity' => $v->get_stock_quantity(),
                    'stock_status'   => $v->get_stock_status(),
                    'image'          => $v_img_id ? [
                        'id'  => $v_img_id,
                        'url' => wp_get_attachment_image_url($v_img_id, 'woocommerce_thumbnail') ?: wp_get_attachment_url($v_img_id),
                    ] : null,
                    'attributes'     => $v_attrs,
                ];
            }
            $data['variations'] = $variations;
        }
    }

    return $data;
}

/**
 * List orders with status tabs and search (order ID, customer name, phone).
 */
function headless_admin_list_orders(WP_REST_Request $request) {
    $page     = max(1, absint($request->get_param('page') ?: 1));
    $per_page = min(50, max(1, absint($request->get_param('per_page') ?: 20)));
    $status   = sanitize_key((string) ($request->get_param('status') ?? 'any'));
    $search   = sanitize_text_field(trim((string) ($request->get_param('search') ?? '')));

    $args = [
        'type'     => 'shop_order',
        'limit'    => $per_page,
        'page'     => $page,
        'paginate' => true,
        'orderby'  => 'date',
        'order'    => 'DESC',
    ];

    if ($status !== '' && $status !== 'any') {
        $args['status'] = [$status];
    } else {
        $args['status'] = ['processing', 'completed', 'on-hold', 'pending', 'cancelled', 'failed', 'refunded'];
    }

    if ($search !== '') {
        // Normalize Persian/Arabic digits for numeric order ID or phone lookup
        $persian = ['۰','۱','۲','۳','۴','۵','۶','۷','۸','۹'];
        $arabic  = ['٠','١','٢','٣','٤','٥','٦','٧','٨','٩'];
        $english = ['0','1','2','3','4','5','6','7','8','9'];
        $clean   = str_replace($arabic, $english, str_replace($persian, $english, $search));

        $use_hpos = class_exists('\Automattic\WooCommerce\Utilities\OrderUtil')
            && \Automattic\WooCommerce\Utilities\OrderUtil::custom_orders_table_usage_is_enabled();
        $tracking_matched = false;

        // Normalize formatted mobile phone inputs (+98 / 0098 / 98 / spaces / hyphens)
        $phone_candidate = preg_replace('/[\s\-\(\)]+/', '', $clean);
        if (strpos($phone_candidate, '+98') === 0) {
            $phone_candidate = '0' . substr($phone_candidate, 3);
        } elseif (strpos($phone_candidate, '0098') === 0) {
            $phone_candidate = '0' . substr($phone_candidate, 4);
        } elseif (strpos($phone_candidate, '98') === 0 && strlen($phone_candidate) === 12) {
            $phone_candidate = '0' . substr($phone_candidate, 2);
        }
        $is_phone_search = (bool) preg_match('/^0?9\d{9}$/', $phone_candidate);

        if ($is_phone_search) {
            $phone = (strlen($phone_candidate) === 10) ? '0' . $phone_candidate : $phone_candidate;
            $args['billing_phone'] = $phone;
        } else {
            if (ctype_digit($clean) && strlen($clean) <= 8) {
                $direct_order = wc_get_order(absint($clean));
                if ($direct_order instanceof WC_Order && $direct_order->get_status() !== 'trash') {
                    $status_matches = ($status === '' || $status === 'any')
                        || ($direct_order->get_status() === $status);
                    if ($status_matches) {
                        $currency = function_exists('get_woocommerce_currency') ? get_woocommerce_currency() : 'IRR';
                        return new WP_REST_Response([
                            'items'         => [headless_admin_serialize_order_summary($direct_order)],
                            'total'         => 1,
                            'total_pages'   => 1,
                            'page'          => 1,
                            'per_page'      => $per_page,
                            'status_counts' => headless_admin_order_status_counts(),
                            'currency'      => $currency,
                        ], 200);
                    }
                }
            }

            // Match numeric or alphanumeric postal/courier tracking codes (e.g. Post, Tipax) on HPOS + CPT
            $tracking_candidate = trim($clean);
            if (
                preg_match('/^[A-Za-z0-9\-]{8,40}$/', $tracking_candidate)
                && preg_match_all('/\d/', $tracking_candidate) >= 4
            ) {
                if ($use_hpos) {
                    $tracking_ids = wc_get_orders([
                        'type'       => 'shop_order',
                        'return'     => 'ids',
                        'limit'      => 50,
                        'meta_query' => [
                            [
                                'key'     => '_post_tracking_code',
                                'value'   => $tracking_candidate,
                                'compare' => '=',
                            ],
                        ],
                    ]);
                    if (!empty($tracking_ids)) {
                        $args['meta_query'] = [
                            [
                                'key'     => '_post_tracking_code',
                                'value'   => $tracking_candidate,
                                'compare' => '=',
                            ],
                        ];
                        $tracking_matched = true;
                    }
                } else {
                    $tracking_ids = array_values(array_filter(array_map('absint', (array) get_posts([
                        'post_type'      => 'shop_order',
                        'post_status'    => 'any',
                        'meta_key'       => '_post_tracking_code',
                        'meta_value'     => $tracking_candidate,
                        'fields'         => 'ids',
                        'posts_per_page' => 50,
                    ]))));
                    if (!empty($tracking_ids)) {
                        $args['post__in'] = $tracking_ids;
                        $tracking_matched = true;
                    }
                }
            }

            if (!$tracking_matched) {
                if ($use_hpos) {
                    $args['s'] = $search;
                } elseif (function_exists('wc_order_search')) {
                    $matched_ids = array_values(array_filter(array_map('absint', (array) wc_order_search($search))));
                    if (empty($matched_ids)) {
                        $currency = function_exists('get_woocommerce_currency') ? get_woocommerce_currency() : 'IRR';
                        return new WP_REST_Response([
                            'items'         => [],
                            'total'         => 0,
                            'total_pages'   => 1,
                            'page'          => 1,
                            'per_page'      => $per_page,
                            'status_counts' => headless_admin_order_status_counts(),
                            'currency'      => $currency,
                        ], 200);
                    }
                    $args['post__in'] = $matched_ids;
                } else {
                    $args['s'] = $search;
                }
            }
        }
    }

    $result = wc_get_orders($args);
    $items  = array_values(array_map(
        'headless_admin_serialize_order_summary',
        array_filter($result->orders ?? [], function ($o) {
            return $o instanceof WC_Order;
        })
    ));
    $currency = function_exists('get_woocommerce_currency') ? get_woocommerce_currency() : 'IRR';

    return new WP_REST_Response([
        'items'         => $items,
        'total'         => (int) ($result->total ?? 0),
        'total_pages'   => (int) ($result->max_num_pages ?? 1),
        'page'          => $page,
        'per_page'      => $per_page,
        'status_counts' => headless_admin_order_status_counts(),
        'currency'      => $currency,
    ], 200);
}

function headless_admin_order_status_counts(): array {
    $keys = ['processing', 'completed', 'on-hold', 'pending', 'cancelled', 'failed', 'refunded'];
    $counts = [];
    $all = 0;
    foreach ($keys as $k) {
        $c = function_exists('wc_orders_count') ? (int) wc_orders_count($k) : 0;
        $counts[$k] = $c;
        $all += $c;
    }
    $counts['any'] = $all;
    return $counts;
}

/**
 * Get full details of a single order.
 */
function headless_admin_get_order(WP_REST_Request $request) {
    $id    = absint($request['id']);
    $order = wc_get_order($id);

    if (!($order instanceof WC_Order) || $order->get_status() === 'trash') {
        return new WP_REST_Response([
            'code'    => 'not_found',
            'message' => 'سفارش مورد نظر یافت نشد',
        ], 404);
    }

    return new WP_REST_Response([
        'order'    => headless_admin_serialize_order_detail($order),
        'currency' => function_exists('get_woocommerce_currency') ? get_woocommerce_currency() : 'IRR',
    ], 200);
}

/**
 * Update order status and/or postal tracking code (_post_tracking_code).
 */
function headless_admin_update_order(WP_REST_Request $request) {
    $id    = absint($request['id']);
    $order = wc_get_order($id);

    if (!($order instanceof WC_Order) || $order->get_status() === 'trash') {
        return new WP_REST_Response([
            'code'    => 'not_found',
            'message' => 'سفارش مورد نظر یافت نشد',
        ], 404);
    }

    $params = $request->get_json_params() ?: [];
    $changed = false;

    if (array_key_exists('post_tracking_code', $params)) {
        $tracking_code = sanitize_text_field(trim((string) $params['post_tracking_code']));
        $prev_tracking = (string) $order->get_meta('_post_tracking_code');
        if ($tracking_code !== $prev_tracking) {
            $order->update_meta_data('_post_tracking_code', $tracking_code);
            $note_msg = $tracking_code !== ''
                ? ('کد رهگیری پستی ثبت/ویرایش شد: ' . $tracking_code)
                : 'کد رهگیری پستی حذف شد';
            $order->add_order_note($note_msg, 0, true);
            $changed = true;
        }
    }

    if (array_key_exists('status', $params) && $params['status'] !== '') {
        $target_status = preg_replace('/^wc-/', '', sanitize_key((string) $params['status']));
        $valid_statuses = array_map(function ($k) {
            return preg_replace('/^wc-/', '', $k);
        }, array_keys(wc_get_order_statuses()));

        if (!in_array($target_status, $valid_statuses, true)) {
            return new WP_REST_Response([
                'code'    => 'invalid_status',
                'message' => 'وضعیت سفارش نامعتبر است',
            ], 400);
        }

        $status_note = sanitize_textarea_field(trim((string) ($params['note'] ?? '')));
        if ($target_status !== $order->get_status()) {
            $order->update_status($target_status, $status_note !== '' ? $status_note : 'تغییر وضعیت از پنل مدیریت', true);
            $changed = true;
        }
    }

    if ($changed) {
        $order->save();
    }

    $reloaded = wc_get_order($id);
    return new WP_REST_Response([
        'order'    => headless_admin_serialize_order_detail($reloaded instanceof WC_Order ? $reloaded : $order),
        'currency' => function_exists('get_woocommerce_currency') ? get_woocommerce_currency() : 'IRR',
    ], 200);
}

/**
 * Add an order note (private or customer-visible).
 */
function headless_admin_add_order_note(WP_REST_Request $request) {
    $id    = absint($request['id']);
    $order = wc_get_order($id);

    if (!($order instanceof WC_Order) || $order->get_status() === 'trash') {
        return new WP_REST_Response([
            'code'    => 'not_found',
            'message' => 'سفارش مورد نظر یافت نشد',
        ], 404);
    }

    $params = $request->get_json_params() ?: [];
    $note   = sanitize_textarea_field(trim((string) ($params['note'] ?? '')));
    $is_customer = !empty($params['is_customer_note']);

    if ($note === '') {
        return new WP_REST_Response([
            'code'    => 'empty_note',
            'message' => 'متن یادداشت نمی‌تواند خالی باشد',
        ], 400);
    }

    $order->add_order_note($note, $is_customer ? 1 : 0, true);
    $order->save();

    $reloaded = wc_get_order($id);
    return new WP_REST_Response([
        'order'    => headless_admin_serialize_order_detail($reloaded instanceof WC_Order ? $reloaded : $order),
        'currency' => function_exists('get_woocommerce_currency') ? get_woocommerce_currency() : 'IRR',
    ], 201);
}

function headless_admin_serialize_order_summary(WC_Order $order): array {
    $item_count = 0;
    foreach ($order->get_items() as $item) {
        $item_count += (int) $item->get_quantity();
    }

    return [
        'id'                 => (int) $order->get_id(),
        'number'             => $order->get_order_number(),
        'status'             => $order->get_status(),
        'total'              => $order->get_total(),
        'item_count'         => $item_count,
        'date_created'       => $order->get_date_created() ? $order->get_date_created()->date('c') : null,
        'customer_name'      => trim($order->get_billing_first_name() . ' ' . $order->get_billing_last_name()),
        'phone'              => $order->get_billing_phone(),
        'state'              => $order->get_shipping_state() ?: $order->get_billing_state(),
        'city'               => $order->get_shipping_city() ?: $order->get_billing_city(),
        'transaction_id'     => $order->get_transaction_id() ?: null,
        'post_tracking_code' => (string) $order->get_meta('_post_tracking_code'),
    ];
}

function headless_admin_serialize_order_detail(WC_Order $order): array {
    $items = [];
    foreach ($order->get_items() as $item) {
        if (!($item instanceof WC_Order_Item_Product)) {
            continue;
        }
        $product = $item->get_product();
        $img_url = null;
        $sku     = null;
        if ($product) {
            $sku = $product->get_sku();
            $img_id = $product->get_image_id();
            if ($img_id) {
                $img_url = wp_get_attachment_image_url($img_id, 'woocommerce_thumbnail') ?: wp_get_attachment_url($img_id);
            }
        }
        $meta_formatted = [];
        foreach ($item->get_formatted_meta_data('_', true) as $meta) {
            $meta_formatted[] = [
                'key'   => wp_strip_all_tags($meta->display_key),
                'value' => wp_strip_all_tags($meta->display_value),
            ];
        }
        $items[] = [
            'id'           => (int) $item->get_id(),
            'product_id'   => (int) $item->get_product_id(),
            'variation_id' => (int) $item->get_variation_id(),
            'name'         => $item->get_name(),
            'sku'          => $sku,
            'quantity'     => (int) $item->get_quantity(),
            'subtotal'     => $item->get_subtotal(),
            'total'        => $item->get_total(),
            'image'        => $img_url,
            'attributes'   => $meta_formatted,
        ];
    }

    $notes = [];
    if (function_exists('wc_get_order_notes')) {
        foreach (wc_get_order_notes(['order_id' => $order->get_id(), 'order' => 'DESC']) as $n) {
            $notes[] = [
                'id'               => (int) $n->id,
                'content'          => wp_strip_all_tags($n->content),
                'date_created'     => $n->date_created ? $n->date_created->date('c') : null,
                'customer_note'    => (bool) $n->customer_note,
                'added_by'         => $n->added_by,
            ];
        }
    }

    return [
        'id'                   => (int) $order->get_id(),
        'number'               => $order->get_order_number(),
        'status'               => $order->get_status(),
        'currency'             => $order->get_currency(),
        'total'                => $order->get_total(),
        'subtotal'             => (string) $order->get_subtotal(),
        'shipping_total'       => (string) $order->get_shipping_total(),
        'discount_total'       => (string) $order->get_discount_total(),
        'date_created'         => $order->get_date_created() ? $order->get_date_created()->date('c') : null,
        'date_modified'        => $order->get_date_modified() ? $order->get_date_modified()->date('c') : null,
        'payment_method'       => $order->get_payment_method(),
        'payment_method_title' => $order->get_payment_method_title(),
        'transaction_id'       => $order->get_transaction_id() ?: null,
        'zibal_track_id'       => (string) $order->get_meta('_zibal_track_id'),
        'bitpay_id_get'        => (string) $order->get_meta('_bitpay_id_get'),
        'post_tracking_code'   => (string) $order->get_meta('_post_tracking_code'),
        'customer_note'        => $order->get_customer_note(),
        'billing'              => [
            'first_name' => $order->get_billing_first_name(),
            'last_name'  => $order->get_billing_last_name(),
            'phone'      => $order->get_billing_phone(),
            'email'      => $order->get_billing_email(),
            'state'      => $order->get_billing_state(),
            'city'       => $order->get_billing_city(),
            'address_1'  => $order->get_billing_address_1(),
            'postcode'   => $order->get_billing_postcode(),
        ],
        'shipping'             => [
            'first_name' => $order->get_shipping_first_name(),
            'last_name'  => $order->get_shipping_last_name(),
            'phone'      => $order->get_shipping_phone(),
            'state'      => $order->get_shipping_state(),
            'city'       => $order->get_shipping_city(),
            'address_1'  => $order->get_shipping_address_1(),
            'postcode'   => $order->get_shipping_postcode(),
        ],
        'line_items'           => $items,
        'notes'                => $notes,
    ];
}
