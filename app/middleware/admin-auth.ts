export default defineNuxtRouteMiddleware(async (to) => {
	const localePath = useLocalePath();
	const loginPath = localePath("/admin/login");
	const dashboardPath = localePath("/admin");

	const { fetchMe } = useAdminAuth();
	const currentUser = await fetchMe();

	const isLoginPage = to.path === loginPath || to.path.endsWith("/admin/login");

	if (!currentUser && !isLoginPage) {
		return navigateTo(loginPath);
	}

	if (currentUser && isLoginPage) {
		return navigateTo(dashboardPath);
	}
});
