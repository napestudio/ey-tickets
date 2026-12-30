/** @type {import('next').NextConfig} */

const nextConfig = {
  // No usar `env` acá: inlinea los valores en cualquier bundle que los
  // referencie, incluido el del navegador. El servidor lee process.env directo;
  // lo público va con el prefijo NEXT_PUBLIC_. (Se sacaron API_KEY, GOOGLE_ID,
  // GOOGLE_SECRET y GOOGLE_MAPS_API_KEY: nadie los leía.)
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