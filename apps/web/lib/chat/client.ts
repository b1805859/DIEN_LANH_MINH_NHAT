import { apiClient } from '@/lib/api/client';
import {
  generateClientFallbackReply,
  parsePageContext,
} from './fallback-engine';
import { CLIENT_BUSINESS_INFO } from './knowledge';
import type {
  ChatApiResponse,
  ChatMessage,
  ChatSessionState,
} from './types';

const STORAGE_KEY = 'mn_ai_chat_state_v1';
const MAX_STORED_MESSAGES = 24;
const MAX_UPLOAD_DIMENSION = 1280;
const JPEG_QUALITY = 0.82;

export const INITIAL_WELCOME_MESSAGE: ChatMessage = {
  role: 'assistant',
  content:
    'Chào bạn, mình là trợ lý AI\ncủa Điện Lạnh Minh Nhật.\nMình có thể hỗ trợ gì cho bạn\nvề máy lạnh, máy giặt, tủ lạnh...?',
};

export const DEFAULT_QUICK_PROMPTS: [string, string] = [
  'Máy lạnh không lạnh',
  'Máy giặt có mùi hôi',
];

const SERVICE_PAGE_PROMPTS: Record<string, [string, string]> = {
  'sua-may-lanh': ['Máy lạnh không lạnh', 'Máy lạnh chảy nước'],
  've-sinh-may-lanh': ['Bao lâu nên vệ sinh máy?', 'Gửi yêu cầu tư vấn vệ sinh'],
  'thao-di-doi-may-lanh': ['Chỉ tháo máy cất giữ', 'Tháo, di dời và lắp lại'],
  'lap-dat-may-lanh': ['Phòng 18m2 lắp mấy ngựa?', 'Có dùng lại ống đồng cũ?'],
  'sua-may-giat': ['Máy giặt không vắt', 'Máy giặt báo mã lỗi'],
  've-sinh-may-giat': ['Máy giặt có mùi hôi', 'Gửi yêu cầu tư vấn vệ sinh'],
  'sua-tu-lanh': ['Tủ lạnh ngăn mát yếu', 'Tủ lạnh không đông đá'],
  'sua-dien-nuoc': ['Ống nước bị rò rỉ', 'Nhận tư vấn sửa điện nước'],
  'sua-lap-may-nuoc-uong-nong-lanh': ['Máy nước uống không lạnh', 'Nhận tư vấn sửa cây nước'],
  'sua-lap-may-nuoc-nong-lanh-tam': ['Máy nước nóng không nóng', 'Nhảy chống giật ELCB'],
};

export function getInitialQuickPrompts(pathname?: string): [string, string] {
  const { serviceSlug } = parsePageContext(pathname);
  if (serviceSlug && SERVICE_PAGE_PROMPTS[serviceSlug]) {
    return SERVICE_PAGE_PROMPTS[serviceSlug];
  }
  return DEFAULT_QUICK_PROMPTS;
}

export type StoredChatState = {
  messages: ChatMessage[];
  session: ChatSessionState;
  quickReplies?: [string, string];
};

export function loadStoredChatState(): StoredChatState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredChatState>;
    if (!Array.isArray(parsed.messages) || parsed.messages.length === 0) return null;

    const validMessages: ChatMessage[] = parsed.messages
      .filter(
        (m): m is ChatMessage =>
          Boolean(m) &&
          (m.role === 'assistant' || m.role === 'user') &&
          typeof m.content === 'string' &&
          m.content.trim().length > 0,
      )
      .slice(-MAX_STORED_MESSAGES)
      .map((m) => ({ role: m.role, content: m.content }));

    if (validMessages.length === 0) return null;

    const quickReplies =
      Array.isArray(parsed.quickReplies) &&
      parsed.quickReplies.length === 2 &&
      typeof parsed.quickReplies[0] === 'string' &&
      typeof parsed.quickReplies[1] === 'string'
        ? ([parsed.quickReplies[0], parsed.quickReplies[1]] as [string, string])
        : undefined;

    return {
      messages: validMessages,
      session: parsed.session && typeof parsed.session === 'object' ? parsed.session : {},
      quickReplies,
    };
  } catch {
    return null;
  }
}

export function saveStoredChatState(state: StoredChatState): void {
  if (typeof window === 'undefined') return;
  try {
    // Strip large base64 images before persisting to sessionStorage so quota is never exceeded.
    const compact: StoredChatState = {
      messages: state.messages.slice(-MAX_STORED_MESSAGES).map(({ role, content }) => ({
        role,
        content,
      })),
      session: state.session,
      quickReplies: state.quickReplies,
    };
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
  } catch {
    // Ignore storage quota / private browsing errors cleanly.
  }
}

/**
 * Downscale oversized camera photos before sending to the multimodal AI endpoint
 * while keeping small images untouched for crisp readability of labels and error codes.
 */
