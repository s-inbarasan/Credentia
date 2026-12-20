/**
 * Optional IndexNow submission script for Bing / Copilot / Yandex discovery.
 *
 * Security rule: NEVER hardcode an IndexNow key in source control.
 * Store INDEXNOW_KEY in your deployment/local environment, host `<INDEXNOW_KEY>.txt`
 * in public/ (or configure the verification endpoint), then run:
 *   INDEXNOW_KEY=your-key node scripts/indexnow-submit.mjs
 */

const SITE_HOST = 'credentia-hq.vercel.app';
const SITE_URL = `https://${SITE_HOST}`;
const key = process.env.INDEXNOW_KEY?.trim();

if (!key) {
  console.error(
    'INDEXNOW_KEY environment variable is not set. Aborting without sending any request.'
  );
  process.exit(1);
}

const urlList = [
  `${SITE_URL}/`,
  `${SITE_URL}/tools`,
  `${SITE_URL}/docs`,
  `${SITE_URL}/docs/getting-started`,
  `${SITE_URL}/security`,
  `${SITE_URL}/faq`,
  `${SITE_URL}/changelog`,
  `${SITE_URL}/about`,
  `${SITE_URL}/privacy`,
  `${SITE_URL}/terms`,
  `${SITE_URL}/ai`,
];

const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({
    host: SITE_HOST,
    key,
    keyLocation: `${SITE_URL}/${key}.txt`,
    urlList,
  }),
});

console.log(`IndexNow response: HTTP ${res.status}`);
if (!res.ok) {
  const body = await res.text().catch(() => '');
  console.error(body.slice(0, 400));
  process.exit(1);
}
