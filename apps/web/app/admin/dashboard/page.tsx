'use client';

import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  BookOpen,
  FolderTree,
  Headset,
  HelpCircle,
  History,
  RefreshCw,
  TrendingUp,
  Wrench,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { DashboardTrends } from '@/components/admin/dashboard-trends';
import { QueryBoundary } from '@/components/layout/query-boundary';
import { Button } from '@/components/ui/button';
import { AUTH_TOKEN_CHANGE_EVENT, getStoredAccessToken } from '@/lib/auth/tokens';
import { apiClient } from '@/lib/api/client';

type ConsultationOverview = {
  todayCount: number;
  last7DaysCount: number;
  pendingCount: number;
  contactedCount: number;
  latestCreatedAt: string | null;
};

type DashboardData = {
  services?: number;
  categories?: number;
  faqs?: number;
  blog?: number;
  consultations?: number;
  consultationOverview?: ConsultationOverview;
  [key: string]: number | ConsultationOverview | undefined;
};

const resources = [
  {
    key: 'services',
    mobileLabel: 'Dịch vụ',
    label: 'Dịch vụ kỹ thuật',
    desc: 'Quản lý bảng dịch vụ máy lạnh, máy giặt, tủ lạnh & điện nước',
    icon: Wrench,
    accent: 'from-[#00C2FF] to-[#0084FF]',
  },
  {
    key: 'consultations',
    mobileLabel: 'Tư vấn',
    label: 'Yêu cầu tư vấn',
    desc: 'Tiếp nhận thông tin khách hàng từ website và đánh dấu đã liên hệ',
    icon: Headset,
    accent: 'from-[#0084FF] to-[#16357A]',
  },
  {
    key: 'blog',
    mobileLabel: 'Bài viết',
    label: 'Bài viết & Cẩm nang',
    desc: 'Chia sẻ mẹo tiết kiệm điện, vệ sinh máy và nhận biết lỗi',
    icon: BookOpen,
    accent: 'from-[#0084FF] to-[#0084FF]',
  },
  {
    key: 'categories',
    mobileLabel: 'Danh mục',
    label: 'Danh mục chuyên môn',
    desc: 'Phân nhóm nội dung bài viết và nhóm thiết bị điện lạnh',
    icon: FolderTree,
    accent: 'from-[#00C2FF] to-[#0084FF]',
  },
  {
    key: 'faqs',
    mobileLabel: 'Hỏi đáp',
    label: 'Hỏi đáp (FAQ)',
    desc: 'Giải đáp các câu hỏi thường gặp về bảo hành và báo giá',
    icon: HelpCircle,
    accent: 'from-[#00C2FF] to-[#0084FF]',
  },
  {
    key: 'history',
    mobileLabel: 'Lịch sử',
    label: 'Nhật ký hệ thống',
    desc: 'Theo dõi lịch sử chỉnh sửa dữ liệu và hoàn tác phiên bản',
    icon: History,
    accent: 'from-[#0084FF] to-[#16357A]',
  },
];

function getNumberValue(data: DashboardData | undefined, key: string) {
  if (key === 'history') return '—';
  const value = data?.[key];
  return typeof value === 'number' ? value : 0;
}

function formatLatestTime(iso: string | null | undefined) {
  if (!iso) {
    return 'Chưa có yêu cầu nào';
  }

  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(iso));
}

