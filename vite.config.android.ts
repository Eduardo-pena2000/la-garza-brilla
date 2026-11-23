import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import tsconfigPaths from "vite-tsconfig-paths";
import { TanStackRouterVite } from "@tanstack/router-plugin/vite";
import path from "path";

const projectRoot = import.meta.dirname ?? path.resolve(".");

export default defineConfig({
  root: "android-entry",
  publicDir: path.resolve(projectRoot, "public"),
  plugins: [
    TanStackRouterVite({
      routesDirectory: path.resolve(projectRoot, "src/routes"),
      generatedRouteTree: path.resolve(projectRoot, "src/routeTree.gen.ts"),
    }),
    react(),
    tailwindcss(),
    tsconfigPaths({ root: projectRoot }),
  ],
  resolve: {
    alias: {
      "@": path.resolve(projectRoot, "src"),
      "~": projectRoot,
    },
  },
  build: {
    outDir: path.resolve(projectRoot, "dist"),
    emptyOutDir: true,
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules")) {
            if (id.includes("firebase")) {
              return "vendor-firebase";
            }
            if (id.includes("react-dom") || id.includes("react/") || id.includes("scheduler")) {
              return "vendor-react";
            }
            if (id.includes("@tanstack")) {
              return "vendor-tanstack";
            }
            if (id.includes("lucide-react")) {
              return "vendor-lucide";
            }
            if (id.includes("@radix-ui")) {
              return "vendor-radix";
            }
            return "vendor";
          }
        },
      },
    },
  },
});

