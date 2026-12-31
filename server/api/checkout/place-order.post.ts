// server/api/checkout/place-order.post.ts
import { createError, defineEventHandler, readBody } from "h3";
import { z } from "zod";
import { getWooSessionId } from "~~/server/utils/wcSession";
import { toEnglishDigits } from "~~/shared/helpers";
import { resolveZibalPlaceOrderError } from "~~/shared/utils/payment";

const billingSchema = z.object({
  first_name: z.string().trim().min(2, "نام باید حداقل ۲ حرف باشد"),
  last_name: z.string().trim().min(2, "نام خانوادگی باید حداقل ۲ حرف باشد"),
  phone: z
    .string()
    .transform((val) => toEnglishDigits(val).replace(/\D/g, ""))
    .pipe(z.string().regex(/^09\d{9}$/, "شماره همراه باید ۱۱ رقم و با ۰۹ شروع شود")),
  state: z.string().trim().min(1, "انتخاب استان الزامی است"),
  city: z.string().trim().min(1, "انتخاب شهر الزامی است"),
  address_1: z.string().trim().min(5, "آدرس کامل الزامی است (حداقل ۵ حرف)"),
  postcode: z
    .string()
    .transform((val) => toEnglishDigits(val).replace(/\D/g, ""))
    .pipe(z.string().regex(/^\d{10}$/, "کد پستی باید ۱۰ رقم باشد")),
});

interface WPOrderResponse {
  payment_url: string;
  order_id: number;
  order_key: string;
  track_id?: string;
}

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig();
  const wpBase = (config.public.wpBaseUrl || "").replace(/\/$/, "");
  const secret = config.headlessCheckoutSecret;

  if (!wpBase || !secret) {
    throw createError({
      statusCode: 500,
      message: "تنظیمات تسویه حساب انجام نشده است",
    });
  }

  const sessionId = getWooSessionId(event);
  if (!sessionId) {
    throw createError({
      statusCode: 409,
      message: "سبد خرید فعالی یافت نشد",
    });
  }

  const body = await readBody(event);
  const parsed = billingSchema.safeParse(body?.billing);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    throw createError({
      statusCode: 400,
      message: firstIssue?.message ?? "اطلاعات وارد شده معتبر نیست",
      data: { field: firstIssue?.path.join(".") ?? "" },
    });
  }

  const defaultStorefront = "https://shahrsismoony.ir";
  const reqUrl = getRequestURL(event);
  const requestOrigin = reqUrl.origin;
  const siteUrl = (config.public.siteUrl || "").replace(/\/$/, "");

  // Zibal requires the callbackUrl domain to match the merchant registered domain (shahrsismoony.ir).
  // If request is from localhost or siteUrl is localhost/empty, use the registered storefront domain.
  const isLocal =
    !requestOrigin ||
    requestOrigin.includes("localhost") ||
    requestOrigin.includes("127.0.0.1") ||
    !requestOrigin.startsWith("http");

  let baseOrigin = requestOrigin;
  if (isLocal) {
    if (siteUrl && !siteUrl.includes("localhost") && !siteUrl.includes("127.0.0.1")) {
      baseOrigin = siteUrl;
    } else {
      baseOrigin = defaultStorefront;
    }
  }

  const callbackUrl = `${baseOrigin}/api/payment/callback`;
  const correlationId = `order_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

  try {
    const result = await $fetch<WPOrderResponse>(
      `${wpBase}/wp-json/headless-checkout/v1/order`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Checkout-Secret": secret,
          "X-Correlation-ID": correlationId,
        },
        body: {
          session_id: sessionId,
          billing: parsed.data,
          callback_url: callbackUrl,
        },
      },
    );

    return { paymentUrl: result.payment_url };
  } catch (err: any) {
    const status = err?.response?.status || err?.statusCode || 502;
    const rawData = err?.response?._data ?? err?.data;

    let data: any = rawData;
    if (typeof rawData === "string") {
      try {
        data = JSON.parse(rawData);
      } catch {
        data = { message: rawData };
      }
    }

    const resolved = resolveZibalPlaceOrderError(
      data,
      "خطا در ثبت سفارش و اتصال به درگاه پرداخت",
    );

    console.error(
      `[place-order][${correlationId}] WordPress order error:`,
      `Status: ${status}`,
      `Gateway: ${data?.gateway || "unknown"}`,
      `Code: ${data?.code || "unknown"}`,
      `Zibal Code: ${data?.zibal_code ?? "N/A"}`,
      `BitPay Code: ${data?.bitpay_code ?? "N/A"}`,
      `Message: ${resolved.message}`,
    );

    throw createError({
      statusCode: resolved.isAmountError
        ? 400
        : status >= 400 && status < 500
          ? status
          : 502,
      statusMessage: resolved.isAmountError ? "Bad Request" : "Payment Gateway Error",
      message: resolved.message,
      data: {
        code: resolved.code,
        correlationId,
      },
    });
  }
});
