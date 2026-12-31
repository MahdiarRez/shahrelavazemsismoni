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

export function normalizeVariationAttributeKey(key: string): string {
	const trimmed = (key || "").trim();
	if (!trimmed) return "";
	try {
		return decodeURIComponent(trimmed).toLowerCase();
	} catch {
		return trimmed.toLowerCase();
	}
}

export function buildVariationComboSignature(attrs: Record<string, string>): string {
	return Object.entries(attrs)
		.map(([k, v]) => [normalizeVariationAttributeKey(k), (v || "").trim()] as const)
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([k, v]) => `${k}:${v}`)
		.join("|");
}

export function removeVariationAttributeKey<
	T extends { attributes: Record<string, string> },
>(variations: T[], keyToRemove: string): T[] {
	const normalizedTarget = normalizeVariationAttributeKey(keyToRemove);
	if (!normalizedTarget) return variations;

	let changed = false;
	const next = variations.map((variation) => {
		const nextAttributes: Record<string, string> = {};
		let itemChanged = false;
		for (const [k, v] of Object.entries(variation.attributes)) {
			if (normalizeVariationAttributeKey(k) === normalizedTarget) {
				itemChanged = true;
			} else {
				nextAttributes[k] = v;
			}
		}
		if (!itemChanged) return variation;
		changed = true;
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
	const normalized = toEnglishDigits(rawValue).trim();
	if (normalized === "" || normalized.includes("-")) {
		return {
			manageStock: false,
			stockQuantity: "",
		};
	}

	const cleanDigits = normalized.replace(/\D/g, "");
	if (cleanDigits === "") {
		return {
			manageStock: false,
			stockQuantity: "",
		};
	}

	const qty = Number(cleanDigits);
	return {
		manageStock: true,
		stockQuantity: cleanDigits,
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
