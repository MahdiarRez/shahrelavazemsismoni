<script setup lang="ts">
const { user, logout } = useAdminAuth();
const { t } = useI18n();
const localePath = useLocalePath();
const route = useRoute();
const colorMode = useColorMode();
const { site } = useAppConfig();

const isLoggingOut = ref(false);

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

const handleLogout = async () => {
	if (isLoggingOut.value) return;
	isLoggingOut.value = true;
	try {
		await logout();
	} finally {
		isLoggingOut.value = false;
	}
};
</script>

<template>
	<div
		class="min-h-screen bg-neutral-50 dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100 pb-20 lg:pb-0"
		dir="rtl">
		<!-- Top Bar -->
		<header
			class="print:hidden sticky top-0 z-40 h-16 bg-white/85 dark:bg-neutral-900/85 backdrop-blur-md border-b border-neutral-200/80 dark:border-neutral-800/80 px-4 lg:px-6 flex items-center justify-between gap-3">
			<div class="flex items-center gap-3 min-w-0">
				<NuxtLink
					:to="localePath('/admin')"
					class="flex items-center gap-2.5 min-w-0">
					<img
						:src="site.logo"
						alt="Logo"
						class="w-9 h-9 rounded-full border border-neutral-200 dark:border-neutral-700 flex-shrink-0" />
					<div class="truncate">
						<div class="text-sm font-bold truncate">
							{{ $t("admin.title") }}
						</div>
						<div class="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
							{{ site.name }}
						</div>
					</div>
				</NuxtLink>
			</div>

			<div class="flex items-center gap-2">
				<NuxtLink
					:to="localePath('/')"
					target="_blank"
					class="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 transition">
					<UIcon name="i-iconamoon-link-external" size="15" />
					<span>{{ $t("admin.nav.view_store") }}</span>
				</NuxtLink>

				<button
					type="button"
					@click="toggleDark"
					class="w-9 h-9 rounded-xl flex items-center justify-center bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 transition"
					:aria-label="$t('theme.toggle')">
					<ClientOnly>
						<UIcon
							:name="
								colorMode.value === 'dark'
									? 'i-iconamoon-mode-light-fill'
									: 'i-iconamoon-mode-dark-fill'
							"
							size="18" />
						<template #fallback>
							<span class="w-[18px] h-[18px]" aria-hidden="true" />
						</template>
					</ClientOnly>
				</button>

				<div
					v-if="user"
					class="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-medium">
					<UIcon name="i-iconamoon-profile-circle-duotone" size="16" />
					<span>{{ user.displayName || user.username }}</span>
				</div>

				<button
					type="button"
					:disabled="isLoggingOut"
					@click="handleLogout"
					class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-red-600 dark:text-red-400 bg-red-500/10 hover:bg-red-500/20 transition disabled:opacity-50">
					<UIcon name="i-iconamoon-exit" size="16" />
					<span class="hidden sm:inline">{{ $t("admin.auth.logout") }}</span>
				</button>
			</div>
		</header>

		<div class="max-w-screen-2xl mx-auto flex">
			<!-- Desktop Sidebar -->
			<aside
				class="print:hidden hidden lg:flex flex-col w-60 shrink-0 min-h-[calc(100vh-4rem)] border-l border-neutral-200/80 dark:border-neutral-800/80 bg-white/60 dark:bg-neutral-900/40 p-4 gap-1.5 sticky top-16 self-start">
				<NuxtLink
					v-for="item in navItems"
					:key="item.to"
					:to="item.to"
					:class="[
						'flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl text-sm font-medium transition',
						isNavActive(item)
							? 'bg-[#23a26d] dark:bg-[#40d195] text-white dark:text-black shadow-sm'
							: 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800',
					]">
					<UIcon :name="item.icon" size="20" />
					<span>{{ item.label }}</span>
				</NuxtLink>

				<div class="mt-auto pt-4 border-t border-neutral-200/70 dark:border-neutral-800/70">
					<NuxtLink
						:to="localePath('/admin/products/new')"
						class="flex items-center justify-center gap-2 w-full py-2.5 px-3 rounded-2xl text-xs font-semibold bg-neutral-900 dark:bg-white text-white dark:text-black hover:opacity-90 transition">
						<UIcon name="i-iconamoon-sign-plus-bold" size="16" />
						<span>{{ $t("admin.products.new_product") }}</span>
					</NuxtLink>
				</div>
			</aside>

			<!-- Main Content -->
			<main class="flex-1 min-w-0 p-4 sm:p-6 lg:p-8">
				<slot />
			</main>
		</div>

		<!-- Mobile Bottom Navigation -->
		<nav
			class="print:hidden lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-neutral-900/95 backdrop-blur-md border-t border-neutral-200/80 dark:border-neutral-800/80 px-2 py-1.5 flex items-center justify-around">
			<NuxtLink
				v-for="item in navItems"
				:key="item.to"
				:to="item.to"
				:class="[
					'flex flex-col items-center gap-0.5 px-4 py-1.5 rounded-2xl text-[11px] font-medium transition',
					isNavActive(item)
						? 'text-[#23a26d] dark:text-[#40d195] bg-emerald-500/10'
						: 'text-neutral-500 dark:text-neutral-400',
				]">
				<UIcon :name="item.icon" size="20" />
				<span>{{ item.label }}</span>
			</NuxtLink>
			<NuxtLink
				:to="localePath('/admin/products/new')"
				class="flex flex-col items-center gap-0.5 px-4 py-1.5 rounded-2xl text-[11px] font-medium text-neutral-600 dark:text-neutral-300">
				<UIcon name="i-iconamoon-sign-plus-circle-duotone" size="20" />
				<span>افزودن کالا</span>
			</NuxtLink>
		</nav>
	</div>
</template>
