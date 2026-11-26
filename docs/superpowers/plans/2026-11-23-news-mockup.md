# News mockup implementation plan

**Goal:** Apply the user's supplied news mockup to `/blog`.
**Architecture:** Keep server-side `getWebsiteContent`; introduce a scoped client catalog for filtering, search and pagination. Keep shared site chrome unchanged.
**Tech stack:** Next.js 15, React 19, CSS modules, lucide-react.
**Spec:** User's attached news mockup, 2026-11-23.

## Constraints

- Reuse real articles, categories and images; do not invent dates or view counts.
- Banner with navy/magenta title and orange/pink wave; filter pills and search.
- Desktop: lead article, three compact articles, pink featured sidebar. Mobile: stacked layout and horizontally scrollable filter pills.
- Preserve article URLs and shared Home/Projects components.

## Steps

- [x] Replace blog page presentation with a dedicated banner and catalog.
- [x] Implement category + Vietnamese-insensitive search, four articles per page, actual page count, next-page action and empty/reset state.
- [x] Add scoped responsive CSS at existing 680/1000px breakpoints.
- [x] Verify ESLint, TypeScript and browser layouts at 375/414/768/1024/1440px. Exercise combined filtering, search, empty state, pagination and links.

## Review focus

Empty posts, short result sets, unknown categories, long titles, and filtering while on a later page must not produce broken controls or overflow.
