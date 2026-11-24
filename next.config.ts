import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // App autenticada y 100 % dinámica (sesión y RLS en cada petición): sin caché de componentes.
  cacheComponents: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
