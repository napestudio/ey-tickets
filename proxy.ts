import { withAuth, NextRequestWithAuth } from "next-auth/middleware";
import { NextResponse } from "next/server";
import { canAccessRoute } from "@/lib/route-permissions";
import { isVersionPageEnabled } from "@/lib/app-version-flag";
import { AppRole } from "@/types/user";

export default withAuth(
  function middleware(req: NextRequestWithAuth) {
    const { pathname } = req.nextUrl;

    // Admin routes require superadmin
    if (pathname.startsWith("/admin") && req.nextauth.token?.role !== "SUPERADMIN") {
      return NextResponse.rewrite(new URL("/denied", req.url));
    }

    // Authenticated users are redirected away from auth pages
    const isAuthPage =
      pathname.startsWith("/ingresar") || pathname.startsWith("/registro");
    if (isAuthPage && req.nextauth.token) {
      return NextResponse.redirect(new URL("/dashboard", req.url));
    }

    // Dev-only version page: answer a real 404 here. The page's own notFound()
    // renders the 404 UI but with HTTP 200, because dashboard/loading.tsx has
    // already started streaming the response.
    if (
      pathname.startsWith("/dashboard/configuracion/version") &&
      !isVersionPageEnabled()
    ) {
      return NextResponse.rewrite(new URL("/_not-found-version", req.url), {
        status: 404,
      });
    }

    // Role-based access control for dashboard routes
    if (pathname.startsWith("/dashboard")) {
      const token = req.nextauth.token;
      const user = { role: (token?.role as AppRole | null) ?? null };

      if (!canAccessRoute(user, pathname)) {
        return NextResponse.redirect(new URL("/dashboard", req.url));
      }
    }
  },
  {
    callbacks: {
      authorized: ({ token, req }) => {
        const { pathname } = req.nextUrl;
        // Auth pages are always accessible (unauthenticated users may visit them)
        if (
          pathname.startsWith("/ingresar") ||
          pathname.startsWith("/registro")
        ) {
          return true;
        }
        // All other matched routes require authentication
        return !!token;
      },
    },
  }
);

export const config = {
  matcher: ["/dashboard/:path*", "/ingresar", "/registro/:path*", "/admin/:path*"],
};
