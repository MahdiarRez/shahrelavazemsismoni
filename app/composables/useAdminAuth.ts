import { push } from "notivue";
import type { AdminUser } from "~~/shared/types/admin";

const AUTH_REVALIDATE_TTL_MS = 60_000;

export const useAdminAuth = () => {
	const user = useState<AdminUser | null>("adminUser", () => null);
	const isAuthChecked = useState<boolean>("adminAuthChecked", () => false);
	const lastCheckedAt = useState<number>("adminAuthCheckedAt", () => 0);
	const isAuthenticated = computed(() => Boolean(user.value));
	const localePath = useLocalePath();

	const clearAdminCaches = () => {
		clearNuxtData((key) => key.startsWith("admin-"));
	};

	const fetchMe = async (force = false): Promise<AdminUser | null> => {
		const isFresh =
			isAuthChecked.value &&
			!force &&
			(import.meta.server ||
				(lastCheckedAt.value > 0 && Date.now() - lastCheckedAt.value < AUTH_REVALIDATE_TTL_MS));
		if (isFresh) {
			return user.value;
		}
		try {
			const fetcher = useRequestFetch();
			const res = await fetcher<{ authenticated: boolean; user: AdminUser | null }>(
				"/api/admin/auth/me",
			);
			user.value = res.authenticated ? res.user : null;
			isAuthChecked.value = true;
			lastCheckedAt.value = Date.now();
			if (!res.authenticated) {
				clearAdminCaches();
			}
			return user.value;
		} catch {
			user.value = null;
			isAuthChecked.value = true;
			lastCheckedAt.value = 0;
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
		lastCheckedAt.value = Date.now();
		return res.user;
	};

	const logout = async (): Promise<boolean> => {
		try {
			await $fetch("/api/admin/auth/logout", { method: "POST" });
			user.value = null;
			isAuthChecked.value = true;
			lastCheckedAt.value = 0;
			clearAdminCaches();
			await navigateTo(localePath("/admin/login"));
			return true;
		} catch (err: any) {
			const status = err?.statusCode || err?.response?.status;
			if (status === 401) {
				user.value = null;
				isAuthChecked.value = true;
				lastCheckedAt.value = 0;
				clearAdminCaches();
				await navigateTo(localePath("/admin/login"));
				return true;
			}
			push.error(
				err?.data?.message ||
					"خروج از حساب کاربری انجام نشد. لطفاً دوباره تلاش کنید.",
			);
			return false;
		}
	};

	const handleUnauthorized = async () => {
		user.value = null;
		isAuthChecked.value = true;
		lastCheckedAt.value = 0;
		clearAdminCaches();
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
