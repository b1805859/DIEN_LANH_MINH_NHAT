# Approved mobile homepage design

User approved interactive mockups in this chat and requested implementation and visual comparison.

- Phone layout (max-width 680px): header, short “Bạn cần dịch vụ gì?” heading, existing live 3D scene, two-column service buttons, selected-service summary with consultation and detail links.
- Remove duplicated equipment chooser and service listing on the mobile homepage. Desktop keeps current layout and behavior.
- Keep all remaining sections expanded: process, about, customer reviews, coverage, contact and footer.
- Process: 2×2 tiles, reuse four desktop illustrations and numbered badges, step titles only; no descriptions, detail banner or step selection on phones.
- Reviews: “ĐÁNH GIÁ KHÁCH HÀNG” / “Khách hàng nói gì?”, white rounded cards with pale blue borders. Customer avatar/name/location → five gold stars and score → full quotation → service link. Four cards visible in document flow, no carousel on phones.
- Latest user correction: use existing customer image assets rather than initials. Featured customer uses existing review-featured-v1.jpg with a portrait crop.
- Approved references: mobile-3d-services.html (top; no collapsible lower sections), mobile-process-reviews-approved-style.html (process/reviews), in the chat visualization directory.
- No deployment requested; work and verify locally without disturbing existing uncommitted 3D changes.

Implementation detail settled during visual comparison: keep the existing Zalo and AI controls in normal flow after the homepage footer on phones, so they cannot cover the selected-service CTA or process tiles. Other pages and desktop keep floating controls. Service label pills keep mockup dimensions with an extended invisible hit area.

Superseding instruction in the subsequent About task: restore fixed Zalo/AI bubbles on all phone pages, including the homepage. The previous in-flow footer placement is retired.