export async function compressChatImage(dataUrl: string): Promise<string> {
  if (typeof window === 'undefined' || dataUrl.length < 350_000) {
    return dataUrl;
  }

  return new Promise((resolve) => {
    const img = new window.Image();
    img.onload = () => {
      try {
        const { width, height } = img;
        const maxSide = Math.max(width, height);
        if (maxSide <= MAX_UPLOAD_DIMENSION && dataUrl.length < 900_000) {
          resolve(dataUrl);
          return;
        }
        const scale = Math.min(1, MAX_UPLOAD_DIMENSION / maxSide);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(width * scale));
        canvas.height = Math.max(1, Math.round(height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const compressed = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
        resolve(compressed.length < dataUrl.length ? compressed : dataUrl);
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function isValidApiResponse(data: unknown): data is ChatApiResponse {
  if (!data || typeof data !== 'object') return false;
  const candidate = data as Partial<ChatApiResponse>;
  return (
    typeof candidate.reply === 'string' &&
    candidate.reply.trim().length > 0 &&
    Array.isArray(candidate.quickReplies) &&
    candidate.quickReplies.length === 2 &&
    typeof candidate.quickReplies[0] === 'string' &&
    typeof candidate.quickReplies[1] === 'string' &&
    Boolean(candidate.session) &&
    typeof candidate.session === 'object'
  );
}

function sanitizeSessionForApi(session: ChatSessionState): ChatSessionState {
  const clean: ChatSessionState = {};
  if (session.device) clean.device = session.device;
  if (session.serviceSlug) clean.serviceSlug = session.serviceSlug;
  if (session.brand) clean.brand = session.brand;
  if (session.applianceSubtype) clean.applianceSubtype = session.applianceSubtype;
  if (session.errorCode) clean.errorCode = session.errorCode;
  if (Array.isArray(session.symptoms) && session.symptoms.length > 0) {
    clean.symptoms = session.symptoms.filter((s) => typeof s === 'string').slice(0, 16);
  }
  if (session.district) clean.district = session.district;
  if (typeof session.roomAreaM2 === 'number' && Number.isFinite(session.roomAreaM2)) {
    clean.roomAreaM2 = session.roomAreaM2;
  }
  if (session.customerName) clean.customerName = session.customerName;
  if (session.customerPhone) clean.customerPhone = session.customerPhone;
  if (session.preferredTime) clean.preferredTime = session.preferredTime;
  if (session.diagnosticStep) clean.diagnosticStep = session.diagnosticStep;
  if (typeof session.consultationSubmitted === 'boolean') {
    clean.consultationSubmitted = session.consultationSubmitted;
  }
  if (session.submittedPhone) clean.submittedPhone = session.submittedPhone;
  return clean;
}

export async function requestAssistantReply(params: {
  history: ChatMessage[];
  image?: string;
  pagePath?: string;
  session: ChatSessionState;
  signal?: AbortSignal;
}): Promise<ChatApiResponse> {
  const { history, image, pagePath, session, signal } = params;
  const payloadMessages = history
    .slice(-16)
    .map(({ role, content }) => ({ role, content: content.trim() }));

  let compressedImage: string | undefined;
  if (image) {
    compressedImage = await compressChatImage(image);
  }

  try {
    const response = await apiClient.post<ChatApiResponse>(
      '/chat',
      {
        messages: payloadMessages,
        ...(compressedImage ? { image: compressedImage } : {}),
        ...(pagePath ? { pagePath } : {}),
        session: sanitizeSessionForApi(session),
      },
      {
        timeout: 16_000,
        signal,
      },
    );

    if (isValidApiResponse(response.data)) {
      return response.data;
    }
  } catch (error) {
    // Re-throw aborts cleanly so unmounted/cancelled requests don't mutate state
    if (
      signal?.aborted ||
      (error instanceof Error && (error.name === 'CanceledError' || error.name === 'AbortError'))
    ) {
      throw error;
    }
  }

  // Resilient client-side fallback when backend API is unreachable or times out
  const fallback = generateClientFallbackReply({
    history,
    session,
    pagePath,
    hasImage: Boolean(image),
  });

  if (
    fallback.shouldSubmitConsultation &&
    fallback.session.customerName &&
    fallback.session.customerPhone
  ) {
    try {
      await apiClient.post(
        '/consultations',
        {
          customerName: fallback.session.customerName.slice(0, 100),
          customerPhone: fallback.session.customerPhone,
          ...(fallback.consultationNotes ? { notes: fallback.consultationNotes } : {}),
        },
        { timeout: 6_000, signal },
      );
      fallback.consultationSaved = true;
      fallback.session.consultationSubmitted = true;
      fallback.session.submittedPhone = fallback.session.customerPhone;
    } catch {
      fallback.consultationSaved = false;
      fallback.reply =
        `Mình đã nhận thông tin của ${fallback.session.customerName} (${fallback.session.customerPhone}), nhưng kết nối hệ thống tiếp nhận tư vấn tạm thời đang gián đoạn.\n` +
        `Để được tư vấn nhanh không phải chờ, bạn vui lòng gọi trực tiếp hotline ${CLIENT_BUSINESS_INFO.phoneDisplay} hoặc bấm Kết nối kỹ thuật viên (Zalo) bên dưới nhé.`;
    }
  }

  return {
    reply: fallback.reply,
    quickReplies: fallback.quickReplies,
    session: fallback.session,
    consultationSaved: fallback.consultationSaved,
    meta: fallback.meta,
  };
}
