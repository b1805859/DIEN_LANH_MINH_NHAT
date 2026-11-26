export type ChatRole = 'user' | 'assistant';

export type ChatDevice =
  | 'ac'
  | 'washer'
  | 'fridge'
  | 'plumbing'
  | 'water-dispenser'
  | 'water-heater';

export type ChatDiagnosticStep =
  | 'idle'
  | 'ac-airflow'
  | 'ac-outdoor'
  | 'ac-leak-source'
  | 'washer-drain-check'
  | 'washer-type'
  | 'fridge-compartments'
  | 'water-heater-type'
  | 'relocate-scope'
  | 'booking-collect-info';

export type ChatHistoryItem = {
  role: ChatRole;
  content: string;
};

export type ChatSessionState = {
  device?: ChatDevice;
  serviceSlug?: string;
  brand?: string;
  applianceSubtype?: string;
  errorCode?: string;
  symptoms?: string[];
  district?: string;
  roomAreaM2?: number;
  customerName?: string;
  customerPhone?: string;
  preferredTime?: string;
  diagnosticStep?: ChatDiagnosticStep;
  consultationSubmitted?: boolean;
  submittedPhone?: string;
};

export type ChatResponseMeta = {
  engine: 'llm' | 'hybrid-local';
  provider?: string;
  safetyAlert: boolean;
  matchedServiceSlug?: string;
  matchedErrorCode?: string;
};

export type ChatResponsePayload = {
  reply: string;
  quickReplies: [string, string];
  session: ChatSessionState;
  consultationSaved: boolean;
  meta: ChatResponseMeta;
};

export type KnowledgeFaq = {
  question: string;
  answer: string;
  serviceSlug?: string;
};

export type KnowledgeService = {
  slug: string;
  name: string;
  device: ChatDevice;
  summary: string;
  symptoms: string[];
  inspection: string;
  costFactors: string;
  preparation: string;
  faqs: Array<{ question: string; answer: string }>;
};

export type KnowledgeArticle = {
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  serviceSlugs: string[];
};

export type KnowledgeSnapshot = {
  businessName: string;
  phone: string;
  phoneDisplay: string;
  address: string;
  workHours: string;
  workDays: string;
  zaloUrl: string;
  services: KnowledgeService[];
  priorityDistricts: string[];
  scheduledDistricts: string[];
  faqs: KnowledgeFaq[];
  articles: KnowledgeArticle[];
};
