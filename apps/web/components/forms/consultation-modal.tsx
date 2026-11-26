'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { Headset, X } from 'lucide-react';
import { backdropMotion, surfaceMotion } from '@/components/ui/motion-tokens';
import { useModalFocus } from '@/components/ui/use-modal-focus';
import { ConsultationForm } from './consultation-form';
import styles from './consultation-modal.module.css';

type OpenConsultationOptions = {
  initialNote?: string;
};

type ConsultationModalContextValue = {
  isOpen: boolean;
  openModal: (options?: OpenConsultationOptions) => void;
  closeModal: () => void;
};

const ConsultationModalContext = createContext<ConsultationModalContextValue | null>(null);

export function useConsultationModal(): ConsultationModalContextValue {
  const ctx = useContext(ConsultationModalContext);
  if (!ctx) {
    return {
      isOpen: false,
      openModal: () => {},
      closeModal: () => {},
    };
  }
  return ctx;
}

export function ConsultationModalProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const [initialNote, setInitialNote] = useState('');
  const [openKey, setOpenKey] = useState(0);
  const panelRef = useRef<HTMLDivElement>(null);
  const firstInputRef = useRef<HTMLInputElement>(null);

  const openModal = useCallback((options?: OpenConsultationOptions) => {
    setInitialNote(options?.initialNote ?? '');
    setOpenKey((k) => k + 1);
    setIsOpen(true);
  }, []);

  const closeModal = useCallback(() => {
    setIsOpen(false);
  }, []);

  useEffect(() => {
    setIsOpen(false);
  }, [pathname]);

  useModalFocus(isOpen, panelRef);

  useEffect(() => {
    if (!isOpen) return;
    firstInputRef.current?.focus({ preventScroll: true });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeModal();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [closeModal, isOpen]);

  const value = useMemo(
    () => ({ isOpen, openModal, closeModal }),
    [isOpen, openModal, closeModal],
  );

  return (
    <ConsultationModalContext.Provider value={value}>
      {children}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            {...backdropMotion}
            className={styles.backdrop}
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) {
                closeModal();
              }
            }}
          >
            <motion.div
              ref={panelRef}
              tabIndex={-1}
              {...surfaceMotion}
              role="dialog"
              aria-modal="true"
              aria-labelledby="consultation-modal-title"
              aria-describedby="consultation-modal-description"
              className={styles.dialog}
            >
              <div className={styles.accentBar} aria-hidden="true" />
              <div className={styles.inner}>
                <header className={styles.header}>
                  <span className={styles.iconBadge} aria-hidden="true">
                    <Headset size={23} strokeWidth={2.1} />
                  </span>
                  <div className={styles.headingCopy}>
                    <h2 id="consultation-modal-title" className={styles.title}>
                      Nhận tư vấn miễn phí
                    </h2>
                    <p id="consultation-modal-description" className={styles.subtitle}>
                      Để lại thông tin, nhân viên Minh Nhật sẽ gọi lại trao đổi về tình trạng máy và báo giá cho bạn.
                    </p>
                  </div>
                  <button
                    type="button"
                    className={styles.closeBtn}
                    onClick={closeModal}
                    aria-label="Đóng hộp thoại tư vấn"
                  >
                    <X size={20} strokeWidth={2.2} aria-hidden="true" />
                  </button>
                </header>

                <ConsultationForm
                  key={openKey}
                  variant="modal"
                  showNotes
                  defaultNotes={initialNote}
                  firstInputRef={firstInputRef}
                  onClose={closeModal}
                />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </ConsultationModalContext.Provider>
  );
}
