import { building } from "$app/env";
import { isPublicPathname } from "#lib/utils/constant.js";

export function load({ setHeaders, url, locals, cookies, untrack }) {
  const sidebarCollapsed = cookies.get("sidebar-collapsed") === "true";

  // untrack: cache headers only matter on the SSR request; tracking url would rerun this load on every client navigation
  if (!building && untrack(() => isPublicPathname(url.pathname))) {
    setHeaders({
      "cache-control": "public, s-maxage=3600, stale-while-revalidate=86400",
      Vary: "Cookie",
    });
  }

  return {
    user: locals.user,
    session: locals.session,
    sidebarCollapsed,
  };
}
