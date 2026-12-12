import crypto from "node:crypto";
import type { AdminSessionPayload, AdminUser } from "~~/shared/types/admin";

export const ADMIN_SESSION_TTL_SECONDS = 60 * 60 * 24; // 24 hours
export const PERMITTED_ADMIN_ROLES = new Set(["administrator", "shop_manager"]);
const SAFE_HTTP_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function hasPermittedAdminRole(roles: unknown): boolean {
	return (
		Array.isArray(roles) &&
		roles.some((r) => typeof r === "string" && PERMITTED_ADMIN_ROLES.has(r))
	);
}

export function resolveWpAdminSecret(
	headlessAdminSecret: string,
	headlessCheckoutSecret: string,
): string {
	return (headlessAdminSecret || "").trim() || (headlessCheckoutSecret || "").trim();
}

export function isSameOriginRequest(params: {
	method?: string | null;
	originHeader?: string | null;
	refererHeader?: string | null;
	hostHeader?: string | null;
	forwardedHostHeader?: string | null;
}): boolean {
	const method = (params.method || "GET").toUpperCase();
	if (SAFE_HTTP_METHODS.has(method)) {
		return true;
	}

	const allowedHosts = new Set<string>();
	if (params.hostHeader) {
		const h = params.hostHeader.trim().toLowerCase();
		if (h) allowedHosts.add(h);
	}
	if (params.forwardedHostHeader) {
		const fh = params.forwardedHostHeader.split(",")[0]?.trim().toLowerCase();
		if (fh) allowedHosts.add(fh);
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

export function deriveSigningKey(adminSecret: string, checkoutSecret: string): Buffer {
	if (adminSecret && adminSecret.length >= 16) {
		return crypto.createHash("sha256").update(adminSecret).digest();
	}
	if (checkoutSecret && checkoutSecret.length >= 16) {
		return crypto
			.createHmac("sha256", checkoutSecret)
			.update("shahrsismoony-admin-session-v1")
			.digest();
	}
	throw new Error("Admin signing secret is not configured");
}

export function signAdminToken(
	user: AdminUser,
	signingKey: Buffer,
	nowSeconds = Math.floor(Date.now() / 1000),
	jti = crypto.randomUUID(),
): string {
	const payload: AdminSessionPayload = {
		...user,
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
