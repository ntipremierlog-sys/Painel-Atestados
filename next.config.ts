import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // NUNCA adicione DATABASE_URL ou NEXTAUTH_SECRET em `env` aqui,
  // pois `nextConfig.env` injeta os valores no bundle público do cliente.
};

export default nextConfig;
