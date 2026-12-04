// Kept out of the dev server on purpose: a service worker caching HMR modules
// is a debugging trap. Production builds are the ones that install.
export function registerServiceWorker() {
  if (!import.meta.env.PROD) return
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {
      /* private mode and locked-down browsers simply skip the worker */
    })
  })
}
