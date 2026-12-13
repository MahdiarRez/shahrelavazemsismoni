import { push } from "notivue";

export const useAdminApi = () => {
	const nuxtApp = useNuxtApp();
	const { handleUnauthorized } = useAdminAuth();

	const adminFetch = async <T>(
		url: string,
		options: Record<string, any> = {},
	): Promise<T> => {
		try {
			const fetcher = nuxtApp.runWithContext(() => useRequestFetch());
			return (await fetcher(url, options)) as T;
		} catch (err: any) {
			const status = err?.statusCode || err?.response?.status;
			if (status === 401) {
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
