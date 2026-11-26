# Responsive fixes while preserving the existing design

> **For agentic workers:** Execute inline with superpowers:executing-plans; scoped browser verification accompanies each change.

**Goal:** Fix mobile support bubbles obstructing content and undersized consultation inputs, preserving the approved website.

**Architecture:** Keep existing React components and CSS modules. A local hook makes mobile support bubbles yield when they intersect actionable page content; desktop positioning and all bubble artwork stay intact. Correct the contact CSS that overrides the form's existing 48px field size.

**Tech Stack:** Next.js 15.5.18, React 19, Tailwind 3.4, CSS modules, Playwright. No dependency changes.

**Spec:** User approved in this chat: fix Zalo/AI obstruction, normalize input dimensions and defective spacing, verify public pages at 320–1920px. Preserve palette, font, service images, page structure and functionality. No Tailwind upgrade or Figma migration.

## Global constraints

- Work on the current local source with its existing uncommitted changes intact; no commit or deployment.
- No new design, image, color, typeface or navigation changes.
- Keep chat, draggable bubbles, consultation, service filters, menu and content operational.
- Read-only baseline and after captures belong in `/tmp/minhnhat-responsive-fix-20261125`.

## Review focus

- Mobile bubbles yield over links, inputs and buttons, and return when space clears.
- Keyboard users can still focus and open AI; chat open/close and drag suppression remain valid.
- Resize, route navigation and dynamically changed catalogue/FAQ content trigger fresh obstruction checks.
- Contact fields remain at least 48px tall at phone, tablet and desktop widths without clipping text.
- Public routes retain original palette, images and typography, with no page-level horizontal overflow.

## Task 1: Mobile content obstruction

Files: `apps/web/components/conversion/use-support-clearance.ts` (new), existing `floating-actions.tsx` and `floating-actions.module.css`.

- [x] Reproduce an underlying service link at a bubble's coordinates using actual browser hit testing.
- [x] Add mobile-only, frame-batched overlap detection for actionable content in main/footer; disable pointer interception and visual obstruction when needed. Restore on keyboard focus; suspend during drag.
- [x] Verify yielding, restoration, keyboard, drag, route change, resize and chat open/close. Desktop positions must remain unchanged.

## Task 2: Consultation field dimensions

File: `apps/web/components/redesign/contact-page.module.css`.

- [x] Confirm the final desktop selector forces 36px fields despite the form's 48px utility.
- [x] Replace conflicting 36/44px field sizes with 48px and allow content-driven height; use 48px for the submit target.
- [x] Verify both labels/fields and mocked consultation success with no real lead submission.

## Task 3: Verification and review

- [x] Check representative public templates at 320, 390, 768, 1024, 1440 and 1920px, menu, catalogue, FAQ, Home 3D and chat.
- [x] Compare baseline service image sources and computed palette/font after edits.
- [x] Run scoped ESLint and TypeScript. Review only this task's delta against baseline copies.
- [x] Record results and limitations; leave the changes local for the user.

## Execution notes

The approved request authorizes local execution; do not restart the approval cycle for this repair plan. Current checkout contains previous UI work needed to reproduce the issues, so preserve it in place. Bundled Next documentation directory is absent in the installed 15.5.18 package; this repair uses existing components and standard DOM/CSS APIs, with no new Next APIs.

## Verified result

- Before: service-card hit testing reached the overlaid AI bubble; desktop consultation field was 36px. After: underlying service card receives the touch and field is 48px.
- Browser audit: 34 sitemap URLs, 108 route/viewport combinations from 320–1920px; all HTTP 200, zero horizontal overflow, zero broken loaded images and zero page exceptions.
- Both consultation inputs are 48px at 320, 390, 768, 1024, 1440 and 1920px.
- Interaction checks passed for keyboard access, chat open/close, bubble restoration, drag, desktop resize, mobile menu, service filtering and mocked consultation success. No actual lead was submitted.
- Touch regression passed after opening/closing chat; Home detail CTA remains tappable after the 3D scene reports ready.
- Normal-motion news search/reset, FAQ search/reset/expand and landscape chat at 844x390 passed. Early development-server checks required waiting for hydration before filling controlled search inputs; no product search change was needed.
- Scoped ESLint and TypeScript passed. Root npm test: 2 suites, 17 tests passed; Node printed its existing experimental localStorage warning.
- Independent review caught touch focus retaining an obstructive launcher. Restricting the exemption to :focus-visible resolved it; reviewer independently confirmed the fix and found no remaining substantive issues.
- Task delta compared against baseline copies: no color, font, image source, content, page structure, dependency or API changes. Only local component behavior and contact dimensions changed.
- Evidence: /tmp/minhnhat-responsive-fix-20261125/{before-repro,after-repro,audit,interactions,touch,dynamic}.json and accompanying screenshots/scripts.
- Local preview remains at port 3000. No commit or deployment. Removed only the generated audit-directory references introduced by this run; retained prior tsconfig/source changes.
