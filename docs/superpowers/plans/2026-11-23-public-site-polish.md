# Public website review and polish

**Goal:** Make the existing approved public website consistent in typography, alignment, imagery, language and motion.

**Constraints:** Keep the orange/pink palette and approved layouts. Preserve service data, navigation, consultation submission, Home 3D and About airflow. Do not edit admin pages or customer quotations. Do not deploy or revert unrelated work.

**Approach:** Review every sitemap URL at desktop and phone widths, plus area/service and project-detail templates. Fix component-level causes first. Use a small shared public stylesheet only for shared typography, reading layouts and frame alignment. Improve image delivery from existing high-resolution assets; do not invent new company imagery or claims. Shorten repeated promotional wording. Keep entrances brief and motion respectful of user preferences.

## Work plan

- [x] Capture baseline for 34 public sitemap URLs at 1440px and 390px.
- [x] Fix oversized content headings and inconsistent reading/card typography; align public content and navigation frames.
- [x] Improve image sizing and loading; retain source assets and crop focal points.
- [x] Restyle FAQ and symptom controls in the approved palette; preserve their interactions.
- [x] Shorten promotional and awkward copy without changing technical advice or customer quotations.
- [x] Simplify hero/reveal motion and verify reduced-motion and normal-motion behavior, Home 3D and About airflow.
- [x] Rerun all public routes, representative intermediate widths, interaction checks, ESLint and TypeScript; record review findings.

## Baseline evidence

`/tmp/minhnhat-site-review/before.json` and accompanying desktop/mobile captures. All 34 sitemap routes returned HTTP 200. Findings: global inner-page h2 rules override smaller component headings (40px inside small panels); reading/legal content lacks consistent padding; some interactive panels still use the earlier blue palette; hero entrances delay artwork ~900ms; blog filters are horizontally scrollable (intentional, not page overflow). Loading-image/FAQ captures need verification after hydration before classifying failures.

## Verification and final review

- 78 public routes (34 sitemap URLs, 40 service/area combinations, 4 project examples): HTTP 200, no page exceptions or broken images at desktop/phone widths.
- 28 intermediate-width checks across seven representative pages at 320, 768, 1024 and 1920px; horizontally scrollable filters are intentional.
- Catalogue category counts, symptom selection/reset, FAQ search/expand/collapse, news search/empty state and mobile menu passed.
- Consultation validation and success were tested with a mocked response; no real lead was submitted.
- Fresh reduced-motion navigation through FAQ, service detail and projects produced no hydration errors after replacing the first-render preference mismatch with the existing SSR-safe motion budget hook. Final interaction run: zero page errors and zero console errors.
- About WebGL draw calls and Home 3D readiness/mode changes were verified. Renderer, airflow shader and occlusion masks were not modified.
- ESLint on touched TypeScript/TSX, TypeScript and scoped git diff checks passed.
- Desktop and phone screenshots were visually reviewed after fonts and images loaded. The initial audit captured a few animation/loading frames; those were not classified as broken content.

Evidence: `/tmp/minhnhat-site-review/after.json`, `interactions.json`, `responsive-motion.json`, `hydration.json`, `final-*-desktop.png`, `final-*-mobile.png`, `home-motion.png`, `about-motion.png`.

No deployment, database change or commit was performed. Admin layout is outside this public UI pass.
