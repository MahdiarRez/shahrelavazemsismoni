import crypto from "node:crypto";
import type { AdminSessionPayload, AdminUser } from "~~/shared/types/admin";

export const ADMIN_SESSION_TTL_SECONDS = 60 * 60 * 24; // 24 hours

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
): string {
	const payload: AdminSessionPayload = {
		...user,
		exp: nowSeconds + ADMIN_SESSION_TTL_SECONDS,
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
			parsed.exp <= nowSeconds
		) {
			return null;
		}
		return parsed;
	} catch {
		return null;
	}
}
