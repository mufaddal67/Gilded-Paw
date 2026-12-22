// AdSense checks /ads.txt on the live domain for the publisher authorisation.
// The line lives in code and every host serves it from here, so a push or a
// cleanup cannot remove the file: vite.config.js emits dist/ads.txt on every
// build (and fails the build when it is missing), worker/index.js answers
// /ads.txt directly, and the dev server serves it too.
export const ADSENSE_PUBLISHER_ID = 'pub-4384458079001761'

export const ADS_TXT = [
  '# ads.txt for The Gilded Paw: https://gilded-paw.vercel.app',
  `# Authorises Google AdSense publisher ${ADSENSE_PUBLISHER_ID} to sell ads on this site.`,
  `google.com, ${ADSENSE_PUBLISHER_ID}, DIRECT, f08c47fec0942fa0`,
  '',
].join('\n')
