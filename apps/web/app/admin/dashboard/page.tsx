'use client';

import Link from 'next/link';
import { useIsFetching, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  ChartNoAxesCombined,
  CheckCheck,
  ChevronRight,
  FolderTree,
  Headset,
  HelpCircle,
  Phone,
  PhoneOutgoing,
  RefreshCw,
  Wrench,
} from 'lucide-react';
import { DashboardTrends } from '@/components/admin/dashboard-trends';
import {
  accessDenied,
  callUrl,
  formatTime,
  useConsultations,
  useDashboard,
} from '@/components/admin/consultation-data';
import { QueryBoundary } from '@/components/layout/query-boundary';
import styles from './dashboard.module.css';

const resources = [
  { key: 'services', label: 'Dịch vụ', icon: Wrench },
  { key: 'blog', label: 'Bài viết', icon: BookOpen },
  { key: 'categories', label: 'Danh mục', icon: FolderTree },
  { key: 'faqs', label: 'Hỏi đáp', icon: HelpCircle },
] as const;

const metrics = [
  { key: 'pendingCount', label: 'Chờ gọi lại', icon: PhoneOutgoing, query: 'status=pending' },
  { key: 'todayCount', label: 'Yêu cầu hôm nay', icon: Headset, query: 'status=all&days=1' },
  {
    key: 'last7DaysCount',
    label: '7 ngày qua',
    icon: ChartNoAxesCombined,
    query: 'status=all&days=7',
  },
  { key: 'contactedCount', label: 'Đã liên hệ', icon: CheckCheck, query: 'status=contacted' },
] as const;
const date = new Intl.DateTimeFormat('vi-VN', {
  weekday: 'long',
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  timeZone: 'Asia/Ho_Chi_Minh',
});
const shortDate = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});
const numeric = new Intl.NumberFormat('vi-VN');
const count = (value?: number) => (value == null ? '—' : numeric.format(value));

function Dashboard() {
  const dashboard = useDashboard();
  const queue = useConsultations({ status: 'pending', days: 0, page: 1, pageSize: 4, search: '' });
  const denied = accessDenied(queue.error);
  const client = useQueryClient();
  const refreshing = useIsFetching() > 0;
  const summary = dashboard.data?.consultationOverview;
  return (
    <main className={styles.dashboard}>
      <div className={styles.heading}>
        <div>
          <h1>Tổng quan</h1>
          <p>
            <CalendarDays size={15} />
            {date.format(new Date())}
          </p>
        </div>
        <button
          type="button"
          disabled={refreshing}
          aria-label="Làm mới tổng quan"
          onClick={() => client.invalidateQueries()}
        >
          <RefreshCw size={16} className={refreshing ? 'motion-safe:animate-spin' : ''} />
          <span>Làm mới</span>
        </button>
      </div>
      {dashboard.isError && (
        <p role="alert" className={styles.error}>
          Không tải được số liệu mới. Hãy làm mới để thử lại.
        </p>
      )}
      <section
        className={styles.metrics}
        aria-label="Yêu cầu tư vấn"
        aria-busy={dashboard.isPending}
      >
        {metrics.map(({ key, query, label, icon: Icon }) => {
          const value = (
            <>
              <span>
                <Icon size={21} />
              </span>
              <div>
                {key === 'todayCount' ? (
                  <>
                    <span className={styles.wideLabel}>Yêu cầu hôm nay</span>
                    <span className={styles.shortLabel}>Hôm nay</span>
                  </>
                ) : (
                  label
                )}
                <strong>{count(summary?.[key])}</strong>
              </div>
            </>
          );
          return denied ? (
            <div key={key}>{value}</div>
          ) : (
            <Link
              key={key}
              aria-label={label + ' ' + count(summary?.[key])}
              href={'/admin/consultations?' + query}
            >
              {value}
              <ArrowUpRight size={16} />
            </Link>
          );
        })}
      </section>
      <div className={styles.activity}>
        <DashboardTrends />
        {!denied && (
          <section className={styles.queue}>
            <div className={styles.title}>
              <h2>Khách chờ gọi</h2>
              <span>{count(queue.data?.total)}</span>
            </div>
            {queue.isPending ? (
              <p role="status">Đang tải danh sách…</p>
            ) : queue.isError ? (
              <p role="alert">
                Không tải được danh sách. <button onClick={() => queue.refetch()}>Thử lại</button>
              </p>
            ) : queue.data.items.length ? (
              <ul>
                {queue.data.items.map((item) => {
                  const initials = item.customerName
                    .trim()
                    .split(/\s+/)
                    .slice(-2)
                    .map((word) => word[0])
                    .join('')
                    .toUpperCase();
                  return (
                    <li key={item.id}>
                      <span aria-hidden>{initials}</span>
                      <div>
                        <strong title={item.customerName}>{item.customerName}</strong>
                        <small>{item.customerPhone}</small>
                      </div>
                      <time dateTime={item.createdAt} title={formatTime(item.createdAt)}>
                        {shortDate.format(new Date(item.createdAt))}
                      </time>
                      <a
                        href={callUrl(item.customerPhone)}
                        aria-label={'Gọi ' + item.customerName + ' ' + item.customerPhone}
                      >
                        <Phone size={17} />
                      </a>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p>
                <CheckCheck size={32} />
                Không có khách đang chờ gọi lại.
              </p>
            )}
            <Link href="/admin/consultations?status=pending">
              Xem danh sách chờ <ArrowRight size={16} />
            </Link>
          </section>
        )}
      </div>
      <section className={styles.resources}>
        <h2>Nội dung website</h2>
        <div>
          {resources.map(({ key, label, icon: Icon }) => (
            <Link key={key} href={'/admin/' + key}>
              <Icon size={19} />
              {label}
              <strong>{count(dashboard.data?.[key])}</strong>
              <ChevronRight size={16} />
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}

export default function AdminDashboardPage() {
  return (
    <QueryBoundary>
      <Dashboard />
    </QueryBoundary>
  );
}