function AdminDashboardPageContent() {
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string | null>(null);

  useEffect(() => {
    const syncToken = () => setToken(getStoredAccessToken());
    syncToken();
    window.addEventListener(AUTH_TOKEN_CHANGE_EVENT, syncToken);
    return () => window.removeEventListener(AUTH_TOKEN_CHANGE_EVENT, syncToken);
  }, []);

  const { data, isError, isFetching, isLoading, refetch } = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: async () => {
      const response = await apiClient.get('/admin/dashboard', {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      return response.data as DashboardData;
    },
    enabled: Boolean(token),
  });

  const refreshDashboard = () => {
    void refetch();
    void queryClient.invalidateQueries({ queryKey: ['admin-trends'] });
  };
  const consultationOverview = data?.consultationOverview;

  return (
    <main className="mn-admin-dashboard w-full px-4 py-6 sm:px-6 lg:px-6 lg:py-6">
      <div className="mn-admin-mobile-page-heading">
        <div>
          <h1>Tổng quan</h1>
          <p>
            {new Intl.DateTimeFormat('vi-VN', {
              weekday: 'long',
              day: '2-digit',
              month: '2-digit',
              year: 'numeric',
              timeZone: 'Asia/Ho_Chi_Minh',
            }).format(new Date())}
          </p>
        </div>
        <button
          type="button"
          aria-label="Làm mới tổng quan"
          disabled={isFetching}
          onClick={refreshDashboard}
        >
          <RefreshCw size={20} />
        </button>
      </div>
      {/* Aurora Command Hero Banner */}
      <section className="mn-admin-hero-banner relative overflow-hidden rounded-3xl p-6 text-white shadow-xl sm:p-8">
        <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <h1 className="mt-3 text-2xl font-black tracking-tight text-white sm:text-4xl">
              Tổng quan vận hành
            </h1>
            <p className="mt-2.5 text-sm font-medium leading-6 text-[#E0F4FF]/85 sm:text-base">
              Quản lý đồng bộ yêu cầu tư vấn khách hàng tại Cần Thơ, danh mục dịch vụ kỹ thuật và
              nội dung cẩm nang trong cùng một không gian làm việc.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/admin/consultations"
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#FF7A00] px-5 text-sm font-black text-white shadow-lg shadow-[#FF7A00]/30 transition hover:-translate-y-0.5 hover:brightness-105 hover:bg-[#E56D00]"
            >
              <Headset className="h-4 w-4" />
              Yêu cầu tư vấn
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Button
              type="button"
              variant="outline"
              className="h-11 gap-2 rounded-xl border-white/25 bg-white/10 px-4 font-black text-white backdrop-blur-md hover:bg-white/20 hover:text-white"
              disabled={isFetching}
              onClick={refreshDashboard}
            >
              <RefreshCw className={isFetching ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} />
              Làm mới
            </Button>
          </div>
        </div>
      </section>

      {!token ? (
        <p className="mt-6 rounded-2xl border border-amber-200 bg-amber-50/90 p-4 text-sm font-semibold text-amber-900 backdrop-blur-md">
          Vui lòng{' '}
          <Link href="/admin/login" className="font-bold text-primary underline">
            đăng nhập
          </Link>{' '}
          để quản trị.
        </p>
      ) : null}

      {isError ? (
        <div className="mt-6 rounded-2xl border border-red-200 bg-red-50/90 p-4 text-sm font-semibold text-red-900 backdrop-blur-md">
          Không tải được số liệu tổng quan. Vui lòng kiểm tra kết nối API rồi thử lại.
        </div>
      ) : null}

      {token ? (
        <section className="mn-admin-booking-overview mn-admin-glass-panel mt-6 overflow-hidden rounded-3xl p-5 sm:p-6">
          <div className="mn-admin-overview-heading flex flex-col gap-3 border-b border-[#16357A]/10 pb-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3.5">
              <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#00C2FF] to-[#0084FF] text-white shadow-lg shadow-[#00C2FF]/25">
                <Headset className="h-6 w-6" />
              </span>
              <div>
                <p className="text-xs font-black tracking-wider text-[#0066CC] uppercase">
                  Trạng thái tiếp nhận thời gian thực
                </p>
                <h2 className="text-lg font-black text-[#16357A] sm:text-xl">
                  Tóm tắt yêu cầu tư vấn khách hàng
                </h2>
              </div>
            </div>
            <Link
              href="/admin/consultations"
              className="inline-flex h-10 items-center gap-2 self-start rounded-xl border border-[#00C2FF]/30 bg-[#00C2FF]/10 px-4 text-xs font-black text-[#16357A] transition hover:bg-[#00C2FF]/20 sm:self-auto"
            >
              Xem danh sách tư vấn
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mn-admin-kpi-grid mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <DashboardMetric
              label="Chờ gọi lại"
              mobileLabel="Chờ gọi"
              value={consultationOverview?.pendingCount ?? 0}
              helper="Cần liên hệ tư vấn với khách"
              tone="amber"
            />
            <DashboardMetric
              label="Yêu cầu hôm nay"
              mobileLabel="Hôm nay"
              value={consultationOverview?.todayCount ?? 0}
              helper="Gửi mới trong ngày"
              tone="cyan"
            />
            <DashboardMetric
              label="7 ngày gần đây"
              mobileLabel="7 ngày qua"
              value={consultationOverview?.last7DaysCount ?? 0}
              helper="Tổng lượt gửi tư vấn"
              tone="sky"
            />
            <DashboardMetric
              label="Đã liên hệ"
              mobileLabel="Đã liên hệ"
              value={consultationOverview?.contactedCount ?? 0}
              helper={
                consultationOverview?.latestCreatedAt
                  ? `Mới nhất: ${formatLatestTime(consultationOverview.latestCreatedAt)}`
                  : 'Chưa có yêu cầu nào'
              }
              tone="emerald"
            />
          </div>
        </section>
      ) : null}

      {consultationOverview && !isError && (
        <div className="mn-admin-mobile-schedule-summary">
          <Headset size={22} aria-hidden="true" />
          <span>
            {consultationOverview.pendingCount
              ? `${consultationOverview.pendingCount} yêu cầu tư vấn chờ gọi lại`
              : 'Không có yêu cầu tư vấn đang chờ'}
          </span>
          <Link href="/admin/consultations">
            Xem yêu cầu <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
      )}
      {token && <DashboardTrends token={token} />}
      {/* Bento Grid for Content & Operations */}
      <div className="mn-admin-resources mt-6">
        <div className="mb-3 flex items-center justify-between px-1">
          <h2 className="text-base font-black tracking-tight text-[#16357A] uppercase">
            Phân hệ quản trị dữ liệu
          </h2>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0066CC]">
            <TrendingUp className="h-3.5 w-3.5" />
            Truy cập nhanh 1 chạm
          </span>
        </div>

        <div className="mn-admin-resources-grid grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {resources.map((resource) => {
            const Icon = resource.icon;

            return (
              <Link
                key={resource.key}
                href={`/admin/${resource.key}`}
                className="mn-admin-bento-card group relative overflow-hidden rounded-2xl p-5 transition duration-300"
              >
                <div className="flex items-start justify-between gap-3">
                  <span
                    className={`inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br ${resource.accent} text-white shadow-md shadow-[#00C2FF]/20`}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#DCE8F8]/80 bg-white/80 text-[#475569] transition group-hover:translate-x-0.5 group-hover:border-[#00C2FF] group-hover:bg-[#E0F4FF] group-hover:text-[#0084FF]">
                    <ArrowRight className="h-4 w-4" />
                  </span>
                </div>

                <div className="mt-4">
                  <span className="block text-xs font-black tracking-wider text-[#0066CC] uppercase">
                    <span className="mn-admin-desktop-only">{resource.label}</span>
                    <span className="mn-admin-mobile-only">{resource.mobileLabel}</span>
                  </span>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="text-3xl font-black tracking-tight text-[#16357A]">
                      {isLoading ? '...' : getNumberValue(data, resource.key)}
                    </span>
                    <span className="text-xs font-bold text-[#475569]">bản ghi</span>
                  </div>
                  <p className="mt-2 text-xs font-semibold leading-5 text-[#475569]">
                    {resource.desc}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      </div>
      <nav className="mn-admin-mobile-shortcuts" aria-label="Tiện ích quản trị">
        <Link href="/admin/media">
          Media <ArrowRight size={16} />
        </Link>
        <Link href="/admin/seo">
          SEO <ArrowRight size={16} />
        </Link>
        <Link href="/admin/users">
          Tài khoản <ArrowRight size={16} />
        </Link>
      </nav>
    </main>
  );
}

