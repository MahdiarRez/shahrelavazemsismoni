import { defineEventHandler, getCookie } from "h3";
import {
	ADMIN_SESSION_COOKIE,
	clearAdminSessionCookie,
	getAdminSession,
	wpAdminFetch,
} from "~~/server/utils/adminAuth";
import type { AdminUser } from "~~/shared/types/admin";

export default defineEventHandler(async (event) => {
	const hasCookie = Boolean(getCookie(event, ADMIN_SESSION_COOKIE));
	const session = await getAdminSession(event);
	if (!session) {
		if (hasCookie) {
			clearAdminSessionCookie(event);
		}
		return { authenticated: false, user: null };
	}

	try {
		const live = await wpAdminFetch<{ user: AdminUser }>(event, "/auth/me", {
			session,
		});
		return {
			authenticated: true,
			user: live.user,
		};
	} catch (err: any) {
		const status = err?.statusCode || err?.response?.status;
		if (status === 401 || status === 403) {
			// wpAdminFetch already revoked local jti and cleared cookie for 401 / forbidden_role
			clearAdminSessionCookie(event);
			return { authenticated: false, user: null };
		}
		throw err;
	}
});
