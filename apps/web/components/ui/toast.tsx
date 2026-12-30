'use client';

import { CheckCircle2, Info, XCircle } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { backdropMotion, surfaceMotion } from '@/components/ui/motion-tokens';
import { useModalFocus } from '@/components/ui/use-modal-focus';
import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type ToastVariant = 'success' | 'error' | 'info';

type ToastInput = {
  title: string;
  description?: string;
  variant?: ToastVariant;
};

type ToastItem = ToastInput & {
  id: number;
  variant: ToastVariant;
};

type ToastContextValue = {
  toast: (input: ToastInput) => void;
  dismissToast: (id: number) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

const variantStyles: Record<ToastVariant, string> = {
  success:
    'border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200',
  error:
    'border-rose-200 bg-rose-50 text-rose-950 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200',
  info: 'border-[#DCE8F8] bg-[#F2F7FF] text-[#16357A] dark:border-sky-400/35 dark:bg-sky-500/15 dark:text-sky-200',
};

const iconStyles: Record<ToastVariant, string> = {
  success: 'text-emerald-600 dark:text-emerald-400',
  error: 'text-rose-600 dark:text-rose-400',
  info: 'text-[#0084FF] dark:text-sky-400',
};

const toastIcons = {
  success: CheckCircle2,
  error: XCircle,
  info: Info,
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const toast = useCallback((input: ToastInput) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);

    setToasts((current) => [
      ...current,
      {
        ...input,
        id,
        variant: input.variant ?? 'info',
      },
    ]);
  }, []);

  const value = useMemo(() => ({ toast, dismissToast }), [toast, dismissToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <AnimatePresence mode="wait">
        {toasts[0] ? (
          <NotificationModal
            key={toasts[0].id}
            toast={toasts[0]}
            onDismiss={() => dismissToast(toasts[0].id)}
          />
        ) : null}
      </AnimatePresence>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);

  if (!context) {
    throw new Error('useToast must be used inside ToastProvider.');
  }

  return context;
}

function NotificationModal({ toast, onDismiss }: { toast: ToastItem; onDismiss: () => void }) {
  const Icon = toastIcons[toast.variant];
  const panelRef = useRef<HTMLDivElement>(null);
  useModalFocus(true, panelRef);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onDismiss();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onDismiss]);

  return (
    <motion.div
      {...backdropMotion}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-[#16357A]/60 pt-[max(1.5rem,calc(var(--mn-safe-top)+0.75rem))] pr-[max(1rem,calc(var(--mn-safe-right)+0.75rem))] pb-[max(1.5rem,calc(var(--mn-safe-bottom)+0.75rem))] pl-[max(1rem,calc(var(--mn-safe-left)+0.75rem))] backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onDismiss();
      }}
    >
      <motion.div
        ref={panelRef}
        tabIndex={-1}
        {...surfaceMotion}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={`notification-title-${toast.id}`}
        aria-describedby={toast.description ? `notification-description-${toast.id}` : undefined}
        className="max-h-full w-full max-w-md overflow-y-auto rounded-xl border border-[#DCE8F8] bg-white p-5 text-center shadow-2xl sm:p-6"
      >
        <div
          className={cn(
            'mx-auto flex h-14 w-14 items-center justify-center rounded-full border',
            variantStyles[toast.variant],
          )}
        >
          <Icon className={cn('h-7 w-7', iconStyles[toast.variant])} aria-hidden />
        </div>
        <h2
          id={`notification-title-${toast.id}`}
          className="mt-4 text-xl font-bold leading-7 tracking-[-0.005em] text-[#16357A] dark:text-slate-50"
        >
          {toast.title}
        </h2>
        {toast.description ? (
          <p
            id={`notification-description-${toast.id}`}
            className="mt-2 text-sm font-normal leading-6 text-[#475569] dark:text-slate-300"
          >
            {toast.description}
          </p>
        ) : null}
        <Button type="button" className="mt-6 h-11 w-full font-semibold" onClick={onDismiss}>
          Đã hiểu
        </Button>
      </motion.div>
    </motion.div>
  );
}