function DashboardMetric({
  label,
  value,
  helper,
  tone,
  mobileLabel,
  mobileValue,
}: {
  mobileLabel?: string;
  mobileValue?: string | number;
  label: string;
  value: number;
  helper: string;
  tone: 'cyan' | 'sky' | 'amber' | 'emerald';
}) {
  const toneClasses = {
    cyan: 'border-[#00C2FF]/35 bg-gradient-to-br from-[#E0F4FF]/90 via-white/95 to-[#F2F7FF]/80 text-[#16357A]',
    sky: 'border-[#0084FF]/35 bg-gradient-to-br from-[#F2F7FF]/90 via-white/95 to-[#F2F7FF]/70 text-[#16357A]',
    amber:
      'border-amber-300/50 bg-gradient-to-br from-amber-50/90 via-white/95 to-orange-50/70 text-amber-950',
    emerald:
      'border-emerald-300/50 bg-gradient-to-br from-emerald-50/90 via-white/95 to-[#F2F7FF]/70 text-emerald-950',
  };

  const badgeColors = {
    cyan: 'bg-[#00C2FF]',
    sky: 'bg-[#0084FF]',
    amber: 'bg-amber-500',
    emerald: 'bg-emerald-500',
  };

  return (
    <div
      className={`mn-admin-overview-metric relative overflow-hidden rounded-2xl border p-4 shadow-sm backdrop-blur-md transition hover:-translate-y-0.5 hover:shadow-md ${toneClasses[tone]}`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-black tracking-wider text-[#475569] uppercase">
          <span className="mn-admin-desktop-only">{label}</span>
          <span className="mn-admin-mobile-only">{mobileLabel ?? label}</span>
        </p>
        <span className={`h-2 w-2 rounded-full ${badgeColors[tone]}`} />
      </div>
      <p className="mt-2.5 text-3xl font-black tracking-tight">
        <span className="mn-admin-desktop-only">{value}</span>
        <span className="mn-admin-mobile-only">{mobileValue ?? value}</span>
      </p>
      <p className="mt-1 truncate text-xs font-bold text-[#475569]">{helper}</p>
    </div>
  );
}

export default function AdminDashboardPage() {
  return (
    <QueryBoundary>
      <AdminDashboardPageContent />
    </QueryBoundary>
  );
}
