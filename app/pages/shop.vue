<script setup>
    const route = useRoute();
    const url = useRequestURL();
    const name = "شهر لوازم سیسمونی";
    const canonical = computed(() => {
        const base = `${url.origin}${url.pathname}`;
        const params = new URLSearchParams();
        if (route.query.q) params.set("q", route.query.q.toString());
        if (route.query.category)
            params.set("category", route.query.category.toString());
        if (route.query.onSale === "true" || route.query.onSale === "1")
            params.set("onSale", "true");
        const query = params.toString();
        return query ? `${base}?${query}` : base;
    });

    const pageTitle = computed(() => {
        if (route.query.q) return `نتایج جستجو برای "${route.query.q}"`;
        if (route.query.category)
            return `خرید محصولات دسته‌بندی ${route.query.category}`;
        if (route.query.onSale === "true" || route.query.onSale === "1")
            return `محصولات تخفیف‌دار سیسمونی`;
        return `فروشگاه و لیست محصولات سیسمونی`;
    });

    const pageDescription = computed(() => {
        if (route.query.q)
            return `مشاهده و خرید آنلاین نتایج جستجوی مربوط به ${route.query.q} در ${name}.`;
        return `لیست جدیدترین محصولات و لوازم سیسمونی نوزاد، کالسکه، پوشاک و اسباب‌بازی با بهترین قیمت در ${name}.`;
    });

    useHead({
        title: () => pageTitle.value,
        link: [{ rel: "canonical", href: () => canonical.value }],
    });

    useSeoMeta({
        title: () => pageTitle.value,
        ogTitle: () => pageTitle.value,
        description: () => pageDescription.value,
        ogDescription: () => pageDescription.value,
        ogUrl: () => canonical.value,
        ogImage: "/logo.png",
        twitterCard: "summary_large_image",
        twitterTitle: () => pageTitle.value,
        twitterDescription: () => pageDescription.value,
        twitterImage: "/logo.png",

        robots: () => (route.query.q ? "noindex, follow" : "index, follow"),
    });

    const extraProducts = ref([]);
    const isLoadingMore = ref(false);
    const tailEl = ref(null);
    const pageInfo = ref({ hasNextPage: false, endCursor: null });
    let paginationToken = 0;
    let paginationController = null;

    const initialQuery = computed(() => ({
        search: route.query.q || undefined,
        orderby: route.query.orderby || "DESC",
        fieldby: route.query.fieldby || "DATE",
        category: route.query.category || undefined,
        onSale:
            route.query.onSale === "true" || route.query.onSale === "1"
                ? "true"
                : undefined,
    }));

    const asyncKey = computed(
        () =>
            `shop-products:${initialQuery.value.category || ""}:${initialQuery.value.search || ""}:${initialQuery.value.onSale || ""}:${initialQuery.value.fieldby}:${initialQuery.value.orderby}`,
    );

    watch(asyncKey, () => {
        paginationToken++;
        paginationController?.abort();
        paginationController = null;
        extraProducts.value = [];
        pageInfo.value = { hasNextPage: false, endCursor: null };
        isLoadingMore.value = false;
    });

    const { data: initialData, pending: initialPending } = await useAsyncData(
        asyncKey,
        () =>
            $fetch("/api/products", {
                query: initialQuery.value,
            }),
        { watch: [initialQuery] },
    );

    watch(
        initialData,
        (val) => {
            extraProducts.value = [];
            pageInfo.value = val?.products?.pageInfo || {
                hasNextPage: false,
                endCursor: null,
            };
        },
        { immediate: true },
    );

    const isLoading = computed(
        () => initialPending.value || isLoadingMore.value,
    );

    const hasFetched = computed(() => !initialPending.value);

    async function fetchProducts() {
        if (
            isLoading.value ||
            !pageInfo.value?.hasNextPage ||
            !pageInfo.value?.endCursor
        )
            return;

        const token = paginationToken;
        const keyAtStart = asyncKey.value;
        paginationController?.abort();
        const controller = new AbortController();
        paginationController = controller;
        isLoadingMore.value = true;

        try {
            const response = await $fetch("/api/products", {
                query: {
                    ...initialQuery.value,
                    after: pageInfo.value.endCursor,
                },
                signal: controller.signal,
            });

            if (token !== paginationToken || keyAtStart !== asyncKey.value) {
                return;
            }

            if (response?.products) {
                extraProducts.value.push(...(response.products.nodes || []));
                pageInfo.value = response.products.pageInfo;
            }
        } catch (err) {
            if (
                err?.name === "AbortError" ||
                err?.cause?.name === "AbortError" ||
                controller.signal.aborted
            ) {
                return;
            }
            throw err;
        } finally {
            if (token === paginationToken) {
                isLoadingMore.value = false;
            }
            if (paginationController === controller) {
                paginationController = null;
            }
        }
    }

    onBeforeUnmount(() => {
        paginationController?.abort();
        paginationController = null;
    });

    useIntersectionObserver(
        tailEl,
        ([entry]) => {
            if (entry?.isIntersecting) fetchProducts();
        },
        { rootMargin: "400px" },
    );

    const products = computed(() => [
        ...(initialData.value?.products?.nodes || []),
        ...extraProducts.value,
    ]);

    const productsEmpty = computed(
        () =>
            hasFetched.value && !isLoading.value && products.value.length === 0,
    );
</script>

<template>
    <div class="flex flex-row-reverse items-center pl-3 lg:pl-5 gap-2">
        <ButtonSortBy />
        <ButtonSelectCategory />
    </div>

    <div
        v-if="!productsEmpty"
        class="grid grid-cols-1 xs:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-3 lg:gap-5 p-3 lg:p-5"
        dir="ltr"
    >
        <ProductCard :products="products" />

        <ProductsSkeleton v-if="isLoading" />

        <br ref="tailEl" />
    </div>

    <ProductsEmpty v-else-if="hasFetched" />
</template>
