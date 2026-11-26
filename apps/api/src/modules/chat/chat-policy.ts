const DEFAULT_QUICK_REPLIES: [string, string] = [
  'Đặt lịch kiểm tra tại nhà',
  'Cách báo giá & bảo hành',
];

const FORBIDDEN_PRICE_PATTERNS: RegExp[] = [
  // Currency amounts such as 150k, 200.000đ, 350,000 vnđ, 1,5 triệu, 0đ, 500 nghìn
  /(?:^|[\s(:~-])\d+(?:[.,]\d+)?\s*(?:k\b|ngh[iì]n\b|ng[aà]n\b|tri[eệ]u\b|tr\b|đ\b|d\b(?=\s*\/\s*(?:m[aá]y|l[aầ]n|b[oộ]|c[aá]i|m[eé]t))|đ[oồ]ng\b|vn[đd]\b|vnd\b)/i,
  /\b(?:t[uừ]|kho[aả]ng|ch[iỉ]|gi[aá])\s+\d{2,3}(?:[.,]\d{3})+\b/i,
  /\b0\s*đ\b/i,
];

const FORBIDDEN_UNVERIFIED_CLAIM_PATTERNS: RegExp[] = [
  /\b5\+\s*n[aă]m\b/i,
  /\b1\.?000\+\s*kh[aá]ch/i,
  /\b98%\s*h[aà]i\s*l[oò]ng/i,
  /\bc[oó]\s*m[aặ]t\s*(?:sau|trong)\s*(?:15|20|30)\s*ph[uú]t\b/i,
  /\bb[aả]o\s*h[aà]nh\s*(?:t[uừ]\s*)?(?:3|6|12|24)\s*(?:th[aá]ng|n[aă]m)\b/i,
  /\bmi[eễ]n\s*ph[ií]\s*ki[eể]m\s*tra\s*100%\b/i,
];

/**
 * The chat bubble renders plain text with `white-space: pre-line`.
 * Strip markdown syntax cleanly so raw `**` or `###` tokens never appear to users.
 */
export function stripMarkdownForChatBubble(input: string): string {
  return input
    .replace(/\r\n/g, '\n')
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```[a-zA-Z0-9_-]*\n?|```/g, '').trim())
    .replace(/\[([^\]\n]+)\]\((?:https?:\/\/|\/)[^)\s]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/__([^_\n]+)__/g, '$1')
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=$|[\s).,!?:;])/g, '$1$2')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function findPolicyViolation(reply: string): string | null {
  for (const pattern of FORBIDDEN_PRICE_PATTERNS) {
    if (pattern.test(reply)) {
      return 'price_policy_violation';
    }
  }
  for (const pattern of FORBIDDEN_UNVERIFIED_CLAIM_PATTERNS) {
    if (pattern.test(reply)) {
      return 'unverified_claim_violation';
    }
  }
  return null;
}

export function normalizeQuickReplies(
  candidates: unknown,
  fallback: [string, string] = DEFAULT_QUICK_REPLIES,
): [string, string] {
  const cleaned: string[] = [];
  if (Array.isArray(candidates)) {
    for (const item of candidates) {
      if (typeof item !== 'string') continue;
      const normalized = stripMarkdownForChatBubble(item)
        .replace(/^•\s*/, '')
        .replace(/[\r\n]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!normalized || normalized.length < 3 || normalized.length > 42) continue;
      if (findPolicyViolation(normalized)) continue;
      if (!cleaned.some((existing) => existing.toLowerCase() === normalized.toLowerCase())) {
        cleaned.push(normalized);
      }
      if (cleaned.length === 2) break;
    }
  }

  for (const item of fallback) {
    if (cleaned.length === 2) break;
    if (!cleaned.some((existing) => existing.toLowerCase() === item.toLowerCase())) {
      cleaned.push(item);
    }
  }

  return [
    cleaned[0] ?? DEFAULT_QUICK_REPLIES[0],
    cleaned[1] ?? DEFAULT_QUICK_REPLIES[1],
  ];
}
