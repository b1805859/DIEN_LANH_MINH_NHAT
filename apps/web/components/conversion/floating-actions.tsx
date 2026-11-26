'use client';

import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { ChangeEvent, FormEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ChevronRight,
  Headset,
  Minus,
  Paperclip,
  Send,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useDraggableBubble } from './use-draggable-bubble';
import styles from './floating-actions.module.css';
import { LoadingImage } from '@/components/ui/loading-image';
import { integrationSettings } from '@/lib/integrations/settings';
import { trackEvent } from '@/lib/analytics';
import {
  DEFAULT_QUICK_PROMPTS,
  INITIAL_WELCOME_MESSAGE,
  getInitialQuickPrompts,
  loadStoredChatState,
  requestAssistantReply,
  saveStoredChatState,
} from '@/lib/chat/client';
import type { ChatMessage, ChatSessionState } from '@/lib/chat/types';

const reducedMotionQuery = '(prefers-reduced-motion: reduce)';
const panelTransition = {
  scale: { duration: .45, ease: [.3, 1.15, .4, 1] as const },
  opacity: { duration: .25 },
};

const mascotPath = '/images/chat/minh-nhat-ai-mechanic.png';

function MechanicAvatar({
  className = '',
  launcher = false,
}: {
  className?: string;
  launcher?: boolean;
}) {
  return (
    <Image quality={95}
      src={launcher ? mascotPath : '/images/chat/minh-nhat-ai-avatar.png'}
      alt=""
      width={96}
      height={96}
      sizes="96px"
      priority
      className={className}
    />
  );
}

