// server/api/payment/callback.ts
import { defineEventHandler, getQuery, readBody, sendRedirect } from "h3";
import { invalidateCatalogCache } from "~~/server/utils/cacheInvalidation";
import {
	buildPaymentRedirectPath,
	detectCallbackGateway,
	extractZibalCallbackParams,
	type ZibalVerifyResult,
} from "~~/shared/utils/payment";

export default defineEventHandler(async (event) => {
	const query = (getQuery(event) || {}) as Record<string, unknown>;
	let body: Record<string, unknown> = {};

	if (event.method === "POST") {
		try {
			const parsedBody = await readBody(event);
			if (parsedBody && typeof parsedBody === "object") {
				body = parsedBody as Record<string, unknown>;
			}
		} catch {
			body = {};
		}
	}

	// Combine query string and body (query takes precedence)
	const merged: Record<string, unknown> = { ...body, ...query };
	const gateway = detectCallbackGateway(merged);

	const config = useRuntimeConfig();
	const wpBase = (config.public.wpBaseUrl || "").replace(/\/$/, "");

	// Legacy / Canary BitPay callback path: keep forwarding to WooCommerce BitPay API
	// so live BitPay shoppers and in-flight transactions complete uninterrupted.
	if (gateway === "bitpay") {
		if (!wpBase) {
			console.error("[payment-callback] Missing wpBaseUrl for BitPay callback");
			return sendRedirect(
				event,
				buildPaymentRedirectPath({
					status: "failed",
					reason: "gateway_not_configured",
				}),
				302,
			);
		}

		const target = new URL(`${wpBase}/`);
		target.searchParams.set("wc-api", "WC_bitpayir2");

		for (const [key, val] of Object.entries(merged)) {
			if (val !== undefined && val !== null && val !== "" && key !== "wc-api") {
				target.searchParams.set(key, String(val));
			}
		}

		return sendRedirect(event, target.toString(), 302);
	}

	// Zibal callback path: verify server-to-server via WordPress and redirect directly to Nuxt result page
	const cb = extractZibalCallbackParams(merged);

	if (gateway !== "zibal" || !cb.trackId) {
		return sendRedirect(
			event,
			buildPaymentRedirectPath({
				status: "failed",
				orderId: cb.orderId,
				reason: "missing_track_id",
			}),
			302,
		);
	}

	const secret = config.headlessCheckoutSecret;
	if (!wpBase || !secret) {
		console.error("[payment-callback] Missing wpBaseUrl or headlessCheckoutSecret");
		return sendRedirect(
			event,
			buildPaymentRedirectPath({
				status: "failed",
				orderId: cb.orderId,
				reason: "gateway_not_configured",
			}),
			302,
		);
	}

	const correlationId = `zibal_cb_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

	try {
		const result = await $fetch<ZibalVerifyResult>(
			`${wpBase}/wp-json/headless-checkout/v1/zibal-verify`,
			{
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"X-Checkout-Secret": secret,
					"X-Correlation-ID": correlationId,
				},
				body: {
					track_id: cb.trackId,
					order_id: cb.orderId ?? 0,
					success: cb.success,
					status: cb.status,
				},
			},
		);

		if (result?.status === "paid" && result.order_id && result.order_key) {
			try {
				await invalidateCatalogCache();
			} catch (cacheErr) {
				console.warn("[payment-callback] Catalog cache invalidation failed:", cacheErr);
			}
			return sendRedirect(
				event,
				buildPaymentRedirectPath({
					status: "paid",
					orderId: result.order_id,
					orderKey: result.order_key,
				}),
				302,
			);
		}

		return sendRedirect(
			event,
			buildPaymentRedirectPath({
				status: "failed",
				orderId: result?.order_id ?? cb.orderId,
				orderKey: result?.order_key,
				reason: result?.reason || "verify_failed",
			}),
			302,
		);
	} catch (err: any) {
		const status = err?.response?.status || err?.statusCode || 502;
		console.error(
			`[payment-callback][${correlationId}] Zibal verify request failed:`,
			`Status: ${status}`,
			`trackId: ${cb.trackId}`,
			`orderId: ${cb.orderId ?? "N/A"}`,
			err?.message || err,
		);

		return sendRedirect(
			event,
			buildPaymentRedirectPath({
				status: "failed",
				orderId: cb.orderId,
				reason: "verify_error",
			}),
			302,
		);
	}
});
