import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

function copyCookies(from: NextResponse, to: NextResponse) {
  from.cookies.getAll().forEach((c) => to.cookies.set(c));
  return to;
}

export async function middleware(request: NextRequest) {
  const { supabase, user, getResponse } = await updateSession(request);
  const { pathname } = request.nextUrl;

  const isAdminPage = pathname === "/admin" || pathname.startsWith("/admin/");
  const isAdminApi = pathname.startsWith("/api/admin");
  const isApp = pathname === "/dashboard" || pathname.startsWith("/dashboard/");

  if (isAdminPage || isAdminApi || isApp) {
    if (!user) {
      if (isAdminApi) return copyCookies(getResponse(), NextResponse.json({ error: "unauthorized" }, { status: 401 }));
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.search = "";
      return copyCookies(getResponse(), NextResponse.redirect(url));
    }

    if (isAdminPage || isAdminApi) {
      // Role check against the DB on every admin request (RLS lets a user read only their own row).
      const { data: profile } = await supabase
        .from("profiles")
        .select("role, plan_status")
        .eq("id", user.id)
        .maybeSingle();

      const allowed = profile?.role === "super_admin" && profile.plan_status !== "suspended";
      if (!allowed) {
        // Admin pages answer 404 so the route's existence isn't revealed; API answers 403.
        const denied = isAdminApi
          ? NextResponse.json({ error: "forbidden" }, { status: 403 })
          : new NextResponse("Not found", { status: 404 });
        return copyCookies(getResponse(), denied);
      }
    }
  }

  return getResponse();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
