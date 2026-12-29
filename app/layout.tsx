import "./global.css";
import type { Metadata } from "next";
import { GoogleTagManager } from "@/components/google-tag-manager/google-tag-manager";
import { MetaPixel } from "@/components/meta-pixel/meta-pixel";

import NavBar from "@/components/nav-bar/nav-bar";

import Footer from "@/components/footer/footer";
import { Toaster } from "@/components/ui/toaster";

import { SITE_DESCRIPTION, SITE_NAME } from "@/lib/constants";
import PreFooter from "@/components/pre-footer/pre-footer";

import { Montserrat } from "next/font/google";
import localFont from "next/font/local";

const montserrat = Montserrat({
  subsets: ["latin"],
  weight: ["900", "700", "500", "400"],
});

const baseNeue = localFont({
  src: [
    {
      path: "../public/fonts/BaseNeueTrial-Light.woff2",
      weight: "300",
      style: "normal",
    },
    {
      path: "../public/fonts/BaseNeueTrial-Regular.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../public/fonts/BaseNeueTrial-SemiBold.woff2",
      weight: "600",
      style: "normal",
    },
    {
      path: "../public/fonts/BaseNeueTrial-Bold.woff2",
      weight: "700",
      style: "normal",
    },
    {
      path: "../public/fonts/BaseNeueTrial-ExtraBold.woff2",
      weight: "900",
      style: "normal",
    },
  ],
  variable: "--font-baseneue",
});

const nebulica = localFont({
  src: [
    {
      path: "../public/fonts/Nebulica-Thin.woff2",
      weight: "100",
      style: "normal",
    },
    {
      path: "../public/fonts/Nebulica-ExtraLight.woff2",
      weight: "200",
      style: "normal",
    },
    {
      path: "../public/fonts/Nebulica-Light.woff2",
      weight: "300",
      style: "normal",
    },
    {
      path: "../public/fonts/Nebulica-Regular.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../public/fonts/Nebulica-Medium.woff2",
      weight: "500",
      style: "normal",
    },
    {
      path: "../public/fonts/Nebulica-SemiBold.woff2",
      weight: "600",
      style: "normal",
    },
    {
      path: "../public/fonts/Nebulica-Bold.woff2",
      weight: "700",
      style: "normal",
    },
    {
      path: "../public/fonts/Nebulica-ExtraBold.woff2",
      weight: "800",
      style: "normal",
    },
    {
      path: "../public/fonts/Nebulica-Black.woff2",
      weight: "900",
      style: "normal",
    },
  ],
  variable: "--font-nebulica",
});

export const metadata: Metadata = {
  title: `${SITE_NAME} | Gestión de eventos online`,
  description: `${SITE_DESCRIPTION}`,
  // openGraph: { images: { url: "/og.jpg" } },
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es">
      <body
        className={`${nebulica.variable} ${baseNeue.variable} ${montserrat.className} bg-background text-foreground font-nebulica`}
      >
        {process.env.NEXT_PUBLIC_GTM_ID && (
          <GoogleTagManager gtmId={process.env.NEXT_PUBLIC_GTM_ID} />
        )}
        {process.env.NEXT_PUBLIC_META_PIXEL_ID && (
          <MetaPixel pixelId={process.env.NEXT_PUBLIC_META_PIXEL_ID} />
        )}
        {children}
      </body>
    </html>
  );
}
