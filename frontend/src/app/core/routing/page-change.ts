import { DestroyRef, inject } from '@angular/core';
import { ActivatedRouteSnapshot, NavigationEnd, Router } from '@angular/router';

/** The path of a router state, without query parameters or fragment: "projects/p1/items/n1". */
export function snapshotPath(root: ActivatedRouteSnapshot): string {
  const parts: string[] = [];
  for (let route: ActivatedRouteSnapshot | null = root; route; route = route.firstChild) {
    parts.push(...route.url.map((segment) => segment.path));
  }
  return parts.join('/');
}

/** The path of a URL, without query parameters or fragment. */
export function urlPath(url: string): string {
  return url.split(/[?#]/)[0];
}

/**
 * Scrolls to the top when the page changes, but not when only the query parameters change
 * (for example opening another folder in the files card), so the reader keeps their place.
 */
export function scrollToTopOnPageChange(): void {
  const router = inject(Router);
  let last = urlPath(router.url);
  const subscription = router.events.subscribe((event) => {
    if (!(event instanceof NavigationEnd)) return;
    const path = urlPath(event.urlAfterRedirects);
    if (path !== last) window.scrollTo({ top: 0, left: 0 });
    last = path;
  });
  inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
}
