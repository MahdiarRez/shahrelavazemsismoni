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
		class="min-h-screen flex items-center justify-center p-4 bg-neutral-50 dark:bg-neutral-950"
		dir="rtl">
		<div
			class="w-full max-w-md bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
			<div class="text-center space-y-2">
				<img
					src="/logo.jpeg"
					alt="Logo"
					class="w-14 h-14 rounded-full mx-auto border border-neutral-200 dark:border-neutral-700" />
				<h1 class="text-xl font-bold">{{ $t("admin.auth.login_title") }}</h1>
				<p class="text-xs text-neutral-500 dark:text-neutral-400">
					{{ site.name }} — {{ $t("admin.auth.login_subtitle") }}
				</p>
			</div>

			<form class="space-y-4" @submit.prevent="handleSubmit">
				<div>
					<label class="block text-xs font-semibold mb-1.5">
						{{ $t("admin.auth.username") }}
					</label>
					<input
						v-model="username"
						type="text"
						autocomplete="username"
						dir="ltr"
						:disabled="isSubmitting"
						class="w-full h-11 px-3.5 rounded-2xl text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 outline-none focus:border-[#23a26d]" />
				</div>

				<div>
					<label class="block text-xs font-semibold mb-1.5">
						{{ $t("admin.auth.password") }}
					</label>
					<div class="relative">
						<input
							v-model="password"
							:type="showPassword ? 'text' : 'password'"
							autocomplete="current-password"
							dir="ltr"
							:disabled="isSubmitting"
							class="w-full h-11 px-3.5 pl-10 rounded-2xl text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 outline-none focus:border-[#23a26d]" />
						<button
							type="button"
							@click="showPassword = !showPassword"
							class="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600">
							<UIcon
								:name="showPassword ? 'i-iconamoon-eye-off' : 'i-iconamoon-eye'"
								size="18" />
						</button>
					</div>
				</div>

				<div
					v-if="errorMessage"
					class="p-3 rounded-2xl bg-red-500/10 border border-red-500/20 text-xs text-red-600 dark:text-red-400 font-medium">
					{{ errorMessage }}
				</div>

				<button
					type="submit"
					:disabled="isSubmitting"
					class="w-full h-11 rounded-2xl bg-[#23a26d] dark:bg-[#40d195] text-white dark:text-black font-semibold text-sm flex items-center justify-center gap-2 hover:brightness-110 transition disabled:opacity-50">
					<UIcon v-if="isSubmitting" name="i-svg-spinners-90-ring-with-bg" size="18" />
					<span>{{ $t("admin.auth.submit") }}</span>
				</button>
			</form>

			<div class="text-center pt-2 border-t border-neutral-100 dark:border-neutral-800">
				<NuxtLink
					:to="localePath('/')"
					class="text-xs text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200 transition">
					← {{ $t("admin.nav.back_to_store") }}
				</NuxtLink>
			</div>
		</div>
	</div>
</template>
