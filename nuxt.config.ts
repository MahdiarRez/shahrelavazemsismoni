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
            link: wpHost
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
                : [],
        },
    },

    modules: [
        "@vueuse/nuxt",
        "@nuxt/ui",
        "@nuxt/image",
        "notivue/nuxt",
        "@nuxtjs/i18n",
    ],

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
        prerender: {
            routes: ["/sitemap.xml", "/robots.txt"],
        },
    },

    compatibilityDate: "2024-08-03",
});
