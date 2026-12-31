<script setup lang="ts">
import { onClickOutside, useEventListener } from "@vueuse/core";

const { user, logout } = useAdminAuth();
const { t } = useI18n();
const localePath = useLocalePath();
const route = useRoute();
const colorMode = useColorMode();
const { site } = useAppConfig();

const isLoggingOut = ref(false);
const isAccountMenuOpen = ref(false);
const accountMenuRef = ref<HTMLElement | null>(null);

onClickOutside(accountMenuRef, () => {
	if (isAccountMenuOpen.value) {
		isAccountMenuOpen.value = false;
	}
});

watch(
	() => route.fullPath,
	() => {
		isAccountMenuOpen.value = false;
	},
);

useEventListener("keydown", (event: KeyboardEvent) => {
	if (event.key === "Escape" && isAccountMenuOpen.value) {
		isAccountMenuOpen.value = false;
	}
});

const toggleDark = () => {
	colorMode.preference = colorMode.value === "dark" ? "light" : "dark";
};

const navItems = computed(() => [
	{
		label: t("admin.nav.dashboard"),
		to: localePath("/admin"),
		icon: "i-iconamoon-home-duotone",
		exact: true,
	},
	{
		label: t("admin.nav.orders"),
		to: localePath("/admin/orders"),
		icon: "i-iconamoon-invoice-duotone",
		exact: false,
	},
	{
		label: t("admin.nav.products"),
		to: localePath("/admin/products"),
		icon: "i-iconamoon-box-duotone",
		exact: false,
	},
]);

const isNavActive = (item: { to: string; exact: boolean }) => {
	if (item.exact) {
		return route.path === item.to;
	}
	return route.path === item.to || route.path.startsWith(`${item.to}/`);
};

const currentSectionLabel = computed(() => {
	const active = navItems.value.find((item) => isNavActive(item));
	return active ? active.label : t("admin.title");
});

const handleLogout = async () => {
	if (isLoggingOut.value) return;
	isLoggingOut.value = true;
	isAccountMenuOpen.value = false;
	try {
		await logout();
	} finally {
		isLoggingOut.value = false;
	}
};
</script>

