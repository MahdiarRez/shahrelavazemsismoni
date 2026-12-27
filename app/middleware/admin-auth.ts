export default defineNuxtRouteMiddleware(async (to) => {
	// Admin portal is strictly Persian (RTL); redirect /en/admin* to default /admin*
	if (to.path === "/en/admin" || to.path.startsWith("/en/admin/")) {
		const normalizedPath = to.path.replace(/^\/en(?=\/admin(?:\/|$))/, "");
		return navigateTo(
			{ path: normalizedPath, query: to.query, hash: to.hash },
			{ redirectCode: 302, replace: true },
		);
	}

	const loginPath = "/admin/login";
	const dashboardPath = "/admin";

	const { fetchMe } = useAdminAuth();
	const currentUser = await fetchMe();

	const normalizedToPath = to.path.replace(/\/+$/, "") || "/";
	const isLoginPage = normalizedToPath === loginPath;

	if (!currentUser && !isLoginPage) {
		return navigateTo(loginPath);
	}

	if (currentUser && isLoginPage) {
		return navigateTo(dashboardPath);
	}
});