export function FloatingActions() {
  const pathname = usePathname();
  const reduceMotion = useReducedMotion();
  const aiBubble = useDraggableBubble<HTMLButtonElement>();
  const zaloBubble = useDraggableBubble<HTMLAnchorElement>();
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [inputValue, setInputValue] = useState('');
  const [attachment, setAttachment] = useState<string>();
  const [attachmentError, setAttachmentError] = useState('');
  const [sessionState, setSessionState] = useState<ChatSessionState>({});
  const [quickPrompts, setQuickPrompts] = useState<[string, string]>(DEFAULT_QUICK_PROMPTS);
  const [isSending, setIsSending] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const launcherCircle = useRef<HTMLSpanElement>(null);
  const openingOrigin = useRef<{ x: number; y: number } | null>(null);
  const floatingControls = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const hasRestoredRef = useRef(false);
  const [messages, setMessages] = useState<ChatMessage[]>([INITIAL_WELCOME_MESSAGE]);
  const messagesStateRef = useRef<ChatMessage[]>(messages);
  const sessionStateRef = useRef<ChatSessionState>(sessionState);

  useEffect(() => {
    messagesStateRef.current = messages;
  }, [messages]);

  useEffect(() => {
    sessionStateRef.current = sessionState;
  }, [sessionState]);

  useEffect(() => {
    const stored = loadStoredChatState();
    if (stored) {
      setMessages(stored.messages);
      messagesStateRef.current = stored.messages;
      setSessionState(stored.session);
      sessionStateRef.current = stored.session;
      if (stored.quickReplies) {
        setQuickPrompts(stored.quickReplies);
      }
    } else {
      setQuickPrompts(getInitialQuickPrompts(pathname));
    }
    hasRestoredRef.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!hasRestoredRef.current) return;
    if (messagesStateRef.current.length <= 1) {
      setQuickPrompts(getInitialQuickPrompts(pathname));
    }
  }, [pathname]);

  useEffect(() => {
    if (!hasRestoredRef.current || messages.length <= 1) return;
    saveStoredChatState({ messages, session: sessionState, quickReplies: quickPrompts });
  }, [messages, sessionState, quickPrompts]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    const controls = floatingControls.current;
    const preference = window.matchMedia(reducedMotionQuery);
    if (!controls || preference.matches || controls.contains(document.activeElement) ||
        typeof Element.prototype.animate !== 'function') return;

    const animations = Array.from(controls.children, (launcher, index) =>
      launcher.animate([
        { opacity: 0, transform: 'translateY(14px) scale(.94)' },
        { opacity: 1, transform: 'none' },
      ], {
        duration: 380,
        delay: 160 + index * 85,
        easing: 'cubic-bezier(.2, .85, .25, 1.12)',
        fill: 'backwards',
      }),
    );
    const finish = () => animations.forEach((animation) => animation.cancel());
    const respectPreference = (event: MediaQueryListEvent) => {
      if (event.matches) finish();
    };
    // Keep focus and the drag origin at the final position on immediate interaction.
    controls.addEventListener('focusin', finish);
    controls.addEventListener('pointerdown', finish, true);
    preference.addEventListener('change', respectPreference);
    return () => {
      finish();
      controls.removeEventListener('focusin', finish);
      controls.removeEventListener('pointerdown', finish, true);
      preference.removeEventListener('change', respectPreference);
    };
  }, []);

  useLayoutEffect(() => {
    const panel = panelRef.current;
    const origin = openingOrigin.current;
    if (isChatOpen && panel && origin) {
      panel.style.transformOrigin = `${origin.x - panel.offsetLeft}px ${origin.y - panel.offsetTop}px`;
    }
  }, [isChatOpen]);

  useEffect(() => {
    if (!isChatOpen) return;
    const container = messagesRef.current;
    container?.scrollTo({
      top: container.scrollHeight,
      behavior: window.matchMedia(reducedMotionQuery).matches ? 'auto' : 'smooth',
    });
  }, [messages, isChatOpen, isTyping]);

  useEffect(() => {
    if (!isChatOpen) return;
    const previousFocus = document.activeElement;
    if (window.matchMedia('(min-width: 640px)').matches)
      inputRef.current?.focus({ preventScroll: true });
    // The trigger remounts when the panel closes; resolve its current node at cleanup.
    const restoreFocus = () => {
      const target =
        triggerRef.current ??
        (previousFocus instanceof HTMLElement && previousFocus.isConnected ? previousFocus : null);
      target?.focus({ preventScroll: true });
    };
    return () => {
      requestAnimationFrame(restoreFocus);
    };
  }, [isChatOpen]);

  // Keep the page still behind the mobile sheet, including when rotating a device.
  useEffect(() => {
    if (!isChatOpen) return;
    const media = window.matchMedia('(max-width: 639px)');
    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    const sync = () => {
      root.style.overflow = media.matches ? 'hidden' : previousOverflow;
    };
    sync();
    media.addEventListener('change', sync);
    return () => {
      root.style.overflow = previousOverflow;
      media.removeEventListener('change', sync);
    };
  }, [isChatOpen]);

  // Keep the composer inside the visible area when a mobile keyboard opens.
  useEffect(() => {
    if (!isChatOpen || !window.visualViewport) return;
    const viewport = window.visualViewport;
    const syncViewport = () => {
      const panel = panelRef.current;
      if (!panel) return;
      panel.style.setProperty('--chat-available-height', `${Math.max(0, viewport.height - 24)}px`);
      panel.style.setProperty(
        '--chat-bottom',
        `${Math.max(12, window.innerHeight - viewport.height - viewport.offsetTop + 12)}px`,
      );
    };
    syncViewport();
    viewport.addEventListener('resize', syncViewport);
    viewport.addEventListener('scroll', syncViewport);
    return () => {
      viewport.removeEventListener('resize', syncViewport);
      viewport.removeEventListener('scroll', syncViewport);
    };
  }, [isChatOpen]);

  async function sendMessage(message: string) {
    const trimmedMessage = message.trim();
    if (isSending || (!trimmedMessage && !attachment)) return;

    const currentAttachment = attachment;
    const userMessage: ChatMessage = {
      role: 'user',
      content: trimmedMessage || 'Ảnh thiết bị của tôi',
      image: currentAttachment,
    };
    const nextHistory = [...messagesStateRef.current, userMessage];

    messagesStateRef.current = nextHistory;
    setMessages(nextHistory);
    setAttachment(undefined);
    setAttachmentError('');
    setInputValue('');
    setIsChatOpen(true);
    setIsSending(true);

    const prefersReduced = window.matchMedia(reducedMotionQuery).matches;
    const startedAt = Date.now();
    const typingTimer = window.setTimeout(() => setIsTyping(true), prefersReduced ? 0 : 180);

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await requestAssistantReply({
        history: nextHistory,
        image: currentAttachment,
        pagePath: pathname,
        session: sessionStateRef.current,
        signal: controller.signal,
      });

      if (!prefersReduced) {
        const remainingDelay = Math.max(0, 520 - (Date.now() - startedAt));
        if (remainingDelay > 0) {
          await new Promise<void>((resolve) => {
            const delayTimer = window.setTimeout(resolve, remainingDelay);
            controller.signal.addEventListener(
              'abort',
              () => {
                window.clearTimeout(delayTimer);
                resolve();
              },
              { once: true },
            );
          });
        }
      }

      if (controller.signal.aborted) return;

      const updatedMessages: ChatMessage[] = [
        ...messagesStateRef.current,
        { role: 'assistant', content: response.reply },
      ];
      messagesStateRef.current = updatedMessages;
      sessionStateRef.current = response.session;
      setMessages(updatedMessages);
      setSessionState(response.session);
      setQuickPrompts(response.quickReplies);

      trackEvent('ai_message', {
        engine: response.meta.engine,
        has_image: Boolean(currentAttachment),
        safety_alert: response.meta.safetyAlert,
      });
      if (response.consultationSaved) {
        trackEvent('ai_consultation_saved');
      }
    } catch (error) {
      if (
        controller.signal.aborted ||
        (error instanceof Error && (error.name === 'CanceledError' || error.name === 'AbortError'))
      ) {
        return;
      }
      const fallbackMessage: ChatMessage = {
        role: 'assistant',
        content:
          'Mình đang gặp chút trục trặc khi xử lý tin nhắn. Bạn thử gửi lại hoặc bấm Kết nối kỹ thuật viên bên dưới để được hỗ trợ ngay nhé.',
      };
      const updatedMessages = [...messagesStateRef.current, fallbackMessage];
      messagesStateRef.current = updatedMessages;
      setMessages(updatedMessages);
    } finally {
      window.clearTimeout(typingTimer);
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setIsTyping(false);
      setIsSending(false);
    }
  }

  function attachImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = '';
    if (
      !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
      file.size > 5 * 1024 * 1024
    ) {
      setAttachmentError('Chọn ảnh JPG, PNG hoặc WebP tối đa 5 MB nhé.');
      return;
    }
    setAttachmentError('');
    const reader = new FileReader();
    reader.onload = () => setAttachment(reader.result as string);
    reader.readAsDataURL(file);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (document.activeElement === (event.nativeEvent as SubmitEvent).submitter) {
      inputRef.current?.focus({ preventScroll: true });
    }
    void sendMessage(inputValue);
  }

  function openChat() {
    const circle = launcherCircle.current?.getBoundingClientRect();
    openingOrigin.current = circle ? { x: circle.left + circle.width / 2, y: circle.top + circle.height / 2 } : null;
    trackEvent('ai_open');
    setIsChatOpen(true);
  }

  return (
    <>
      <AnimatePresence>
        {isChatOpen && (
          <motion.section
            ref={panelRef}
            key="consultation"
            initial={reduceMotion ? false : { opacity: 0, scale: .1 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={reduceMotion ? { opacity: 1 } : { opacity: 0, scale: .1 }}
            transition={reduceMotion ? { duration: 0 } : panelTransition}
            role="dialog"
            aria-labelledby="mn-ai-chat-title"
            className={styles.panel}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.stopPropagation();
                setIsChatOpen(false);
              }
            }}
          >
            <div className={styles.handle} aria-hidden="true" />
            <div className={styles.header}>
              <MechanicAvatar className={styles.headerAvatar} />
              <div className={styles.heading}>
                <h2 id="mn-ai-chat-title">
                  Trợ lý Minh Nhật <span className={styles.status} aria-hidden="true" />
                </h2>
                <p>Tư vấn bằng AI</p>
              </div>
              <button
                type="button"
                className={styles.iconButton}
                aria-label="Thu nhỏ tư vấn AI"
                onClick={() => setIsChatOpen(false)}
              >
                <Minus size={20} />
              </button>
              <button
                type="button"
                className={styles.iconButton}
                aria-label="Đóng tư vấn AI"
                onClick={() => setIsChatOpen(false)}
              >
                <X size={20} />
              </button>
            </div>
            <div className={styles.conversation}>
              <div
                ref={messagesRef}
                role="log"
                aria-live="polite"
                aria-relevant="additions"
                tabIndex={0}
                aria-label="Cuộc trò chuyện tư vấn"
                className={styles.messages}
              >
                {messages.map((message, index) => (
                  <div
                    key={index}
                    className={`${styles.message} ${message.role === 'user' ? styles.userMessage : styles.assistantMessage}`}
                  >
                    {message.role === 'assistant' && (
                      <MechanicAvatar className={styles.messageAvatar} />
                    )}
                    <div className={styles.bubble}>
                      {message.image && (
                        <LoadingImage
                          src={message.image}
                          alt="Ảnh thiết bị đã đính kèm"
                          width={220}
                          height={160}
                          reveal="none"
                          showLoader={false}
                          className={styles.attachedImage}
                        />
                      )}
                      <p>{message.content}</p>
                    </div>
                    {message.role === 'user' && (
                      <span className={styles.userAvatar} aria-hidden="true">
                        <UserRound size={23} />
                      </span>
                    )}
                  </div>
                ))}
                {isTyping && (
                  <div className={styles.typing} role="status">
                    <span className="sr-only">Trợ lý đang soạn câu trả lời</span>
                    <i aria-hidden="true" /><i aria-hidden="true" /><i aria-hidden="true" />
                  </div>
                )}
              </div>
              <div className={styles.quickReplies} aria-label="Gợi ý trả lời">
                {quickPrompts.map((prompt, index) => (
                  <button key={index} type="button" aria-disabled={isSending} onClick={() => void sendMessage(prompt)}>
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
            <div className={styles.footer}>
              {attachment && (
                <div className={styles.attachmentPreview}>
                  <LoadingImage
                    src={attachment}
                    alt="Ảnh chuẩn bị gửi"
                    width={56}
                    height={44}
                    reveal="none"
                    showLoader={false}
                  />
                  <span>Ảnh thiết bị</span>
                  <button
                    type="button"
                    aria-label="Bỏ ảnh đính kèm"
                    onClick={() => setAttachment(undefined)}
                  >
                    <X size={18} />
                  </button>
                </div>
              )}
              {attachmentError && (
                <p role="alert" className={styles.error}>
                  {attachmentError}
                </p>
              )}
              <form onSubmit={handleSubmit} className={styles.form}>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={attachImage}
                  className={styles.fileInput}
                  aria-label="Chọn ảnh thiết bị"
                  tabIndex={-1}
                />
                <div className={styles.inputWrap}>
                  <button
                    type="button"
                    className={styles.attachButton}
                    aria-label="Đính kèm ảnh thiết bị"
                    onClick={() => fileRef.current?.click()}
                  >
                    <Paperclip size={22} />
                  </button>
                  <input
                    ref={inputRef}
                    aria-label="Nội dung cần tư vấn"
                    value={inputValue}
                    onChange={(event) => setInputValue(event.target.value)}
                    placeholder="Nhập tin nhắn..."
                    maxLength={2000}
                  />
                </div>
                <button
                  type="submit"
                  className={styles.sendButton}
                  aria-label="Gửi tin nhắn"
                  disabled={isSending || (!inputValue.trim() && !attachment)}
                >
                  <Send size={21} />
                </button>
              </form>
              <div className={styles.supportRow}>
                <a
                  href={integrationSettings.zaloUrl}
                  target="_blank"
                  rel="noreferrer"
                  className={styles.technician}
                >
                  <Headset size={25} />
                  <span>Kết nối kỹ thuật viên</span>
                  <ChevronRight size={18} />
                </a>
                <span className={styles.supportNote}>
                  <ShieldCheck size={19} /> AI hỗ trợ thông tin
                </span>
              </div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>
      <div ref={floatingControls} className={`${styles.floatingSupport} ${isChatOpen ? styles.chatOpen : ''}`}>
        <a
          {...zaloBubble}
          href={integrationSettings.zaloUrl}
          aria-label="Chat Zalo ngay"
          title="Chat Zalo ngay"
          className={styles.zalo}
          target="_blank"
          rel="noreferrer"
        >
          <span className={styles.pillLabel}>
            <span className={styles.onlineDot} aria-hidden="true" />
            <span>
              Chat <strong className={styles.pillAccent}>Zalo</strong> ngay
            </span>
          </span>
          <span className={styles.zaloCircle} aria-hidden="true">
            <LoadingImage
              src="/icons/zalo.svg"
              alt=""
              width={48}
              height={48}
              priority
              className={styles.zaloImage}
            />
          </span>
        </a>
        {!isChatOpen && (
          <button
            {...aiBubble}
            ref={(node) => {
              triggerRef.current = node;
              aiBubble.ref(node);
            }}
            type="button"
            aria-label="Hỏi Trợ lý AI 24/7"
            aria-expanded={isChatOpen}
            aria-haspopup="dialog"
            title="Hỏi Trợ lý AI 24/7"
            className={styles.launcher}
            onClick={openChat}
          >
            <span className={styles.pillLabel}>
              <span>
                Hỏi <strong className={styles.pillAccent}>Trợ lý AI</strong> 24/7
              </span>
            </span>
            <span ref={launcherCircle} className={styles.aiCircle} aria-hidden="true">
              <span className={styles.aiOrb}>
                <MechanicAvatar className={styles.launcherMascot} launcher />
              </span>
              <span className={styles.aiBadge}>AI</span>
            </span>
          </button>
        )}
      </div>
    </>
  );
}
