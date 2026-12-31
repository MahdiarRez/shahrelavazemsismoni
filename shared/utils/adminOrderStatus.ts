export interface AdminOrderStatusDef {
	key: string;
	label: string;
	shortLabel: string;
	optionLabel: string;
	classes: string;
}

export const ADMIN_ORDER_STATUSES: readonly AdminOrderStatusDef[] = [
	{
		key: "processing",
		label: "در حال آماده‌سازی",
		shortLabel: "آماده‌سازی",
		optionLabel: "در حال آماده‌سازی (پرداخت‌شده)",
		classes: "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/20",
	},
	{
		key: "completed",
		label: "تکمیل / تحویل شده",
		shortLabel: "تکمیل‌شده",
		optionLabel: "تکمیل / تحویل شده",
		classes: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/20",
	},
	{
		key: "on-hold",
		label: "در انتظار بررسی",
		shortLabel: "در انتظار بررسی",
		optionLabel: "در انتظار بررسی",
		classes: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/20",
	},
	{
		key: "pending",
		label: "در انتظار پرداخت",
		shortLabel: "در انتظار پرداخت",
		optionLabel: "در انتظار پرداخت",
		classes: "bg-neutral-500/15 text-neutral-700 dark:text-neutral-300 border-neutral-500/20",
	},
	{
		key: "cancelled",
		label: "لغو شده",
		shortLabel: "لغو شده",
		optionLabel: "لغو شده",
		classes: "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/20",
	},
	{
		key: "refunded",
		label: "مرجوع شده",
		shortLabel: "مرجوع شده",
		optionLabel: "مرجوع شده",
		classes: "bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/20",
	},
	{
		key: "failed",
		label: "ناموفق",
		shortLabel: "ناموفق",
		optionLabel: "ناموفق",
		classes: "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/20",
	},
];

export const ADMIN_ORDER_STATUS_MAP: Record<string, AdminOrderStatusDef> = Object.fromEntries(
	ADMIN_ORDER_STATUSES.map((s) => [s.key, s]),
);

export const ADMIN_ORDER_STATUS_TABS: readonly { key: string; label: string }[] = [
	{ key: "any", label: "همه" },
	...ADMIN_ORDER_STATUSES.map((s) => ({ key: s.key, label: s.shortLabel })),
];

export const ADMIN_ORDER_STATUS_OPTIONS: readonly { value: string; label: string }[] =
	ADMIN_ORDER_STATUSES.map((s) => ({ value: s.key, label: s.optionLabel }));

const FALLBACK_CLASSES =
	"bg-neutral-500/15 text-neutral-700 dark:text-neutral-300 border-neutral-500/20";

export function getOrderStatusInfo(status?: string | null): { label: string; classes: string } {
	const key = (status || "").replace(/^wc-/, "");
	const match = ADMIN_ORDER_STATUS_MAP[key];
	if (match) {
		return { label: match.label, classes: match.classes };
	}
	return {
		label: key || "نامشخص",
		classes: FALLBACK_CLASSES,
	};
}
