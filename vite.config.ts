import { defineConfig } from "vite"
import vue from "@vitejs/plugin-vue2"
import { resolve } from "path"
import progress from "vite-plugin-progress"

export default defineConfig({
    root: "./web",
    envDir: resolve(__dirname),
    base: "/",
    server: {
        port: 12833,
        host: "0.0.0.0",
    },
    plugins: [vue(), progress()],
    css: {
        preprocessorOptions: {
            scss: {
                api: "modern-compiler",
                silenceDeprecations: ["import"],
            },
        },
    },
    build: {
        assetsInlineLimit: 1024 * 10,
        emptyOutDir: true,
        outDir: resolve(__dirname, "dist"),
        publicDir: resolve(__dirname, "web/public"),
        rollupOptions: {
            input: {
                main: resolve(__dirname, "web/index.html"),
            },
        },
        reportCompressedSize: false,
    },
})
