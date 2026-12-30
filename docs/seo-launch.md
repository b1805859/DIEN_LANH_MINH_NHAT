# SEO launch and follow-up

## Current scope

The website and sitemap read services, articles and categories from the public
website-content API. If the API is unavailable, they use the bundled content.
Check the published URLs against the API after deployment.

## Vercel configuration

Set Production `NEXT_PUBLIC_SITE_URL=https://dienlanhminhnhat.com`.
Use the stable site origin, never a generated deployment URL. All canonical URLs,
schema URLs, robots and sitemap use the same helper. Production rejects localhost
and non-HTTPS origins. Do not change the production origin to run a local audit;
set an environment override on the isolated audit/build command instead.

Preview deployments are noindex through metadata/Vercel and have an empty sitemap.
Public pages on the old dien-lanh-minh-nhat.vercel.app host redirect permanently
to the same path on dienlanhminhnhat.com. The redirect excludes admin, API and
Next.js internals. Only include lastmod when accurate content dates are available.

## Google Search Console (owner action)

1. Sign into the Google account that should own the property. Add a **URL-prefix**
   property for `https://dienlanhminhnhat.com/`. Alternatively, verify the domain
   `dienlanhminhnhat.com` by DNS and skip step 2.
2. Select HTML tag verification. Copy only the content/token into Vercel Production
   `NEXT_PUBLIC_GOOGLE_SEARCH_CONSOLE_VERIFICATION`, then redeploy. The layout
   already emits the verification meta tag. Leave the tag in place after verification.
3. Confirm ownership in Search Console. Submit `sitemap.xml` in Sitemaps.
4. Inspect home and the published `/services/...` URLs. Run the live test and review
   Google's chosen canonical, crawlability and indexed state. Request indexing for
   the key updated pages where available; submission does not guarantee indexing.
5. Review Pages/Indexing and Search results by page/query. Track impressions, clicks
   and contact/booking conversions; do not infer indexing from `site:` searches alone.

## Business owner input still needed

- Confirm business name, public/service address and service areas against Google
  Business Profile. Do not invent branch addresses. The existing Plus Code/address
  should be verified before adding further location attributes.
- Confirm actual hours, inspection fees, service prices and warranty conditions.
- Supply original job photos and permission to publish customer feedback. Generated
  illustrations are not evidence of completed jobs or actual staff.
- A technician should review model-dependent guidance before it is expanded into
  repair instructions. Existing articles intentionally avoid DIY electrical/gas work.

## Google Business Profile

Verify the business in the owner's account; choose truthful categories/services,
set real hours, website and coverage, publish real photos and request genuine reviews.
Never buy reviews, offer rewards for positive reviews or stuff the business name
with keywords. Keep phone/name/address consistent across the website and profile.

## Verification commands

- `node scripts/audit-seo.mjs http://localhost:3000` (dev)
- `node scripts/audit-seo.mjs https://dienlanhminhnhat.com` after deployment
- `node scripts/audit-seo.mjs http://127.0.0.1:3278 https://dienlanhminhnhat.com` for a local production build on port 3278
- `npx tsc --noEmit --incremental false -p apps/web/tsconfig.json`

For a production build with a separate output folder:
`NEXT_PUBLIC_SITE_URL=https://dienlanhminhnhat.com UI_AUDIT_DIST_DIR=.next-seo-build npm run build:web`

Use Search Console, Rich Results Test and production Web Vitals for external
verification. Schema helps describe content but does not guarantee rich results,
indexing or ranking. FAQ markup is not a promise of FAQ snippets for this business.

## Reference

- https://developers.google.com/search/docs/fundamentals/seo-starter-guide
- https://developers.google.com/search/docs/fundamentals/creating-helpful-content
- https://developers.google.com/search/docs/essentials/spam-policies
- https://support.google.com/business/answer/7091?hl=vi
