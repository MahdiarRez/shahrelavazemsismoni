import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
	BITPAY_MAX_AMOUNT_RIALS,
	BITPAY_MIN_AMOUNT_RIALS,
	ZIBAL_MAX_AMOUNT_RIALS,
	ZIBAL_MIN_AMOUNT_RIALS,
	buildPaymentRedirectPath,
	detectCallbackGateway,
	extractZibalCallbackParams,
	resolveZibalPlaceOrderError,
} from "../shared/utils/payment.ts";

describe("Payment gateway limits", () => {
	it("sets Zibal 1,000 Rials min and 100M Tomans (1,000,000,000 Rials) max", () => {
		assert.equal(ZIBAL_MIN_AMOUNT_RIALS, 1_000);
		assert.equal(ZIBAL_MAX_AMOUNT_RIALS, 1_000_000_000);
	});

	it("preserves legacy BitPay limits for canary compatibility", () => {
		assert.equal(BITPAY_MIN_AMOUNT_RIALS, 50_000);
		assert.equal(BITPAY_MAX_AMOUNT_RIALS, 400_000_000);
	});
});

describe("detectCallbackGateway", () => {
	it("detects Zibal callbacks from trackId", () => {
		assert.equal(
			detectCallbackGateway({ trackId: "15966442233311", success: "1", status: "2" }),
			"zibal",
		);
	});

	it("detects BitPay callbacks from id_get or trans_id", () => {
		assert.equal(
			detectCallbackGateway({ id_get: "987654", trans_id: "123456", wc_order: "50" }),
			"bitpay",
		);
		assert.equal(detectCallbackGateway({ trans_id: "123456" }), "bitpay");
	});

	it("returns unknown when neither gateway identifier is present", () => {
		assert.equal(detectCallbackGateway({ wc_order: "50" }), "unknown");
	});
});

describe("extractZibalCallbackParams", () => {
	it("parses standard Zibal GET callback parameters", () => {
		const parsed = extractZibalCallbackParams({
			wc_order: "4512",
			orderId: "4512",
			trackId: "15966442233311",
			success: "1",
			status: "2",
		});

		assert.deepEqual(parsed, {
			trackId: "15966442233311",
			orderId: 4512,
			success: "1",
			status: "2",
		});
	});

	it("falls back to orderId when wc_order is absent and rejects non-numeric trackId", () => {
		const parsed = extractZibalCallbackParams({
			orderId: "991",
			trackId: "abc-not-numeric",
			success: "0",
			status: "3",
		});

		assert.deepEqual(parsed, {
			trackId: "",
			orderId: 991,
			success: "0",
			status: "3",
		});
	});
});

describe("buildPaymentRedirectPath", () => {
	it("builds success redirect only when paid with orderId and orderKey", () => {
		assert.equal(
			buildPaymentRedirectPath({
				status: "paid",
				orderId: 123,
				orderKey: "wc_order_abc",
			}),
			"/payment/success?order_id=123&key=wc_order_abc",
		);
	});

	it("falls back to failed redirect when orderKey is missing even if status is paid", () => {
		assert.equal(
			buildPaymentRedirectPath({
				status: "paid",
				orderId: 123,
				reason: "missing_key",
			}),
			"/payment/failed?order_id=123&reason=missing_key",
		);
	});

	it("builds failed redirect with reason and order metadata", () => {
		assert.equal(
			buildPaymentRedirectPath({
				status: "failed",
				orderId: 45,
				orderKey: "wc_order_xyz",
				reason: "payment_cancelled",
			}),
			"/payment/failed?order_id=45&key=wc_order_xyz&reason=payment_cancelled",
		);
	});
});

describe("resolveZibalPlaceOrderError", () => {
	it("maps Zibal code 113 to 100M Toman ceiling error", () => {
		const res = resolveZibalPlaceOrderError(
			{ gateway: "zibal", zibal_code: 113, sent_amount: 1_200_000_000 },
			"fallback",
		);
		assert.equal(res.isAmountError, true);
		assert.equal(res.code, "amount_above_maximum");
		assert.match(res.message, /۱۰۰ میلیون تومان/);
	});

	it("maps Zibal code 105 to minimum amount error", () => {
		const res = resolveZibalPlaceOrderError(
			{ gateway: "zibal", zibal_code: 105, sent_amount: 500 },
			"fallback",
		);
		assert.equal(res.isAmountError, true);
		assert.equal(res.code, "amount_below_minimum");
		assert.match(res.message, /۱,۰۰۰ ریال/);
	});

	it("preserves BitPay 40M Toman ceiling error during canary rollout", () => {
		const res = resolveZibalPlaceOrderError(
			{ gateway: "bitpay", code: "amount_above_maximum", sent_amount: 500_000_000 },
			"fallback",
		);
		assert.equal(res.isAmountError, true);
		assert.equal(res.code, "amount_above_maximum");
		assert.match(res.message, /۴۰ میلیون تومان/);
	});

	it("preserves non-amount gateway errors", () => {
		const res = resolveZibalPlaceOrderError(
			{ gateway: "zibal", code: "payment_gateway_error", zibal_code: 115, message: "آی‌پی مجاز نیست" },
			"fallback",
		);
		assert.equal(res.isAmountError, false);
		assert.equal(res.code, "payment_gateway_error");
		assert.equal(res.message, "آی‌پی مجاز نیست");
	});
});

describe("WordPress dual-gateway canary MU-plugin static checks", () => {
	it("supports Zibal + BitPay canary switches without hardcoded live merchant IDs", () => {
		const checkoutPhp = fs.readFileSync("wordpress/headless-checkout-api.php", "utf8");
		assert.match(checkoutPhp, /https:\/\/gateway\.zibal\.ir\/v1\/request/);
		assert.match(checkoutPhp, /https:\/\/gateway\.zibal\.ir\/v1\/verify/);
		assert.match(checkoutPhp, /https:\/\/gateway\.zibal\.ir\/start\/%s/);
		assert.match(checkoutPhp, /HEADLESS_ZIBAL_MAX_AMOUNT_RIALS',\s*1000000000/);
		assert.match(checkoutPhp, /HEADLESS_PAYMENT_GATEWAY/);
		assert.match(checkoutPhp, /ZIBAL_TEST_PHONES/);
		assert.match(checkoutPhp, /ZIBAL_MERCHANT_ID/);
		assert.match(checkoutPhp, /return 'bitpay';/);
		assert.doesNotMatch(checkoutPhp, /['"][0-9a-f]{24}['"]/i);

		const redirectPhp = fs.readFileSync("wordpress/nuxt-payment-redirect.php", "utf8");
		assert.match(redirectPhp, /woocommerce_api_wc_bitpayir2/);
	});
});
