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
 * Extracts clean English digits from a user-entered numeric string
 * (converting Persian/Arabic digits and stripping thousand separators/non-digits).
 */
export function parseNumericInputDigits(raw: string | number | null | undefined): string {
	if (raw === null || raw === undefined) return "";
	return toEnglishDigits(String(raw)).replace(/\D/g, "");
}

/**
 * Formats a numeric input string with ASCII thousand separators (e.g. "1250000" -> "1,250,000").
 * Preserves leading zeros while typing so mid-string edits never jump or erase digits.
 */
export function formatNumericInput(raw: string | number | null | undefined): string {
	const digits = parseNumericInputDigits(raw);
	if (!digits) return "";
	return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/**
 * Formats any integer count/quantity for display in the admin panel with thousand separators
 * and Persian digits by default (e.g. 1250 -> "۱,۲۵۰").
 */
export function formatAdminNumber(
	value: number | string | null | undefined,
	options: { persianDigits?: boolean } = {},
): string {
	if (value === null || value === undefined || value === "") return "۰";
	const num =
		typeof value === "number"
			? Math.trunc(value)
			: Number(toEnglishDigits(String(value)).replace(/[^\d.-]/g, ""));
	if (!Number.isFinite(num)) return "۰";

	const sign = num < 0 ? "-" : "";
	const withCommas = Math.abs(Math.trunc(num))
		.toString()
		.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
	const formatted = `${sign}${withCommas}`;

	return options.persianDigits === false ? formatted : toPersianDigits(formatted);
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
