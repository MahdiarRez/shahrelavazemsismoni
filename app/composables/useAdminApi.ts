import { push } from "notivue";

export const useAdminApi = () => {
	const nuxtApp = useNuxtApp();
	const requestFetch = useRequestFetch();
	const { handleUnauthorized } = useAdminAuth();

	const adminFetch = async <T>(
		url: string,
		options: Record<string, any> = {},
	): Promise<T> => {
		try {
			return (await requestFetch(url, options)) as T;
		} catch (err: any) {
			const status = err?.statusCode || err?.response?.status;
			const code = err?.data?.data?.code || err?.data?.code;
			if (status === 401 || (status === 403 && code === "forbidden_role")) {
				await nuxtApp.runWithContext(() => handleUnauthorized());
			}
			throw err;
		}
	};

	const getErrorMessage = (err: any, fallback = "خطایی رخ داد. لطفاً دوباره تلاش کنید."): string => {
		return err?.data?.message || err?.statusMessage || err?.message || fallback;
	};

	const notifyError = (err: any, fallback?: string) => {
		push.error(getErrorMessage(err, fallback));
	};

	return {
		adminFetch,
		getErrorMessage,
		notifyError,
	};
};
