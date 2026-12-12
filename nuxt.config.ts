import pkg from "./package.json";

const wpHost = (process.env.NUXT_PUBLIC_WP_BASE_URL || "")
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "");

export default defineNuxtConfig({
    devtools: {
        enabled: false,
    },

    app: {
        head: {
            link: [
                {
                    rel: "preload",
                    as: "font",
                    type: "font/woff2",
                    href: "/fonts/fanum/woff2/IRANSansWeb(FaNum).woff2",
                    crossorigin: "anonymous",
                },
                {
                    rel: "preload",
                    as: "font",
                    type: "font/woff2",
                    href: "/fonts/fanum/woff2/IRANSansWeb(FaNum)_Bold.woff2",
                    crossorigin: "anonymous",
                },
                ...(wpHost
                    ? [
                          {
                              rel: "preconnect",
                              href: `https://${wpHost}`,
                              crossorigin: "",
                          },
                          {
                              rel: "dns-prefetch",
                              href: `https://${wpHost}`,
                          },
                      ]
                    : []),
            ],
        },
    },

    modules: [
        "@vueuse/nuxt",
        "@nuxt/ui",
        "@nuxt/image",
        "notivue/nuxt",
        "@nuxtjs/i18n",
    ],

    icon: {
        serverBundle: false,
        fallbackToApi: false,
        collections: ["iconamoon", "svg-spinners"],
        clientBundle: {
            scan: true,
            icons: [
                "iconamoon:comment-dots",
                "iconamoon:send-fill",
                "iconamoon:camera-image",
                "iconamoon:mode-dark-fill",
                "iconamoon:mode-light-fill",
                "iconamoon:camera-image-duotone",
                "iconamoon:delivery-fast",
                "iconamoon:shield-yes",
                "iconamoon:restart",
                "iconamoon:shopping-bag-fill",
                "iconamoon:number-1-circle",
                "iconamoon:number-2-circle",
                "iconamoon:number-3-circle",
                "iconamoon:number-4-circle",
                "iconamoon:location-pin",
                "iconamoon:eye",
                "iconamoon:check",
                "iconamoon:copy",
                "iconamoon:arrow-right-2-duotone",
                "iconamoon:arrow-left-2-duotone",
                "iconamoon:heart",
                "iconamoon:heart-fill",
                "iconamoon:sign-minus",
                "iconamoon:trash-light",
                "iconamoon:check-circle-1-fill",
                "iconamoon:box-fill",
                "iconamoon:delivery-fast-fill",
                "iconamoon:check-bold",
                "iconamoon:copy-duotone",
                "svg-spinners:8-dots-rotate",
                "svg-spinners:90-ring-with-bg",
                "svg-spinners:bars-rotate-fade",
            ],
        },
    },

    i18n: {
        defaultLocale: "fa",
        strategy: "prefix_except_default",
        langDir: "locales",
        detectBrowserLanguage: false,

        locales: [
            {
                code: "fa",
                iso: "fa-IR",
                file: "fa-IR.json",
                name: "🇮🇷 فارسی",
                dir: "rtl",
            },
            {
                code: "en",
                iso: "en-GB",
                file: "en-GB.json",
                name: "🇬🇧 English",
                dir: "ltr",
            },
        ],
    },

    notivue: {
        position: "top-center",
        limit: 3,
        notifications: {
            global: {
                duration: 3000,
            },
        },
    },

    css: [
        "notivue/notification.css",
        "notivue/animations.css",
        "~/iran-sans.css",
    ],

    runtimeConfig: {
        gqlHost: "",
        wcConsumerKey: "",
        wcConsumerSecret: "",
        headlessCheckoutSecret: "",

        public: {
            wpBaseUrl: "",
            siteUrl: "",
            version: pkg.version,
        },
    },

    routeRules: {
        "/": {
            prerender: false,
        },
        "/shop": {
            cache: false,
        },
        "/categories": {
            cache: false,
        },
        "/favorites": {
            cache: false,
        },
        "/payment/**": {
            cache: false,
        },
        "/fonts/**": {
            headers: {
                "cache-control": "public, max-age=31536000, immutable",
            },
        },
        "/people.webp": {
            headers: {
                "cache-control":
                    "public, max-age=604800, stale-while-revalidate=86400",
            },
        },
        "/people-og.jpg": {
            headers: {
                "cache-control":
                    "public, max-age=604800, stale-while-revalidate=86400",
            },
        },
        "/logo.webp": {
            headers: {
                "cache-control":
                    "public, max-age=604800, stale-while-revalidate=86400",
            },
        },
        "/favicon.ico": {
            headers: {
                "cache-control":
                    "public, max-age=604800, stale-while-revalidate=86400",
            },
        },
    },

    nitro: {
        compressPublicAssets: {
            gzip: true,
            brotli: true,
        },
    },

    compatibilityDate: "2024-08-03",
});
