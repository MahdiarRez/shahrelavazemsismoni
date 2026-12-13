import { toEnglishDigits } from "~~/shared/helpers";

export type VariationStockStatus = "instock" | "outofstock" | "onbackorder";

export interface VariationStockState {
	manageStock: boolean;
	stockQuantity: string;
	stockStatus: VariationStockStatus;
}

export function buildAttributeNamePatch(
	currentSlug: string,
	nextName: string,
	currentName = "",
): { name: string; slug?: string } {
	if (!currentSlug.startsWith("pa_")) {
		if (nextName.trim() === "") {
			const preservedKey = currentSlug.trim() || currentName.trim();
			return { name: nextName, slug: preservedKey };
		}
		return { name: nextName, slug: "" };
	}
	return { name: nextName };
}

export function renameVariationAttributeKey<
	T extends { attributes: Record<string, string> },
>(variations: T[], oldKey: string, newKey: string): T[] {
	const from = oldKey.trim();
	const to = newKey.trim();
	if (!from || !to || from === to) {
		return variations;
	}

	let changed = false;
	const next = variations.map((variation) => {
		if (!Object.prototype.hasOwnProperty.call(variation.attributes, from)) {
			return variation;
		}
		changed = true;
		const nextAttributes: Record<string, string> = {};
		for (const [k, v] of Object.entries(variation.attributes)) {
			if (k === from) {
				nextAttributes[to] = v;
			} else if (k !== to) {
				nextAttributes[k] = v;
			}
		}
		return {
			...variation,
			attributes: nextAttributes,
		};
	});

	return changed ? next : variations;
}

export function buildVariationStockQuantityPatch(
	rawValue: string,
): Partial<VariationStockState> {
	if (rawValue.trim() === "") {
		return {
			manageStock: false,
			stockQuantity: "",
		};
	}

	const cleanDigits = toEnglishDigits(rawValue).replace(/\D/g, "");
	if (cleanDigits === "") {
		return {
			manageStock: false,
			stockQuantity: rawValue,
		};
	}

	const qty = Number(cleanDigits);
	return {
		manageStock: true,
		stockQuantity: rawValue,
		stockStatus: qty > 0 ? "instock" : "outofstock",
	};
}

export function buildVariationStockStatusPatch(
	current: VariationStockState,
	nextStatus: VariationStockStatus,
): Partial<VariationStockState> {
	const patch: Partial<VariationStockState> = {
		stockStatus: nextStatus,
	};

	if (current.manageStock) {
		const cleanDigits = toEnglishDigits(current.stockQuantity).replace(/\D/g, "");
		const qty = cleanDigits === "" ? 0 : Number(cleanDigits);

		if (
			(nextStatus === "outofstock" && qty > 0) ||
			((nextStatus === "instock" || nextStatus === "onbackorder") && qty === 0)
		) {
			patch.manageStock = false;
			patch.stockQuantity = "";
		}
	}

	return patch;
}
