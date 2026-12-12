import { defineEventHandler } from "h3";
import {
	assertSameOrigin,
	clearAdminSessionCookie,
	getAdminSession,
	revokeAdminSession,
} from "~~/server/utils/adminAuth";

export default defineEventHandler(async (event) => {
	assertSameOrigin(event);
	const session = await getAdminSession(event);
	if (session) {
		await revokeAdminSession(session);
	}
	clearAdminSessionCookie(event);
	return { ok: true };
});
