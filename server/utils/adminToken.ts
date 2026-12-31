import crypto from "node:crypto";
import net from "node:net";
import type { AdminSessionPayload, AdminUser } from "~~/shared/types/admin";

export const ADMIN_SESSION_TTL_SECONDS = 60 * 60 * 24; // 24 hours
export const MIN_ADMIN_SECRET_LENGTH = 32;
export const MIN_SESSION_SIG_LENGTH = 16;
export const PERMITTED_ADMIN_ROLES = new Set(["administrator", "shop_manager"]);
const SAFE_HTTP_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function hasPermittedAdminRole(roles: unknown): boolean {
	return (
		Array.isArray(roles) &&
		roles.some((r) => typeof r === "string" && PERMITTED_ADMIN_ROLES.has(r))
	);
}

/**
 * Resolves the dedicated WordPress admin shared secret (minimum 32 chars).
 * Never falls back to checkout secrets to preserve privilege isolation.
 */
export function resolveWpAdminSecret(headlessAdminSecret: string): string {
	const trimmed = (headlessAdminSecret || "").trim();
	return trimmed.length >= MIN_ADMIN_SECRET_LENGTH ? trimmed : "";
}

function normalizeIp(raw: string | null | undefined): string {
	if (!raw) return "";
	let candidate = raw.trim();
	if (candidate.startsWith("::ffff:")) {
		candidate = candidate.slice(7);
	}
	return net.isIP(candidate) ? candidate : "";
}

function isPrivateOrLoopbackIp(ip: string): boolean {
	if (!ip) return true;
	if (ip === "::1" || ip.startsWith("fe80:") || ip.startsWith("fc") || ip.startsWith("fd")) {
		return true;
	}
	if (ip.startsWith("127.") || ip.startsWith("10.") || ip.startsWith("192.168.")) {
		return true;
	}
	const parts = ip.split(".");
	if (parts.length === 4 && parts[0] === "172") {
		const second = Number(parts[1]);
		if (second >= 16 && second <= 31) return true;
	}
	return false;
}

/**
 * Safely resolves the client IP behind reverse proxies (Cloudflare, Nginx, Liara).
 * Prefers edge-overwritten headers (`cf-connecting-ip`, `x-real-ip`), then selects
 * the rightmost non-private hop from `x-forwarded-for` to defeat leftmost spoofing.
 */
export function resolveClientIp(params: {
	cfConnectingIp?: string | null;
	xRealIp?: string | null;
	xForwardedFor?: string | null;
	remoteAddress?: string | null;
}): string {
	const cfIp = normalizeIp(params.cfConnectingIp);
	if (cfIp) return cfIp;

	const realIp = normalizeIp(params.xRealIp);
	if (realIp) return realIp;

	if (params.xForwardedFor) {
		const hops = params.xForwardedFor
			.split(",")
			.map((h) => normalizeIp(h))
			.filter(Boolean);
		if (hops.length > 0) {
			for (let i = hops.length - 1; i >= 0; i--) {
				if (!isPrivateOrLoopbackIp(hops[i]!)) {
					return hops[i]!;
				}
			}
			return hops[hops.length - 1]!;
		}
	}

	const remoteIp = normalizeIp(params.remoteAddress);
	return remoteIp || "unknown";
}

export function isHttpsProtoHeader(forwardedProto: string | null | undefined): boolean {
	if (!forwardedProto) return false;
	return forwardedProto.split(",")[0]?.trim().toLowerCase() === "https";
}

export function isSameOriginRequest(params: {
	method?: string | null;
	originHeader?: string | null;
	refererHeader?: string | null;
	hostHeader?: string | null;
	forwardedHostHeader?: string | null;
	siteUrl?: string | null;
}): boolean {
	const method = (params.method || "GET").toUpperCase();
	if (SAFE_HTTP_METHODS.has(method)) {
		return true;
	}

	const allowedHosts = new Set<string>();
	let configuredSiteHost = "";
	if (params.siteUrl) {
		try {
			const parsedSite = new URL(params.siteUrl.trim());
			if (parsedSite.host) {
				configuredSiteHost = parsedSite.host.toLowerCase();
				allowedHosts.add(configuredSiteHost);
			}
		} catch {
			// Ignore malformed siteUrl
		}
	}
	if (params.hostHeader) {
		const h = params.hostHeader.trim().toLowerCase();
		if (h) allowedHosts.add(h);
	}
	if (params.forwardedHostHeader) {
		const hops = params.forwardedHostHeader
			.split(",")
			.map((h) => h.trim().toLowerCase())
			.filter(Boolean);
		const fh = hops[hops.length - 1];
		if (fh && (!configuredSiteHost || fh === configuredSiteHost)) {
			allowedHosts.add(fh);
		}
	}
	if (allowedHosts.size === 0) {
		return false;
	}

	const rawOrigin = params.originHeader?.trim();
	const candidate =
		rawOrigin && rawOrigin.toLowerCase() !== "null"
			? rawOrigin
			: params.refererHeader?.trim();

	if (!candidate) {
		return false;
	}

	try {
		const parsed = new URL(candidate);
		if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
			return false;
		}
		return allowedHosts.has(parsed.host.toLowerCase());
	} catch {
		return false;
	}
}

/**
 * Derives the 32-byte HMAC signing key strictly from the dedicated admin session secret.
 * Never falls back to checkout secrets.
 */
