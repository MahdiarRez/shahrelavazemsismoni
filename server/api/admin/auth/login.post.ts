import { createError, defineEventHandler, getRequestIP, readBody } from "h3";
import {
	assertSameOrigin,
	setAdminSessionCookie,
	wpAdminFetch,
} from "~~/server/utils/adminAuth";
import type { AdminUser } from "~~/shared/types/admin";
import { adminLoginSchema } from "~~/server/utils/adminSchemas";
import { hasPermittedAdminRole } from "~~/server/utils/adminToken";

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

	const clientIp = getRequestIP(event, { xForwardedFor: true }) || "unknown";

	const res = await wpAdminFetch<{ user: AdminUser }>(event, "/auth/login", {
		method: "POST",
		body: {
			username: parsed.data.username,
			password: parsed.data.password,
			client_ip: clientIp,
		},
	});

	if (!hasPermittedAdminRole(res.user?.roles)) {
		throw createError({
			statusCode: 403,
			statusMessage: "Forbidden",
			message: "این حساب کاربری مجوز ورود به پنل مدیریت را ندارد",
		});
	}

	setAdminSessionCookie(event, res.user);
	return { user: res.user };
});
