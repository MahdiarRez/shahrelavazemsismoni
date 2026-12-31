import { push } from "notivue";
import { toEnglishDigits } from "~~/shared/helpers";
import {
	ZIBAL_MAX_AMOUNT_RIALS,
	ZIBAL_MIN_AMOUNT_RIALS,
} from "~~/shared/utils/payment";
import { getCartItemStockState } from "~~/shared/utils/stock";

export const useCheckout = () => {
	const { t } = useI18n();
	const { cart, isCartUpdating, flushAllPendingUpdates, syncCart } = useCart();

	// Populated on the /payment/success page once WooCommerce confirms payment.
	const order = useState("order", () => null);

	// "idle" -> "submitting" -> "redirecting"
	const checkoutStatus = ref("idle");

	const billing = reactive({
		first_name: "",
		last_name: "",
		phone: "",
		state: "",
		city: "",
		address_1: "",
		postcode: "",
	});

	const fieldError = ref(null);

	const handleCheckout = async () => {
		if (checkoutStatus.value !== "idle") return;

		if (flushAllPendingUpdates) {
			await flushAllPendingUpdates();
		}

		if (isCartUpdating.value) {
			push.warning(
				t("cart.please_wait_updating") ||
					"در حال به‌روزرسانی سبد خرید، لطفاً صبر کنید...",
			);
			return;
		}

		if (!cart.value || !cart.value.length) {
			push.error(t("cart.empty") || "سبد خرید شما خالی است.");
			return;
		}

		// Prevent checkout if any cart item is out of stock or exceeds available quantity
		const stockConflict = cart.value.find((item) => {
			const state = getCartItemStockState(item);
			return state.isOutOfStock || state.exceedsStock;
		});
		if (stockConflict) {
			push.error(
				t("cart.stock_issue_checkout_blocked") ||
					"موجودی یک یا چند کالا در سبد خرید شما تغییر کرده یا به اتمام رسیده است. لطفاً پیش از پرداخت، سبد خرید را اصلاح کنید.",
			);
			return;
		}

		// Check Zibal / Shaparak gateway limits (100 Tomans min, 100 Million Tomans max)
		const totalRials = cart.value.reduce((acc, item) => {
			const node = item.variation?.node || item.product?.node;
			if (!node) return acc;
			const p = Number(
				String(node.salePrice || node.regularPrice || node.price || "0").replace(/\D/g, ""),
			);
			return acc + p * (item.quantity ?? 1);
		}, 0);
		if (totalRials > ZIBAL_MAX_AMOUNT_RIALS) {
			push.error(
				"مبلغ سفارش بیش از سقف مجاز پرداخت اینترنتی (۱۰۰ میلیون تومان) است. لطفاً تعداد اقلام یا مبلغ سبد خرید را کاهش دهید.",
			);
			return;
		}
		if (totalRials > 0 && totalRials < ZIBAL_MIN_AMOUNT_RIALS) {
			push.error(
				"حداقل مبلغ سفارش برای پرداخت اینترنتی ۱۰۰ تومان (۱,۰۰۰ ریال) است.",
			);
			return;
		}

		fieldError.value = null;

		const cleanFirstName = (billing.first_name || "").trim();
		const cleanLastName = (billing.last_name || "").trim();
		const cleanPhone = toEnglishDigits(billing.phone || "").replace(/\D/g, "");
		const cleanPostcode = toEnglishDigits(billing.postcode || "").replace(/\D/g, "");
		const cleanAddress = (billing.address_1 || "").trim();

		// Client-side quick checks
		if (!cleanFirstName || cleanFirstName.length < 2) {
			fieldError.value = {
				field: "first_name",
				message: t("checkout.form.first_name_error"),
			};
			return push.error(fieldError.value.message);
		}
		if (!cleanLastName || cleanLastName.length < 2) {
			fieldError.value = {
				field: "last_name",
				message: t("checkout.form.last_name_error"),
			};
			return push.error(fieldError.value.message);
		}
		if (!/^09\d{9}$/.test(cleanPhone)) {
			fieldError.value = {
				field: "phone",
				message: t("checkout.form.phone_error"),
			};
			return push.error(fieldError.value.message);
		}
		if (!billing.state) {
			fieldError.value = {
				field: "state",
				message: t("checkout.form.state_error"),
			};
			return push.error(fieldError.value.message);
		}
		if (!billing.city) {
			fieldError.value = {
				field: "city",
				message: t("checkout.form.city_error"),
			};
			return push.error(fieldError.value.message);
		}
		if (!cleanAddress || cleanAddress.length < 5) {
			fieldError.value = {
				field: "address_1",
				message: t("checkout.form.address_error"),
			};
			return push.error(fieldError.value.message);
		}
		if (!cleanPostcode || !/^\d{10}$/.test(cleanPostcode)) {
			fieldError.value = {
				field: "postcode",
				message: t("checkout.form.postcode_error"),
			};
			return push.error(fieldError.value.message);
		}

		try {
			checkoutStatus.value = "submitting";

			const { paymentUrl } = await $fetch("/api/checkout/place-order", {
				method: "POST",
				body: {
					billing: {
						first_name: cleanFirstName,
						last_name: cleanLastName,
						phone: cleanPhone,
						state: billing.state,
						city: billing.city,
						address_1: cleanAddress,
						postcode: cleanPostcode,
					},
				},
			});

			if (!paymentUrl) throw new Error("Missing payment URL");

			checkoutStatus.value = "redirecting";
			window.location.href = paymentUrl;
		} catch (err) {
			console.error("Checkout failed", err);
			checkoutStatus.value = "idle";

			const errCode = err?.data?.data?.code;
			if (errCode === "out_of_stock" || errCode === "insufficient_stock") {
				await syncCart({ force: true });
			}

			if (err?.data?.data?.field) {
				fieldError.value = {
					field: err.data.data.field,
					message: err.data?.message || t("checkout.pay.error"),
				};
			}

			push.error(err?.data?.message || t("checkout.pay.error"));
		}
	};

	return {
		order,
		checkoutStatus,
		billing,
		fieldError,
		handleCheckout,
	};
};
