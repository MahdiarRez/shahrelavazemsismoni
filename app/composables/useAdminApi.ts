import type { NitroFetchOptions, NitroFetchRequest } from "nitropack";
import { push } from "notivue";

export interface ExtractedFetchError {
	status?: number;
	code?: string;
	message?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

export function extractFetchError(err: unknown): ExtractedFetchError {
	if (!isRecord(err)) {
		return typeof err === "string" ? { message: err } : {};
	}

	const response = isRecord(err.response) ? err.response : undefined;
	const data = isRecord(err.data) ? err.data : undefined;
	const nestedData = data && isRecord(data.data) ? data.data : undefined;

	const statusRaw = err.statusCode ?? response?.status;
	const status = typeof statusRaw === "number" ? statusRaw : undefined;

	const codeRaw = nestedData?.code ?? data?.code;
	const code = typeof codeRaw === "string" ? codeRaw : undefined;

	const messageRaw = data?.message ?? err.statusMessage ?? err.message;
	const message =
		typeof messageRaw === "string" && messageRaw.trim().length > 0
			? messageRaw
			: undefined;

	return { status, code, message };
}

export const useAdminApi = () => {
	const nuxtApp = useNuxtApp();
	const requestFetch = useRequestFetch();
	const { handleUnauthorized } = useAdminAuth();

	const adminFetch = async <T>(
		url: string,
		options: NitroFetchOptions<NitroFetchRequest> = {},
	): Promise<T> => {
		try {
			return (await requestFetch(url, options)) as T;
		} catch (err: unknown) {
			const { status, code } = extractFetchError(err);
			if (status === 401 || (status === 403 && code === "forbidden_role")) {
				await nuxtApp.runWithContext(() => handleUnauthorized());
			}
			throw err;
		}
	};

	const getErrorMessage = (
		err: unknown,
		fallback = "خطایی رخ داد. لطفاً دوباره تلاش کنید.",
	): string => {
		return extractFetchError(err).message || fallback;
	};

	const notifyError = (err: unknown, fallback?: string) => {
		push.error(getErrorMessage(err, fallback));
	};

	return {
		adminFetch,
		getErrorMessage,
		notifyError,
	};
};
