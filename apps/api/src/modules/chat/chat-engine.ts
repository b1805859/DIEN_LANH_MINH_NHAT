import {
  APPLIANCE_BRANDS,
  BUSINESS_DEFAULTS,
  CAN_THO_DISTRICTS,
  OUT_OF_AREA_LOCATIONS,
  findErrorCodeMatch,
  retrieveKnowledgeSnippets,
  type DistrictEntry,
  type ErrorCodeEntry,
} from './chat-knowledge';
import { normalizeQuickReplies } from './chat-policy';
import type {
  ChatDevice,
  ChatDiagnosticStep,
  ChatHistoryItem,
  ChatSessionState,
  KnowledgeService,
  KnowledgeSnapshot,
} from './chat.types';

export type TurnSignals = {
  rawMessage: string;
  normalized: string;
  expanded: string;
  hasImage: boolean;
  detectedDevice?: ChatDevice;
  detectedServiceSlug?: string;
  detectedBrand?: string;
  detectedSubtype?: string;
  errorCodeMatch: { entry: ErrorCodeEntry; ambiguousDevices?: ChatDevice[] } | null;
  detectedSymptoms: string[];
  detectedDistrict?: DistrictEntry;
  outOfAreaCity?: string;
  roomAreaM2?: number;
  customerPhone?: string;
  customerName?: string;
  preferredTime?: string;
  safetyHazard?: 'electric-fire' | 'elcb-shock' | 'water-electric' | 'gas-leak' | 'water-burst';
  intents: {
    greeting: boolean;
    thanks: boolean;
    goodbye: boolean;
    booking: boolean;
    pricing: boolean;
    warranty: boolean;
    hours: boolean;
    contact: boolean;
    areaCheck: boolean;
    cleaning: boolean;
    gas: boolean;
    install: boolean;
    relocate: boolean;
    energySaving: boolean;
    process: boolean;
    listServices: boolean;
    offTopic: boolean;
  };
};

export type DeterministicReplyResult = {
  reply: string;
  quickReplies: [string, string];
  session: ChatSessionState;
  signals: TurnSignals;
  shouldSubmitConsultation: boolean;
  safetyAlert: boolean;
  matchedServiceSlug?: string;
  matchedErrorCode?: string;
};

export function normalizeVietnamese(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const SLANG_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\bml\b/g, 'may lanh'],
  [/\bmll\b/g, 'may lanh'],
  [/\bdh\b/g, 'may lanh'],
  [/\bdieu hoa\b/g, 'may lanh'],
  [/\bmg\b/g, 'may giat'],
  [/\btl\b/g, 'tu lanh'],
  [/\bko\b/g, 'khong'],
  [/\bk\b/g, 'khong'],
  [/\bkhg\b/g, 'khong'],
  [/\bhok\b/g, 'khong'],
  [/\bdc\b/g, 'duoc'],
  [/\bdk\b/g, 'duoc'],
  [/\bbn\b/g, 'bao nhieu'],
  [/\bnhiu\b/g, 'bao nhieu'],
  [/\bvs\b/g, 've sinh'],
  [/\bbh\b/g, 'bao hanh'],
  [/\bsdt\b/g, 'so dien thoai'],
  [/\bdt\b/g, 'dien thoai'],
  [/\bktv\b/g, 'ky thuat vien'],
  [/\bct\b/g, 'can tho'],
  [/\bcuc nong\b/g, 'dan nong'],
  [/\bcuc lanh\b/g, 'dan lanh'],
  [/\b(hong|hu|chay|thay)\s+loc\b/g, '$1 block'],
  [/\bloc\s+(khong chay|keu|nong|may)\b/g, 'block $1'],
  [/\bron\b/g, 'gioang'],
  [/\bbom ga\b/g, 'nap gas'],
  [/\bcham ga\b/g, 'nap gas'],
  [/\bga\b/g, 'gas'],
  [/\bnhieu nuoc\b/g, 'chay nuoc'],
  [/\bnho nuoc\b/g, 'chay nuoc'],
  [/\bri nuoc\b/g, 'ro nuoc'],
  [/\bt7\b/g, 'thu 7'],
  [/\bcn\b/g, 'chu nhat'],
];

export function expandColloquialVietnamese(normalized: string): string {
  let result = ` ${normalized} `;
  for (const [pattern, replacement] of SLANG_REPLACEMENTS) {
    result = result.replace(pattern, replacement);
  }
  return result.replace(/\s+/g, ' ').trim();
}

function hasPhrase(haystack: string, phrase: string): boolean {
  return ` ${haystack} `.includes(` ${phrase} `);
}

function hasAnyPhrase(haystack: string, phrases: string[]): boolean {
  return phrases.some((phrase) => hasPhrase(haystack, phrase));
}

export function parsePageContext(pagePath?: string): {
  serviceSlug?: string;
  device?: ChatDevice;
  districtName?: string;
} {
  if (!pagePath) return {};
  const cleanPath = pagePath.split('?')[0].replace(/\/+$/, '');

  let serviceSlug: string | undefined;
  let districtSlug: string | undefined;

  const serviceMatch = /^\/services\/([a-z0-9-]+)$/i.exec(cleanPath);
  if (serviceMatch) {
    serviceSlug = serviceMatch[1].toLowerCase();
  }

  const areaServiceMatch = /^\/areas\/([a-z0-9-]+)\/([a-z0-9-]+)$/i.exec(cleanPath);
  if (areaServiceMatch) {
    districtSlug = areaServiceMatch[1].toLowerCase();
    serviceSlug = areaServiceMatch[2].toLowerCase();
  } else {
    const areaMatch = /^\/areas\/([a-z0-9-]+)$/i.exec(cleanPath);
    if (areaMatch) {
      districtSlug = areaMatch[1].toLowerCase();
    }
  }

  const districtName = districtSlug
    ? CAN_THO_DISTRICTS.find((d) => d.slug === districtSlug)?.name
    : undefined;

  const device = serviceSlug ? serviceSlugToDevice(serviceSlug) : undefined;
  return { serviceSlug, device, districtName };
}

export function serviceSlugToDevice(slug?: string): ChatDevice | undefined {
  if (!slug) return undefined;
  if (
    slug === 'sua-may-lanh' ||
    slug === 've-sinh-may-lanh' ||
    slug === 'thao-di-doi-may-lanh' ||
    slug === 'lap-dat-may-lanh'
  ) {
    return 'ac';
  }
  if (slug === 'sua-may-giat' || slug === 've-sinh-may-giat') return 'washer';
  if (slug === 'sua-tu-lanh') return 'fridge';
  if (slug === 'sua-dien-nuoc') return 'plumbing';
  if (slug === 'sua-lap-may-nuoc-uong-nong-lanh') return 'water-dispenser';
  if (slug === 'sua-lap-may-nuoc-nong-lanh-tam') return 'water-heater';
  return undefined;
}

export function deviceToVietnameseName(device?: ChatDevice): string {
  switch (device) {
    case 'ac':
      return 'máy lạnh';
    case 'washer':
      return 'máy giặt';
    case 'fridge':
      return 'tủ lạnh';
    case 'plumbing':
      return 'điện nước dân dụng';
    case 'water-dispenser':
      return 'máy nước uống nóng lạnh';
    case 'water-heater':
      return 'máy nước nóng lạnh tắm';
    default:
      return 'thiết bị';
  }
}

export function extractVietnamesePhone(rawText: string, businessPhone = BUSINESS_DEFAULTS.phone): string | undefined {
  const matches = rawText.match(/(?:\+?84|0)[\s.-]*\d(?:[\s.-]*\d){8,9}/g);
  if (!matches) return undefined;

  const cleanBizPhone = businessPhone.replace(/\D/g, '');
  for (const match of matches) {
    let digits = match.replace(/\D/g, '');
    if (digits.startsWith('84') && digits.length >= 10) {
      digits = `0${digits.slice(2)}`;
    }
    if (!/^0(?:[35789]\d{8}|2\d{9})$/.test(digits)) continue;
    if (digits === cleanBizPhone) continue;
    return digits;
  }
  return undefined;
}

const NON_NAME_WORDS = new Set([
  'may',
  'lanh',
  'giat',
  'tu',
  'dien',
  'nuoc',
  'khong',
  'mat',
  'chay',
  'sua',
  've',
  'sinh',
  'lap',
  'dat',
  'thao',
  'di',
  'doi',
  'bao',
  'gia',
  'loi',
  'dat',
  'lich',
  'can',
  'tho',
  'ninh',
  'kieu',
  'cai',
  'rang',
  'binh',
  'thuy',
  'mon',
  'phong',
  'thot',
  'not',
  'alo',
  'chao',
  'shop',
  'admin',
  'ban',
  'minh',
  'toi',
  'ok',
  'oke',
  'vang',
  'da',
  'co',
  'khong',
  'zalo',
  'hotline',
  'hom',
  'nay',
  'ngay',
  'mai',
  'sang',
  'chieu',
  'toi',
  'cuoi',
  'tuan',
  'oi',
  'nhe',
  'nha',
  'em',
  'anh',
  'chi',
  'chu',
  'co',
  'hoi',
  'giup',
  'biet',
  'can',
  'muon',
  'qua',
  'den',
]);

function isPlausibleName(candidate: string): boolean {
  const cleaned = candidate.replace(/^[^A-Za-zÀ-ỹ]+|[^A-Za-zÀ-ỹ]+$/g, '').trim();
  if (cleaned.length < 2 || cleaned.length > 48) return false;
  if (/\d/.test(cleaned)) return false;
  const words = cleaned.split(/\s+/);
  if (words.length > 5) return false;
  const meaningfulWords = words.filter((w) => !NON_NAME_WORDS.has(normalizeVietnamese(w)));
  return meaningfulWords.length >= 1;
}

