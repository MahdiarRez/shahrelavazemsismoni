<script setup lang="ts">
import { push } from "notivue";

definePageMeta({
	layout: false,
	middleware: ["admin-auth"],
});

useSeoMeta({
	title: "ورود به پنل مدیریت",
	robots: "noindex, nofollow",
});

const { login } = useAdminAuth();
const localePath = useLocalePath();
const { site } = useAppConfig();

const username = ref("");
const password = ref("");
const showPassword = ref(false);
const isSubmitting = ref(false);
const errorMessage = ref("");

async function handleSubmit() {
	if (isSubmitting.value) return;
	errorMessage.value = "";

	if (!username.value.trim() || !password.value) {
		errorMessage.value = "لطفاً نام کاربری و رمز عبور را وارد کنید";
		return;
	}

	isSubmitting.value = true;
	try {
		await login(username.value.trim(), password.value);
		push.success("خوش آمدید!");
		await navigateTo(localePath("/admin"));
	} catch (err: any) {
		errorMessage.value =
			err?.data?.message || err?.message || "نام کاربری یا رمز عبور نادرست است";
	} finally {
		isSubmitting.value = false;
	}
}
</script>

<template>
	<div
		class="min-h-[100dvh] flex items-center justify-center px-4 py-8 sm:p-6 bg-neutral-50 dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100"
		dir="rtl">
		<div
			class="w-full max-w-md bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl p-5 sm:p-7 shadow-sm space-y-6">
			<!-- Brand Header -->
			<div class="text-center space-y-2.5">
				<img
					:src="site.logo"
					:alt="site.name"
					class="w-14 h-14 rounded-2xl mx-auto border border-neutral-200/80 dark:border-neutral-700 object-cover shadow-sm" />
				<div class="space-y-1">
					<h1 class="text-lg sm:text-xl font-bold tracking-tight text-balance text-neutral-900 dark:text-neutral-100">
						{{ $t("admin.auth.login_title") }}
					</h1>
					<p class="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400 leading-relaxed">
						{{ site.name }} — {{ $t("admin.auth.login_subtitle") }}
					</p>
				</div>
			</div>

			<!-- Login Form -->
			<form class="space-y-4" @submit.prevent="handleSubmit">
				<div class="space-y-1.5">
					<label
						for="admin-login-username"
						class="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
						{{ $t("admin.auth.username") }}
					</label>
					<input
						id="admin-login-username"
						v-model="username"
						type="text"
						autocomplete="username"
						autocapitalize="none"
						spellcheck="false"
						dir="ltr"
						:disabled="isSubmitting"
						class="w-full min-h-[44px] h-11 sm:h-10 px-3.5 rounded-xl text-base sm:text-sm bg-neutral-50 dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none focus:bg-white dark:focus:bg-neutral-900 focus:border-[#23a26d] dark:focus:border-[#40d195] focus:ring-2 focus:ring-[#23a26d]/15 transition disabled:opacity-60" />
				</div>

				<div class="space-y-1.5">
					<label
						for="admin-login-password"
						class="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
						{{ $t("admin.auth.password") }}
					</label>
					<div class="relative">
						<input
							id="admin-login-password"
							v-model="password"
							:type="showPassword ? 'text' : 'password'"
							autocomplete="current-password"
							dir="ltr"
							:disabled="isSubmitting"
							class="w-full min-h-[44px] h-11 sm:h-10 pr-3.5 pl-12 rounded-xl text-base sm:text-sm bg-neutral-50 dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none focus:bg-white dark:focus:bg-neutral-900 focus:border-[#23a26d] dark:focus:border-[#40d195] focus:ring-2 focus:ring-[#23a26d]/15 transition disabled:opacity-60" />
						<button
							type="button"
							:aria-pressed="showPassword"
							:aria-label="showPassword ? 'مخفی کردن رمز عبور' : 'نمایش رمز عبور'"
							@click="showPassword = !showPassword"
							class="absolute left-0 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 transition">
							<UIcon
								:name="showPassword ? 'i-iconamoon-eye-off' : 'i-iconamoon-eye'"
								size="19"
								aria-hidden="true" />
						</button>
					</div>
				</div>

				<div
					v-if="errorMessage"
					role="alert"
					aria-live="assertive"
					class="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-500/10 border border-red-500/20 text-xs sm:text-sm text-red-600 dark:text-red-400 font-medium leading-relaxed">
					<UIcon
						name="i-iconamoon-attention-circle-duotone"
						size="18"
						class="shrink-0 mt-0.5"
						aria-hidden="true" />
					<span class="min-w-0">{{ errorMessage }}</span>
				</div>

				<button
					type="submit"
					:disabled="isSubmitting"
					class="w-full min-h-[48px] sm:min-h-[44px] px-4 py-2.5 rounded-xl bg-[#23a26d] dark:bg-[#40d195] text-white dark:text-neutral-950 font-semibold text-sm flex items-center justify-center gap-2 hover:brightness-105 active:scale-[0.99] transition disabled:opacity-50">
					<UIcon
						v-if="isSubmitting"
						name="i-svg-spinners-90-ring-with-bg"
						size="18"
						aria-hidden="true" />
					<span>{{ $t("admin.auth.submit") }}</span>
				</button>
			</form>

			<!-- Store Return Link -->
			<div class="text-center pt-3 border-t border-neutral-100 dark:border-neutral-800">
				<NuxtLink
					:to="localePath('/')"
					class="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-xl text-xs sm:text-sm font-medium text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 transition">
					<UIcon name="i-iconamoon-arrow-right-2" size="16" aria-hidden="true" />
					<span>{{ $t("admin.nav.back_to_store") }}</span>
				</NuxtLink>
			</div>
		</div>
	</div>
</template>