export function deriveSigningKey(adminSessionSecret: string): Buffer {
	const trimmed = (adminSessionSecret || "").trim();
	if (trimmed.length >= MIN_ADMIN_SECRET_LENGTH) {
		return crypto.createHash("sha256").update(trimmed).digest();
	}
	throw new Error("Admin session signing secret must be at least 32 characters");
}

export function signAdminToken(
	user: AdminUser,
	signingKey: Buffer,
	sessionSig: string,
	nowSeconds = Math.floor(Date.now() / 1000),
	jti = crypto.randomUUID(),
): string {
	const normalizedSig = (sessionSig || "").trim();
	if (normalizedSig.length < MIN_SESSION_SIG_LENGTH) {
		throw new Error("Admin session signature is required");
	}
	const payload: AdminSessionPayload = {
		...user,
		sessionSig: normalizedSig,
		exp: nowSeconds + ADMIN_SESSION_TTL_SECONDS,
		jti,
	};
	const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
	const signature = crypto
		.createHmac("sha256", signingKey)
		.update(encodedPayload)
		.digest("base64url");
	return `${encodedPayload}.${signature}`;
}

export function verifyAdminToken(
	token: string | undefined | null,
	signingKey: Buffer,
	nowSeconds = Math.floor(Date.now() / 1000),
): AdminSessionPayload | null {
	if (!token || typeof token !== "string") return null;
	const parts = token.split(".");
	if (parts.length !== 2) return null;

	const [encodedPayload, providedSig] = parts;
	if (!encodedPayload || !providedSig) return null;

	const expectedSig = crypto
		.createHmac("sha256", signingKey)
		.update(encodedPayload)
		.digest("base64url");

	const providedBuf = Buffer.from(providedSig, "utf8");
	const expectedBuf = Buffer.from(expectedSig, "utf8");
	if (providedBuf.length !== expectedBuf.length) return null;
	if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) return null;

	try {
		const json = Buffer.from(encodedPayload, "base64url").toString("utf8");
		const parsed = JSON.parse(json) as AdminSessionPayload;
		if (
			!parsed ||
			typeof parsed.id !== "number" ||
			typeof parsed.username !== "string" ||
			typeof parsed.exp !== "number" ||
			typeof parsed.jti !== "string" ||
			parsed.jti.length === 0 ||
			typeof parsed.sessionSig !== "string" ||
			parsed.sessionSig.length < MIN_SESSION_SIG_LENGTH ||
			!hasPermittedAdminRole(parsed.roles) ||
			parsed.exp <= nowSeconds
		) {
			return null;
		}
		return parsed;
	} catch {
		return null;
	}
}

const UNSAFE_HTML_RE = /<\/?[a-z][^>]*>/i;
const PHP_TRACE_RE =
	/\b(?:fatal error|parse error|warning|notice|uncaught|stack trace)\b|\/wp-(?:content|includes|admin)\/|on line \d+/i;
const TIMEOUT_CAUSE_CODES = new Set([
	"ETIMEDOUT",
	"UND_ERR_CONNECT_TIMEOUT",
	"UND_ERR_HEADERS_TIMEOUT",
	"UND_ERR_BODY_TIMEOUT",
]);

export function sanitizeUpstreamErrorMessage(
	candidate: unknown,
	fallback = "خطا در ارتباط با سرور مدیریت وردپرس",
): string {
	if (typeof candidate !== "string") return fallback;
	const trimmed = candidate.trim();
	if (!trimmed || trimmed.length > 500) return fallback;
	if (UNSAFE_HTML_RE.test(trimmed) || PHP_TRACE_RE.test(trimmed)) {
		return fallback;
	}
	return trimmed;
}

export function isUpstreamTimeoutError(err: any): boolean {
	if (!err || err?.response?.status) return false;
	const name = String(err?.name || "");
	const causeName = String(err?.cause?.name || "");
	const causeCode = String(err?.cause?.code || "").toUpperCase();
	const msg = String(err?.message || "");

	if (name === "TimeoutError" || name === "AbortError") return true;
	if (causeName === "TimeoutError" || causeName === "AbortError") return true;
	if (TIMEOUT_CAUSE_CODES.has(causeCode)) return true;
	return /\b(?:timeout|timed out|aborted)\b/i.test(msg);
}

export function parseWpAdminUpstreamError(
	err: any,
	fallback = "خطا در ارتباط با سرور مدیریت وردپرس",
): { statusCode: number; code: string; message: string } {
	if (isUpstreamTimeoutError(err)) {
		return {
			statusCode: 504,
			code: "wp_admin_timeout",
			message: "زمان پاسخ‌گویی سرور وردپرس به پایان رسید. لطفاً دوباره تلاش کنید.",
		};
	}

	const rawStatus = Number(err?.response?.status || err?.statusCode || 502);
	const statusCode = rawStatus >= 400 && rawStatus < 600 ? rawStatus : 502;
	const rawData = err?.response?._data ?? err?.data;

	let parsed: Record<string, unknown> | null = null;
	if (rawData && typeof rawData === "object") {
		parsed = rawData as Record<string, unknown>;
	} else if (typeof rawData === "string") {
		try {
			const json = JSON.parse(rawData);
			if (json && typeof json === "object") {
				parsed = json as Record<string, unknown>;
			}
		} catch {
			parsed = null;
		}
	}

	const code =
		typeof parsed?.code === "string" && parsed.code.trim()
			? parsed.code.trim()
			: "wp_admin_error";
	const message = sanitizeUpstreamErrorMessage(parsed?.message, fallback);

	return { statusCode, code, message };
}
