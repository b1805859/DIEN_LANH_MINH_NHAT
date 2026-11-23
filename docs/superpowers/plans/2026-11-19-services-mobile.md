# Services mobile implementation plan
**Goal:** Implement the user's selected screenshot and retain live catalog behavior.
**Spec:** docs/superpowers/specs/2026-11-19-services-mobile-design.md
**Architecture:** Reuse current service/category data and existing desktop catalog, with phone-scoped CSS and semantic native filter buttons. Add route-specific mobile contact/footer variants without changing other pages.
- [x] Add mobile title, short filter labels, result label/count and small card chevron. Preserve filtering and valid links for all service data.
- [x] Style phone catalog, benefit section and mobile contact/footer to match reference; keep desktop and floating actions.
- [x] Check 320/375/390/430/680/768/1440, all filter counts/links, normal/reduced motion and bubble actions; compare fridge/all screenshots, run scoped ESLint/TypeScript and independent review.

## Verification and review
- Scoped ESLint, TypeScript (`npx tsc --noEmit --incremental false`), and git diff whitespace checks passed.
- Browser checks passed at320/375/390/430/680/768/1440px; all five filters produce10/4/2/1/3 results; all10 detail URLs return200; no horizontal overflow; one result stays half-width; floating chat opens/closes and About presentation remains intact.
- Compared selected Tủ lạnh state against approved fragment: intro112.28125px, filters86px, count44.796875px, card174×157px, benefits236.671875px, contact169.390625px and footer85.984375px match reference geometry at390px. Preserve actual website header branding and original higher-quality imagery.
- Found and fixed reduced-motion server/client rendering mismatch in filter highlight and shared TactileCard. Stable initial card visibility, stable motion wrapper/class and explicit native/wrapper tabindex prevent hydration warnings. hydration.mjs reproduced failures then passed.
- Independent review identified desktop live count being hidden and phone reading order interrupted by commitments. Moved commitments after results in DOM, restored desktop visual placement using CSS order, and made desktop live count visually hidden instead of display:none. accessibility.mjs RED→GREEN; full browser suite passed afterward.
- Evidence: output/services-mobile-implementation/verification.json, comparison-metrics.json, mockup-vs-actual.png.
- Local changes only; no commit or production deployment.