export function extractCustomerName(
  rawText: string,
  awaitingName: boolean,
): string | undefined {
  // Explicit name patterns: "tên Hùng", "mình tên Nguyễn Văn A", "anh Tuấn", "chị Mai"
  const explicitPatterns = [
    /(?:m[iì]nh\s+t[eê]n|t[eê]n\s+m[iì]nh\s+l[aà]|t[eê]n\s+l[aà]|h[oọ]\s*t[eê]n\s*[:-]?|t[eê]n\s*[:-]?)\s+([A-Za-zÀ-ỹ]+(?:\s+[A-Za-zÀ-ỹ]+){0,3})/i,
    /(?:m[iì]nh\s+l[aà]|em\s+l[aà]|t[oô]i\s+l[aà]|g[oọ]i\s+cho)\s+(?:(?:anh|ch[iị]|ch[uú]|c[oô]|b[aá]c|em)\s+)?([A-Za-zÀ-ỹ]+(?:\s+[A-Za-zÀ-ỹ]+){0,2})/i,
    /\b((?:anh|ch[iị]|ch[uú]|c[oô])\s+[A-ZÀ-Ỹ][a-zà-ỹ]+(?:\s+[A-ZÀ-Ỹ][a-zà-ỹ]+)?)/,
    /(?:^|[,;.!?]\s*)((?:anh|ch[iị]|ch[uú]|c[oô])\s+[a-zà-ỹA-ZÀ-Ỹ]{2,15})(?=\s*(?:[,;.!?]|$|0|\+84|\bo\b|\bở\b|\btai\b|\btại\b|\bsdt\b|\bsđt\b|\bso\b|\bsố\b|\bnha\b|\bnhà\b))/i,
  ];

  for (const pattern of explicitPatterns) {
    const match = pattern.exec(rawText);
    if (match?.[1]) {
      const trimmed = match[1]
        .replace(/\b(?:o|ở|tai|tại|sdt|sđt|so|số|nha|nhà|can|cần|bi|bị|may|máy|tu|tủ|chieu|chiều|sang|sáng|hom|hôm|ngay|ngày)\b.*$/i, '')
        .trim();
      if (isPlausibleName(trimmed)) {
        return trimmed;
      }
    }
  }

  // Pattern with phone in same message: "Hùng 0907123456" or "Nguyễn Văn A - 0907123456"
  const beforePhone = /^([A-Za-zÀ-ỹ]+(?:\s+[A-Za-zÀ-ỹ]+){0,3})\s*[,:\-–]?\s*(?:\+?84|0)\d/.exec(
    rawText.trim(),
  );
  if (beforePhone?.[1] && isPlausibleName(beforePhone[1])) {
    return beforePhone[1].trim();
  }

  // When we explicitly asked for their name in booking flow and user sends a short name reply
  if (awaitingName) {
    const stripped = rawText
      .replace(/(?:\+?84|0)[\s.-]*\d(?:[\s.-]*\d){8,9}/g, '')
      .replace(/[,.\-–!?]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (isPlausibleName(stripped) && stripped.split(' ').length <= 4) {
      return stripped;
    }
  }

  return undefined;
}

function extractRoomArea(rawText: string): number | undefined {
  const m2Match = /(\d{1,3}(?:[.,]\d)?)\s*(?:m2|m²|met\s*vuong|mét\s*vuông)/i.exec(rawText);
  if (m2Match) {
    const val = Number.parseFloat(m2Match[1].replace(',', '.'));
    if (val >= 4 && val <= 300) return val;
  }
  const dimMatch = /(\d{1,2}(?:[.,]\d)?)\s*[x×*]\s*(\d{1,2}(?:[.,]\d)?)\s*(?:m\b|met|mét)?/i.exec(rawText);
  if (dimMatch && /phong|phòng|dien tich|diện tích|lap|lắp|ngua|ngựa|hp|btu/i.test(rawText)) {
    const a = Number.parseFloat(dimMatch[1].replace(',', '.'));
    const b = Number.parseFloat(dimMatch[2].replace(',', '.'));
    const area = Math.round(a * b * 10) / 10;
    if (area >= 4 && area <= 300) return area;
  }
  return undefined;
}

function extractPreferredTime(rawText: string, expanded: string): string | undefined {
  const patterns: Array<[RegExp, string | ((m: RegExpExecArray) => string)]> = [
    [/\b(?:sang|chieu|toi)\s+(?:hom nay|nay|mai|ngay mai|thu\s*[2-7]|chu nhat)\b/i, (m) => m[0]],
    [/\b(?:hom nay|ngay mai|sang mai|chieu mai|toi nay|chieu nay|sang nay|cuoi tuan|thu\s*[2-7]|chu nhat)\b/i, (m) => m[0]],
    [/\b(?:luc|sau|truoc|khoang)\s*\d{1,2}\s*(?:h|gio)(?:\s*\d{1,2})?(?:\s*(?:sang|trua|chieu|toi))?\b/i, (m) => m[0]],
  ];

  for (const [pattern, formatter] of patterns) {
    const m = pattern.exec(expanded);
    if (m) {
      const value = typeof formatter === 'function' ? formatter(m) : formatter;
      // Preserve Vietnamese accents if easily found in rawText, otherwise readable label
      const rawMatch = /\b(?:sáng|chiều|tối|hôm nay|ngày mai|cuối tuần|thứ\s*[2-7]|chủ nhật|(?:lúc|sau|trước|khoảng)\s*\d{1,2}\s*(?:h|giờ)[^\n,.]*)/i.exec(rawText);
      return (rawMatch?.[0] ?? value).trim().slice(0, 80);
    }
  }
  return undefined;
}

export function extractTurnSignals(
  rawMessage: string,
  currentSession: ChatSessionState,
  pagePath?: string,
  hasImage = false,
): TurnSignals {
  const normalized = normalizeVietnamese(rawMessage);
  const expanded = expandColloquialVietnamese(normalized);

  // Detect brand
  let detectedBrand: string | undefined;
  for (const brand of APPLIANCE_BRANDS) {
    if (brand.aliases.some((alias) => hasPhrase(expanded, alias))) {
      detectedBrand = brand.name;
      break;
    }
  }

  // Detect Cần Thơ district / ward
  let detectedDistrict: DistrictEntry | undefined;
  for (const district of CAN_THO_DISTRICTS) {
    if (district.aliases.some((alias) => hasPhrase(expanded, alias))) {
      detectedDistrict = district;
      break;
    }
  }

  // Detect out-of-area city (only if no Cần Thơ district was explicitly mentioned)
  let outOfAreaCity: string | undefined;
  if (!detectedDistrict && !hasPhrase(expanded, 'can tho')) {
    for (const loc of OUT_OF_AREA_LOCATIONS) {
      if (loc.aliases.some((alias) => hasPhrase(expanded, alias))) {
        outOfAreaCity = loc.name;
        break;
      }
    }
  }

  // Detect device
  let detectedDevice: ChatDevice | undefined;
  if (
    hasAnyPhrase(expanded, [
      'may nuoc nong tam',
      'may tam nong lanh',
      'binh nong lanh',
      'binh tam nong lanh',
      'may nuoc nong lanh tam',
      'may nuoc nong truc tiep',
      'may nuoc nong gian tiep',
      'elcb',
    ]) ||
    (hasAnyPhrase(expanded, ['may nuoc nong', 'nuoc nong lanh']) &&
      hasAnyPhrase(expanded, ['tam', 'nha tam', 'voi sen', 'truc tiep', 'gian tiep', 'chong giat']))
  ) {
    detectedDevice = 'water-heater';
  } else if (
    hasAnyPhrase(expanded, [
      'may nuoc uong',
      'cay nuoc nong lanh',
      'cay nuoc',
      'binh up',
      'binh am',
      'nuoc uong nong lanh',
    ])
  ) {
    detectedDevice = 'water-dispenser';
  } else if (
    hasAnyPhrase(expanded, [
      'tu lanh',
      'tu mat',
      'tu dong',
      'ngan mat',
      'ngan dong',
      'ngan da',
      'khong dong da',
    ])
  ) {
    detectedDevice = 'fridge';
  } else if (
    hasAnyPhrase(expanded, [
      'may giat',
      'long giat',
      'khong vat',
      'khong xa',
      'cua truoc',
      'cua tren',
      'long ngang',
      'long dung',
      'xa phong',
      'quan ao',
    ])
  ) {
    detectedDevice = 'washer';
  } else if (
    hasAnyPhrase(expanded, [
      'may lanh',
      'dan lanh',
      'dan nong',
      'nap gas',
      'thieu gas',
      'het gas',
      'xi gas',
      'ong dong',
      'may ngua',
      'hp',
      'btu',
    ])
  ) {
    detectedDevice = 'ac';
  } else if (
    hasAnyPhrase(expanded, [
      'dien nuoc',
      'ong nuoc',
      'voi nuoc',
      'voi sen',
      'bon rua',
      'lavabo',
      'bon cau',
      'van khoa',
      'o cam',
      'cong tac',
      'cau dao',
      'aptomat',
      'be ong',
      'xi ong',
      'may bom',
    ])
  ) {
    detectedDevice = 'plumbing';
  } else if (hasAnyPhrase(expanded, ['may nuoc nong', 'nuoc nong lanh'])) {
    detectedDevice = 'water-heater';
  }

  // Appliance subtype
  let detectedSubtype: string | undefined;
  if (hasAnyPhrase(expanded, ['cua truoc', 'long ngang', 'cua ngang'])) {
    detectedSubtype = 'cửa trước';
  } else if (hasAnyPhrase(expanded, ['cua tren', 'long dung', 'cua dung'])) {
    detectedSubtype = 'cửa trên';
  } else if (hasAnyPhrase(expanded, ['truc tiep'])) {
    detectedSubtype = 'trực tiếp';
  } else if (hasAnyPhrase(expanded, ['gian tiep'])) {
    detectedSubtype = 'gián tiếp';
  } else if (hasAnyPhrase(expanded, ['inverter'])) {
    detectedSubtype = 'Inverter';
  } else if (hasAnyPhrase(expanded, ['am tran'])) {
    detectedSubtype = 'âm trần';
  } else if (hasAnyPhrase(expanded, ['tu dung'])) {
    detectedSubtype = 'tủ đứng';
  } else if (hasAnyPhrase(expanded, ['side by side'])) {
    detectedSubtype = 'Side-by-side';
  }

  // Error code lookup using detected device/brand or remembered context
  const effectiveDeviceForCode = detectedDevice ?? currentSession.device;
  const effectiveBrandForCode = detectedBrand ?? currentSession.brand;
  const errorCodeMatch = findErrorCodeMatch(rawMessage, effectiveDeviceForCode, effectiveBrandForCode);
  if (!detectedDevice && errorCodeMatch && !errorCodeMatch.ambiguousDevices) {
    detectedDevice = errorCodeMatch.entry.device;
  }

  // Detect symptoms
  const detectedSymptoms: string[] = [];
  const addSymptom = (symptom: string) => {
    if (!detectedSymptoms.includes(symptom)) detectedSymptoms.push(symptom);
  };

  if (hasAnyPhrase(expanded, ['khong lanh', 'khong mat', 'yeu lanh', 'lanh yeu', 'kem lanh', 'pha hoi nong', 'chi thoi gio', 'khong du mat'])) {
    addSymptom('no-cooling');
  }
  if (hasAnyPhrase(expanded, ['chay nuoc', 'ro nuoc', 'nuoc chay', 'ro ri nuoc', 'tham nuoc', 'uot san', 'uot tuong'])) {
    addSymptom('water-leak');
  }
  if (hasAnyPhrase(expanded, ['dong tuyet', 'dong da', 'bam tuyet', 'dong bang'])) {
    addSymptom('ice-buildup');
  }
  if (hasAnyPhrase(expanded, ['mui hoi', 'co mui', 'hoi moc', 'mui am', 'mui kho chiu'])) {
    addSymptom('bad-odor');
  }
  if (hasAnyPhrase(expanded, ['bam can', 'can ban', 'dinh bui vai', 'giat khong sach', 'gioang ban'])) {
    addSymptom('residue');
  }
  if (hasAnyPhrase(expanded, ['keu to', 'keu lon', 'keu re re', 'tieng on', 'rung manh', 'rung lac', 'keu la', 'on qua'])) {
    addSymptom('noisy-vibration');
  }
  if (hasAnyPhrase(expanded, ['tu ngat', 'tu tat', 'nhay den', 'chop den', 'den timer', 'khong len nguon', 'mat nguon', 'khong vao dien'])) {
    addSymptom('power-shutoff');
  }
  if (hasAnyPhrase(expanded, ['khong vat', 'vat yeu', 'khong quay'])) {
    addSymptom('no-spin');
  }
  if (hasAnyPhrase(expanded, ['khong xa', 'nuoc khong thoat', 'dong nuoc', 'khong thoat nuoc'])) {
    addSymptom('no-drain');
  }
  if (hasAnyPhrase(expanded, ['khong cap nuoc', 'khong vao nuoc', 'nuoc vao yeu'])) {
    addSymptom('no-fill');
  }
  if (hasAnyPhrase(expanded, ['ket cua', 'khong mo cua', 'khong mo duoc cua', 'khoa cua'])) {
    addSymptom('door-locked');
  }
  if (hasAnyPhrase(expanded, ['khong dong da', 'ngan dong khong dong', 'tan da', 'kem dong'])) {
    addSymptom('no-freeze');
  }
  if (hasAnyPhrase(expanded, ['khong nong', 'nong yeu', 'khong lam nong', 'nuoc lanh ngat'])) {
    addSymptom('no-hot-water');
  }
  if (hasAnyPhrase(expanded, ['dan nong khong chay', 'dan nong khong quay', 'block khong chay', 'im re'])) {
    addSymptom('outdoor-not-running');
  }

  // Safety hazard detection (HIGHEST PRIORITY!)
  let safetyHazard: TurnSignals['safetyHazard'];
  if (hasAnyPhrase(expanded, ['mui khet', 'boc khoi', 'chay khet', 'tia lua', 'xet dien', 'no tu', 'chay o cam', 'chay day', 'chap dien', 'chap chay'])) {
    safetyHazard = 'electric-fire';
  } else if (hasAnyPhrase(expanded, ['giat dien', 'bi giat', 'te tay', 'ro dien', 'nhay chong giat', 'nhay elcb', 'elcb bao', 'bao chong giat'])) {
    safetyHazard = 'elcb-shock';
  } else if (
    hasAnyPhrase(expanded, ['chay nuoc', 'ro nuoc', 'nuoc chay']) &&
    hasAnyPhrase(expanded, ['o cam', 'o dien', 'cau dao', 'cb', 'aptomat', 'bang dien', 'phan dien'])
  ) {
    safetyHazard = 'water-electric';
  } else if (hasAnyPhrase(expanded, ['nhay cb', 'nhay at', 'nhay aptomat', 'sap cau dao', 'cup cau dao'])) {
    safetyHazard = 'elcb-shock';
  } else if (hasAnyPhrase(expanded, ['xi gas manh', 'mui gas', 'xi ga manh', 'ngui thay gas'])) {
    safetyHazard = 'gas-leak';
  } else if (hasAnyPhrase(expanded, ['be ong nuoc', 'vo ong nuoc', 'phun nuoc', 'chay nuoc manh', 'tran nuoc'])) {
    safetyHazard = 'water-burst';
  }

  // Detect intents
  const cleaning = hasAnyPhrase(expanded, [
    've sinh',
    'rua may',
    'xit rua',
    'bao duong',
    'bao tri',
    'dinh ky',
    'bao lau ve sinh',
    'lam sach long',
  ]);
  const gas = hasAnyPhrase(expanded, ['nap gas', 'thieu gas', 'het gas', 'xi gas', 'ro gas', 'gas may lanh', 'r32', 'r410a', 'r22']);
  const relocate = hasAnyPhrase(expanded, ['thao lap', 'thao do', 'thao may', 'di doi', 'doi may', 'chuyen nha', 'chuyen tro', 'chuyen phong', 'tra mat bang']);
  const install = hasAnyPhrase(expanded, ['lap dat', 'lap may', 'gan may', 'rap may', 'may moi', 'chon cong suat', 'may ngua', 'bao nhieu hp', 'may hp', 'ong dong cu']);
  const pricing = hasAnyPhrase(expanded, [
    'bao gia',
    'chi phi',
    'gia bao nhieu',
    'bao nhieu tien',
    'gia sua',
    'gia ve sinh',
    'gia lap',
    'gia thao',
    'gia nap gas',
    'bang gia',
    'ton bao nhieu',
    'phi kiem tra',
    'phi khao sat',
    'gia sao',
    'gia the nao',
    'gia ca',
    'cach bao gia',
  ]) || /\bgia\b/.test(expanded) && !/\bgia dinh\b|\bthoi gian\b/.test(expanded);

  const booking = hasAnyPhrase(expanded, [
    'dat lich',
    'hen lich',
    'hen tho',
    'goi tho',
    'book lich',
    'goi lai',
    'lien he lai',
    'tu van giup',
    'cho tho qua',
    'qua kiem tra',
    'den kiem tra',
    'kiem tra tai nha',
    'sua tai nha',
    'muon dat',
    'dang ky sua',
  ]);
  const warranty = hasAnyPhrase(expanded, ['bao hanh', 'ho tro sau sua', 'tem bao hanh']);
  const hours = hasAnyPhrase(expanded, [
    'gio lam viec',
    'may gio mo cua',
    'may gio dong cua',
    'thu 7',
    'chu nhat',
    'cuoi tuan',
    'ngay le',
    'ngoai gio',
    'buoi toi co lam',
    'hom nay co lam',
    'lam viec may gio',
  ]);
  const contact = hasAnyPhrase(expanded, ['so dien thoai', 'hotline', 'dia chi', 'tiem o dau', 'cua hang o dau', 'co so o dau', 'zalo', 'lien he']);
  const areaCheck =
    Boolean(detectedDistrict) ||
    Boolean(outOfAreaCity) ||
    hasAnyPhrase(expanded, ['khu vuc', 'o dau', 'co qua khong', 'co den khong', 'co phuc vu', 'co nhan sua o', 'can tho']);
  const energySaving = hasAnyPhrase(expanded, ['tiet kiem dien', 'hao dien', 'ton dien', 'tien dien', 'chinh nhiet do']);
  const process = hasAnyPhrase(expanded, ['quy trinh', 'cach lam viec', 'lam nhung gi', 'gom nhung hang muc nao']);
  const listServices = hasAnyPhrase(expanded, ['co nhung dich vu nao', 'dich vu gi', 'lam nhung gi', 'sua nhung gi', 'nhan sua gi']);

  const greeting =
    /^(?:xin chao|chao|chao ban|chao shop|chao ad|hi|hello|hey|alo|shop oi|ad oi|ban oi)(?:\s+(?:ban|shop|ad|minh nhat|tro ly))?$/.test(
      expanded,
    );
  const thanks =
    /^(?:cam on|cam on ban|cam on nhieu|cam on shop|thanks|thank you|tks|ok cam on|da cam on)/.test(
      expanded,
    ) && expanded.split(' ').length <= 8;
  const goodbye = /^(?:tam biet|bye|hen gap lai|chao nhe)$/.test(expanded);

  // Off-topic check (strictly conservative — only trigger when clearly unrelated & no appliance/service signal)
  const hasDomainSignal =
    Boolean(detectedDevice) ||
    Boolean(detectedBrand) ||
    Boolean(errorCodeMatch) ||
    detectedSymptoms.length > 0 ||
    cleaning ||
    gas ||
    install ||
    relocate ||
    pricing ||
    booking ||
    warranty ||
    hours ||
    contact ||
    areaCheck ||
    energySaving ||
    process ||
    listServices ||
    Boolean(safetyHazard);

  const offTopic =
    !hasDomainSignal &&
    hasAnyPhrase(expanded, [
      'thoi tiet',
      'bong da',
      'xo so',
      'chung khoan',
      'bitcoin',
      'crypto',
      'viet code',
      'lap trinh',
      'python',
      'javascript',
      'toan hoc',
      'bai tap',
      'dich tieng anh',
      'nau an',
      'cong thuc mon an',
      'tu vi',
      'boi toan',
      'chinh tri',
      'gia vang',
      'ti gia',
    ]);

  // Infer specific serviceSlug
  let detectedServiceSlug: string | undefined;
  const effectiveDevice = detectedDevice ?? currentSession.device;
  if (effectiveDevice === 'ac' || (!effectiveDevice && (cleaning || gas || install || relocate))) {
    if (relocate) detectedServiceSlug = 'thao-di-doi-may-lanh';
    else if (install && !detectedSymptoms.length) detectedServiceSlug = 'lap-dat-may-lanh';
    else if (cleaning && detectedDevice !== 'washer' && !detectedSymptoms.some((s) => s !== 'bad-odor' && s !== 'water-leak')) {
      detectedServiceSlug = 've-sinh-may-lanh';
    } else if (effectiveDevice === 'ac' || gas) {
      detectedServiceSlug = 'sua-may-lanh';
    }
  }
  if (effectiveDevice === 'washer') {
    if (cleaning || (detectedSymptoms.includes('bad-odor') || detectedSymptoms.includes('residue')) && !detectedSymptoms.some((s) => ['no-spin', 'no-drain', 'no-fill', 'door-locked', 'noisy-vibration', 'power-shutoff'].includes(s))) {
      detectedServiceSlug = 've-sinh-may-giat';
    } else {
      detectedServiceSlug = 'sua-may-giat';
    }
  } else if (effectiveDevice === 'fridge') {
    detectedServiceSlug = 'sua-tu-lanh';
  } else if (effectiveDevice === 'plumbing') {
    detectedServiceSlug = 'sua-dien-nuoc';
  } else if (effectiveDevice === 'water-dispenser') {
    detectedServiceSlug = 'sua-lap-may-nuoc-uong-nong-lanh';
  } else if (effectiveDevice === 'water-heater') {
    detectedServiceSlug = 'sua-lap-may-nuoc-nong-lanh-tam';
  }

  const customerPhone = extractVietnamesePhone(rawMessage);
  const awaitingName =
    currentSession.diagnosticStep === 'booking-collect-info' &&
    Boolean(currentSession.customerPhone || customerPhone) &&
    !currentSession.customerName;
  const customerName = extractCustomerName(rawMessage, awaitingName);
  const preferredTime = extractPreferredTime(rawMessage, expanded);
  const roomAreaM2 = extractRoomArea(rawMessage);

  // Page context fallback for serviceSlug / device if nothing mentioned yet
  const pageCtx = parsePageContext(pagePath);
  if (!detectedDevice && !currentSession.device && pageCtx.device) {
    // Do not overwrite explicit off-topic or greeting; only store for context-aware replies
  }

  return {
    rawMessage,
    normalized,
    expanded,
    hasImage,
    detectedDevice,
    detectedServiceSlug,
    detectedBrand,
    detectedSubtype,
    errorCodeMatch,
    detectedSymptoms,
    detectedDistrict,
    outOfAreaCity,
    roomAreaM2,
    customerPhone,
    customerName,
    preferredTime,
    safetyHazard,
    intents: {
      greeting,
      thanks,
      goodbye,
      booking,
      pricing,
      warranty,
      hours,
      contact,
      areaCheck,
      cleaning,
      gas,
      install,
      relocate,
      energySaving,
      process,
      listServices,
      offTopic,
    },
  };
}

export function mergeSessionState(
  prev: ChatSessionState | undefined,
  signals: TurnSignals,
  pagePath?: string,
): ChatSessionState {
  const base: ChatSessionState = { ...(prev ?? {}) };
  const pageCtx = parsePageContext(pagePath);

  // If user switches to a completely different appliance, reset device-specific diagnostic state
  if (signals.detectedDevice && base.device && signals.detectedDevice !== base.device) {
    base.device = signals.detectedDevice;
    base.serviceSlug = signals.detectedServiceSlug;
    base.brand = signals.detectedBrand;
    base.applianceSubtype = signals.detectedSubtype;
    base.errorCode = signals.errorCodeMatch?.entry.code;
    base.symptoms = [...signals.detectedSymptoms];
    base.diagnosticStep = 'idle';
  } else {
    if (signals.detectedDevice) base.device = signals.detectedDevice;
    if (signals.detectedServiceSlug) base.serviceSlug = signals.detectedServiceSlug;
    if (signals.detectedBrand) base.brand = signals.detectedBrand;
    if (signals.detectedSubtype) base.applianceSubtype = signals.detectedSubtype;
    if (signals.errorCodeMatch) base.errorCode = signals.errorCodeMatch.entry.code;
    if (signals.detectedSymptoms.length > 0) {
      base.symptoms = [...new Set([...(base.symptoms ?? []), ...signals.detectedSymptoms])].slice(-8);
    }
  }

  // Apply page context gently if session doesn't yet have device/service/district
  if (!base.serviceSlug && pageCtx.serviceSlug && !signals.intents.offTopic) {
    base.serviceSlug = pageCtx.serviceSlug;
    if (!base.device && pageCtx.device) base.device = pageCtx.device;
  }
  if (signals.detectedDistrict) {
    base.district = signals.detectedDistrict.name;
  } else if (!base.district && pageCtx.districtName) {
    base.district = pageCtx.districtName;
  }

  if (signals.roomAreaM2) base.roomAreaM2 = signals.roomAreaM2;
  if (signals.customerName) base.customerName = signals.customerName;
  if (signals.customerPhone) {
    if (base.submittedPhone && base.submittedPhone !== signals.customerPhone) {
      base.consultationSubmitted = false;
    }
    base.customerPhone = signals.customerPhone;
  }
  if (signals.preferredTime) base.preferredTime = signals.preferredTime;

  return base;
}

const SYMPTOM_LABELS: Record<string, string> = {
  'no-cooling': 'không lạnh / lạnh yếu',
  'water-leak': 'chảy nước / rò nước',
  'ice-buildup': 'đóng tuyết',
  'bad-odor': 'có mùi hôi',
  residue: 'bám cặn bẩn',
  'noisy-vibration': 'kêu to / rung mạnh',
  'power-shutoff': 'tự ngắt / nháy đèn / mất nguồn',
  'no-spin': 'không vắt',
  'no-drain': 'không xả nước',
  'no-fill': 'không cấp nước',
  'door-locked': 'kẹt / lỗi khóa cửa',
  'no-freeze': 'không đông đá',
  'no-hot-water': 'không nóng',
  'outdoor-not-running': 'dàn nóng / block không chạy',
};

export function buildConsultationNotes(
  session: ChatSessionState,
  history: ChatHistoryItem[],
  snapshot: KnowledgeSnapshot,
  pagePath?: string,
): string {
  const parts: string[] = ['[Chat AI]'];
  const service = snapshot.services.find((s) => s.slug === session.serviceSlug);
  if (service) parts.push(`Dịch vụ: ${service.name}`);
  else if (session.device) parts.push(`Thiết bị: ${deviceToVietnameseName(session.device)}`);

  if (session.brand || session.applianceSubtype) {
    parts.push(
      `Loại/Hãng: ${[session.brand, session.applianceSubtype].filter(Boolean).join(' ')}`,
    );
  }
  if (session.errorCode) parts.push(`Mã lỗi: ${session.errorCode}`);
  if (session.symptoms?.length) {
    const readable = session.symptoms.map((s) => SYMPTOM_LABELS[s] ?? s).join(', ');
    parts.push(`Tình trạng: ${readable}`);
  }
  if (session.roomAreaM2) parts.push(`Diện tích phòng: ~${session.roomAreaM2}m²`);
  if (session.district) parts.push(`Khu vực: ${session.district}, Cần Thơ`);
  if (session.preferredTime) parts.push(`Khung giờ mong muốn: ${session.preferredTime}`);
  if (pagePath && pagePath !== '/') parts.push(`Trang xem: ${pagePath}`);

  const recentUserMessages = history
    .filter((m) => m.role === 'user')
    .slice(-4)
    .map((m) => m.content.trim())
    .filter(Boolean)
    .join(' | ');
  if (recentUserMessages) {
    parts.push(`Khách nhắn: ${recentUserMessages}`);
  }

  return parts.join(' • ').slice(0, 1450);
}

function getServiceBySlug(snapshot: KnowledgeSnapshot, slug?: string): KnowledgeService | undefined {
  if (!slug) return undefined;
  return snapshot.services.find((s) => s.slug === slug);
}

function recommendAcHorsepower(areaM2: number): string {
  if (areaM2 <= 15) return 'khoảng 1 HP (9.000 BTU)';
  if (areaM2 <= 20) return 'khoảng 1.5 HP (12.000 BTU)';
  if (areaM2 <= 30) return 'khoảng 2 HP (18.000 BTU)';
  if (areaM2 <= 40) return 'khoảng 2.5 HP (24.000 BTU)';
  return 'từ 2.5 HP trở lên hoặc chia nhiều máy tùy bố trí không gian';
}

function buildContextSummaryLine(session: ChatSessionState): string {
  const bits: string[] = [];
  if (session.device) {
    const label = [deviceToVietnameseName(session.device), session.brand, session.applianceSubtype]
      .filter(Boolean)
      .join(' ');
    bits.push(label);
  }
  if (session.errorCode) bits.push(`mã lỗi ${session.errorCode}`);
  if (session.symptoms?.length) {
    bits.push(
      session.symptoms
        .slice(0, 2)
        .map((s) => SYMPTOM_LABELS[s] ?? s)
        .join(', '),
    );
  }
  if (session.district) bits.push(`khu vực ${session.district}`);
  return bits.join(' · ');
}

function appendSupplementalNotes(
  baseReply: string,
  signals: TurnSignals,
  session: ChatSessionState,
  snapshot: KnowledgeSnapshot,
  skip: { area?: boolean; hours?: boolean; pricing?: boolean; image?: boolean } = {},
): string {
  const extras: string[] = [];

  if (!skip.area && signals.detectedDistrict && !baseReply.includes(signals.detectedDistrict.name)) {
    extras.push(
      signals.detectedDistrict.tier === 'priority'
        ? `Minh Nhật có hỗ trợ tận nơi tại ${signals.detectedDistrict.name}, Cần Thơ.`
        : `Tại ${signals.detectedDistrict.name}, Cần Thơ, Minh Nhật sắp xếp lịch hẹn theo tuyến — bạn gửi địa chỉ cụ thể để xác nhận khung giờ sớm nhé.`,
    );
  }

  if (!skip.hours && signals.intents.hours && !baseReply.includes(snapshot.workHours)) {
    extras.push(
      `Minh Nhật làm việc ${snapshot.workDays} (${snapshot.workHours}), có nhận lịch Thứ 7 và Chủ nhật.`,
    );
  }

  if (!skip.pricing && signals.intents.pricing && !baseReply.toLowerCase().includes('báo giá')) {
    extras.push(
      'Về chi phí: kỹ thuật viên sẽ kiểm tra thực tế, báo rõ nguyên nhân và mức giá trước khi làm — bạn đồng ý mới tiến hành.',
    );
  }

  if (!skip.image && signals.hasImage) {
    extras.push(
      'Mình đã nhận ảnh bạn gửi. Để kỹ thuật viên xem rõ ảnh gốc (nhãn model, mã lỗi hoặc vị trí thực tế), bạn cũng có thể gửi thêm qua mục Kết nối kỹ thuật viên bên dưới.',
    );
  }

  if (extras.length === 0) return baseReply;
  return `${baseReply}\n\n${extras.join('\n')}`;
}

export function generateDeterministicReply(params: {
  history: ChatHistoryItem[];
  session?: ChatSessionState;
  pagePath?: string;
  hasImage?: boolean;
  snapshot: KnowledgeSnapshot;
  consultationAlreadySavedNow?: boolean;
  consultationSaveError?: boolean;
}): DeterministicReplyResult {
  const { history, pagePath, hasImage = false, snapshot } = params;
  const lastUserTurn = [...history].reverse().find((m) => m.role === 'user');
  const rawMessage = lastUserTurn?.content?.trim() ?? '';

  const prevSession = params.session ?? {};
  const signals = extractTurnSignals(rawMessage, prevSession, pagePath, hasImage);
  const session = mergeSessionState(prevSession, signals, pagePath);

  // Determine whether this turn has enough info to submit a real consultation lead
  const wantsBookingOrProvidedContact =
    Boolean(signals.customerPhone) ||
    signals.intents.booking ||
    prevSession.diagnosticStep === 'booking-collect-info';

  const hasValidNewLead =
    wantsBookingOrProvidedContact &&
    Boolean(session.customerPhone) &&
    Boolean(session.customerName) &&
    (!session.consultationSubmitted || session.submittedPhone !== session.customerPhone);

  let reply = '';
  let quickReplies: [string, string] = ['Đặt lịch kiểm tra tại nhà', 'Cách báo giá & bảo hành'];
  let nextStep: ChatDiagnosticStep = session.diagnosticStep ?? 'idle';
  let safetyAlert = false;

  // 1. SAFETY EMERGENCY TRIAGE (ALWAYS FIRST!)
  if (signals.safetyHazard) {
    safetyAlert = true;
    nextStep = 'idle';
    if (signals.safetyHazard === 'electric-fire') {
      reply =
        'Cảnh báo an toàn: Khi thiết bị có mùi khét, bốc khói, xẹt tia lửa hoặc nghi chập điện:\n' +
        '1. Dừng sử dụng ngay và chỉ ngắt CB/cầu dao tại vị trí khô ráo, an toàn.\n' +
        '2. Không chạm tay ướt vào vỏ máy, không tự mở nắp và không cố bật lại để thử.\n' +
        `Bạn nên gọi ngay hotline ${snapshot.phoneDisplay} hoặc nhắn Zalo (Kết nối kỹ thuật viên bên dưới) để được hỗ trợ kiểm tra sớm.`;
      quickReplies = ['Đặt lịch kiểm tra gấp', 'Khu vực hỗ trợ Cần Thơ'];
    } else if (signals.safetyHazard === 'elcb-shock') {
      reply =
        'Lưu ý an toàn quan trọng: Khi máy bị tê/rò điện hoặc nhảy CB/bộ chống giật ELCB, tuyệt đối KHÔNG bấm reset hay bật lại nhiều lần để dùng tiếp.\n' +
        'Hãy ngắt nguồn điện tại vị trí khô ráo và giữ khoảng cách với vùng ẩm ướt. Kỹ thuật viên cần đo kiểm cách điện, dây tiếp địa và mạch bảo vệ trước khi sử dụng lại.\n' +
        `Bạn có thể để lại tên + SĐT + khu vực Cần Thơ ngay tại đây hoặc gọi ${snapshot.phoneDisplay} để Minh Nhật ưu tiên kiểm tra.`;
      quickReplies = ['Đặt lịch kiểm tra ngay', 'Giờ làm việc Minh Nhật'];
    } else if (signals.safetyHazard === 'water-electric') {
      reply =
        'An toàn trước tiên: Nếu nước đang chảy gần ổ cắm, công tắc hoặc phần điện, hãy tắt thiết bị và chỉ ngắt nguồn tại cầu dao ở chỗ khô ráo (không chạm tay ướt), đồng thời di chuyển đồ điện khỏi vùng rò.\n' +
        'Không tự tháo vỏ hay chọc vật cứng vào ống. Bạn cho mình biết thiết bị và khu vực tại Cần Thơ để sắp xếp thợ kiểm tra sớm nhé.';
      quickReplies = ['Đặt lịch kiểm tra tại nhà', 'Kết nối kỹ thuật viên'];
    } else if (signals.safetyHazard === 'gas-leak') {
      reply =
        'Lưu ý an toàn: Nếu nghi xì gas mạnh ở máy lạnh, hãy tắt máy lạnh, mở thoáng cửa phòng và không tự mở van hay kiểm tra bằng lửa.\n' +
        'Kỹ thuật viên cần kiểm tra mối nối, thử kín và xử lý điểm rò bằng thiết bị chuyên dụng. Bạn nhắn tên, SĐT và khu vực Cần Thơ hoặc gọi ' +
        `${snapshot.phoneDisplay} để được hỗ trợ sớm nhé.`;
      quickReplies = ['Đặt lịch kiểm tra ngay', 'Quy trình kiểm tra gas'];
    } else {
      // water-burst
      reply =
        'Để tránh ngập và hư hại đồ đạc, bạn hãy khóa ngay van nước tổng của khu vực bị rò và ngắt nguồn điện nếu nước chảy gần ổ cắm/thiết bị điện.\n' +
        'Bạn cho mình biết vị trí rò (đường ống nổi hay âm tường) và khu vực tại Cần Thơ để kỹ thuật viên chuẩn bị dụng cụ kiểm tra nhé.';
      quickReplies = ['Đặt lịch sửa điện nước', 'Đường ống nổi hay âm tường'];
    }

    session.diagnosticStep = nextStep;
    return {
      reply: appendSupplementalNotes(reply, signals, session, snapshot, { image: false }),
      quickReplies: normalizeQuickReplies(quickReplies),
      session,
      signals,
      shouldSubmitConsultation: hasValidNewLead,
      safetyAlert,
      matchedServiceSlug: session.serviceSlug,
      matchedErrorCode: session.errorCode,
    };
  }

  // 2. CONSULTATION SAVED CONFIRMATION / LEAD CAPTURE FLOW
  if (params.consultationAlreadySavedNow) {
    session.consultationSubmitted = true;
    session.submittedPhone = session.customerPhone;
    session.diagnosticStep = 'idle';
    const summary = buildContextSummaryLine(session);
    reply =
      `Mình đã ghi nhận yêu cầu hỗ trợ của ${session.customerName} (${session.customerPhone}) thành công!\n` +
      (summary ? `Thông tin đính kèm cho kỹ thuật viên: ${summary}` + (session.preferredTime ? ` · khung giờ ${session.preferredTime}` : '') + '.\n' : '') +
      `Nhân viên Điện Lạnh Minh Nhật sẽ gọi lại xác nhận lịch trong thời gian sớm nhất. Nếu cần gấp, bạn có thể gọi trực tiếp ${snapshot.phoneDisplay} hoặc bấm Kết nối kỹ thuật viên bên dưới.`;
    quickReplies = ['Cách chuẩn bị trước khi thợ đến', 'Chính sách bảo hành'];
    return {
      reply,
      quickReplies: normalizeQuickReplies(quickReplies),
      session,
      signals,
      shouldSubmitConsultation: false,
      safetyAlert: false,
      matchedServiceSlug: session.serviceSlug,
      matchedErrorCode: session.errorCode,
    };
  }

  if (params.consultationSaveError && session.customerPhone && session.customerName) {
    session.diagnosticStep = 'idle';
    reply =
      `Mình đã ghi nhận thông tin của ${session.customerName} (${session.customerPhone}), nhưng hệ thống đặt lịch tạm thời chưa đồng bộ được.\n` +
      `Để được xếp lịch nhanh không bị gián đoạn, bạn vui lòng gọi trực tiếp hotline ${snapshot.phoneDisplay} hoặc bấm Kết nối kỹ thuật viên (Zalo) bên dưới nhé.`;
    quickReplies = ['Giờ làm việc Minh Nhật', 'Khu vực phục vụ Cần Thơ'];
    return {
      reply,
      quickReplies: normalizeQuickReplies(quickReplies),
      session,
      signals,
      shouldSubmitConsultation: false,
      safetyAlert: false,
      matchedServiceSlug: session.serviceSlug,
      matchedErrorCode: session.errorCode,
    };
  }

  // User gave a phone number but missing name -> ask briefly for name to complete lead registration
  if (signals.customerPhone && !session.customerName) {
    session.diagnosticStep = 'booking-collect-info';
    const summary = buildContextSummaryLine(session);
    reply =
      `Mình đã nhận số điện thoại ${signals.customerPhone}` +
      (summary ? ` (${summary})` : '') +
      '.\nBạn cho mình xin tên để xưng hô' +
      (session.district ? '' : ' và khu vực/phường tại Cần Thơ') +
      ' để mình chuyển ngay cho kỹ thuật viên Minh Nhật gọi lại xác nhận lịch nhé!';
    quickReplies = ['Cần hỗ trợ hôm nay', 'Cách báo giá & bảo hành'];
    return {
      reply,
      quickReplies: normalizeQuickReplies(quickReplies),
      session,
      signals,
      shouldSubmitConsultation: false,
      safetyAlert: false,
      matchedServiceSlug: session.serviceSlug,
      matchedErrorCode: session.errorCode,
    };
  }

  // If this turn just completed name + phone (when called directly in local fallback mode before DB submit)
  if (hasValidNewLead) {
    session.diagnosticStep = 'idle';
    const summary = buildContextSummaryLine(session);
    reply =
      `Mình đã nhận thông tin đặt lịch của ${session.customerName} (${session.customerPhone})` +
      (summary ? ` — ${summary}` : '') +
      (session.preferredTime ? ` · khung giờ ${session.preferredTime}` : '') +
      `.\nNhân viên Điện Lạnh Minh Nhật sẽ gọi lại xác nhận lịch sớm nhất. Nếu cần gấp, bạn có thể gọi ${snapshot.phoneDisplay} hoặc nhắn Zalo bên dưới nhé.`;
    quickReplies = ['Cách chuẩn bị trước khi thợ đến', 'Chính sách bảo hành'];
    return {
      reply,
      quickReplies: normalizeQuickReplies(quickReplies),
      session,
      signals,
      shouldSubmitConsultation: true,
      safetyAlert: false,
      matchedServiceSlug: session.serviceSlug,
      matchedErrorCode: session.errorCode,
    };
  }

  // 3. OUT-OF-AREA CLARIFICATION
  if (signals.outOfAreaCity) {
    reply =
      `Hiện Điện Lạnh Minh Nhật tập trung phục vụ tận nơi tại TP. Cần Thơ (trọng tâm ${snapshot.priorityDistricts.join(', ')} và sắp xếp lịch theo tuyến tại ${snapshot.scheduledDistricts.join(', ')}).\n` +
      `Với khu vực ${signals.outOfAreaCity}, bạn vui lòng gọi ${snapshot.phoneDisplay} hoặc nhắn Zalo để kiểm tra xem tuyến kỹ thuật có hỗ trợ được hay không. Mình vẫn sẵn sàng tư vấn cách kiểm tra lỗi thiết bị giúp bạn nhé!`;
    quickReplies = ['Tư vấn lỗi thiết bị', 'Khu vực phục vụ Cần Thơ'];
    return {
      reply,
      quickReplies: normalizeQuickReplies(quickReplies),
      session,
      signals,
      shouldSubmitConsultation: false,
      safetyAlert: false,
      matchedServiceSlug: session.serviceSlug,
    };
  }

  // 4. ERROR-CODE DIAGNOSIS (HIGH ACCURACY!)
  if (signals.errorCodeMatch) {
    const { entry, ambiguousDevices } = signals.errorCodeMatch;
    const brandText = session.brand
      ? session.brand
      : entry.brands.join('/');
    const deviceLabel = deviceToVietnameseName(entry.device);

    if (ambiguousDevices && ambiguousDevices.length > 1 && !session.device) {
      reply =
        `Mã lỗi ${entry.code} xuất hiện trên nhiều loại thiết bị khác nhau (như ${ambiguousDevices.map(deviceToVietnameseName).join(', ')}).\n` +
        `Với ${deviceLabel} ${brandText}, mã ${entry.code} thường liên quan: ${entry.meaning}\n` +
        `Bạn cho mình biết chính xác là thiết bị gì và hãng nào để mình tư vấn sát hơn nhé.`;
      quickReplies = ['Máy lạnh báo lỗi', 'Máy giặt báo lỗi'];
    } else {
      reply =
        `Trên ${deviceLabel} ${brandText}, mã lỗi ${entry.code} thường liên quan đến: ${entry.meaning}\n` +
        `Bước kiểm tra an toàn: ${entry.safeCheck}\n` +
        'Lưu ý: Mã lỗi giúp khoanh vùng nhóm nguyên nhân, kỹ thuật viên vẫn cần đo kiểm thực tế để xác định chính xác trước khi báo phương án xử lý.';
      quickReplies = ['Đặt lịch kiểm tra tại nhà', 'Cách báo giá trước khi sửa'];
    }
    session.diagnosticStep = 'idle';
    return {
      reply: appendSupplementalNotes(reply, signals, session, snapshot),
      quickReplies: normalizeQuickReplies(quickReplies),
      session,
      signals,
      shouldSubmitConsultation: false,
      safetyAlert: false,
      matchedServiceSlug: session.serviceSlug,
      matchedErrorCode: entry.code,
    };
  }

  // 5. EXPLICIT BOOKING REQUEST (without phone yet)
  if (
    signals.intents.booking &&
    !signals.detectedSymptoms.length &&
    !signals.intents.pricing &&
    !signals.intents.cleaning &&
    !signals.intents.relocate &&
    !signals.intents.install
  ) {
    session.diagnosticStep = 'booking-collect-info';
    const summary = buildContextSummaryLine(session);
    reply =
      (summary ? `Mình đã ghi nhận thông tin: ${summary}.\n` : '') +
      'Để đặt lịch kiểm tra tận nơi tại Cần Thơ, bạn chỉ cần nhắn tại đây:\n' +
      '• Họ tên & số điện thoại\n' +
      (session.district ? '' : '• Phường/quận tại Cần Thơ\n') +
      (session.device ? '' : '• Thiết bị & tình trạng đang gặp\n') +
      '• Khung giờ thuận tiện (Minh Nhật làm việc 7:30 – 20:00, T2 – CN)\n' +
      `Hoặc gọi nhanh ${snapshot.phoneDisplay} / bấm Kết nối kỹ thuật viên bên dưới nhé.`;
    quickReplies = ['Cách báo giá & bảo hành', 'Khu vực phục vụ Cần Thơ'];
    return {
      reply: appendSupplementalNotes(reply, signals, session, snapshot, { hours: true, area: true }),
      quickReplies: normalizeQuickReplies(quickReplies),
      session,
      signals,
      shouldSubmitConsultation: false,
      safetyAlert: false,
      matchedServiceSlug: session.serviceSlug,
    };
  }

  // 6. MULTI-TURN DIAGNOSTIC FOLLOW-UPS (contextual continuation)
  const prevStep = prevSession.diagnosticStep ?? 'idle';

  // 6a. AC Airflow Follow-up
  if (prevStep === 'ac-airflow') {
    const noAirflow = hasAnyPhrase(signals.expanded, [
      'khong co gio',
      'gio yeu',
      'khong thoi gio',
      'khong ra gio',
      'quat khong quay',
      'im re',
    ]);
    const hasAirflow = hasAnyPhrase(signals.expanded, [
      'co gio',
      'van co gio',
      'gio manh',
      'gio binh thuong',
      'co thoi gio',
      'khong mat',
    ]);
    if (noAirflow) {
      session.diagnosticStep = 'idle';
      reply =
        'Nếu máy không thổi gió hoặc gió rất yếu, bạn thử kiểm tra tốc độ quạt (Fan) trên remote và xem lưới lọc dàn lạnh có bám bụi dày không nhé.\n' +
        'Nếu lưới lọc sạch mà quạt vẫn không quay hoặc quay rất chậm, hãy tắt máy để tránh nóng mô-tơ/bo mạch và hẹn kỹ thuật viên kiểm tra quạt, tụ và nguồn điện.';
      quickReplies = ['Đặt lịch kiểm tra tại nhà', 'Cách báo giá trước khi sửa'];
      return {
        reply: appendSupplementalNotes(reply, signals, session, snapshot),
        quickReplies: normalizeQuickReplies(quickReplies),
        session,
        signals,
        shouldSubmitConsultation: false,
        safetyAlert: false,
        matchedServiceSlug: 'sua-may-lanh',
      };
    }
    if (hasAirflow) {
      session.diagnosticStep = 'ac-outdoor';
      reply =
        'Bạn kiểm tra nhanh 2 điểm này giúp mình nhé:\n' +
        '1. Remote đang ở chế độ Cool (biểu tượng bông tuyết), khoảng 24–26°C, không phải chế độ Fan/Dry.\n' +
        '2. Quan sát từ vị trí an toàn xem dàn nóng ngoài trời có chạy quạt không, hoặc mặt dàn lạnh có bị bám tuyết không?';
      quickReplies = ['Dàn nóng không chạy', 'Dàn nóng vẫn chạy bình thường'];
      return {
        reply: appendSupplementalNotes(reply, signals, session, snapshot),
        quickReplies: normalizeQuickReplies(quickReplies),
        session,
        signals,
        shouldSubmitConsultation: false,
        safetyAlert: false,
        matchedServiceSlug: 'sua-may-lanh',
      };
    }
  }

  // 6b. AC Outdoor Unit Follow-up
  if (prevStep === 'ac-outdoor') {
    if (
      hasAnyPhrase(signals.expanded, ['khong chay', 'khong quay', 'im re', 'tat', 'ngat'])
    ) {
      session.diagnosticStep = 'idle';
      reply =
        'Dàn nóng không chạy thường liên quan đến nguồn cấp ra dàn nóng, tụ khởi động (máy thường), cảm biến hoặc bo mạch điều khiển (máy Inverter).\n' +
        'Bạn nên tắt máy, không bật tắt liên tục và để kỹ thuật viên đo điện áp, kiểm tra dàn nóng rồi báo rõ phương án trước khi sửa nhé.';
      quickReplies = ['Đặt lịch kiểm tra tại nhà', 'Cách báo giá trước khi sửa'];
      return {
        reply: appendSupplementalNotes(reply, signals, session, snapshot),
        quickReplies: normalizeQuickReplies(quickReplies),
        session,
        signals,
        shouldSubmitConsultation: false,
        safetyAlert: false,
        matchedServiceSlug: 'sua-may-lanh',
      };
    }
    if (hasAnyPhrase(signals.expanded, ['van chay', 'co chay', 'binh thuong', 'dong tuyet', 'bam tuyet'])) {
      session.diagnosticStep = 'idle';
      reply =
        'Dàn nóng vẫn chạy nhưng phòng không mát (hoặc có bám tuyết) thường do dàn lạnh/dàn nóng quá bẩn giải nhiệt kém, thiếu gas/rò rỉ mạch lạnh, hoặc block chạy yếu.\n' +
        'Trường hợp này cần kỹ thuật viên đo áp suất, kiểm tra dàn nóng/dàn lạnh thực tế để phân biệt rõ giữa vệ sinh hay xử lý rò rỉ/sửa chữa trước khi báo giá.';
      quickReplies = ['Đặt lịch kiểm tra tại nhà', 'Bao lâu nên vệ sinh máy?'];
      return {
        reply: appendSupplementalNotes(reply, signals, session, snapshot),
        quickReplies: normalizeQuickReplies(quickReplies),
        session,
        signals,
        shouldSubmitConsultation: false,
        safetyAlert: false,
        matchedServiceSlug: 'sua-may-lanh',
      };
    }
  }

  // 6c. AC Water Leak Source Follow-up
  if (prevStep === 'ac-leak-source') {
    if (hasAnyPhrase(signals.expanded, ['mat truoc', 'dan lanh', 'cua gio', 'chay tong tong'])) {
      session.diagnosticStep = 'idle';
      reply =
        'Nước nhỏ trực tiếp từ mặt trước dàn lạnh thường do máng nước hoặc ống thoát bị nghẹt bụi bẩn, lưới lọc bám dày gây đóng tuyết tan ra, hoặc máy bị nghiêng.\n' +
        'Dịch vụ phù hợp trước tiên là vệ sinh máy lạnh kết hợp thông kiểm tra đường thoát nước; nếu nghiêng máy hoặc hỏng linh kiện, thợ sẽ báo rõ sau khi kiểm tra.';
      quickReplies = ['Đặt lịch vệ sinh & kiểm tra', 'Cách báo giá trước khi làm'];
      return {
        reply: appendSupplementalNotes(reply, signals, session, snapshot),
        quickReplies: normalizeQuickReplies(quickReplies),
        session,
        signals,
        shouldSubmitConsultation: false,
        safetyAlert: false,
        matchedServiceSlug: 've-sinh-may-lanh',
      };
    }
    if (hasAnyPhrase(signals.expanded, ['duong ong', 'ong dong', 'tuong', 'ngoai tuong', 'moi lap'])) {
      session.diagnosticStep = 'idle';
      reply =
        'Nước rò dọc đường ống hoặc trên tường thường liên quan đến lớp bảo ôn (gen cách nhiệt) bị hở/rách gây đọng sương, độ dốc ống thoát nước chưa đạt, hoặc mối nối ống bị lỏng.\n' +
        'Bạn nên chụp lại vị trí nước rò để kỹ thuật viên khảo sát đường ống và thống nhất cách xử lý triệt để trước khi làm nhé.';
      quickReplies = ['Đặt lịch kiểm tra đường ống', 'Cách báo giá trước khi làm'];
      return {
        reply: appendSupplementalNotes(reply, signals, session, snapshot),
        quickReplies: normalizeQuickReplies(quickReplies),
        session,
        signals,
        shouldSubmitConsultation: false,
        safetyAlert: false,
        matchedServiceSlug: 'sua-may-lanh',
      };
    }
  }

  // 6d. Washer No-Spin Drain Check Follow-up
  if (prevStep === 'washer-drain-check') {
    if (hasAnyPhrase(signals.expanded, ['dong nuoc', 'con nuoc', 'chua xa', 'khong xa', 'nuoc van con'])) {
      session.diagnosticStep = 'idle';
      reply =
        'Khi nước vẫn đọng trong lồng, máy giặt sẽ tự động không chuyển sang chu trình vắt để bảo vệ động cơ.\n' +
        'Bạn có thể kiểm tra ống xả phía sau xem có bị gập/nghẹt không. Nếu ống thông thoáng mà nước vẫn không thoát, khả năng cao liên quan lọc cặn, bơm xả/van xả hoặc cảm biến mực nước — cần thợ kiểm tra trực tiếp nhé.';
      quickReplies = ['Đặt lịch sửa máy giặt', 'Cách báo giá trước khi sửa'];
      return {
        reply: appendSupplementalNotes(reply, signals, session, snapshot),
        quickReplies: normalizeQuickReplies(quickReplies),
        session,
        signals,
        shouldSubmitConsultation: false,
        safetyAlert: false,
        matchedServiceSlug: 'sua-may-giat',
      };
    }
    if (hasAnyPhrase(signals.expanded, ['xa het', 'het nuoc', 'khong con nuoc', 'kho'])) {
      session.diagnosticStep = 'idle';
      reply =
        'Nếu máy đã xả hết nước nhưng vẫn không vắt, bạn thử kiểm tra xem quần áo có bị dồn lệch về một phía không và cửa/nắp máy đã đóng sát chưa.\n' +
        'Nếu dàn đều đồ mà máy vẫn đứng hoặc báo lỗi, nguyên nhân có thể nằm ở công tắc cửa, dây curoa (máy truyền động gián tiếp), cảm biến cân bằng hoặc bo điều khiển. Minh Nhật có thể đến kiểm tra và báo giá trước khi sửa.';
      quickReplies = ['Đặt lịch sửa máy giặt', 'Máy có hiển thị mã lỗi?'];
      return {
        reply: appendSupplementalNotes(reply, signals, session, snapshot),
        quickReplies: normalizeQuickReplies(quickReplies),
        session,
        signals,
        shouldSubmitConsultation: false,
        safetyAlert: false,
        matchedServiceSlug: 'sua-may-giat',
      };
    }
  }

  // 6e. Fridge Compartments Follow-up
  if (prevStep === 'fridge-compartments') {
    if (
      hasAnyPhrase(signals.expanded, ['ngan dong van dong', 'ngan mat yeu', 'ngan duoi yeu', 'tren dong duoi khong mat', 'chi ngan mat'])
    ) {
      session.diagnosticStep = 'idle';
      reply =
        'Ngăn đông vẫn đông tốt nhưng ngăn mát yếu lạnh thường liên quan đến:\n' +
        '• Thực phẩm xếp kín che khe thổi gió lạnh từ ngăn đông xuống ngăn mát.\n' +
        '• Dàn lạnh bị đóng tuyết dày làm nghẹt đường gió (do lỗi bộ xả đá/cảm biến).\n' +
        '• Quạt gió ngăn đông hoặc cửa gió (damper) hoạt động bất thường.\n' +
        'Bạn kiểm tra lại cửa tủ đã đóng kín và thử sắp thoáng khe gió; không dùng vật nhọn cạy đá. Nếu sau vài giờ vẫn không mát hơn, nên hẹn thợ kiểm tra xả đá và quạt nhé.';
      quickReplies = ['Đặt lịch sửa tủ lạnh', 'Cách báo giá trước khi sửa'];
      return {
        reply: appendSupplementalNotes(reply, signals, session, snapshot),
        quickReplies: normalizeQuickReplies(quickReplies),
        session,
        signals,
        shouldSubmitConsultation: false,
        safetyAlert: false,
        matchedServiceSlug: 'sua-tu-lanh',
      };
    }
    if (hasAnyPhrase(signals.expanded, ['ca hai', 'ca 2', 'khong dong', 'khong lanh het', 'mat lanh hoan toan'])) {
      session.diagnosticStep = 'idle';
      reply =
        'Khi cả ngăn đông và ngăn mát đều không lạnh, nguyên nhân thường liên quan đến nguồn cấp, cảm biến nhiệt, bo mạch điều khiển, mạch làm lạnh (thiếu/nghẹt gas) hoặc block (máy nén).\n' +
        'Bạn hạn chế mở cửa tủ để giữ thực phẩm và kiểm tra phích cắm/đèn trong tủ có sáng không. Không cần rút cắm liên tục — hãy hẹn kỹ thuật viên đo kiểm thực tế để xác định đúng lỗi trước khi báo giá nhé.';
      quickReplies = ['Đặt lịch sửa tủ lạnh', 'Cách báo giá trước khi sửa'];
      return {
        reply: appendSupplementalNotes(reply, signals, session, snapshot),
        quickReplies: normalizeQuickReplies(quickReplies),
        session,
        signals,
        shouldSubmitConsultation: false,
        safetyAlert: false,
        matchedServiceSlug: 'sua-tu-lanh',
      };
    }
  }

  // 6f. Relocate Scope Follow-up
  if (prevStep === 'relocate-scope') {
    if (hasAnyPhrase(signals.expanded, ['chi thao', 'cat giu', 'chua lap', 'khong lap'])) {
      session.diagnosticStep = 'idle';
      reply =
        'Minh Nhật có nhận tháo máy lạnh mà chưa lắp lại ngay. Kỹ thuật viên sẽ kiểm tra tình trạng máy, thu hồi/khóa môi chất theo tình trạng thực tế, ngắt nguồn an toàn, tháo máy và bọc bảo vệ đầu ống, dây điện để bạn cất giữ hoặc vận chuyển.\n' +
        'Bạn cho mình biết số lượng máy, tầng lắp đặt và khu vực Cần Thơ để sắp lịch nhé.';
      quickReplies = ['Đặt lịch tháo máy lạnh', 'Cách báo giá tháo máy'];
      return {
        reply: appendSupplementalNotes(reply, signals, session, snapshot),
        quickReplies: normalizeQuickReplies(quickReplies),
        session,
        signals,
        shouldSubmitConsultation: false,
        safetyAlert: false,
        matchedServiceSlug: 'thao-di-doi-may-lanh',
      };
    }
    if (hasAnyPhrase(signals.expanded, ['lap lai', 'di doi', 'chuyen sang', 'noi moi', 'tron goi'])) {
      session.diagnosticStep = 'idle';
      reply =
        'Với nhu cầu tháo, di dời và lắp lại tại vị trí mới, Minh Nhật sẽ tách rõ các hạng mục tháo máy, vận chuyển (nếu cần), công lắp lại và vật tư tại nơi mới (những phần ống đồng/giá đỡ dùng lại được sẽ được kiểm tra và trao đổi rõ trước khi làm).\n' +
        'Bạn cho mình biết địa chỉ tháo, địa chỉ lắp mới tại Cần Thơ và tầng lắp đặt để thợ khảo sát chuẩn xác nhé.';
      quickReplies = ['Đặt lịch di dời máy lạnh', 'Có dùng lại ống đồng cũ?'];
      return {
        reply: appendSupplementalNotes(reply, signals, session, snapshot),
        quickReplies: normalizeQuickReplies(quickReplies),
        session,
        signals,
        shouldSubmitConsultation: false,
        safetyAlert: false,
        matchedServiceSlug: 'thao-di-doi-may-lanh',
      };
    }
  }

  // 7. DEVICE & SERVICE DOMAIN HANDLERS

  // 7a. Pricing / Quote Question (NEVER outputs numbers/currency!)
  if (signals.intents.pricing && !signals.detectedSymptoms.length && !signals.roomAreaM2) {
    const activeService = getServiceBySlug(snapshot, session.serviceSlug);
    if (activeService) {
      reply =
        `Điện Lạnh Minh Nhật không áp dụng một mức giá cố định khi chưa xem thực tế. Với dịch vụ ${activeService.name.toLowerCase()}, kỹ thuật viên sẽ kiểm tra trực tiếp, giải thích nguyên nhân và báo rõ phương án + chi phí trước — bạn đồng ý mới tiến hành.\n` +
        `${activeService.costFactors}`;
      quickReplies = ['Đặt lịch kiểm tra tại nhà', 'Chính sách bảo hành'];
    } else {
      reply =
        'Điện Lạnh Minh Nhật kiểm tra tình trạng thiết bị thực tế tại nhà, giải thích rõ nguyên nhân và báo phương án + chi phí minh bạch trước khi làm — bạn đồng ý mới thực hiện.\n' +
        'Bạn cho mình biết thiết bị cần hỗ trợ (máy lạnh, máy giặt, tủ lạnh, điện nước...), tình trạng đang gặp và phường/quận tại Cần Thơ để mình tư vấn sát hơn nhé.';
      quickReplies = ['Đặt lịch kiểm tra tại nhà', 'Khu vực phục vụ Cần Thơ'];
    }
    session.diagnosticStep = 'idle';
    return {
      reply: appendSupplementalNotes(reply, signals, session, snapshot, { pricing: true }),
      quickReplies: normalizeQuickReplies(quickReplies),
      session,
      signals,
      shouldSubmitConsultation: false,
      safetyAlert: false,
      matchedServiceSlug: session.serviceSlug,
    };
  }

  // 7b. AC Sizing / Install
  if (signals.roomAreaM2 || (signals.intents.install && session.device !== 'water-heater' && session.device !== 'water-dispenser')) {
    session.device = 'ac';
    session.serviceSlug = 'lap-dat-may-lanh';
    session.diagnosticStep = 'idle';
    if (signals.roomAreaM2) {
      reply =
        `Với phòng khoảng ${signals.roomAreaM2}m², công suất máy lạnh tham khảo thường là ${recommendAcHorsepower(signals.roomAreaM2)}.\n` +
        'Thực tế còn phụ thuộc độ cao trần, hướng nắng chiếu trực tiếp, cửa kính, số người và thiết bị tỏa nhiệt trong phòng.\n' +
        'Khi lắp đặt tại Cần Thơ, Minh Nhật khảo sát vị trí dàn lạnh/dàn nóng, đường ống, hút chân không theo yêu cầu máy và báo rõ công lắp tách riêng vật tư trước khi làm.';
      quickReplies = ['Đặt lịch khảo sát lắp đặt', 'Có dùng lại ống đồng cũ?'];
    } else if (hasAnyPhrase(signals.expanded, ['ong dong cu', 'dung lai ong', 'tan dung ong'])) {
      reply =
        'Đường ống đồng cũ có dùng lại được hay không cần kiểm tra độ dày, độ kín, kích thước ống và sự tương thích với loại gas/công suất máy mới.\n' +
        'Kỹ thuật viên Minh Nhật sẽ khảo sát thực tế và trao đổi rõ vật tư nào tận dụng được, phần nào cần thay mới trước khi thi công.';
      quickReplies = ['Đặt lịch khảo sát lắp đặt', 'Quy trình lắp đặt máy lạnh'];
    } else {
      reply =
        'Minh Nhật nhận lắp đặt máy lạnh mới và lắp lại máy đã qua sử dụng cho nhà ở, phòng trọ, cửa hàng tại Cần Thơ.\n' +
        'Quy trình gồm: khảo sát vị trí dàn lạnh/dàn nóng, giá đỡ, tuyến ống và nguồn điện -> thống nhất công lắp & vật tư -> lắp đặt, kiểm tra kín, hút chân không theo yêu cầu máy và chạy thử bàn giao.\n' +
        'Bạn cho mình biết diện tích phòng hoặc model máy, tầng lắp đặt và khu vực Cần Thơ để tư vấn kỹ hơn nhé.';
      quickReplies = ['Đặt lịch khảo sát lắp đặt', 'Phòng 18m2 lắp mấy ngựa?'];
    }
    return {
      reply: appendSupplementalNotes(reply, signals, session, snapshot),
      quickReplies: normalizeQuickReplies(quickReplies),
      session,
      signals,
      shouldSubmitConsultation: false,
      safetyAlert: false,
      matchedServiceSlug: 'lap-dat-may-lanh',
    };
  }

  // 7c. AC Relocate / Uninstall
  if (signals.intents.relocate) {
    session.device = 'ac';
    session.serviceSlug = 'thao-di-doi-may-lanh';
    session.diagnosticStep = 'relocate-scope';
    reply =
      'Minh Nhật hỗ trợ tháo dỡ và di dời máy lạnh khi chuyển nhà, chuyển phòng trọ hoặc trả mặt bằng tại Cần Thơ.\n' +
      'Bạn đang cần chỉ tháo máy để cất giữ, hay tháo di dời và lắp lại tại địa chỉ mới để mình tư vấn đúng phạm vi công việc nhé?';
    quickReplies = ['Chỉ tháo máy cất giữ', 'Tháo, di dời và lắp lại'];
    return {
      reply: appendSupplementalNotes(reply, signals, session, snapshot),
      quickReplies: normalizeQuickReplies(quickReplies),
      session,
      signals,
      shouldSubmitConsultation: false,
      safetyAlert: false,
      matchedServiceSlug: 'thao-di-doi-may-lanh',
    };
  }

  // 7d. AC Gas / Refrigerant
  if (signals.intents.gas) {
    session.device = 'ac';
    session.serviceSlug = 'sua-may-lanh';
    session.diagnosticStep = 'idle';
    reply =
      'Không phải máy lạnh yếu là cần nạp gas ngay đâu bạn. Hệ thống gas là mạch kín nên cần kiểm tra lọc gió, dàn nóng và đo áp suất thực tế trước.\n' +
      'Nếu thật sự thiếu môi chất (R32, R410A hoặc R22 theo nhãn máy), kỹ thuật viên sẽ tìm và xử lý điểm rò rỉ trước khi nạp bổ sung để tránh bị xì lại, đồng thời báo rõ từng hạng mục trước khi làm.';
    quickReplies = ['Đặt lịch đo gas & kiểm tra', 'Máy lạnh mình đang không mát'];
    return {
      reply: appendSupplementalNotes(reply, signals, session, snapshot),
      quickReplies: normalizeQuickReplies(quickReplies),
      session,
      signals,
      shouldSubmitConsultation: false,
      safetyAlert: false,
      matchedServiceSlug: 'sua-may-lanh',
    };
  }

  // 7e. AC Diagnostics (No-cool, Water leak, Cleaning, Noise, Shutoff, Energy saving)
  if (session.device === 'ac' || (!session.device && (signals.intents.cleaning || signals.intents.energySaving))) {
    if (signals.intents.energySaving) {
      session.device = 'ac';
      session.diagnosticStep = 'idle';
      reply =
        'Để máy lạnh mát hiệu quả và hạn chế hao điện, bạn nên:\n' +
        '• Đặt chế độ Cool ở mức dễ chịu khoảng 25–27°C thay vì hạ quá thấp liên tục.\n' +
        '• Đóng kín cửa, kéo rèm hạn chế nắng chiếu trực tiếp và không đặt đồ che cửa gió.\n' +
        '• Vệ sinh lưới lọc và bảo dưỡng định kỳ để dàn trao đổi nhiệt hoạt động tốt.\n' +
        'Nếu máy chạy rất lâu mà phòng vẫn không mát, nên kiểm tra kỹ thuật sớm nhé.';
      quickReplies = ['Bao lâu nên vệ sinh máy?', 'Đặt lịch vệ sinh máy lạnh'];
      return {
        reply: appendSupplementalNotes(reply, signals, session, snapshot),
        quickReplies: normalizeQuickReplies(quickReplies),
        session,
        signals,
        shouldSubmitConsultation: false,
        safetyAlert: false,
        matchedServiceSlug: 've-sinh-may-lanh',
      };
    }

    if (signals.detectedSymptoms.includes('water-leak')) {
      session.device = 'ac';
      session.serviceSlug = 'sua-may-lanh';
      session.diagnosticStep = 'ac-leak-source';
      reply =
        'Máy lạnh chảy nước thường do nghẹt ống thoát, máng nước/dàn lạnh bám bụi, lớp bảo ôn ống bị hở đọng sương hoặc máy bị nghiêng. Bạn nên hạn chế tự tháo vỏ máy.\n' +
        'Nước đang nhỏ từ mặt trước dàn lạnh hay rò dọc đường ống/tường vậy bạn?';
      quickReplies = ['Chảy ở mặt trước dàn lạnh', 'Rò dọc đường ống / tường'];
      return {
        reply: appendSupplementalNotes(reply, signals, session, snapshot),
        quickReplies: normalizeQuickReplies(quickReplies),
        session,
        signals,
        shouldSubmitConsultation: false,
        safetyAlert: false,
        matchedServiceSlug: 'sua-may-lanh',
      };
    }

    if (signals.detectedSymptoms.includes('no-cooling')) {
      session.device = 'ac';
      session.serviceSlug = 'sua-may-lanh';
      session.diagnosticStep = 'ac-airflow';
      const brandLabel = session.brand ? ` ${session.brand}` : '';
      reply =
        `Mình giúp bạn kiểm tra nhanh máy lạnh${brandLabel} nhé.\n` +
        'Hiện tại máy vẫn có gió thổi ra bình thường không, hay gió rất yếu / không có gió?';
      quickReplies = ['Có gió, không mát', 'Không có gió / gió yếu'];
      return {
        reply: appendSupplementalNotes(reply, signals, session, snapshot),
        quickReplies: normalizeQuickReplies(quickReplies),
        session,
        signals,
        shouldSubmitConsultation: false,
        safetyAlert: false,
        matchedServiceSlug: 'sua-may-lanh',
      };
    }

    if (signals.detectedSymptoms.includes('power-shutoff')) {
      session.device = 'ac';
      session.serviceSlug = 'sua-may-lanh';
      session.diagnosticStep = 'idle';
      reply =
        'Máy lạnh tự ngắt hoặc nháy đèn (ví dụ đèn Timer) thường là tín hiệu bảo vệ khi cảm biến, quạt, dàn nóng quá nhiệt, nguồn điện chập chờn hoặc bo mạch gặp sự cố.\n' +
        'Bạn thử ghi lại hãng máy và mã lỗi (nếu có) — không nên bật tắt liên tục nhiều lần. Nhắn hãng/mã lỗi tại đây để mình tra cứu giúp hoặc đặt lịch kỹ thuật viên đo kiểm nhé.';
      quickReplies = ['Đặt lịch kiểm tra tại nhà', 'Cách báo giá trước khi sửa'];
      return {
        reply: appendSupplementalNotes(reply, signals, session, snapshot),
        quickReplies: normalizeQuickReplies(quickReplies),
        session,
        signals,
        shouldSubmitConsultation: false,
        safetyAlert: false,
        matchedServiceSlug: 'sua-may-lanh',
      };
    }

    if (signals.detectedSymptoms.includes('noisy-vibration')) {
      session.device = 'ac';
      session.serviceSlug = 'sua-may-lanh';
      session.diagnosticStep = 'idle';
      reply =
        'Máy lạnh kêu lớn hoặc rung bất thường có thể do cánh quạt dàn lạnh bám bụi lệch tâm, vỏ máy/ốc giá đỡ dàn nóng lỏng, bạc đạn quạt mòn hoặc máy nén rung.\n' +
        'Bạn cho biết tiếng kêu phát ra từ dàn lạnh trong phòng hay dàn nóng bên ngoài, và khu vực Cần Thơ để kỹ thuật viên kiểm tra chính xác nhé.';
      quickReplies = ['Đặt lịch kiểm tra tại nhà', 'Vệ sinh máy lạnh định kỳ'];
      return {
        reply: appendSupplementalNotes(reply, signals, session, snapshot),
        quickReplies: normalizeQuickReplies(quickReplies),
        session,
        signals,
        shouldSubmitConsultation: false,
        safetyAlert: false,
        matchedServiceSlug: 'sua-may-lanh',
      };
    }

    if (signals.intents.cleaning || signals.detectedSymptoms.includes('bad-odor')) {
      session.device = 'ac';
      session.serviceSlug = 've-sinh-may-lanh';
      session.diagnosticStep = 'idle';
      reply =
        'Gia đình nên vệ sinh máy lạnh khoảng 3–6 tháng/lần; phòng nhiều bụi, có trẻ nhỏ hoặc quán/văn phòng chạy nhiều giờ nên làm khoảng 2–3 tháng/lần.\n' +
        'Khi vệ sinh, kỹ thuật viên Minh Nhật che chắn bạt hứng sạch sẽ, xịt rửa dàn lạnh, làm sạch lưới lọc, quạt, thông đường thoát nước, kiểm tra dàn nóng và chạy thử bàn giao.\n' +
        'Nhà bạn có mấy máy và ở khu vực nào tại Cần Thơ để mình hỗ trợ sắp lịch nhé?';
      quickReplies = ['Đặt lịch vệ sinh máy lạnh', 'Cách báo giá vệ sinh'];
      return {
        reply: appendSupplementalNotes(reply, signals, session, snapshot),
        quickReplies: normalizeQuickReplies(quickReplies),
        session,
        signals,
        shouldSubmitConsultation: false,
        safetyAlert: false,
        matchedServiceSlug: 've-sinh-may-lanh',
      };
    }
  }

  // 7f. Washer Diagnostics
  if (session.device === 'washer') {
    if (signals.detectedSymptoms.includes('no-spin')) {
      session.serviceSlug = 'sua-may-giat';
      session.diagnosticStep = 'washer-drain-check';
      reply =
        'Máy giặt không vắt có thể do nước chưa xả hết, đồ dồn lệch lồng, khóa cửa, dây curoa hoặc mạch điều khiển.\n' +
        'Hiện tại nước trong lồng giặt đã xả hết chưa hay vẫn còn đọng nước bên trong bạn?';
      quickReplies = ['Nước vẫn đọng trong lồng', 'Xả hết nước nhưng không vắt'];
      return {
        reply: appendSupplementalNotes(reply, signals, session, snapshot),
        quickReplies: normalizeQuickReplies(quickReplies),
        session,
        signals,
        shouldSubmitConsultation: false,
        safetyAlert: false,
        matchedServiceSlug: 'sua-may-giat',
      };
    }

    if (signals.detectedSymptoms.includes('no-drain')) {
      session.serviceSlug = 'sua-may-giat';
      session.diagnosticStep = 'idle';
      reply =
        'Máy giặt không xả nước thường liên quan đến ống xả bị gập/tắc, lọc rác bơm xả bị kẹt dị vật (cúc áo, đồng xu, cặn vải), hỏng bơm xả/van xả hoặc bo mạch.\n' +
        'Bạn kiểm tra ống xả phía sau không bị gập; nếu mở lọc rác phía trước nhớ rút điện và đặt khay hứng nước. Nếu nước vẫn không thoát, hẹn thợ Minh Nhật kiểm tra tại nhà nhé.';
      quickReplies = ['Đặt lịch sửa máy giặt', 'Cách báo giá trước khi sửa'];
      return {
        reply: appendSupplementalNotes(reply, signals, session, snapshot),
        quickReplies: normalizeQuickReplies(quickReplies),
        session,
        signals,
        shouldSubmitConsultation: false,
        safetyAlert: false,
        matchedServiceSlug: 'sua-may-giat',
      };
    }

    if (signals.detectedSymptoms.includes('no-fill')) {
      session.serviceSlug = 'sua-may-giat';
      session.diagnosticStep = 'idle';
      reply =
        'Máy giặt không cấp nước hoặc nước vào yếu thường do vòi khóa chưa mở hết, áp lực nước nhà yếu, lưới lọc ở đầu dây cấp bám cặn, hỏng van cấp nước hoặc cảm biến mực nước.\n' +
        'Bạn kiểm tra nguồn nước và lưới lọc đầu van cấp trước; nếu nước nguồn mạnh mà máy vẫn không cấp, kỹ thuật viên cần đo van cấp và bo mạch nhé.';
      quickReplies = ['Đặt lịch sửa máy giặt', 'Cách báo giá trước khi sửa'];
      return {
        reply: appendSupplementalNotes(reply, signals, session, snapshot),
        quickReplies: normalizeQuickReplies(quickReplies),
        session,
        signals,
        shouldSubmitConsultation: false,
        safetyAlert: false,
        matchedServiceSlug: 'sua-may-giat',
      };
    }

    if (signals.detectedSymptoms.includes('door-locked')) {
      session.serviceSlug = 'sua-may-giat';
      session.diagnosticStep = 'idle';
      reply =
        'Máy giặt cửa trước không mở được cửa thường do lồng vẫn còn nước, chốt an toàn chưa nhả (chờ khoảng 2–5 phút sau khi kết thúc chương trình), hoặc lỗi công tắc khóa cửa.\n' +
        'Bạn tuyệt đối không giật mạnh tay nắm vì dễ gãy lẫy cửa. Nếu rút điện 5 phút và lồng không còn nước mà cửa vẫn kẹt, hẹn thợ hỗ trợ mở và kiểm tra khóa cửa an toàn nhé.';
      quickReplies = ['Đặt lịch sửa máy giặt', 'Cách báo giá trước khi sửa'];
      return {
        reply: appendSupplementalNotes(reply, signals, session, snapshot),
        quickReplies: normalizeQuickReplies(quickReplies),
        session,
        signals,
        shouldSubmitConsultation: false,
        safetyAlert: false,
        matchedServiceSlug: 'sua-may-giat',
      };
    }

    if (signals.detectedSymptoms.includes('noisy-vibration')) {
      session.serviceSlug = 'sua-may-giat';
      session.diagnosticStep = 'idle';
      reply =
        'Máy giặt rung mạnh hoặc kêu to khi vắt có thể do chân máy đặt chưa cân bằng, quần áo xoắn dồn một bên, hoặc mòn ty treo/giảm xóc, bạc đạn lồng.\n' +
        'Bạn thử kiểm tra độ cân bằng 4 chân máy và dàn đều đồ trước; nếu chạy ít đồ vẫn kêu cọc cọc/rền lớn, kỹ thuật viên cần kiểm tra trực tiếp trước khi đề xuất thay linh kiện nhé.';
      quickReplies = ['Đặt lịch sửa máy giặt', 'Cách báo giá trước khi sửa'];
      return {
        reply: appendSupplementalNotes(reply, signals, session, snapshot),
        quickReplies: normalizeQuickReplies(quickReplies),
        session,
        signals,
        shouldSubmitConsultation: false,
        safetyAlert: false,
        matchedServiceSlug: 'sua-may-giat',
      };
    }

    if (signals.intents.cleaning || signals.detectedSymptoms.includes('bad-odor') || signals.detectedSymptoms.includes('residue')) {
      session.serviceSlug = 've-sinh-may-giat';
      session.diagnosticStep = 'idle';
      reply =
        'Máy giặt có mùi hôi hoặc quần áo dính cặn bẩn thường do lồng giặt lâu ngày đóng cặn bột giặt, gioăng cao su cửa, khay nước giặt và lọc xơ vải bị bẩn.\n' +
        'Chế độ tự vệ sinh của máy chỉ hỗ trợ một phần; Minh Nhật nhận vệ sinh cả máy cửa trên và cửa trước, kiểm tra tình trạng máy và thống nhất phạm vi tháo lắp + báo giá trước khi làm.\n' +
        'Máy nhà bạn là cửa trên hay cửa trước và ở khu vực nào tại Cần Thơ vậy?';
      quickReplies = ['Đặt lịch vệ sinh máy giặt', 'Cách báo giá vệ sinh'];
      return {
        reply: appendSupplementalNotes(reply, signals, session, snapshot),
        quickReplies: normalizeQuickReplies(quickReplies),
        session,
        signals,
        shouldSubmitConsultation: false,
        safetyAlert: false,
        matchedServiceSlug: 've-sinh-may-giat',
      };
    }

    if (signals.detectedDevice === 'washer') {
      session.serviceSlug = 'sua-may-giat';
      session.diagnosticStep = 'idle';
      reply =
        'Minh Nhật hỗ trợ sửa chữa và vệ sinh cả máy giặt cửa trên lẫn cửa trước tại Cần Thơ.\n' +
        'Máy giặt nhà bạn đang gặp tình trạng gì (không vắt, không xả/cấp nước, rung kêu, có mùi hay báo mã lỗi trên màn hình)?';
      quickReplies = ['Không vắt / không xả', 'Lồng giặt có mùi, bám cặn'];
      return {
        reply: appendSupplementalNotes(reply, signals, session, snapshot),
        quickReplies: normalizeQuickReplies(quickReplies),
        session,
        signals,
        shouldSubmitConsultation: false,
        safetyAlert: false,
        matchedServiceSlug: 'sua-may-giat',
      };
    }
  }

  // 7g. Fridge Diagnostics
  if (session.device === 'fridge') {
    session.serviceSlug = 'sua-tu-lanh';
    if (
      hasAnyPhrase(signals.expanded, ['ngan mat yeu', 'ngan duoi yeu', 'ngan mat khong lanh', 'ngan mat khong mat']) &&
      !signals.detectedSymptoms.includes('no-freeze')
    ) {
      session.diagnosticStep = 'fridge-compartments';
      reply =
        'Tủ lạnh ngăn mát yếu lạnh thường liên quan đến đường gió từ ngăn đông xuống bị che/đóng tuyết, quạt gió yếu, bộ xả đá hoặc gioăng cửa hở.\n' +
        'Hiện ngăn đông (ngăn đá) nhà bạn vẫn đông cứng bình thường hay cũng bị yếu lạnh luôn?';
      quickReplies = ['Ngăn đông vẫn đông bình thường', 'Cả hai ngăn đều không lạnh'];
      return {
        reply: appendSupplementalNotes(reply, signals, session, snapshot),
        quickReplies: normalizeQuickReplies(quickReplies),
        session,
        signals,
        shouldSubmitConsultation: false,
        safetyAlert: false,
        matchedServiceSlug: 'sua-tu-lanh',
      };
    }

    if (signals.detectedSymptoms.includes('no-cooling') || signals.detectedSymptoms.includes('no-freeze')) {
      session.diagnosticStep = 'fridge-compartments';
      reply =
        'Tủ lạnh yếu lạnh hoặc không đông đá có thể do gioăng cửa hở, xếp đồ che cửa gió, lỗi quạt gió/bộ xả đá, cảm biến, mạch gas hoặc block — không nên vội kết luận hỏng block trước khi kiểm tra.\n' +
        'Tình trạng hiện tại là ngăn đông vẫn đông nhưng ngăn mát yếu, hay cả hai ngăn đều không lạnh vậy bạn?';
      quickReplies = ['Ngăn đông vẫn đông, ngăn mát yếu', 'Cả hai ngăn đều không lạnh'];
      return {
        reply: appendSupplementalNotes(reply, signals, session, snapshot),
        quickReplies: normalizeQuickReplies(quickReplies),
        session,
        signals,
        shouldSubmitConsultation: false,
        safetyAlert: false,
        matchedServiceSlug: 'sua-tu-lanh',
      };
    }

    if (signals.detectedSymptoms.includes('ice-buildup')) {
      session.diagnosticStep = 'idle';
      reply =
        'Tủ lạnh đóng tuyết dày bất thường (nhất là dòng tủ chống đóng tuyết) thường liên quan đến cửa tủ hở gioăng hút ẩm vào, hoặc lỗi hệ thống xả đá (cảm biến, cầu chì nhiệt, điện trở xả đá, timer/bo).\n' +
        'Lưu ý: Tuyệt đối KHÔNG dùng dao hoặc vật nhọn cạy đá vì rất dễ thủng dàn lạnh gây xì gas. Hãy hẹn thợ kiểm tra hệ thống xả đá và độ kín gioăng nhé.';
      quickReplies = ['Đặt lịch sửa tủ lạnh', 'Cách báo giá trước khi sửa'];
      return {
        reply: appendSupplementalNotes(reply, signals, session, snapshot),
        quickReplies: normalizeQuickReplies(quickReplies),
        session,
        signals,
        shouldSubmitConsultation: false,
        safetyAlert: false,
        matchedServiceSlug: 'sua-tu-lanh',
      };
    }

    if (signals.detectedSymptoms.includes('water-leak')) {
      session.diagnosticStep = 'idle';
      reply =
        'Tủ lạnh rò nước trong ngăn hoặc dưới sàn thường do nghẹt lỗ thoát nước xả đá phía sau, khay hứng nước thải bị đầy/nứt, hoặc gioăng cửa hở gây đọng sương nhiều.\n' +
        'Bạn cho mình biết nước chảy từ trong ngăn mát hay dưới gầm tủ và khu vực Cần Thơ để kỹ thuật viên kiểm tra xử lý gọn nhé.';
      quickReplies = ['Đặt lịch sửa tủ lạnh', 'Cách báo giá trước khi sửa'];
      return {
        reply: appendSupplementalNotes(reply, signals, session, snapshot),
        quickReplies: normalizeQuickReplies(quickReplies),
        session,
        signals,
        shouldSubmitConsultation: false,
        safetyAlert: false,
        matchedServiceSlug: 'sua-tu-lanh',
      };
    }

    if (signals.detectedDevice === 'fridge') {
      session.diagnosticStep = 'fridge-compartments';
      reply =
        'Minh Nhật nhận kiểm tra, sửa chữa tủ lạnh tận nơi tại Cần Thơ (tủ thường, Inverter, Side-by-side).\n' +
        'Tủ lạnh nhà bạn đang bị ngăn mát yếu lạnh, không đông đá, đóng tuyết, rò nước hay kêu lạ vậy?';
      quickReplies = ['Ngăn đông vẫn đông, ngăn mát yếu', 'Cả hai ngăn đều không lạnh'];
      return {
        reply: appendSupplementalNotes(reply, signals, session, snapshot),
        quickReplies: normalizeQuickReplies(quickReplies),
        session,
        signals,
        shouldSubmitConsultation: false,
        safetyAlert: false,
        matchedServiceSlug: 'sua-tu-lanh',
      };
    }
  }

  // 7h. Water Heater (tắm)
  if (session.device === 'water-heater' && (signals.detectedDevice === 'water-heater' || signals.detectedSymptoms.length > 0)) {
    session.serviceSlug = 'sua-lap-may-nuoc-nong-lanh-tam';
    session.diagnosticStep = 'idle';
    reply =
      'Với máy nước nóng lạnh tắm (trực tiếp hoặc gián tiếp), yếu tố an toàn điện luôn là ưu tiên hàng đầu.\n' +
      'Nếu nước không nóng, nóng chập chờn hoặc rò nước, bạn không nên tự mở vỏ máy. Kỹ thuật viên Minh Nhật sẽ kiểm tra nguồn cấp, dây tiếp địa, áp lực nước, bộ chống giật ELCB và linh kiện rồi báo phương án trước khi làm.\n' +
      'Máy nhà bạn là loại trực tiếp hay gián tiếp, và đang cần sửa hay lắp mới?';
    quickReplies = ['Đặt lịch kiểm tra máy tắm', 'Cách báo giá trước khi làm'];
    return {
      reply: appendSupplementalNotes(reply, signals, session, snapshot),
      quickReplies: normalizeQuickReplies(quickReplies),
      session,
      signals,
      shouldSubmitConsultation: false,
      safetyAlert: false,
      matchedServiceSlug: 'sua-lap-may-nuoc-nong-lanh-tam',
    };
  }

  // 7i. Water Dispenser (uống)
  if (session.device === 'water-dispenser' && (signals.detectedDevice === 'water-dispenser' || signals.detectedSymptoms.length > 0)) {
    session.serviceSlug = 'sua-lap-may-nuoc-uong-nong-lanh';
    session.diagnosticStep = 'idle';
    reply =
      'Với máy nước uống nóng lạnh, bạn kiểm tra giúp 2 công tắc nóng/lạnh riêng ở mặt sau máy đã bật chưa và khe tản nhiệt phía sau có bị sát tường quá không.\n' +
      'Nếu bên nóng/bên lạnh vẫn không hoạt động hoặc bị rò nước ở vòi/bình chứa, Minh Nhật có thể kiểm tra rơ-le nhiệt, thanh đốt, cụm làm lạnh (chip hoặc block) và báo giá trước khi sửa.';
    quickReplies = ['Đặt lịch sửa cây nước', 'Cách báo giá trước khi làm'];
    return {
      reply: appendSupplementalNotes(reply, signals, session, snapshot),
      quickReplies: normalizeQuickReplies(quickReplies),
      session,
      signals,
      shouldSubmitConsultation: false,
      safetyAlert: false,
      matchedServiceSlug: 'sua-lap-may-nuoc-uong-nong-lanh',
    };
  }

  // 7j. Plumbing & Home Electrical
  if (session.device === 'plumbing' && (signals.detectedDevice === 'plumbing' || signals.detectedSymptoms.length > 0)) {
    session.serviceSlug = 'sua-dien-nuoc';
    session.diagnosticStep = 'idle';
    reply =
      'Minh Nhật nhận kiểm tra và sửa chữa điện nước dân dụng tại Cần Thơ: xử lý rò rỉ ống nước, thay vòi/van/bồn rửa, kiểm tra ổ cắm, công tắc và lắp đặt thiết bị.\n' +
      'Nếu nước đang rò nhiều, bạn khóa tạm van khóa khu vực đó lại nhé. Kỹ thuật viên sẽ khảo sát thực tế (đường nổi hay âm tường), thống nhất vật tư và báo giá trước khi thi công.';
    quickReplies = ['Đặt lịch sửa điện nước', 'Cách báo giá & vật tư'];
    return {
      reply: appendSupplementalNotes(reply, signals, session, snapshot),
      quickReplies: normalizeQuickReplies(quickReplies),
      session,
      signals,
      shouldSubmitConsultation: false,
      safetyAlert: false,
      matchedServiceSlug: 'sua-dien-nuoc',
    };
  }

  // 8. BUSINESS POLICY & INFO QUESTIONS (Warranty, Hours, Area, Contact, Process, Services List)
  if (signals.intents.warranty) {
    session.diagnosticStep = 'idle';
    reply =
      'Điện Lạnh Minh Nhật có bảo hành rõ ràng theo từng hạng mục công việc. Trước khi sửa chữa hoặc thay linh kiện, kỹ thuật viên sẽ trao đổi cụ thể phạm vi bảo hành, thời hạn và điều kiện áp dụng để bạn nắm rõ trước khi quyết định.\n' +
      'Thông tin công việc được ghi nhận để hỗ trợ kịp thời khi bạn cần.';
    quickReplies = ['Đặt lịch kiểm tra tại nhà', 'Quy trình làm việc Minh Nhật'];
    return {
      reply: appendSupplementalNotes(reply, signals, session, snapshot),
      quickReplies: normalizeQuickReplies(quickReplies),
      session,
      signals,
      shouldSubmitConsultation: false,
      safetyAlert: false,
      matchedServiceSlug: session.serviceSlug,
    };
  }

  if (signals.intents.hours) {
    session.diagnosticStep = 'idle';
    reply =
      `Điện Lạnh Minh Nhật tiếp nhận và hỗ trợ từ ${snapshot.workHours}, tất cả các ngày ${snapshot.workDays} (bao gồm Thứ 7 và Chủ nhật).\n` +
      `Bạn có thể để lại tên, SĐT và khung giờ mong muốn ngay trong khung chat này, hoặc gọi ${snapshot.phoneDisplay} để xếp lịch thuận tiện nhé.`;
    quickReplies = ['Đặt lịch kiểm tra tại nhà', 'Khu vực phục vụ Cần Thơ'];
    return {
      reply: appendSupplementalNotes(reply, signals, session, snapshot, { hours: true }),
      quickReplies: normalizeQuickReplies(quickReplies),
      session,
      signals,
      shouldSubmitConsultation: false,
      safetyAlert: false,
      matchedServiceSlug: session.serviceSlug,
    };
  }

  if (signals.intents.contact) {
    session.diagnosticStep = 'idle';
    reply =
      `Thông tin liên hệ ${snapshot.businessName}:\n` +
      `• Hotline / Zalo: ${snapshot.phoneDisplay}\n` +
      `• Giờ tiếp nhận: ${snapshot.workHours} (${snapshot.workDays})\n` +
      `• Địa chỉ cơ sở: ${snapshot.address}\n` +
      'Bạn cũng có thể bấm nút Kết nối kỹ thuật viên bên dưới để nhắn Zalo trực tiếp hoặc để lại SĐT ngay tại đây nhé.';
    quickReplies = ['Đặt lịch kiểm tra tại nhà', 'Khu vực phục vụ Cần Thơ'];
    return {
      reply: appendSupplementalNotes(reply, signals, session, snapshot, { hours: true }),
      quickReplies: normalizeQuickReplies(quickReplies),
      session,
      signals,
      shouldSubmitConsultation: false,
      safetyAlert: false,
      matchedServiceSlug: session.serviceSlug,
    };
  }

  if (signals.intents.areaCheck) {
    session.diagnosticStep = 'idle';
    if (signals.detectedDistrict) {
      const d = signals.detectedDistrict;
      reply =
        d.tier === 'priority'
          ? `Có bạn nhé! ${d.name} thuộc khu vực phục vụ tận nơi trọng tâm của Điện Lạnh Minh Nhật tại Cần Thơ` +
            (d.slug === 'cai-rang' ? ' (cơ sở Minh Nhật cũng đặt tại Cái Răng).' : '.') +
            '\nBạn đang cần hỗ trợ thiết bị nào và khung giờ nào thuận tiện để kỹ thuật viên qua kiểm tra?'
          : `Minh Nhật có hỗ trợ khu vực ${d.name}, Cần Thơ và sắp xếp lịch hẹn theo tuyến.\n` +
            'Bạn cho mình biết thiết bị cần kiểm tra, địa chỉ cụ thể và khung giờ mong muốn (hoặc để lại tên + SĐT) để Minh Nhật xác nhận lịch sớm nhé.';
    } else {
      reply =
        `Điện Lạnh Minh Nhật phục vụ tận nơi tại TP. Cần Thơ:\n` +
        `• Khu vực trọng tâm: ${snapshot.priorityDistricts.join(', ')}.\n` +
        `• Khu vực sắp xếp lịch theo tuyến: ${snapshot.scheduledDistricts.join(', ')}.\n` +
        'Bạn ở phường/quận nào và cần kiểm tra thiết bị nào để mình hỗ trợ nhé?';
    }
    quickReplies = ['Đặt lịch kiểm tra tại nhà', 'Giờ làm việc Minh Nhật'];
    return {
      reply: appendSupplementalNotes(reply, signals, session, snapshot, { area: true }),
      quickReplies: normalizeQuickReplies(quickReplies),
      session,
      signals,
      shouldSubmitConsultation: false,
      safetyAlert: false,
      matchedServiceSlug: session.serviceSlug,
    };
  }

  if (signals.intents.process) {
    session.diagnosticStep = 'idle';
    const activeService = getServiceBySlug(snapshot, session.serviceSlug);
    if (activeService) {
      reply =
        `Quy trình ${activeService.name.toLowerCase()} tại Minh Nhật:\n` +
        `${activeService.inspection}\n` +
        `Chuẩn bị nhanh trước khi thợ đến: ${activeService.preparation}`;
    } else {
      reply =
        'Quy trình làm việc minh bạch 5 bước tại Điện Lạnh Minh Nhật:\n' +
        '1. Tiếp nhận tình trạng thiết bị và địa chỉ tại Cần Thơ.\n' +
        '2. Kỹ thuật viên đến đo kiểm, xác định đúng nguyên nhân.\n' +
        '3. Trao đổi phương án xử lý, bảo hành và báo giá trước khi làm.\n' +
        '4. Thực hiện phần việc đã thống nhất và chạy thử ổn định.\n' +
        '5. Bàn giao và hướng dẫn sử dụng, hỗ trợ sau sửa.';
    }
    quickReplies = ['Đặt lịch kiểm tra tại nhà', 'Chính sách bảo hành'];
    return {
      reply: appendSupplementalNotes(reply, signals, session, snapshot),
      quickReplies: normalizeQuickReplies(quickReplies),
      session,
      signals,
      shouldSubmitConsultation: false,
      safetyAlert: false,
      matchedServiceSlug: session.serviceSlug,
    };
  }

  if (signals.intents.listServices) {
    session.diagnosticStep = 'idle';
    reply =
      'Điện Lạnh Minh Nhật hiện cung cấp các dịch vụ tận nơi tại Cần Thơ:\n' +
      '• Máy lạnh: Sửa chữa, vệ sinh định kỳ, tháo dỡ/di dời, lắp đặt và kiểm tra nạp gas.\n' +
      '• Máy giặt: Sửa chữa và vệ sinh máy cửa trên, cửa trước.\n' +
      '• Tủ lạnh: Sửa yếu lạnh, không đông đá, đóng tuyết, rò nước, kêu to.\n' +
      '• Điện nước & máy nước nóng: Sửa điện nước dân dụng, máy nước uống nóng lạnh và máy nước nóng tắm.\n' +
      'Bạn đang cần hỗ trợ hạng mục nào?';
    quickReplies = ['Máy lạnh không lạnh', 'Vệ sinh máy lạnh / máy giặt'];
    return {
      reply,
      quickReplies: normalizeQuickReplies(quickReplies),
      session,
      signals,
      shouldSubmitConsultation: false,
      safetyAlert: false,
    };
  }

  // 9. GREETINGS, THANKS, GOODBYE, OFF-TOPIC
  if (signals.intents.greeting) {
    session.diagnosticStep = 'idle';
    const activeService = getServiceBySlug(snapshot, session.serviceSlug);
    reply = activeService
      ? `Chào bạn! Mình là trợ lý AI của Điện Lạnh Minh Nhật. Bạn đang quan tâm dịch vụ ${activeService.name.toLowerCase()} phải không? Bạn mô tả tình trạng thiết bị hoặc câu hỏi để mình tư vấn nhanh nhé.`
      : 'Chào bạn! Mình là trợ lý AI của Điện Lạnh Minh Nhật tại Cần Thơ. Bạn đang cần kiểm tra, sửa chữa, vệ sinh hay lắp đặt máy lạnh, máy giặt, tủ lạnh hay điện nước?';
    quickReplies = activeService
      ? [`Tư vấn ${activeService.name.toLowerCase()}`.slice(0, 36), 'Đặt lịch kiểm tra tại nhà']
      : ['Máy lạnh không lạnh', 'Máy giặt có mùi hôi'];
    return {
      reply,
      quickReplies: normalizeQuickReplies(quickReplies),
      session,
      signals,
      shouldSubmitConsultation: false,
      safetyAlert: false,
      matchedServiceSlug: session.serviceSlug,
    };
  }

  if (signals.intents.thanks || signals.intents.goodbye) {
    session.diagnosticStep = 'idle';
    reply =
      `Cảm ơn bạn đã liên hệ Điện Lạnh Minh Nhật! Khi nào cần hỗ trợ kiểm tra thiết bị tại Cần Thơ, bạn cứ nhắn tại đây hoặc gọi ${snapshot.phoneDisplay} nhé.`;
    quickReplies = ['Đặt lịch kiểm tra tại nhà', 'Khu vực phục vụ Cần Thơ'];
    return {
      reply,
      quickReplies: normalizeQuickReplies(quickReplies),
      session,
      signals,
      shouldSubmitConsultation: false,
      safetyAlert: false,
      matchedServiceSlug: session.serviceSlug,
    };
  }

  if (signals.intents.offTopic) {
    session.diagnosticStep = 'idle';
    reply =
      'Mình là trợ lý kỹ thuật chuyên hỗ trợ về máy lạnh, máy giặt, tủ lạnh, điện nước và máy nước nóng tại Cần Thơ của Điện Lạnh Minh Nhật nên chưa hỗ trợ tốt chủ đề ngoài lĩnh vực này.\n' +
      'Nếu thiết bị trong nhà bạn đang gặp lỗi, cần vệ sinh hay đặt lịch thợ kiểm tra, cứ nhắn mình nhé!';
    quickReplies = ['Máy lạnh không lạnh', 'Xem các dịch vụ Minh Nhật'];
    return {
      reply,
      quickReplies: normalizeQuickReplies(quickReplies),
      session,
      signals,
      shouldSubmitConsultation: false,
      safetyAlert: false,
    };
  }

  // 10. IMAGE-ONLY MESSAGE (when local engine handles an attachment with no or generic caption)
  if (signals.hasImage && (!rawMessage || signals.normalized === 'anh thiet bi cua toi')) {
    reply =
      'Mình đã nhận ảnh thiết bị bạn gửi. Bạn mô tả thêm ngắn gọn tình trạng đang gặp (ví dụ: không lạnh, chảy nước, báo mã lỗi gì) và khu vực tại Cần Thơ để mình tư vấn sát hơn nhé.\n' +
      'Để kỹ thuật viên xem trực tiếp ảnh gốc độ phân giải cao, bạn cũng có thể gửi qua mục Kết nối kỹ thuật viên bên dưới.';
    quickReplies = ['Máy lạnh không lạnh', 'Đặt lịch kiểm tra tại nhà'];
    return {
      reply,
      quickReplies: normalizeQuickReplies(quickReplies),
      session,
      signals,
      shouldSubmitConsultation: false,
      safetyAlert: false,
      matchedServiceSlug: session.serviceSlug,
    };
  }

  // 10b. Ambiguous cooling issue with no device context yet
  if (!session.device && signals.detectedSymptoms.includes('no-cooling')) {
    reply =
      'Bạn đang gặp tình trạng không lạnh hoặc yếu lạnh ở máy lạnh hay tủ lạnh để mình hướng dẫn cách kiểm tra phù hợp nhé?';
    quickReplies = ['Máy lạnh không lạnh', 'Tủ lạnh yếu lạnh'];
    return {
      reply: appendSupplementalNotes(reply, signals, session, snapshot),
      quickReplies: normalizeQuickReplies(quickReplies),
      session,
      signals,
      shouldSubmitConsultation: false,
      safetyAlert: false,
    };
  }

  // 11. KNOWLEDGE / FAQ / BLOG RETRIEVAL FALLBACK
  const retrieved = retrieveKnowledgeSnippets(rawMessage, snapshot, session.serviceSlug, 2);
  if (retrieved.length > 0 && retrieved[0].score >= 4) {
    const top = retrieved[0];
    session.diagnosticStep = 'idle';
    reply = `${top.body}\n\nNếu bạn cần tư vấn sát hơn theo tình trạng máy thực tế hoặc đặt lịch kỹ thuật viên tại Cần Thơ, cứ nhắn thêm thông tin nhé.`;
    quickReplies = ['Đặt lịch kiểm tra tại nhà', 'Cách báo giá & bảo hành'];
    return {
      reply: appendSupplementalNotes(reply, signals, session, snapshot),
      quickReplies: normalizeQuickReplies(quickReplies),
      session,
      signals,
      shouldSubmitConsultation: false,
      safetyAlert: false,
      matchedServiceSlug: top.serviceSlug ?? session.serviceSlug,
    };
  }

  // 12. SMART CONTEXTUAL CLARIFICATION FALLBACK
  const contextLine = buildContextSummaryLine(session);
  reply = contextLine
    ? `Mình đã ghi nhận (${contextLine}). Để tư vấn chính xác hơn, bạn cho mình biết thêm hiện tượng cụ thể của thiết bị (không lạnh, chảy nước, báo mã lỗi, kêu to...) hoặc để lại tên + SĐT nếu muốn kỹ thuật viên Minh Nhật gọi lại hỗ trợ tại Cần Thơ nhé.`
    : `Mình đã nhận thông tin của bạn. Để tư vấn sát nhất, bạn cho mình biết thiết bị đang gặp vấn đề gì (máy lạnh, máy giặt, tủ lạnh, điện nước...), hiện tượng cụ thể và phường/quận tại Cần Thơ nhé. Nếu cần gấp, bạn có thể gọi ${snapshot.phoneDisplay} hoặc bấm Kết nối kỹ thuật viên bên dưới.`;
  quickReplies = ['Đặt lịch kiểm tra tại nhà', 'Xem các dịch vụ Minh Nhật'];

  return {
    reply: appendSupplementalNotes(reply, signals, session, snapshot),
    quickReplies: normalizeQuickReplies(quickReplies),
    session,
    signals,
    shouldSubmitConsultation: false,
    safetyAlert: false,
    matchedServiceSlug: session.serviceSlug,
  };
}
