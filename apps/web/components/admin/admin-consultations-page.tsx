'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Clock3,
  Headset,
  Phone,
  RefreshCw,
  RotateCcw,
  Search,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { QueryBoundary } from '@/components/layout/query-boundary';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/client';
import { AUTH_TOKEN_CHANGE_EVENT, getStoredAccessToken } from '@/lib/auth/tokens';
import { cn } from '@/lib/utils';

type ConsultationRequest = {
  id: string;
  customerName: string;
  customerPhone: string;
  notes: string;
  createdAt: string;
  contactedAt: string | null;
};

type StatusFilter = 'pending' | 'contacted' | 'all';

function getTodayKey() {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function toVietnamDateKey(iso: string) {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(iso));
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function formatDateTime(iso: string) {
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(iso));
}

function AdminConsultationsPageContent() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [token, setToken] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('pending');
  const [search, setSearch] = useState('');

  useEffect(() => {
    const syncToken = () => setToken(getStoredAccessToken());
    syncToken();
    window.addEventListener(AUTH_TOKEN_CHANGE_EVENT, syncToken);
    return () => window.removeEventListener(AUTH_TOKEN_CHANGE_EVENT, syncToken);
  }, []);

  const consultationsQuery = useQuery({
    queryKey: ['admin-consultations'],
    enabled: Boolean(token),
    queryFn: async () => {
      const response = await apiClient.get<ConsultationRequest[]>('/consultations', {
        params: { status: 'all' },
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      return response.data;
    },
  });

  const markContacted = useMutation({
    mutationFn: (id: string) =>
      apiClient.patch(
        `/consultations/${id}/contacted`,
        undefined,
        { headers: token ? { Authorization: `Bearer ${token}` } : undefined },
      ),
    onSuccess: async () => {
      toast({
        title: 'Đã cập nhật trạng thái',
        description: 'Yêu cầu tư vấn đã được đánh dấu là đã liên hệ.',
        variant: 'success',
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-consultations'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] }),
      ]);
    },
    onError: () => {
      toast({
        title: 'Không cập nhật được trạng thái',
        description: 'Vui lòng tải lại dữ liệu và thử lại.',
        variant: 'error',
      });
    },
  });

  const markPending = useMutation({
    mutationFn: (id: string) =>
      apiClient.patch(
        `/consultations/${id}/pending`,
        undefined,
        { headers: token ? { Authorization: `Bearer ${token}` } : undefined },
      ),
    onSuccess: async () => {
      toast({
        title: 'Đã chuyển về chờ gọi lại',
        description: 'Yêu cầu tư vấn đã được đưa lại vào danh sách chờ liên hệ.',
        variant: 'success',
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-consultations'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] }),
      ]);
    },
    onError: () => {
      toast({
        title: 'Không cập nhật được trạng thái',
        description: 'Vui lòng tải lại dữ liệu và thử lại.',
        variant: 'error',
      });
    },
  });

  const allItems = useMemo(() => consultationsQuery.data ?? [], [consultationsQuery.data]);
  const todayKey = getTodayKey();

  const stats = useMemo(() => {
    let pending = 0;
    let contacted = 0;
    let today = 0;
    for (const item of allItems) {
      if (item.contactedAt) {
        contacted += 1;
      } else {
        pending += 1;
      }
      if (toVietnamDateKey(item.createdAt) === todayKey) {
        today += 1;
      }
    }
    return {
      total: allItems.length,
      pending,
      contacted,
      today,
    };
  }, [allItems, todayKey]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allItems.filter((item) => {
      if (statusFilter === 'pending' && item.contactedAt !== null) return false;
      if (statusFilter === 'contacted' && item.contactedAt === null) return false;
      if (!q) return true;
      return (
        item.customerName.toLowerCase().includes(q) ||
        item.customerPhone.toLowerCase().includes(q) ||
        item.notes.toLowerCase().includes(q)
      );
    });
  }, [allItems, search, statusFilter]);

  const isMutating = markContacted.isPending || markPending.isPending;

  return (
    <main className="mn-admin-bookings-page w-full px-3 py-5 sm:px-6 lg:px-8 lg:py-8">
      <div className="mn-admin-bookings-heading flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <p className="text-xs font-black uppercase tracking-wide text-[#0066CC]">
            Tiếp nhận khách hàng
          </p>
          <h1 className="mt-1 text-3xl font-black tracking-tight text-[#16357A]">
            Quản lý yêu cầu tư vấn
          </h1>
          <p className="mt-2 text-sm font-semibold text-[#475569]">
            Theo dõi yêu cầu tư vấn từ website và trợ lý AI, gọi lại hỗ trợ và đánh dấu đã liên hệ.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          className="mn-admin-reload h-11 gap-2 self-start font-black"
          aria-label="Tải lại yêu cầu tư vấn"
          disabled={consultationsQuery.isFetching}
          onClick={() => consultationsQuery.refetch()}
        >
          <RefreshCw className={cn('h-4 w-4', consultationsQuery.isFetching && 'animate-spin')} />
          <span className="mn-admin-desktop-only">Tải lại</span>
        </Button>
      </div>

      <section className="mn-admin-booking-stats mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard label="Chờ gọi lại" mobileLabel="Chờ gọi" value={stats.pending} tone="amber" />
        <SummaryCard label="Yêu cầu hôm nay" mobileLabel="Hôm nay" value={stats.today} tone="primary" />
        <SummaryCard label="Đã liên hệ" mobileLabel="Đã liên hệ" value={stats.contacted} tone="sky" />
        <SummaryCard label="Tổng yêu cầu" mobileLabel="Tổng cộng" value={stats.total} tone="slate" />
      </section>

      <section
        id="yeu-cau-tu-van"
        className="mn-admin-schedule-panel mt-5 overflow-hidden rounded-xl border border-[#DCE8F8] bg-white shadow-sm"
      >
        <div className="flex flex-col gap-3 border-b border-[#DCE8F8] bg-[#F2F7FF]/70 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="inline-flex flex-wrap gap-1.5 rounded-lg bg-white p-1 border border-[#DCE8F8]">
            {(
              [
                { id: 'pending', label: `Chờ gọi lại (${stats.pending})` },
                { id: 'contacted', label: `Đã liên hệ (${stats.contacted})` },
                { id: 'all', label: `Tất cả (${stats.total})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                aria-pressed={statusFilter === tab.id}
                onClick={() => setStatusFilter(tab.id)}
                className={cn(
                  'inline-flex h-9 items-center rounded-md px-3 text-xs font-black transition sm:text-sm',
                  statusFilter === tab.id
                    ? 'bg-[#0084FF] text-white shadow-sm'
                    : 'text-[#475569] hover:bg-[#F2F7FF] hover:text-[#16357A]',
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <label className="relative block lg:w-80">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#475569]" />
            <input
              className="h-10 w-full rounded-md border border-[#DCE8F8] bg-white pl-9 pr-3 text-sm font-semibold outline-none focus:border-primary focus:ring-4 focus:ring-primary/10"
              value={search}
              aria-label="Tìm tên, số điện thoại hoặc ghi chú"
              placeholder="Tìm tên, SĐT hoặc ghi chú..."
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
        </div>

        <div className="p-4 sm:p-5">
          {consultationsQuery.isLoading ? (
            <div className="grid min-h-56 place-items-center text-sm font-semibold text-[#475569]">
              Đang tải danh sách yêu cầu tư vấn...
            </div>
          ) : null}

          {consultationsQuery.isError ? (
            <div className="rounded-lg border border-red-200 bg-red-50 p-5 text-center">
              <p className="font-black text-red-900">Không tải được yêu cầu tư vấn</p>
              <p className="mt-1 text-sm font-semibold text-red-700">
                Vui lòng kiểm tra kết nối API và thử tải lại.
              </p>
            </div>
          ) : null}

          {consultationsQuery.data && filteredItems.length === 0 ? (
            <div className="grid min-h-40 place-items-center rounded-lg border border-dashed border-[#DCE8F8] bg-[#F2F7FF] p-6 text-center">
              <div>
                <Headset className="mx-auto h-7 w-7 text-[#0084FF]/70" aria-hidden="true" />
                <p className="mt-2 text-sm font-bold text-[#16357A]">
                  {search.trim()
                    ? 'Không tìm thấy yêu cầu tư vấn phù hợp.'
                    : statusFilter === 'pending'
                      ? 'Hiện chưa có yêu cầu tư vấn nào đang chờ gọi lại.'
                      : statusFilter === 'contacted'
                        ? 'Chưa có yêu cầu nào được đánh dấu đã liên hệ.'
                        : 'Chưa có yêu cầu tư vấn nào.'}
                </p>
              </div>
            </div>
          ) : null}

          {consultationsQuery.data && filteredItems.length > 0 ? (
            <div className="grid gap-3 xl:grid-cols-2">
              {filteredItems.map((item) => {
                const isContacted = Boolean(item.contactedAt);
                return (
                  <article
                    key={item.id}
                    className="flex flex-col justify-between gap-4 rounded-xl border border-[#DCE8F8] bg-white p-4 shadow-sm transition hover:border-[#0084FF]/50"
                  >
                    <div>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h2 className="truncate text-base font-black text-[#16357A]">
                            {item.customerName}
                          </h2>
                          <a
                            href={`tel:${item.customerPhone.replace(/\D/g, '')}`}
                            className="mt-1 inline-flex items-center gap-1.5 text-sm font-black text-[#0084FF] hover:underline"
                          >
                            <Phone className="h-4 w-4" />
                            {item.customerPhone}
                          </a>
                        </div>
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-black',
                            isContacted
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'border-amber-200 bg-amber-50 text-amber-800',
                          )}
                        >
                          {isContacted ? (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Đã liên hệ
                            </>
                          ) : (
                            <>
                              <Clock3 className="h-3.5 w-3.5" />
                              Chờ gọi lại
                            </>
                          )}
                        </span>
                      </div>

                      {item.notes ? (
                        <p className="mt-3 whitespace-pre-wrap break-words rounded-lg bg-[#F2F7FF] p-3 text-sm font-medium leading-relaxed text-[#334155]">
                          {item.notes}
                        </p>
                      ) : (
                        <p className="mt-3 text-xs font-semibold italic text-[#64748B]">
                          Khách không để lại ghi chú thêm.
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#DCE8F8] pt-3">
                      <div className="text-xs font-semibold text-[#64748B]">
                        <p>Gửi lúc: {formatDateTime(item.createdAt)}</p>
                        {item.contactedAt ? (
                          <p className="text-emerald-700">
                            Đã liên hệ: {formatDateTime(item.contactedAt)}
                          </p>
                        ) : null}
                      </div>

                      {isContacted ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="gap-1.5 font-bold"
                          disabled={isMutating}
                          onClick={() => markPending.mutate(item.id)}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Chuyển lại chờ gọi
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          className="gap-1.5 bg-[#0084FF] font-bold text-white hover:bg-[#0066CC]"
                          disabled={isMutating}
                          onClick={() => markContacted.mutate(item.id)}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Đánh dấu đã liên hệ
                        </Button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : null}
        </div>
      </section>
    </main>
  );
}

function SummaryCard({
  label,
  mobileLabel,
  value,
  tone,
}: {
  label: string;
  mobileLabel: string;
  value: number;
  tone: 'primary' | 'sky' | 'amber' | 'slate';
}) {
  return (
    <div className="mn-admin-schedule-metric rounded-xl border p-4" data-tone={tone}>
      <p className="text-xs font-black uppercase tracking-wide">
        <span className="mn-admin-desktop-only">{label}</span>
        <span className="mn-admin-mobile-only">{mobileLabel}</span>
      </p>
      <p className="mt-2 text-3xl font-black">{value}</p>
    </div>
  );
}

export function AdminConsultationsPage() {
  return (
    <QueryBoundary>
      <AdminConsultationsPageContent />
    </QueryBoundary>
  );
}
