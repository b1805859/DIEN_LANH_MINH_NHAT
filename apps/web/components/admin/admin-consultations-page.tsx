'use client';

import { useMutation, useQueryClient, useIsFetching } from '@tanstack/react-query';
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Headset,
  Phone,
  RefreshCw,
  RotateCcw,
  Search,
} from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { QueryBoundary } from '@/components/layout/query-boundary';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/client';
import {
  accessDenied,
  callUrl,
  formatTime,
  useConsultations,
  useDashboard,
  type Consultation,
  type Status,
  type Period,
} from './consultation-data';
import styles from './admin-consultations.module.css';

const pageSize = 12;
const tabs = [
  { key: 'pending', label: 'Chờ gọi lại' },
  { key: 'contacted', label: 'Đã liên hệ' },
  { key: 'all', label: 'Tất cả' },
] as const;

function ConsultationList({
  initialStatus,
  initialDays,
}: {
  initialStatus: Status;
  initialDays: Period;
}) {
  const [status, setStatus] = useState(initialStatus);
  const [days, setDays] = useState(initialDays);
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const client = useQueryClient();
  const refreshing = useIsFetching() > 0;
  const { toast } = useToast();
  const dashboard = useDashboard();
  const summary = dashboard.data?.consultationOverview;
  const counts = {
    pending: summary?.pendingCount,
    contacted: summary?.contactedCount,
    all: dashboard.data?.consultations,
  };
  useEffect(() => {
    if (search === input.trim()) return;
    const timer = window.setTimeout(() => {
      setSearch(input.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [input, search]);
  const query = useConsultations({ status, days, search, page, pageSize });
  const pages = query.data ? Math.max(1, Math.ceil(query.data.total / pageSize)) : undefined;
  useEffect(() => {
    if (pages && page > pages) setPage(pages);
  }, [pages, page]);
  const change = useMutation({
    mutationFn: (item: Consultation) =>
      apiClient.patch('/consultations/' + item.id + (item.contactedAt ? '/pending' : '/contacted')),
    onSuccess: async (_, item) => {
      setNotice(
        item.contactedAt ? 'Đã chuyển lại danh sách chờ gọi.' : 'Đã đánh dấu liên hệ thành công.',
      );
      await client.invalidateQueries();
    },
    onError: () =>
      toast({
        title: 'Không cập nhật được trạng thái',
        description: 'Vui lòng tải lại danh sách và thử lại.',
        variant: 'error',
      }),
  });
  const waiting = search !== input.trim();
  const filtered = !!search || days !== 0;
  function clearFilters() {
    setDays(0);
    setInput('');
    setSearch('');
    setPage(1);
  }
  function goTo(next: number) {
    setPage(next);
    document.getElementById('yeu-cau-tu-van')?.scrollIntoView({ block: 'start' });
  }
  return (
    <main className={styles.page}>
      <header className={styles.heading}>
        <div>
          <h1>Yêu cầu tư vấn</h1>
          <p>
            {summary ? (
              <>
                {summary.todayCount} yêu cầu hôm nay · {summary.last7DaysCount} trong 7 ngày qua
              </>
            ) : dashboard.isError ? (
              'Không tải được thống kê.'
            ) : (
              'Đang tải thống kê…'
            )}
          </p>
        </div>
        <button
          type="button"
          aria-label="Tải lại yêu cầu tư vấn"
          disabled={refreshing}
          onClick={() => client.invalidateQueries()}
        >
          <RefreshCw size={16} className={refreshing ? 'motion-safe:animate-spin' : ''} />
          <span>Làm mới</span>
        </button>
      </header>
      <section id="yeu-cau-tu-van" className={styles.panel}>
        <div className={styles.tabs} role="group" aria-label="Trạng thái liên hệ">
          {tabs.map(({ key, label }) => (
            <button
              type="button"
              key={key}
              aria-pressed={key === status}
              onClick={() => {
                setStatus(key);
                setPage(1);
              }}
            >
              {label} {!filtered && <span>{counts[key] ?? '—'}</span>}
            </button>
          ))}
        </div>
        <div className={styles.tools}>
          <label>
            <Search size={17} />
            <input
              type="search"
              value={input}
              maxLength={150}
              aria-label="Tìm tên, số điện thoại hoặc ghi chú"
              placeholder="Tìm tên, SĐT hoặc ghi chú"
              onChange={(event) => setInput(event.target.value)}
            />
          </label>
          <select
            aria-label="Thời gian gửi"
            value={days}
            onChange={(event) => {
              setDays(Number(event.target.value) as Period);
              setPage(1);
            }}
          >
            <option value={0}>Mọi thời điểm</option>
            <option value={1}>Hôm nay</option>
            <option value={7}>7 ngày qua</option>
          </select>
          {filtered && (
            <button type="button" onClick={clearFilters}>
              Xóa bộ lọc
            </button>
          )}
        </div>
        {waiting || query.isPending ? (
          <p role="status" className={styles.message}>
            Đang tải yêu cầu…
          </p>
        ) : query.isError ? (
          <div className={styles.message} role="alert">
            {accessDenied(query.error) ? (
              'Tài khoản này không có quyền xem thông tin khách hàng.'
            ) : (
              <>
                Không tải được danh sách.{' '}
                <button type="button" onClick={() => query.refetch()}>
                  Thử lại
                </button>
              </>
            )}
          </div>
        ) : !query.data.items.length ? (
          <div className={styles.message} role="status">
            <Headset size={28} />
            {filtered
              ? 'Không tìm thấy yêu cầu phù hợp.'
              : status === 'pending'
                ? 'Không có khách đang chờ gọi lại.'
                : status === 'contacted'
                  ? 'Chưa có khách nào được liên hệ.'
                  : 'Chưa có yêu cầu tư vấn.'}
          </div>
        ) : (
          <>
            <div>
              {query.data.items.map((item) => (
                <article key={item.id} className={styles.row}>
                  <div className={styles.customer}>
                    <h2>{item.customerName}</h2>
                    <a href={callUrl(item.customerPhone)}>
                      <Phone size={15} />
                      {item.customerPhone}
                    </a>
                  </div>
                  <div className={styles.detail}>
                    <p>{item.notes || 'Không có ghi chú'}</p>
                    <time dateTime={item.createdAt}>Gửi lúc {formatTime(item.createdAt)}</time>
                  </div>
                  <div className={styles.state}>
                    {item.contactedAt ? (
                      <>
                        <span>
                          <CheckCircle2 size={15} />
                          Đã liên hệ
                        </span>
                        <time dateTime={item.contactedAt}>{formatTime(item.contactedAt)}</time>
                      </>
                    ) : (
                      <span className={styles.pending}>
                        <Clock3 size={15} />
                        Chờ gọi lại
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className={styles.update}
                    disabled={change.isPending}
                    onClick={() => change.mutate(item)}
                  >
                    {change.isPending && change.variables.id === item.id ? (
                      'Đang lưu…'
                    ) : item.contactedAt ? (
                      <>
                        <RotateCcw size={15} />
                        Chuyển lại chờ gọi
                      </>
                    ) : (
                      <>
                        <Check size={16} />
                        Đánh dấu đã liên hệ
                      </>
                    )}
                  </button>
                </article>
              ))}
            </div>
            <footer className={styles.pagination}>
              <span role="status">
                {(page - 1) * pageSize + 1}–{(page - 1) * pageSize + query.data.items.length} trong{' '}
                {query.data.total} yêu cầu
              </span>
              <button
                type="button"
                aria-label="Trang trước"
                disabled={page === 1}
                onClick={() => goTo(page - 1)}
              >
                <ChevronLeft size={18} />
              </button>
              <button
                type="button"
                aria-label="Trang sau"
                disabled={page === pages}
                onClick={() => goTo(page + 1)}
              >
                <ChevronRight size={18} />
              </button>
            </footer>
          </>
        )}
      </section>
      <div role="status" className={styles.notice}>
        {notice}
      </div>
    </main>
  );
}

function ConsultationFilters() {
  const params = useSearchParams();
  const status = params.get('status');
  const days = Number(params.get('days'));
  return (
    <ConsultationList
      key={params.toString()}
      initialStatus={status === 'all' || status === 'contacted' ? status : 'pending'}
      initialDays={days === 1 || days === 7 ? days : 0}
    />
  );
}

export function AdminConsultationsPage() {
  return (
    <QueryBoundary>
      <Suspense fallback={null}>
        <ConsultationFilters />
      </Suspense>
    </QueryBoundary>
  );
}
