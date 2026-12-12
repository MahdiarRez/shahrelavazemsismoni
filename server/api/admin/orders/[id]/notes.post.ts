import { createError, defineEventHandler, getRouterParam, readBody } from "h3";
import { requireAdminSession, wpAdminFetch } from "~~/server/utils/adminAuth";
import { addOrderNoteSchema } from "~~/server/utils/adminSchemas";

export default defineEventHandler(async (event) => {
	const session = await requireAdminSession(event);
	const id = Number(getRouterParam(event, "id"));

	if (!Number.isInteger(id) || id <= 0) {
		throw createError({
			statusCode: 400,
			message: "شناسه سفارش نامعتبر است",
		});
	}

	const body = await readBody(event);
	const parsed = addOrderNoteSchema.safeParse(body);

	if (!parsed.success) {
		throw createError({
			statusCode: 400,
			message: parsed.error.issues[0]?.message || "یادداشت نامعتبر است",
		});
	}

	return await wpAdminFetch(event, `/orders/${id}/notes`, {
		method: "POST",
		body: parsed.data,
		userId: session.id,
	});
});
