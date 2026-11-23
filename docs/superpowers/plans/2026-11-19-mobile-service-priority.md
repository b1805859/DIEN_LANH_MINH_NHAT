# Mobile service priority implementation plan

> Execute directly in the current workspace to preserve the already-integrated, uncommitted 3D scene.

**Goal:** Match the approved mobile homepage mockups with customer avatars.
**Architecture:** Reuse the existing 3D renderer and service/review content. Add phone-specific presentation with scoped CSS below 680px; preserve desktop presentation.
**Tech Stack:** Next.js 15, React, CSS Modules, Three.js, Playwright.
**Spec:** docs/superpowers/specs/2026-11-19-mobile-service-priority-design.md

## Constraints and review focus
- Existing dirty work must be preserved; no commits or deploys.
- Check 320/375/390/430px for overflow, all four reviews and step titles, avatar loads and service navigation.
- Check desktop at 1440px for original scene, chooser, process and review layout.
- Check normal and reduced motion, scene mode synchronization, service links and loading fallback.

## Tasks
- [x] Add 3D-first mobile header, service controls and contextual summary to existing scene component. Verify selection and navigation in browser.
- [x] Add mobile process and review presentation using the existing arrays and images; hide duplicated service blocks on phones. Verify against approved mockup screenshots.
- [x] Run scoped ESLint, TypeScript, browser checks and screenshot comparisons; correct material differences and record evidence in output/mobile-service-priority-review/implementation/.

## Verification and review record
- Scoped ESLint passed on the two presentation components and drag hook.
- TypeScript: `npx tsc --noEmit --incremental false` passed.
- Browser verification passed at 320, 375, 390, 430, 680 and 1440px, with normal/reduced motion, 4 loaded avatars, no horizontal overflow, correct service links/modes, unobscured detail CTA and WebGL failure fallback.
- Independent review identified pending-mode replay during load/retry and canvas equipment-to-summary synchronization. Both fixed; delayed-model and appliance-selection regression script passed.
- Compared screenshots with approved reference; evidence and geometry metrics in output/mobile-service-priority-review/implementation/.
- Preserved preexisting dirty files; no commits or deployment.
