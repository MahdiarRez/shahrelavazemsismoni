const HTML_ESCAPE_MAP: Record<string, string> = {
	"&": "&amp;",
	"<": "&lt;",
	">": "&gt;",
	'"': "&quot;",
	"'": "&#39;",
};

const NAMED_ENTITY_MAP: Record<string, string> = {
	amp: "&",
	lt: "<",
	gt: ">",
	quot: '"',
	apos: "'",
	nbsp: " ",
	zwnj: "\u200c",
	rlm: "\u200f",
	lrm: "\u200e",
	ndash: "–",
	mdash: "—",
	laquo: "«",
	raquo: "»",
};

export function escapeHtmlText(text: string): string {
	return text.replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch] ?? ch);
}

export function decodeHtmlEntities(input: string): string {
	return input
		.replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
			const code = Number.parseInt(hex, 16);
			return Number.isFinite(code) ? String.fromCodePoint(code) : "";
		})
		.replace(/&#(\d+);/g, (_, dec) => {
			const code = Number.parseInt(dec, 10);
			return Number.isFinite(code) ? String.fromCodePoint(code) : "";
		})
		.replace(/&([a-zA-Z]+);/g, (full, name) => NAMED_ENTITY_MAP[name.toLowerCase()] ?? full);
}

function stripLeadingBulletMarker(line: string): string {
	return line.replace(/^\s*(?:[-*•·▪▸–—]+)\s+/, "").trim();
}

/**
 * Serializes plain bullet items into WooCommerce/storefront `<ul><li>` HTML.
 * Returns empty string when there are no non-empty items.
 */
export function serializeDescriptionList(items: string[]): string {
	const cleaned = items
		.map((item) => item.trim())
		.filter((item) => item.length > 0);
	if (cleaned.length === 0) return "";

	const rows = cleaned.map((item) => `<li>${escapeHtmlText(item)}</li>`);
	return `<ul>\n${rows.join("\n")}\n</ul>`;
}

/**
 * Parses a WooCommerce HTML product description into bullet items for the visual editor.
 * Sets `isLossless: true` only when the input is empty, plain text lines, or a clean
 * `<ul><li>...</li></ul>` structure without nested/complex HTML tags.
 */
export function parseDescriptionToList(html: string | null | undefined): {
	items: string[];
	isLossless: boolean;
} {
	const raw = (html || "").trim();
	if (!raw) {
		return { items: [], isLossless: true };
	}

	// Case 1: Pure plain text (no HTML tags)
	if (!/<[a-z/!][^>]*>/i.test(raw)) {
		const items = raw
			.split(/\r?\n/)
			.map((line) => stripLeadingBulletMarker(decodeHtmlEntities(line)))
			.filter(Boolean);
		return { items, isLossless: true };
	}

	// Case 2: Clean single <ul>...</ul> with plain-text <li> elements
	const ulOnlyMatch = raw.match(/^<ul(?:\s[^>]*)?>([\s\S]*?)<\/ul>$/i);
	if (ulOnlyMatch) {
		const inner = ulOnlyMatch[1] || "";
		const liMatches = Array.from(inner.matchAll(/<li(?:\s[^>]*)?>([\s\S]*?)<\/li>/gi));
		const remainder = inner.replace(/<li(?:\s[^>]*)?>[\s\S]*?<\/li>/gi, "").trim();

		if (liMatches.length > 0 && remainder === "") {
			let hasNestedTags = false;
			const items = liMatches
				.map((m) => {
					const content = (m[1] || "").replace(/<br\s*\/?>/gi, " ").trim();
					if (/<[a-z/!][^>]*>/i.test(content)) {
						hasNestedTags = true;
					}
					const plain = decodeHtmlEntities(content.replace(/<[^>]+>/g, " "))
						.replace(/\s+/g, " ")
						.trim();
					return plain;
				})
				.filter(Boolean);

			if (!hasNestedTags) {
				return { items, isLossless: true };
			}
			return { items, isLossless: false };
		}
	}

	// Case 3: Complex or legacy HTML — extract readable fallback items for optional conversion,
	// but mark isLossless: false so the editor preserves raw HTML by default.
	const liMatches = Array.from(raw.matchAll(/<li(?:\s[^>]*)?>([\s\S]*?)<\/li>/gi));
	if (liMatches.length > 0) {
		const items = liMatches
			.map((m) =>
				decodeHtmlEntities((m[1] || "").replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, " "))
					.replace(/\s+/g, " ")
					.trim(),
			)
			.filter(Boolean);
		return { items, isLossless: false };
	}

	const fallbackLines = decodeHtmlEntities(
		raw
			.replace(/<(?:\/p|\/div|\/h[1-6]|\/li|br\s*\/?)>/gi, "\n")
			.replace(/<[^>]+>/g, " "),
	)
		.split(/\r?\n/)
		.map((line) => stripLeadingBulletMarker(line).replace(/\s+/g, " ").trim())
		.filter(Boolean);

	return { items: fallbackLines, isLossless: false };
}
