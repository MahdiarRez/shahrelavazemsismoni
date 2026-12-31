import {
	createError,
	deleteCookie,
	getCookie,
	getRequestHeader,
	getRequestProtocol,
	getRouterParam,
	setCookie,
	type H3Event,
} from "h3";
import type { AdminSessionPayload, AdminUser } from "~~/shared/types/admin";
import {
	ADMIN_SESSION_TTL_SECONDS,
	deriveSigningKey,
	hasPermittedAdminRole,
	isHttpsProtoHeader,
	isSameOriginRequest,
	parseWpAdminUpstreamError,
	resolveClientIp,
	resolveWpAdminSecret,
	signAdminToken,
	verifyAdminToken,
} from "./adminToken";

export const ADMIN_SESSION_COOKIE = "admin_session";
const REVOKED_JTI_PREFIX = "admin:revoked:";
const WP_ADMIN_JSON_TIMEOUT_MS = 20_000;
const WP_ADMIN_UPLOAD_TIMEOUT_MS = 45_000;

function getSigningKeyFromEvent(event?: H3Event): Buffer {
	const config = useRuntimeConfig(event);
	try {
		return deriveSigningKey(String(config.adminSessionSecret || ""));
	} catch {
		throw createError({
			statusCode: 500,
			message: "کلید امنیتی نشست پنل مدیریت تنظیم نشده است",
		});
	}
}

function isHttpsRequest(event: H3Event): boolean {
	const forwarded = getRequestHeader(event, "x-forwarded-proto");
	if (forwarded) return isHttpsProtoHeader(forwarded);
	return getRequestProtocol(event) === "https";
}

export function getAdminClientIp(event: H3Event): string {
	return resolveClientIp({
		cfConnectingIp: getRequestHeader(event, "cf-connecting-ip"),
		xRealIp: getRequestHeader(event, "x-real-ip"),
		xForwardedFor: getRequestHeader(event, "x-forwarded-for"),
		remoteAddress: event.node.req.socket?.remoteAddress,
	});
}

export function assertSameOrigin(event: H3Event): void {
	const config = useRuntimeConfig(event);
	const ok = isSameOriginRequest({
		method: event.method,
		originHeader: getRequestHeader(event, "origin"),
		refererHeader: getRequestHeader(event, "referer"),
		hostHeader: getRequestHeader(event, "host"),
		forwardedHostHeader: getRequestHeader(event, "x-forwarded-host"),
		siteUrl: String(config.public.siteUrl || ""),
	});
	if (!ok) {
		throw createError({
			statusCode: 403,
			statusMessage: "Forbidden",
			message: "درخواست نامعتبر است (خطای امنیتی مبدا)",
		});
	}
}

export function setAdminSessionCookie(
	event: H3Event,
	user: AdminUser,
	sessionSig: string,
): void {
	const key = getSigningKeyFromEvent(event);
	const token = signAdminToken(user, key, sessionSig);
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
		httpOnly: true,
		sameSite: "lax",
		secure: isHttpsRequest(event),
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

export function parsePositiveIntParam(
	event: H3Event,
	name: string,
	errorMessage: string,
): number {
	const raw = getRouterParam(event, name)?.trim();
	const id = raw && /^\d+$/.test(raw) ? Number(raw) : NaN;
	if (!Number.isSafeInteger(id) || id <= 0) {
		throw createError({
			statusCode: 400,
			message: errorMessage,
		});
	}
	return id;
}

export function getWpAdminConfig(event?: H3Event): { wpBase: string; secret: string } {
	const config = useRuntimeConfig(event);
	const wpBase = String(config.public.wpBaseUrl || "").replace(/\/$/, "");
	const secret = resolveWpAdminSecret(String(config.headlessAdminSecret || ""));

	if (!wpBase || !secret) {
		throw createError({
			statusCode: 500,
			message: "تنظیمات امنیتی اتصال به سرویس مدیریت وردپرس انجام نشده است",
		});
	}

	return { wpBase, secret };
}

export async function wpAdminFetch<T>(
	event: H3Event,
	path: string,
	options: {
		method?: "GET" | "POST" | "PATCH" | "DELETE";
		query?: Record<string, string | number | boolean | undefined>;
		body?: BodyInit | Record<string, unknown> | null;
		userId?: number;
		sessionSig?: string;
		session?: Pick<AdminSessionPayload, "id" | "sessionSig">;
	} = {},
): Promise<T> {
	const { wpBase, secret } = getWpAdminConfig(event);
	const headers: Record<string, string> = {
		"X-Admin-Secret": secret,
	};

	const effectiveUserId = options.session?.id ?? options.userId;
	const effectiveSessionSig = options.session?.sessionSig ?? options.sessionSig;

	if (effectiveUserId) {
		headers["X-Admin-User-Id"] = String(effectiveUserId);
	}
	if (effectiveSessionSig) {
		headers["X-Admin-Session-Sig"] = effectiveSessionSig;
	}

	const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
	if (!isFormData && options.body !== undefined) {
		headers["Content-Type"] = "application/json";
	}

	try {
		return (await $fetch<T>(`${wpBase}/wp-json/headless-admin/v1${path}`, {
			method: options.method || "GET",
			query: options.query,
			body: options.body,
			headers,
			timeout: isFormData ? WP_ADMIN_UPLOAD_TIMEOUT_MS : WP_ADMIN_JSON_TIMEOUT_MS,
			retry: 0,
		})) as T;
	} catch (err: unknown) {
		const parsedErr = parseWpAdminUpstreamError(err);

		if (
			effectiveUserId &&
			(parsedErr.statusCode === 401 ||
				(parsedErr.statusCode === 403 && parsedErr.code === "forbidden_role"))
		) {
			const session = await getAdminSession(event);
			if (session) {
				await revokeAdminSession(session);
			}
			clearAdminSessionCookie(event);
		}

		if (parsedErr.statusCode >= 500) {
			const errDetail = err instanceof Error ? err.message : err;
			console.error(
				`[wpAdminFetch] ${options.method || "GET"} ${path} failed (${parsedErr.statusCode}/${parsedErr.code}):`,
				errDetail,
			);
		}

		throw createError({
			statusCode: parsedErr.statusCode,
			message: parsedErr.message,
			data: {
				code: parsedErr.code,
			},
		});
	}
}
