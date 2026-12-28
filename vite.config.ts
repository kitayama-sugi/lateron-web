import { paraglideVitePlugin } from "@inlang/paraglide-js";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import tailwindcss from "@tailwindcss/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type ProxyOptions } from "vite";
import { apiProxyOrigin, apiProxyTarget } from "./scripts/dev-proxy.ts";
import { PRERENDER_PAGES } from "./scripts/static-routes.ts";

export default defineConfig(({ mode }) => {
  const apiTarget = apiProxyTarget(loadEnv(mode, process.cwd(), ""));
  const proxy: Record<string, ProxyOptions> = {
    "/api": {
      target: apiTarget,
      changeOrigin: true,
      configure(proxy) {
        proxy.on("proxyReq", (proxyRequest, request) => {
          const origin = apiProxyOrigin(
            request.headers.origin,
            request.headers.host,
            apiTarget,
          );
          if (origin) proxyRequest.setHeader("Origin", origin);
        });
      },
    },
  };
  return {
    plugins: [
      paraglideVitePlugin({
        project: "./project.inlang",
        outdir: "./src/paraglide",
        outputStructure: "locale-modules",
        emitTsDeclarations: true,
      }),
      tanstackStart({
        pages: PRERENDER_PAGES,
        prerender: {
          enabled: true,
          autoStaticPathsDiscovery: false,
          crawlLinks: false,
          concurrency: 4,
          failOnError: true,
        },
      }),
      tailwindcss(),
      viteReact(),
    ],
    server: { port: 3001, strictPort: true, proxy },
    // Exercise the same-origin API contract when testing the production build.
    preview: { port: 3001, strictPort: true, proxy },
  };
});
