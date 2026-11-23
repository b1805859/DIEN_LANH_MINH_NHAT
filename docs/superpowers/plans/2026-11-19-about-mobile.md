# About mobile implementation plan
**Spec:** docs/superpowers/specs/2026-11-19-about-mobile-design.md
**Approach:** Modify existing hero composition with a visual wrapper that is absolute on desktop and in normal flow on phones. Add scoped About page CSS and phone presentation, reusing content. Restore shared floating bubble rules.
- [x] Implement hero/mobile page presentation and contact CTA; preserve existing airflow and desktop layout.
- [x] Restore floating Zalo/AI on homepage phones and verify button and drag interactions.
- [x] Check 320/375/390/430/680/768/1440 widths, normal/reduced motion, WebGL canvas and crop, wrapping/no overflow, screenshot comparison, scoped lint and TypeScript. Independent review then correct material findings.

## Verification record
- Scoped ESLint, TypeScript (`--noEmit --incremental false`) and `git diff --check` passed.
- Browser checks passed at 320, 375, 390, 430, 680, 768 and 1440px. No horizontal overflow; phone image remains 4:3, team photo2:1; desktop presentation preserved.
- Existing airflow draws repeatedly in touch/normal motion and switches to static rendering for reduced motion. Its image crop and canvas bounds align.
- Zalo/AI use fixed positioning on About and homepage; AI drag and open/close actions passed.
- Independent review found no actionable regressions. Final normal-motion screenshots wait for entrance effects to settle.
- 390px screenshot comparison: working-practice section exact reference height; team section differs by1px. Images retain existing airflow absent from the static mockup.
- Old development server returned plain500 while isolated clean build returned200 for the same source. Restarted port3000 with independent `.next-about-mobile-local` build cache; `/about` and `/` both return200.
- Evidence: output/about-mobile-implementation/{verification.json,comparison-metrics.json,mockup-vs-actual.png}.
- No production deployment or commits.
