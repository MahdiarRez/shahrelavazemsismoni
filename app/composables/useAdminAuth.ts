import type { AdminUser } from "~~/shared/types/admin";

export const useAdminAuth = () => {
	const user = useState<AdminUser | null>("adminUser", () => null);
	const isAuthChecked = useState<boolean>("adminAuthChecked", () => false);
	const isAuthenticated = computed(() => Boolean(user.value));
	const localePath = useLocalePath();

	const fetchMe = async (force = false): Promise<AdminUser | null> => {
		if (isAuthChecked.value && !force) {
			return user.value;
		}
		try {
			const fetcher = useRequestFetch();
			const res = await fetcher<{ authenticated: boolean; user: AdminUser | null }>(
				"/api/admin/auth/me",
			);
			user.value = res.authenticated ? res.user : null;
			isAuthChecked.value = true;
			return user.value;
		} catch {
			user.value = null;
			isAuthChecked.value = true;
			return null;
		}
	};

	const login = async (username: string, password: string): Promise<AdminUser> => {
		const res = await $fetch<{ user: AdminUser }>("/api/admin/auth/login", {
			method: "POST",
			body: { username, password },
		});
		user.value = res.user;
		isAuthChecked.value = true;
		return res.user;
	};

	const logout = async () => {
		try {
			await $fetch("/api/admin/auth/logout", { method: "POST" });
		} finally {
			user.value = null;
			isAuthChecked.value = true;
			await navigateTo(localePath("/admin/login"));
		}
	};

	const handleUnauthorized = async () => {
		user.value = null;
		isAuthChecked.value = true;
		const loginPath = localePath("/admin/login");
		const currentPath = useRoute().path.replace(/\/+$/, "") || "/";
		if (currentPath !== loginPath) {
			await navigateTo(loginPath);
		}
	};

	return {
		user,
		isAuthChecked,
		isAuthenticated,
		fetchMe,
		login,
		logout,
		handleUnauthorized,
	};
};
