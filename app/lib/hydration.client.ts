function normalizeHref(rawUrl: string): string {
  const base =
    typeof window !== "undefined" ? window.location.origin : "http://localhost";
  const url = new URL(rawUrl, base);
  url.hash = "";
  return url.href;
}

let initialHref: string | null =
  typeof window !== "undefined" ? normalizeHref(window.location.href) : null;

/**
 * Returns `true` at most once when a route's `clientLoader` runs during the
 * initial browser hydration for the SSR document URL, then clears the flag so
 * subsequent SPA navigations (and revalidations after publish/delete) query
 * Firestore directly instead of hitting Cloud CDN via `serverLoader()`.
 */
export function consumeInitialHydration(requestUrl: string): boolean {
  // TODO(codelab): Return `true` at most once when `normalizeHref(requestUrl)`
  // matches `initialHref`, then reset `initialHref` to `null`.
  void initialHref;
  void requestUrl;
  return false;
}

/**
 * Marks initial hydration complete once the root tree commits on the client so
 * routes visited later in the session never mistake their first visit for an
 * initial SSR hydration.
 */
export function markAppHydrated(): void {
  initialHref = null;
}
