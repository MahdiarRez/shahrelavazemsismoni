import { defineEventHandler } from "h3";
import {
	assertSameOrigin,
	clearAdminSessionCookie,
	getAdminSession,
	revokeAdminSession,
	wpAdminFetch,
} from "~~/server/utils/adminAuth";

export default defineEventHandler(async (event) => {
	assertSameOrigin(event);
	const session = await getAdminSession(event);
	let wpRevoked = true;
	if (session) {
		try {
			await wpAdminFetch(event, "/auth/logout", {
				method: "POST",
				session,
			});
		} catch (err: any) {
			const status = err?.statusCode || err?.response?.status;
			// 401/403 means WordPress has already invalidated this session
			if (status !== 401 && status !== 403) {
				wpRevoked = false;
				console.warn("[adminLogout] WordPress persistent session revocation failed:", err?.message || err);
			}
		}
		await revokeAdminSession(session);
	}
	clearAdminSessionCookie(event);
	return { ok: true, wpRevoked };
});
