/** @type {import('next').NextConfig} */

const nextConfig = {
  env: {
    apiKey: process.env.API_KEY,
    // No agregar acá secretos de MercadoPago: `env` los inlinea en el bundle del cliente.
    GOOGLE_ID: process.env.GOOGLE_ID,
    GOOGLE_SECRET: process.env.GOOGLE_SECRET,
    GOOGLE_MAPS_API_KEY: process.env.GOOGLE_MAPS_API_KEY,
  },
  experimental: {
    serverActions: {
      // Las fotos de celular reales (2-8MB) superan el límite default de 1MB
      // antes de llegar a la compresión server-side (lib/cloudinary-upload.ts).
      bodySizeLimit: "10mb",
    },
  },
  images: {
    dangerouslyAllowSVG: true,
    remotePatterns: [{
        protocol: "https",
        hostname: "placehold.co",
        pathname: "**",
      },
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
        pathname: "**",
      },
    ],
  },
};

module.exports = nextConfig;