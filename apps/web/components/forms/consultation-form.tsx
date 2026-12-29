'use client';

import { useRef, useState, type FormEvent, type RefObject } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, CheckCircle2, MessageCircle } from 'lucide-react';
import { useMotionBudget } from '@/components/ui/use-motion-budget';
import { apiClient } from '@/lib/api/client';
import { siteContent } from '@/lib/content/site-content';
import { trackEvent } from '@/lib/analytics';
import modalStyles from './consultation-modal.module.css';

const fieldClass =
  'min-h-12 w-full min-w-0 rounded-xl border border-[#DCE8F8] bg-[#F2F7FF] px-3.5 py-2.5 text-[#16357A] transition-[border-color,box-shadow,background-color] duration-150 focus:border-[#0084FF] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#F2F7FF]/30';

type ConsultationFormProps = {
  variant?: 'default' | 'modal';
  showNotes?: boolean;
  defaultNotes?: string;
  firstInputRef?: RefObject<HTMLInputElement | null>;
  onClose?: () => void;
};

export function ConsultationForm({
  variant = 'default',
  showNotes = false,
  defaultNotes = '',
  firstInputRef,
  onClose,
}: ConsultationFormProps = {}) {
  const prefersReducedMotion = useMotionBudget() === 'reduced';
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [validationError, setValidationError] = useState('');
  const [errorCount, setErrorCount] = useState(0);
  const submitting = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;

    const form = event.currentTarget;
    const fields = new FormData(form);
    const customerName = String(fields.get('customerName') ?? '').trim();
    const customerPhone = String(fields.get('customerPhone') ?? '').replace(/[\s.-]/g, '');
    const notes = String(fields.get('notes') ?? '').trim();

    if (customerName.length < 2 || !/^(?:0|\+?84)(?:[35789]\d{8}|2\d{9})$/.test(customerPhone)) {
      setState('idle');
      setErrorCount((c) => c + 1);
      setValidationError(
        customerName.length < 2 ? 'Vui lòng nhập họ tên.' : 'Số điện thoại chưa hợp lệ.',
      );
      return;
    }

    setValidationError('');
    submitting.current = true;
    setState('sending');
    trackEvent('consultation_submit');

    try {
      await apiClient.post('/consultations', {
        customerName,
        customerPhone,
        ...(notes ? { notes } : {}),
      });
      form.reset();
      setState('sent');
      trackEvent('consultation_success');
    } catch {
      setState('error');
      trackEvent('consultation_error');
    } finally {
      submitting.current = false;
    }
  }

  if (variant === 'modal') {
    if (state === 'sent') {
      return (
        <motion.div
          key="modal-sent"
          initial={prefersReducedMotion ? false : { opacity: 0, y: 10, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          className={modalStyles.successState}
          role="status"
          aria-live="polite"
        >
          <motion.div
            initial={prefersReducedMotion ? false : { scale: 0.65, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 420, damping: 22, delay: 0.06 }}
            className={modalStyles.successIcon}
            aria-hidden="true"
          >
            <CheckCircle2 size={28} strokeWidth={2.2} />
          </motion.div>
          <h3 className={modalStyles.successTitle}>Đã gửi thông tin tư vấn!</h3>
          <p className={modalStyles.successText}>
            Cảm ơn bạn đã liên hệ. Nhân viên Điện lạnh Minh Nhật sẽ gọi lại trong thời gian sớm nhất để hỗ trợ.
          </p>
          <div className={modalStyles.successActions}>
            {onClose && (
              <motion.button
                type="button"
                whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                className={modalStyles.submitBtn}
                style={{ width: 'auto', minWidth: 140 }}
                onClick={onClose}
              >
                Đóng
              </motion.button>
            )}
            <motion.button
              type="button"
              whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
              className={modalStyles.secondaryBtn}
              onClick={() => setState('idle')}
            >
              Gửi yêu cầu khác
            </motion.button>
          </div>
        </motion.div>
      );
    }

    return (
      <form className={modalStyles.form} onSubmit={submit} aria-busy={state === 'sending'} noValidate>
        <fieldset disabled={state === 'sending'} className={modalStyles.fieldset}>
          <div className={modalStyles.fieldRow}>
            <label className={modalStyles.label}>
              <span>
                Họ tên <span className={modalStyles.required}>*</span>
              </span>
              <input
                ref={firstInputRef}
                className={modalStyles.input}
                name="customerName"
                placeholder="VD: Nguyễn Văn A"
                autoComplete="name"
                required
                minLength={2}
                maxLength={100}
              />
            </label>
            <label className={modalStyles.label}>
              <span>
                Số điện thoại <span className={modalStyles.required}>*</span>
              </span>
              <input
                className={modalStyles.input}
                name="customerPhone"
                type="tel"
                inputMode="tel"
                placeholder="VD: 0939 370 109"
                autoComplete="tel"
                required
                minLength={8}
                maxLength={24}
              />
            </label>
          </div>

          {showNotes && (
            <label className={modalStyles.label}>
              <span>
                Tình trạng thiết bị / nhu cầu{' '}
                <span className={modalStyles.optional}>(không bắt buộc)</span>
              </span>
              <textarea
                className={modalStyles.textarea}
                name="notes"
                defaultValue={defaultNotes}
                maxLength={1500}
                rows={3}
                placeholder="VD: Máy lạnh không mát, cần kiểm tra hoặc vệ sinh tại Ninh Kiều..."
              />
            </label>
          )}

          <p className={modalStyles.reassurance}>
            <CheckCircle2 size={17} aria-hidden="true" />
            <span>Nhân viên Minh Nhật sẽ gọi lại trong thời gian sớm nhất.</span>
          </p>

          <p className={modalStyles.privacyNotice}>
            Bằng việc gửi thông tin, bạn đồng ý để Minh Nhật liên hệ tư vấn theo{' '}
            <Link href="/privacy-policy" onClick={onClose}>
              Chính sách bảo mật
            </Link>
            .
          </p>

          <motion.button
            type="submit"
            whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
            className={modalStyles.submitBtn}
          >
            <span>{state === 'sending' ? 'Đang gửi…' : 'Gửi yêu cầu tư vấn'}</span>
            {state !== 'sending' && <ArrowRight size={17} strokeWidth={2.3} aria-hidden="true" />}
          </motion.button>
        </fieldset>

        <AnimatePresence mode="wait">
          {validationError && (
            <motion.p
              key={`modal-val-${errorCount}`}
              role="alert"
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: -6 }}
              animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, x: [0, -6, 5, -3, 0] }}
              exit={{ opacity: 0 }}
              transition={{ duration: prefersReducedMotion ? 0.14 : 0.34, ease: [0.22, 1, 0.36, 1] }}
              className={modalStyles.errorBox}
            >
              {validationError}
            </motion.p>
          )}
        </AnimatePresence>

        <AnimatePresence mode="wait">
          {state === 'error' && (
            <motion.p
              key="modal-net-err"
              role="alert"
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className={modalStyles.errorBox}
            >
              Chưa gửi được thông tin. Vui lòng thử lại hoặc{' '}
              <a href={siteContent.phoneHref}>gọi {siteContent.phoneDisplay}</a> hoặc{' '}
              <a href={siteContent.zalo} target="_blank" rel="noreferrer">
                nhắn Zalo
              </a>
              .
            </motion.p>
          )}
        </AnimatePresence>
      </form>
    );
  }

  return (
    <form className="grid gap-4" onSubmit={submit} aria-busy={state === 'sending'}>
      <fieldset disabled={state === 'sending'} className="grid min-w-0 gap-4 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm font-semibold text-[#16357A]">
          Họ tên
          <input className={fieldClass} name="customerName" autoComplete="name" required minLength={2} maxLength={100} />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold text-[#16357A]">
          Số điện thoại
          <input className={fieldClass} name="customerPhone" type="tel" autoComplete="tel" required minLength={8} maxLength={24} />
        </label>
        <p className="consultation-reassurance"><CheckCircle2 size={18} aria-hidden="true" />Nhân viên Minh Nhật sẽ gọi lại trong thời gian sớm nhất.</p>
        <p className="text-xs leading-relaxed text-slate-600 sm:col-span-2 dark:text-slate-300">
          Bằng việc gửi thông tin, bạn đồng ý để Minh Nhật liên hệ tư vấn theo{' '}
          <Link href="/privacy-policy" className="font-semibold text-[#005CB8] underline underline-offset-2 hover:text-[#16357A] dark:text-sky-400">
            Chính sách bảo mật
          </Link>
          .
        </p>
        <motion.button
          type="submit"
          whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
          className="mn-button sm:col-span-2 min-h-[48px]"
        >
          {state === 'sending' ? 'Đang gửi…' : 'Gửi yêu cầu tư vấn'}
        </motion.button>
      </fieldset>
      <AnimatePresence mode="wait">
        {validationError && (
          <motion.p
            key={`form-val-${errorCount}`}
            role="alert"
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: -6 }}
            animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, x: [0, -6, 5, -3, 0] }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReducedMotion ? 0.14 : 0.34, ease: [0.22, 1, 0.36, 1] }}
            className="text-sm font-bold text-rose-700"
          >
            {validationError}
          </motion.p>
        )}
      </AnimatePresence>
      <AnimatePresence mode="wait">
        {state === 'sent' && (
          <motion.p
            key="form-sent"
            role="status"
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-semibold text-emerald-900"
          >
            Đã gửi thông tin. Nhân viên Minh Nhật sẽ gọi lại để tư vấn.
          </motion.p>
        )}
      </AnimatePresence>
      <AnimatePresence mode="wait">
        {state === 'error' && (
          <motion.p
            key="form-net-err"
            role="alert"
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="text-sm font-semibold text-rose-800"
          >
            Chưa gửi được thông tin. Vui lòng thử lại hoặc{' '}
            <a className="inline-flex min-h-[44px] items-center font-bold underline" href={siteContent.phoneHref}>gọi {siteContent.phoneDisplay}</a>{' '}
            hoặc{' '}
            <a className="inline-flex min-h-[44px] items-center gap-1 font-bold underline" href={siteContent.zalo} target="_blank" rel="noreferrer">
              <MessageCircle size={14} aria-hidden="true" /> nhắn Zalo
            </a>.
          </motion.p>
        )}
      </AnimatePresence>
    </form>
  );
}
