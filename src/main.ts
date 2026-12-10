import './styles/global.css';
import { Router } from './boba/router/router.ts';
import './components/nav-page/nav-page.ts';
import './components/app-footer/app-footer.ts';
import './components/first-run-notice/first-run-notice.ts';
import './components/locked-banner/locked-banner.ts';

const router = Router.getInstance();
router.notFound = 'not-found-page';
router.registerRoute({ path: '/', component: 'home-page' });
router.registerRoute({ path: '/about', component: 'about-page' });
router.registerRoute({ path: '/hub', component: 'hub-page' });
router.registerRoute({ path: '/grip', component: 'grip-page' });
router.registerRoute({ path: '/screening', component: 'screening-page' });
router.registerRoute({
  path: '/critical-force',
  component: 'critical-force-page',
});
router.registerRoute({ path: '/isometric', component: 'isometric-page' });
router.registerRoute({ path: '/hrv', component: 'hrv-page' });
router.registerRoute({ path: '/check-in', component: 'checkin-page' });
router.registerRoute({ path: '/data', component: 'data-page' });
router.registerRoute({ path: '/results', component: 'results-page' });
router.start();

// Offline support (production builds only, so it never caches dev modules).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const firstVisit = !navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js');
  navigator.serviceWorker.ready.then(({ active }) => {
    // This load happened before the worker could cache it; hand it the URLs.
    if (firstVisit) {
      // Everything this page loads, now and later (the firmware installer
      // loads after the page, #68), may have bypassed the worker, which only
      // controls the page once it activates. Caching twice is harmless.
      new PerformanceObserver((list) =>
        active?.postMessage(list.getEntries().map((entry) => entry.name))
      ).observe({ type: 'resource', buffered: true });
    }
  });
}