<template>
	<div
		class="min-h-[100dvh] bg-neutral-50 dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100 md:flex scroll-pb-24 scroll-pt-16 md:scroll-pb-8 md:scroll-pt-0"
		dir="rtl">
		<!-- Sticky Mobile Top Bar (< md, z-30) -->
		<header
			class="print:hidden md:hidden sticky top-0 z-30 h-14 bg-white/95 dark:bg-neutral-900/95 backdrop-blur-md border-b border-neutral-200/80 dark:border-neutral-800 px-4 flex items-center justify-between gap-2">
			<NuxtLink
				:to="localePath('/admin')"
				class="flex items-center gap-2.5 min-w-0">
				<img
					:src="site.logo"
					:alt="site.name"
					class="w-8 h-8 rounded-full border border-neutral-200 dark:border-neutral-700 shrink-0 object-cover" />
				<div class="min-w-0">
					<div class="text-sm font-bold text-neutral-900 dark:text-neutral-100 truncate leading-tight">
						{{ currentSectionLabel }}
					</div>
					<div class="text-[11px] text-neutral-500 dark:text-neutral-400 truncate leading-tight mt-0.5">
						{{ site.name }}
					</div>
				</div>
			</NuxtLink>

			<div class="flex items-center gap-1 shrink-0">
				<button
					type="button"
					@click="toggleDark"
					class="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 active:scale-[0.97] transition"
					:aria-label="$t('theme.toggle')">
					<ClientOnly>
						<UIcon
							:name="
								colorMode.value === 'dark'
									? 'i-iconamoon-mode-light-fill'
									: 'i-iconamoon-mode-dark-fill'
							"
							size="19"
							aria-hidden="true" />
						<template #fallback>
							<span class="w-[19px] h-[19px]" aria-hidden="true" />
						</template>
					</ClientOnly>
				</button>

				<!-- Safe Account & Logout Menu (prevents accidental single-tap logout) -->
				<div ref="accountMenuRef" class="relative">
					<button
						type="button"
						:aria-expanded="isAccountMenuOpen"
						aria-controls="admin-mobile-account-menu"
						aria-haspopup="true"
						aria-label="حساب کاربری و خروج"
						@click="isAccountMenuOpen = !isAccountMenuOpen"
						:class="[
							'min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center transition active:scale-[0.97]',
							isAccountMenuOpen
								? 'bg-neutral-200/80 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100'
								: 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800',
						]">
						<UIcon name="i-iconamoon-profile-circle-duotone" size="21" aria-hidden="true" />
					</button>

					<Transition
						enter-active-class="transition duration-150 ease-out"
						enter-from-class="opacity-0 -translate-y-1 scale-95"
						enter-to-class="opacity-100 translate-y-0 scale-100"
						leave-active-class="transition duration-100 ease-in"
						leave-from-class="opacity-100 translate-y-0 scale-100"
						leave-to-class="opacity-0 -translate-y-1 scale-95">
						<div
							v-if="isAccountMenuOpen"
							id="admin-mobile-account-menu"
							class="absolute left-0 top-[calc(100%+0.5rem)] w-60 max-w-[calc(100vw-2rem)] bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl shadow-lg p-2 space-y-1 z-40">
							<div
								v-if="user"
								class="px-3 py-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-800/70">
								<div class="text-[11px] text-neutral-500 dark:text-neutral-400">
									مدیر فروشگاه
								</div>
								<div class="text-xs font-bold text-neutral-900 dark:text-neutral-100 truncate mt-0.5">
									{{ user.displayName || user.username }}
								</div>
							</div>

							<NuxtLink
								:to="localePath('/')"
								target="_blank"
								@click="isAccountMenuOpen = false"
								class="flex items-center gap-2.5 min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition">
								<UIcon name="i-iconamoon-link-external" size="16" aria-hidden="true" />
								<span>{{ $t("admin.nav.view_store") }}</span>
							</NuxtLink>

							<div class="border-t border-neutral-100 dark:border-neutral-800 my-1" />

							<button
								type="button"
								:disabled="isLoggingOut"
								@click="handleLogout"
								class="flex items-center gap-2.5 w-full min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-500/10 transition disabled:opacity-50">
								<UIcon
									:name="isLoggingOut ? 'i-svg-spinners-90-ring-with-bg' : 'i-iconamoon-exit'"
									size="16"
									aria-hidden="true" />
								<span>{{ $t("admin.auth.logout") }}</span>
							</button>
						</div>
					</Transition>
				</div>
			</div>
		</header>

		<!-- Desktop RTL Sidebar (>= md) -->
		<aside
			class="print:hidden hidden md:flex flex-col w-60 lg:w-64 shrink-0 h-[100dvh] sticky top-0 bg-white dark:bg-neutral-900 border-l border-neutral-200/80 dark:border-neutral-800">
			<!-- Sidebar Brand -->
			<div class="px-4 h-16 flex items-center gap-3 border-b border-neutral-100 dark:border-neutral-800 shrink-0">
				<NuxtLink
					:to="localePath('/admin')"
					class="flex items-center gap-2.5 min-w-0 flex-1">
					<img
						:src="site.logo"
						:alt="site.name"
						class="w-9 h-9 rounded-full border border-neutral-200 dark:border-neutral-700 shrink-0 object-cover" />
					<div class="min-w-0">
						<div class="text-sm font-bold text-neutral-900 dark:text-neutral-100 truncate leading-tight">
							{{ $t("admin.title") }}
						</div>
						<div class="text-[11px] text-neutral-500 dark:text-neutral-400 truncate leading-tight mt-0.5">
							{{ site.name }}
						</div>
					</div>
				</NuxtLink>
			</div>

			<!-- Sidebar Navigation -->
			<div class="flex-1 overflow-y-auto p-3 space-y-5">
				<nav class="space-y-1" aria-label="منوی اصلی مدیریت">
					<NuxtLink
						v-for="item in navItems"
						:key="item.to"
						:to="item.to"
						:aria-current="isNavActive(item) ? 'page' : undefined"
						:class="[
							'relative flex items-center gap-3 min-h-[42px] px-3 py-2 rounded-xl text-sm transition',
							isNavActive(item)
								? 'bg-[#23a26d]/10 dark:bg-[#40d195]/15 text-[#1b8356] dark:text-[#40d195] font-semibold'
								: 'text-neutral-600 dark:text-neutral-300 font-medium hover:bg-neutral-100/80 dark:hover:bg-neutral-800/70 hover:text-neutral-900 dark:hover:text-neutral-100',
						]">
						<span
							v-if="isNavActive(item)"
							class="w-1 h-5 rounded-full bg-[#23a26d] dark:bg-[#40d195] shrink-0 -mr-1"
							aria-hidden="true" />
						<UIcon :name="item.icon" size="20" class="shrink-0" aria-hidden="true" />
						<span class="truncate">{{ item.label }}</span>
					</NuxtLink>
				</nav>

				<div class="pt-3 border-t border-neutral-100 dark:border-neutral-800">
					<NuxtLink
						:to="localePath('/admin/products/new')"
						class="flex items-center justify-center gap-2 w-full min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#23a26d] dark:bg-[#40d195] text-white dark:text-neutral-950 hover:brightness-105 transition">
						<UIcon name="i-iconamoon-sign-plus-bold" size="16" aria-hidden="true" />
						<span>{{ $t("admin.products.new_product") }}</span>
					</NuxtLink>
				</div>
			</div>

			<!-- Sidebar Footer Utilities -->
			<div class="p-3 border-t border-neutral-100 dark:border-neutral-800 space-y-2 shrink-0">
				<div class="flex items-center gap-1.5">
					<NuxtLink
						:to="localePath('/')"
						target="_blank"
						class="flex-1 min-w-0 inline-flex items-center justify-center gap-1.5 min-h-[38px] px-2.5 py-1.5 rounded-xl text-xs font-medium text-neutral-700 dark:text-neutral-200 bg-neutral-100/80 hover:bg-neutral-200/80 dark:bg-neutral-800 dark:hover:bg-neutral-700 transition">
						<UIcon name="i-iconamoon-link-external" size="15" class="shrink-0" aria-hidden="true" />
						<span class="truncate">{{ $t("admin.nav.view_store") }}</span>
					</NuxtLink>

					<button
						type="button"
						@click="toggleDark"
						class="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center text-neutral-600 dark:text-neutral-300 bg-neutral-100/80 hover:bg-neutral-200/80 dark:bg-neutral-800 dark:hover:bg-neutral-700 transition shrink-0"
						:aria-label="$t('theme.toggle')">
						<ClientOnly>
							<UIcon
								:name="
									colorMode.value === 'dark'
										? 'i-iconamoon-mode-light-fill'
										: 'i-iconamoon-mode-dark-fill'
								"
								size="17"
								aria-hidden="true" />
							<template #fallback>
								<span class="w-[17px] h-[17px]" aria-hidden="true" />
							</template>
						</ClientOnly>
					</button>
				</div>

				<div
					v-if="user"
					class="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-neutral-50 dark:bg-neutral-800/60 border border-neutral-200/60 dark:border-neutral-800">
					<UIcon
						name="i-iconamoon-profile-circle-duotone"
						size="20"
						class="text-[#23a26d] dark:text-[#40d195] shrink-0"
						aria-hidden="true" />
					<span class="text-xs font-semibold text-neutral-800 dark:text-neutral-200 truncate">
						{{ user.displayName || user.username }}
					</span>
				</div>

				<button
					type="button"
					:disabled="isLoggingOut"
					@click="handleLogout"
					class="flex items-center justify-center gap-2 w-full min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold text-red-600 dark:text-red-400 bg-red-500/10 hover:bg-red-500/15 transition disabled:opacity-50">
					<UIcon
						:name="isLoggingOut ? 'i-svg-spinners-90-ring-with-bg' : 'i-iconamoon-exit'"
						size="16"
						aria-hidden="true" />
					<span>{{ $t("admin.auth.logout") }}</span>
				</button>
			</div>
		</aside>

		<!-- Main Content Area (bottom clearance for Mobile Bottom Tab Bar) -->
		<main class="flex-1 min-w-0 px-4 pt-4 pb-24 sm:px-6 sm:pt-6 md:pb-8">
			<div class="w-full max-w-7xl mx-auto min-w-0">
				<slot />
			</div>
		</main>

		<!-- Mobile Bottom Tab Bar (< md, fixed h-16 + safe-area, z-30) -->
		<nav
			aria-label="ناوبری سریع موبایل"
			class="print:hidden md:hidden fixed inset-x-0 bottom-0 z-30 bg-white/95 dark:bg-neutral-900/95 backdrop-blur-md border-t border-neutral-200/80 dark:border-neutral-800 pb-[env(safe-area-inset-bottom)]">
			<div class="h-16 grid grid-cols-3 items-center px-2 gap-1">
				<NuxtLink
					v-for="item in navItems"
					:key="item.to"
					:to="item.to"
					:aria-current="isNavActive(item) ? 'page' : undefined"
					:class="[
						'relative flex flex-col items-center justify-center gap-1 min-h-[48px] px-2 py-1.5 rounded-xl text-[11px] transition',
						isNavActive(item)
							? 'text-[#1b8356] dark:text-[#40d195] font-bold bg-[#23a26d]/10 dark:bg-[#40d195]/10'
							: 'text-neutral-500 dark:text-neutral-400 font-medium active:bg-neutral-100 dark:active:bg-neutral-800',
					]">
					<span
						v-if="isNavActive(item)"
						class="absolute top-0.5 inset-x-1/3 h-0.5 rounded-full bg-[#23a26d] dark:bg-[#40d195]"
						aria-hidden="true" />
					<UIcon :name="item.icon" size="21" aria-hidden="true" />
					<span class="truncate max-w-full leading-none">{{ item.label }}</span>
				</NuxtLink>
			</div>
		</nav>
	</div>
</template>
