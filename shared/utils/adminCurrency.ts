import { toEnglishDigits, toPersianDigits } from "~~/shared/helpers";

export type StoreCurrency = "IRR" | "IRT" | "TOMAN" | "TMN" | "IRHR" | "IRHT" | string;

/**
 * Multiplier from 1 Toman to the WooCommerce store currency unit.
 */
export function getTomanToStoreFactor(currency: StoreCurrency = "IRR"): number {
	const code = (currency || "IRR").toUpperCase();
	if (code === "IRT" || code === "TOMAN" || code === "TMN") return 1;
	if (code === "IRHR") return 0.01;
	if (code === "IRHT") return 0.001;
	return 10; // IRR (Rials)
}

/**
 * Converts a WooCommerce raw price string/number to numeric Tomans.
 */
export function storePriceToTomanNumber(
	raw: string | number | null | undefined,
	currency: StoreCurrency = "IRR",
): number | null {
	if (raw === null || raw === undefined) return null;
	const cleaned = toEnglishDigits(String(raw)).replace(/[^\d.-]/g, "");
	if (!cleaned) return null;
	const num = Number(cleaned);
	if (!Number.isFinite(num) || num < 0) return null;

	const factor = getTomanToStoreFactor(currency);
	return Math.round(num / factor);
}

/**
 * Converts a user-entered Toman string (allowing Persian digits & commas)
 * back to the WooCommerce store's native unit string.
 */
export function tomanInputToStorePrice(
	tomanInput: string | number | null | undefined,
	currency: StoreCurrency = "IRR",
): string {
	if (tomanInput === null || tomanInput === undefined) return "";
	const raw = toEnglishDigits(String(tomanInput)).trim();
	if (!raw || raw.includes("-")) return "";
	const cleaned = raw.replace(/[,،\s]/g, "");
	if (!/^\d+(?:\.\d+)?$/.test(cleaned)) return "";
	const toman = Number(cleaned);
	if (!Number.isFinite(toman) || toman < 0) return "";

	const factor = getTomanToStoreFactor(currency);
	return String(Math.round(toman * factor));
}

/**
 * Formats a Toman amount with thousand separators and Persian digits.
 */
export function formatToman(
	toman: number | string | null | undefined,
	options: { persianDigits?: boolean } = {},
): string {
	if (toman === null || toman === undefined || toman === "") return "۰";
	const num = typeof toman === "number" ? Math.round(toman) : Number(toEnglishDigits(String(toman)).replace(/[^\d.-]/g, ""));
	if (!Number.isFinite(num)) return "۰";

	const withCommas = Math.trunc(num)
		.toString()
		.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

	return options.persianDigits === false ? withCommas : toPersianDigits(withCommas);
}

/**
 * Directly converts a raw WooCommerce price to formatted Tomans.
 */
export function storePriceToFormattedToman(
	raw: string | number | null | undefined,
	currency: StoreCurrency = "IRR",
	options: { persianDigits?: boolean } = {},
): string {
	const toman = storePriceToTomanNumber(raw, currency);
	if (toman === null) return "—";
	return formatToman(toman, options);
}
