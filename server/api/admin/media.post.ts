import { createError, defineEventHandler, getRequestHeader, readMultipartFormData } from "h3";
import { requireAdminSession, wpAdminFetch } from "~~/server/utils/adminAuth";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"]);
const MAX_SIZE_BYTES = 8 * 1024 * 1024;
const MAX_MULTIPART_OVERHEAD_BYTES = 256 * 1024;

export default defineEventHandler(async (event) => {
	const session = await requireAdminSession(event);

	const contentLength = Number(getRequestHeader(event, "content-length"));
	if (Number.isFinite(contentLength) && contentLength > MAX_SIZE_BYTES + MAX_MULTIPART_OVERHEAD_BYTES) {
		throw createError({
			statusCode: 413,
			message: "حجم تصویر نباید بیشتر از ۸ مگابایت باشد",
		});
	}

	const parts = await readMultipartFormData(event);
	const filePart = parts?.find((p) => p.name === "file");

	if (!filePart || !filePart.data || filePart.data.length === 0) {
		throw createError({
			statusCode: 400,
			message: "فایل تصویر انتخاب نشده است",
		});
	}

	if (filePart.data.length > MAX_SIZE_BYTES) {
		throw createError({
			statusCode: 400,
			message: "حجم تصویر نباید بیشتر از ۸ مگابایت باشد",
		});
	}

	const mime = (filePart.type || "").toLowerCase();
	if (!mime || !ALLOWED_TYPES.has(mime)) {
		throw createError({
			statusCode: 400,
			message: "فقط فایل‌های تصویری JPG، PNG، WebP و GIF مجاز هستند",
		});
	}

	const formData = new FormData();
	const blob = new Blob([new Uint8Array(filePart.data)], {
		type: mime || "image/jpeg",
	});
	formData.append("file", blob, filePart.filename || "product-image.jpg");

	return await wpAdminFetch<{ id: number; url: string; thumbnail_url: string }>(
		event,
		"/media",
		{
			method: "POST",
			body: formData,
			session,
		},
	);
});
