import { defineEventHandler } from "h3";
import { getAdminSession } from "~~/server/utils/adminAuth";

export default defineEventHandler((event) => {
	const session = getAdminSession(event);
	if (!session) {
		return { authenticated: false, user: null };
	}

	return {
		authenticated: true,
		user: {
			id: session.id,
			username: session.username,
			displayName: session.displayName,
			email: session.email,
			roles: session.roles,
		},
	};
});
