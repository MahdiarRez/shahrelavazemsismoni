// Zibal limits: 100 Tomans min / 100 Million Tomans max (in Rials)
export const ZIBAL_MIN_AMOUNT_RIALS = 1000;
export const ZIBAL_MAX_AMOUNT_RIALS = 1000000000;

// Legacy BitPay limits: 5000 Tomans min / 40 Million Tomans max (in Rials)
export const BITPAY_MIN_AMOUNT_RIALS = 50000;
export const BITPAY_MAX_AMOUNT_RIALS = 400000000;

export type CallbackGateway = "zibal" | "bitpay" | "unknown";

export interface ZibalCallbackParams {
	trackId: string;
	orderId: number | null;
	success: string;
	status: string;
}

export interface ZibalVerifyResult {
	status: "paid" | "failed";
	order_id?: number;
	order_key?: string;
	reason?: string;
	transaction_id?: string;
	track_id?: string;
	zibal_code?: number;
	zibal_status?: number | null;
}

function firstString(value: unknown): string {
	if (Array.isArray(value)) {
		return firstString(value[0]);
	}
	if (value === undefined || value === null) {
		return "";
	}
	return String(value).trim();
}

export function detectCallbackGateway(
	params: Record<string, unknown>,
): CallbackGateway {
	const trackId = firstString(params.trackId ?? params.track_id);
	if (trackId !== "") {
		return "zibal";
	}

	const idGet = firstString(params.id_get);
	const transId = firstString(params.trans_id);
	if (idGet !== "" || transId !== "") {
		return "bitpay";
	}

	return "unknown";
}

export function extractZibalCallbackParams(
	params: Record<string, unknown>,
): ZibalCallbackParams {
	const rawTrackId = firstString(params.trackId ?? params.track_id);
	const trackId = /^\d+$/.test(rawTrackId) ? rawTrackId : "";

	const rawOrderId = firstString(params.wc_order ?? params.orderId ?? params.order_id);
	const parsedOrderId = /^\d+$/.test(rawOrderId) ? Number(rawOrderId) : null;
	const orderId =
		parsedOrderId !== null && Number.isSafeInteger(parsedOrderId) && parsedOrderId > 0
			? parsedOrderId
			: null;

	const success = firstString(params.success);
	const status = firstString(params.status);

	return {
		trackId,
		orderId,
		success,
		status,
	};
}

export function buildPaymentRedirectPath(result: {
	status: "paid" | "failed";
	orderId?: number | null;
	orderKey?: string;
	reason?: string;
}): string {
	const qs = new URLSearchParams();

	if (result.orderId && Number.isInteger(result.orderId) && result.orderId > 0) {
		qs.set("order_id", String(result.orderId));
	}
	if (result.orderKey) {
		qs.set("key", result.orderKey);
	}

	if (result.status === "paid" && result.orderId && result.orderKey) {
		return `/payment/success?${qs.toString()}`;
	}

	if (result.reason) {
		qs.set("reason", result.reason);
	}

	const queryStr = qs.toString();
	return queryStr ? `/payment/failed?${queryStr}` : "/payment/failed";
}

export function resolveZibalPlaceOrderError(
	data: Record<string, any> | string | null | undefined,
	fallbackMessage: string,
): { message: string; isAmountError: boolean; code: string } {
	const obj = data && typeof data === "object" ? data : null;
	const rawMessage =
		obj?.message ||
		(typeof data === "string" && !data.includes("<html") ? data : null) ||
		fallbackMessage;

	const gateway = String(obj?.gateway || "").toLowerCase();
	const bitpayCode = obj?.bitpay_code !== undefined ? Number(obj.bitpay_code) : null;
	const zibalCode = Number(obj?.zibal_code ?? 0);

	const isBitPay = gateway === "bitpay" || bitpayCode !== null;
	const isAmountError =
		zibalCode === 105 ||
		zibalCode === 113 ||
		bitpayCode === -2 ||
		obj?.code === "amount_above_maximum" ||
		obj?.code === "amount_below_minimum" ||
		/مبلغ ارسالی معتبر نیست/i.test(rawMessage);

	if (!isAmountError) {
		return {
			message: rawMessage,
			isAmountError: false,
			code: obj?.code || "order_creation_failed",
		};
	}

	const sentAmount = Number(obj?.sent_amount || 0);

	if (isBitPay) {
		if (
			sentAmount > BITPAY_MAX_AMOUNT_RIALS ||
			obj?.code === "amount_above_maximum"
		) {
			return {
				message:
					"مبلغ سفارش بیش از سقف مجاز پرداخت درگاه اینترنتی بیت‌پی (۴۰ میلیون تومان / ۴۰۰ میلیون ریال) است. لطفاً تعداد اقلام یا مبلغ سبد خرید را کاهش دهید.",
				isAmountError: true,
				code: "amount_above_maximum",
			};
		}

		if (
			(sentAmount > 0 && sentAmount < BITPAY_MIN_AMOUNT_RIALS) ||
			obj?.code === "amount_below_minimum"
		) {
			return {
				message:
					"مبلغ سفارش کمتر از حداقل مجاز درگاه اینترنتی بیت‌پی (۵,۰۰۰ تومان / ۵۰,۰۰۰ ریال) است.",
				isAmountError: true,
				code: "amount_below_minimum",
			};
		}

		return {
			message:
				"مبلغ سفارش با محدودیت‌های درگاه پرداخت بیت‌پی همخوانی ندارد (حداقل ۵ هزار تومان و حداکثر ۴۰ میلیون تومان). لطفاً سبد خرید خود را بررسی کنید.",
			isAmountError: true,
			code: "amount_limit_exceeded",
		};
	}

	if (
		sentAmount > ZIBAL_MAX_AMOUNT_RIALS ||
		zibalCode === 113 ||
		obj?.code === "amount_above_maximum"
	) {
		return {
			message:
				"مبلغ سفارش بیش از سقف مجاز پرداخت اینترنتی (۱۰۰ میلیون تومان / ۱ میلیارد ریال) است. لطفاً تعداد اقلام یا مبلغ سبد خرید را کاهش دهید.",
			isAmountError: true,
			code: "amount_above_maximum",
		};
	}

	if (
		(sentAmount > 0 && sentAmount < ZIBAL_MIN_AMOUNT_RIALS) ||
		zibalCode === 105 ||
		obj?.code === "amount_below_minimum"
	) {
		return {
			message:
				"مبلغ سفارش کمتر از حداقل مجاز درگاه اینترنتی زیبال (۱۰۰ تومان / ۱,۰۰۰ ریال) است.",
			isAmountError: true,
			code: "amount_below_minimum",
		};
	}

	return {
		message:
			"مبلغ سفارش با محدودیت‌های درگاه پرداخت زیبال همخوانی ندارد (حداقل ۱۰۰ تومان و حداکثر ۱۰۰ میلیون تومان). لطفاً سبد خرید خود را بررسی کنید.",
		isAmountError: true,
		code: "amount_limit_exceeded",
	};
}
