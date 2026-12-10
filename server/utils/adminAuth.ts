import {
	createError,
	deleteCookie,
	getCookie,
	getRequestHeader,
	getRequestProtocol,
	setCookie,
	type H3Event,
} from "h3";
import type { AdminSessionPayload, AdminUser } from "~~/shared/types/admin";
import {
	ADMIN_SESSION_TTL_SECONDS,
	deriveSigningKey,
	signAdminToken,
	verifyAdminToken,
} from "./adminToken";

export const ADMIN_SESSION_COOKIE = "admin_session";

function getSigningKeyFromEvent(event?: H3Event): Buffer {
	const config = useRuntimeConfig(event);
	try {
		return deriveSigningKey(
			String(config.adminSessionSecret || ""),
			String(config.headlessCheckoutSecret || ""),
		);
	} catch {
		throw createError({
			statusCode: 500,
			message: "کلید امنیتی پنل مدیریت تنظیم نشده است",
		});
	}
}

function isHttpsRequest(event: H3Event): boolean {
	const forwarded = getRequestHeader(event, "x-forwarded-proto");
	if (forwarded) return forwarded.toLowerCase().includes("https");
	return getRequestProtocol(event) === "https";
}

export function setAdminSessionCookie(event: H3Event, user: AdminUser): void {
	const key = getSigningKeyFromEvent(event);
	const token = signAdminToken(user, key);
	setCookie(event, ADMIN_SESSION_COOKIE, token, {
		path: "/",
		httpOnly: true,
		sameSite: "lax",
		secure: isHttpsRequest(event),
		maxAge: ADMIN_SESSION_TTL_SECONDS,
	});
}

export function clearAdminSessionCookie(event: H3Event): void {
	deleteCookie(event, ADMIN_SESSION_COOKIE, {
		path: "/",
	});
}

export function getAdminSession(event: H3Event): AdminSessionPayload | null {
	try {
		const token = getCookie(event, ADMIN_SESSION_COOKIE);
		if (!token) return null;
		const key = getSigningKeyFromEvent(event);
		return verifyAdminToken(token, key);
	} catch {
		return null;
	}
}

export function requireAdminSession(event: H3Event): AdminSessionPayload {
	const session = getAdminSession(event);
	if (!session) {
		throw createError({
			statusCode: 401,
			statusMessage: "Unauthorized",
			message: "لطفاً ابتدا وارد پنل مدیریت شوید",
		});
	}
	return session;
}

export function getWpAdminConfig(event?: H3Event): { wpBase: string; secret: string } {
	const config = useRuntimeConfig(event);
	const wpBase = String(config.public.wpBaseUrl || "").replace(/\/$/, "");
	const secret = String(config.headlessCheckoutSecret || "");

	if (!wpBase || !secret) {
		throw createError({
			statusCode: 500,
			message: "تنظیمات اتصال به وردپرس انجام نشده است",
		});
	}

	return { wpBase, secret };
}

export async function wpAdminFetch<T>(
	event: H3Event,
	path: string,
	options: {
		method?: "GET" | "POST" | "PATCH" | "DELETE";
		query?: Record<string, any>;
		body?: any;
		userId?: number;
	} = {},
): Promise<T> {
	const { wpBase, secret } = getWpAdminConfig(event);
	const headers: Record<string, string> = {
		"X-Admin-Secret": secret,
	};

	if (options.userId) {
		headers["X-Admin-User-Id"] = String(options.userId);
	}

	const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
	if (!isFormData && options.body !== undefined) {
		headers["Content-Type"] = "application/json";
	}

	try {
		return await $fetch<T>(`${wpBase}/wp-json/headless-admin/v1${path}`, {
			method: options.method || "GET",
			query: options.query,
			body: options.body,
			headers,
		});
	} catch (err: any) {
		const status = err?.response?.status || err?.statusCode || 502;
		const rawData = err?.response?._data ?? err?.data;
		let parsed: any = rawData;

		if (typeof rawData === "string") {
			try {
				parsed = JSON.parse(rawData);
			} catch {
				parsed = { message: rawData };
			}
		}

		const message =
			parsed?.message ||
			(typeof parsed === "string" && !parsed.includes("<html") ? parsed : null) ||
			"خطا در ارتباط با سرور مدیریت وردپرس";

		throw createError({
			statusCode: status >= 400 && status < 600 ? status : 502,
			message,
			data: {
				code: parsed?.code || "wp_admin_error",
			},
		});
	}
}
