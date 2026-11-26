'use client';

import { useRef, useState, type FormEvent, type RefObject } from 'react';
import { ArrowRight, CheckCircle2, MessageCircle } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import { siteContent } from '@/lib/content/site-content';
import { trackEvent } from '@/lib/analytics';
import modalStyles from './consultation-modal.module.css';

const fieldClass =
  'min-h-12 w-full min-w-0 rounded-xl border border-[#c7e1f7] bg-[#f7fbff] px-3.5 py-2.5 text-slate-950 transition-[border-color,box-shadow,background-color] duration-150 focus:border-[#0284c7] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#38bdf8]/30';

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
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [validationError, setValidationError] = useState('');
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
        <div className={modalStyles.successState} role="status" aria-live="polite">
          <div className={modalStyles.successIcon} aria-hidden="true">
            <CheckCircle2 size={28} strokeWidth={2.2} />
          </div>
          <h3 className={modalStyles.successTitle}>Đã gửi thông tin tư vấn!</h3>
          <p className={modalStyles.successText}>
            Cảm ơn bạn đã liên hệ. Nhân viên Điện lạnh Minh Nhật sẽ gọi lại trong thời gian sớm nhất để hỗ trợ.
          </p>
          <div className={modalStyles.successActions}>
            {onClose && (
              <button
                type="button"
                className={modalStyles.submitBtn}
                style={{ width: 'auto', minWidth: 140 }}
                onClick={onClose}
              >
                Đóng
              </button>
            )}
            <button
              type="button"
              className={modalStyles.secondaryBtn}
              onClick={() => setState('idle')}
            >
              Gửi yêu cầu khác
            </button>
          </div>
        </div>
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

          <button type="submit" className={modalStyles.submitBtn}>
            <span>{state === 'sending' ? 'Đang gửi…' : 'Gửi yêu cầu tư vấn'}</span>
            {state !== 'sending' && <ArrowRight size={17} strokeWidth={2.3} aria-hidden="true" />}
          </button>
        </fieldset>

        {validationError && (
          <p role="alert" className={modalStyles.errorBox}>
            {validationError}
          </p>
        )}

        {state === 'error' && (
          <p role="alert" className={modalStyles.errorBox}>
            Chưa gửi được thông tin. Vui lòng thử lại hoặc{' '}
            <a href={siteContent.phoneHref}>gọi {siteContent.phoneDisplay}</a> hoặc{' '}
            <a href={siteContent.zalo} target="_blank" rel="noreferrer">
              nhắn Zalo
            </a>
            .
          </p>
        )}
      </form>
    );
  }

  return (
    <form className="grid gap-4" onSubmit={submit} aria-busy={state === 'sending'}>
      <fieldset disabled={state === 'sending'} className="grid min-w-0 gap-4 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm font-semibold text-[#061c3d]">
          Họ tên
          <input className={fieldClass} name="customerName" autoComplete="name" required minLength={2} maxLength={100} />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold text-[#061c3d]">
          Số điện thoại
          <input className={fieldClass} name="customerPhone" type="tel" autoComplete="tel" required minLength={8} maxLength={24} />
        </label>
        <p className="consultation-reassurance"><CheckCircle2 size={18} aria-hidden="true" />Nhân viên Minh Nhật sẽ gọi lại trong thời gian sớm nhất.</p>
        <button type="submit" className="mn-button sm:col-span-2 min-h-[48px]">
          {state === 'sending' ? 'Đang gửi…' : 'Gửi yêu cầu tư vấn'}
        </button>
      </fieldset>
      {validationError && <p role="alert" className="text-sm font-bold text-rose-700">{validationError}</p>}
      {state === 'sent' && (
        <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-semibold text-emerald-900">
          Đã gửi thông tin. Nhân viên Minh Nhật sẽ gọi lại để tư vấn.
        </p>
      )}
      {state === 'error' && (
        <p role="alert" className="text-sm font-semibold text-rose-800">
          Chưa gửi được thông tin. Vui lòng thử lại hoặc{' '}
          <a className="inline-flex min-h-[44px] items-center font-bold underline" href={siteContent.phoneHref}>gọi {siteContent.phoneDisplay}</a>{' '}
          hoặc{' '}
          <a className="inline-flex min-h-[44px] items-center gap-1 font-bold underline" href={siteContent.zalo} target="_blank" rel="noreferrer">
            <MessageCircle size={14} aria-hidden="true" /> nhắn Zalo
          </a>.
        </p>
      )}
    </form>
  );
}
