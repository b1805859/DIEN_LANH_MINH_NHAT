export type ChatRole = 'assistant' | 'user';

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

export type ChatMessage = {
  role: ChatRole;
  content: string;
  image?: string;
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

export type ChatApiResponse = {
  reply: string;
  quickReplies: [string, string];
  session: ChatSessionState;
  consultationSaved: boolean;
  meta: {
    engine: 'llm' | 'hybrid-local' | 'client-fallback';
    provider?: string;
    safetyAlert: boolean;
    matchedServiceSlug?: string;
    matchedErrorCode?: string;
  };
};
