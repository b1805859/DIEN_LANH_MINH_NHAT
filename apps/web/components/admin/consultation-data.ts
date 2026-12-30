import { useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { apiClient } from '@/lib/api/client';

export type Consultation = {
  id: string;
  customerName: string;
  customerPhone: string;
  notes: string;
  createdAt: string;
  contactedAt: string | null;
};
export type Status = 'pending' | 'contacted' | 'all';
export type Period = 0 | 1 | 7;
type Filters = { status: Status; days: Period; search: string; page: number; pageSize: number };
type Dashboard = {
  services: number;
  categories: number;
  faqs: number;
  blog: number;
  consultations: number;
  consultationOverview: {
    todayCount: number;
    last7DaysCount: number;
    pendingCount: number;
    contactedCount: number;
    latestCreatedAt: string | null;
  };
};

export function useDashboard() {
  return useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: async ({ signal }) =>
      (await apiClient.get<Dashboard>('/admin/dashboard', { signal })).data,
    retry: 1,
  });
}

export function useConsultations(filters: Filters) {
  return useQuery({
    queryKey: ['admin-consultations', filters],
    queryFn: async ({ signal }) =>
      (
        await apiClient.post<{ total: number; items: Consultation[] }>(
          '/consultations/search',
          filters,
          { signal },
        )
      ).data,
    retry: (attempt, error) => attempt < 1 && !accessDenied(error),
    gcTime: 0,
  });
}

export function accessDenied(error: unknown) {
  return isAxiosError(error) && error.response?.status === 403;
}

export function callUrl(phone: string) {
  return 'tel:' + phone.replace(/^84/, '+84').replace(/[^+\d]/g, '');
}

const dateTime = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
export function formatTime(iso: string) {
  return dateTime.format(new Date(iso));
}
