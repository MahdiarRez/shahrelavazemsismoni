import crypto from "node:crypto";
import { createError, defineEventHandler, readBody } from "h3";
import {
	assertSameOrigin,
	getAdminClientIp,
	setAdminSessionCookie,
	wpAdminFetch,
} from "~~/server/utils/adminAuth";
import type { AdminUser } from "~~/shared/types/admin";
import { adminLoginSchema } from "~~/server/utils/adminSchemas";
import { hasPermittedAdminRole, MIN_SESSION_SIG_LENGTH } from "~~/server/utils/adminToken";

const LOGIN_IP_RATE_PREFIX = "admin:login:ip:";
const LOGIN_IP_WINDOW_SECONDS = 15 * 60;
const LOGIN_IP_MAX_ATTEMPTS = 20;

interface LoginRateEntry {
	count: number;
	resetAt: number;
}

async function checkNitroIpRateLimit(clientIp: string): Promise<string> {
	const key = `${LOGIN_IP_RATE_PREFIX}${crypto.createHash("sha256").update(clientIp).digest("hex").slice(0, 24)}`;
	try {
		const storage = useStorage("cache");
		const entry = await storage.getItem<LoginRateEntry>(key);
		const now = Math.floor(Date.now() / 1000);
		if (entry && entry.resetAt > now && entry.count >= LOGIN_IP_MAX_ATTEMPTS) {
			throw createError({
				statusCode: 429,
				statusMessage: "Too Many Requests",
				message: "تعداد تلاش‌های ناموفق بیش از حد مجاز است. لطفاً ۱۵ دقیقه دیگر دوباره امتحان کنید.",
			});
		}
	} catch (err: any) {
		if (err?.statusCode === 429) throw err;
		console.warn("[adminLogin] Failed to read IP rate limit:", err);
	}
	return key;
}

async function recordNitroIpFailure(key: string): Promise<void> {
	try {
		const storage = useStorage("cache");
		const now = Math.floor(Date.now() / 1000);
		const existing = await storage.getItem<LoginRateEntry>(key);
		const next: LoginRateEntry =
			existing && existing.resetAt > now
				? { count: existing.count + 1, resetAt: existing.resetAt }
				: { count: 1, resetAt: now + LOGIN_IP_WINDOW_SECONDS };
		await storage.setItem(key, next, { ttl: Math.max(1, next.resetAt - now) });
	} catch (err) {
		console.warn("[adminLogin] Failed to record IP failure:", err);
	}
}

async function clearNitroIpFailures(key: string): Promise<void> {
	try {
		const storage = useStorage("cache");
		await storage.removeItem(key);
	} catch {
		// Ignore non-fatal cache cleanup error
	}
}

export default defineEventHandler(async (event) => {
	assertSameOrigin(event);
	const body = await readBody(event);
	const parsed = adminLoginSchema.safeParse(body);

	if (!parsed.success) {
		throw createError({
			statusCode: 400,
			message: parsed.error.issues[0]?.message || "اطلاعات ورود نامعتبر است",
		});
	}

	const clientIp = getAdminClientIp(event);
	const rateKey = await checkNitroIpRateLimit(clientIp);

	let res: { user: AdminUser; sessionSig: string };
	try {
		res = await wpAdminFetch<{ user: AdminUser; sessionSig: string }>(event, "/auth/login", {
			method: "POST",
			body: {
				username: parsed.data.username,
				password: parsed.data.password,
				client_ip: clientIp,
			},
		});
	} catch (err: any) {
		const status = err?.statusCode || err?.response?.status;
		if (status === 401 || status === 403) {
			await recordNitroIpFailure(rateKey);
		}
		throw err;
	}

	if (!hasPermittedAdminRole(res.user?.roles)) {
		await recordNitroIpFailure(rateKey);
		throw createError({
			statusCode: 403,
			statusMessage: "Forbidden",
			message: "این حساب کاربری مجوز ورود به پنل مدیریت را ندارد",
		});
	}

	if (!res.sessionSig || typeof res.sessionSig !== "string" || res.sessionSig.length < MIN_SESSION_SIG_LENGTH) {
		throw createError({
			statusCode: 502,
			message: "پاسخ احراز هویت سرور وردپرس ناقص است",
		});
	}

	await clearNitroIpFailures(rateKey);
	setAdminSessionCookie(event, res.user, res.sessionSig);
	return { user: res.user };
});
