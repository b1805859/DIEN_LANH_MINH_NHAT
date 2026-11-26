# Public scroll entrance coverage

Request: every public page should consistently reveal its content on scroll, preserving existing Home choreography, 3D and About airflow.

Implementation decisions: keep existing bespoke hero/word/card entrances; use one shared IntersectionObserver for remaining content instead of overlapping GSAP and manual reveals. Discover semantic headings, copy, images and content groups; animate cards/forms/controls together, with no nested reveal. Enter once near the viewport with a short upward fade, bounded stagger. Keep keyboard focus, reduced-motion, dynamic filters, navigation and no-JS content readable. Exclude admin, decorative layers, overlays and fixed navigation.

- [x] Audit coverage on public route families and reproduce missing entrances.
- [x] Consolidate the general reveal engine and cover semantic content plus modular panels/footer.
- [x] Verify actual offscreen-to-visible transitions, dynamic content, mobile, reduced motion, focus, navigation and existing scene effects.

Validation: 78 public routes have covered content and measured opacity/transform entrances; 24 scroll-through checks at 320/768/1920px passed without overflow, nested shared reveals or stuck visible content. Mobile Retina filters, search reset, focus and live reduced-motion checks passed. Client navigation, preserved Home/About hero subtrees, admin exclusion and no-JS visibility passed. Targeted ESLint, TypeScript and diff whitespace checks passed. Browser reports: /tmp/scroll-motion-audit/.
