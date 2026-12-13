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
	hasPermittedAdminRole,
	isSameOriginRequest,
	resolveWpAdminSecret,
	signAdminToken,
	verifyAdminToken,
} from "./adminToken";

export const ADMIN_SESSION_COOKIE = "admin_session";
const REVOKED_JTI_PREFIX = "admin:revoked:";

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

export function assertSameOrigin(event: H3Event): void {
	const ok = isSameOriginRequest({
		method: event.method,
		originHeader: getRequestHeader(event, "origin"),
		refererHeader: getRequestHeader(event, "referer"),
		hostHeader: getRequestHeader(event, "host"),
		forwardedHostHeader: getRequestHeader(event, "x-forwarded-host"),
	});
	if (!ok) {
		throw createError({
			statusCode: 403,
			statusMessage: "Forbidden",
			message: "درخواست نامعتبر است (خطای امنیتی مبدا)",
		});
	}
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

export async function revokeAdminSession(session: AdminSessionPayload | null): Promise<void> {
	if (!session?.jti) return;
	const nowSeconds = Math.floor(Date.now() / 1000);
	const remainingSeconds = Math.max(1, session.exp - nowSeconds);
	try {
		const storage = useStorage("cache");
		await storage.setItem(
			`${REVOKED_JTI_PREFIX}${session.jti}`,
			{ exp: session.exp },
			{ ttl: remainingSeconds },
		);
	} catch (err) {
		console.warn("[adminAuth] Failed to record revoked session jti:", err);
	}
}

async function isSessionRevoked(jti: string): Promise<boolean> {
	try {
		const storage = useStorage("cache");
		const key = `${REVOKED_JTI_PREFIX}${jti}`;
		const entry = await storage.getItem<{ exp?: number }>(key);
		if (!entry) return false;
		const nowSeconds = Math.floor(Date.now() / 1000);
		if (typeof entry.exp === "number" && entry.exp <= nowSeconds) {
			await storage.removeItem(key).catch(() => {});
			return false;
		}
		return true;
	} catch (err) {
		console.warn("[adminAuth] Failed to check revoked session jti:", err);
		return false;
	}
}

export async function getAdminSession(event: H3Event): Promise<AdminSessionPayload | null> {
	try {
		const token = getCookie(event, ADMIN_SESSION_COOKIE);
		if (!token) return null;
		const key = getSigningKeyFromEvent(event);
		const payload = verifyAdminToken(token, key);
		if (!payload) return null;
		if (await isSessionRevoked(payload.jti)) {
			return null;
		}
		return payload;
	} catch {
		return null;
	}
}

export async function requireAdminSession(event: H3Event): Promise<AdminSessionPayload> {
	assertSameOrigin(event);
	const session = await getAdminSession(event);
	if (!session || !hasPermittedAdminRole(session.roles)) {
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
	const secret = resolveWpAdminSecret(
		String(config.headlessAdminSecret || ""),
		String(config.headlessCheckoutSecret || ""),
	);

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
		if (options.userId && status === 401) {
			const session = await getAdminSession(event);
			if (session) {
				await revokeAdminSession(session);
			}
			clearAdminSessionCookie(event);
		}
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
