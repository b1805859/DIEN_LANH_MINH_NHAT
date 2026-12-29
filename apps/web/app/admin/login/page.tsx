'use client';

import Link from 'next/link';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, Lock, Mail, ShieldCheck } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { MinhNhatLogoMark } from '@/components/brand/minh-nhat-logo';
import { QueryBoundary } from '@/components/layout/query-boundary';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/client';
import { setStoredAuthTokens } from '@/lib/auth/tokens';

const loginSchema = z.object({
  email: z.string().email('Email không hợp lệ.'),
  password: z.string().min(8, 'Mật khẩu cần ít nhất 8 ký tự.'),
});

type LoginInput = z.infer<typeof loginSchema>;

function AdminLoginPageContent() {
  const router = useRouter();
  const { toast } = useToast();
  const form = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const mutation = useMutation({
    mutationFn: (input: LoginInput) => apiClient.post('/auth/login', input),
    onSuccess: (response) => {
      setStoredAuthTokens(response.data.accessToken, response.data.refreshToken);
      toast({
        title: 'Đăng nhập thành công',
            description: 'Đang chuyển đến bảng điều khiển.',
        variant: 'success',
      });
      router.push('/admin/dashboard');
    },
    onError: () => {
      toast({
        title: 'Đăng nhập không thành công',
        description: 'Vui lòng kiểm tra tài khoản và mật khẩu.',
        variant: 'error',
      });
    },
  });

  return (
    <main className="mn-admin-login-scene relative flex min-h-dvh items-center justify-center overflow-hidden px-4 py-10">
      <div className="mn-admin-login-grid relative z-10 grid w-full max-w-5xl overflow-hidden rounded-3xl lg:grid-cols-[1.1fr_0.9fr]">
        {/* Service coordination and sign-in panel */}
        <section className="mn-admin-login-showcase flex flex-col justify-between p-5 text-[#16357A] dark:text-slate-100 sm:p-8 lg:p-10">
          <div>
            <Link href="/" className="inline-flex items-center gap-3">
              <span className="mn-admin-logo-orb">
                <MinhNhatLogoMark className="h-10 w-10 sm:h-11 sm:w-11" idPrefix="login-logo" />
              </span>
              <div>
                <p className="text-sm font-medium text-[#16357A] dark:text-slate-100">
                  ĐIỆN LẠNH MINH NHẬT
                </p>
                <p className="text-xs font-semibold text-[#0084FF] dark:text-sky-400">
                  Quản lý tư vấn và nội dung
                </p>
              </div>
            </Link>

            <div className="mt-5 sm:mt-8">
              <p className="text-sm font-medium text-[#475569] dark:text-slate-400">Điện Lạnh Minh Nhật tại Cần Thơ</p>
              <h1 className="mt-3 text-2xl leading-tight font-medium text-[#16357A] dark:text-white sm:mt-4 sm:text-4xl">
                Tiếp nhận yêu cầu tư vấn & quản trị dịch vụ tại Cần Thơ
              </h1>
              <p className="mt-2.5 text-sm leading-6 text-[#475569] dark:text-slate-300 sm:mt-3 sm:text-base">
                Theo dõi yêu cầu sửa chữa máy lạnh, máy giặt, tủ lạnh theo thời gian thực, quản lý nội dung cẩm nang và kiểm soát chất lượng phục vụ tận nơi.
              </p>
            </div>

            <div className="mt-6 hidden gap-3 lg:grid lg:grid-cols-2">
              <div className="rounded-xl border border-[#DCE8F8] bg-white p-4 dark:border-slate-700/70 dark:bg-slate-800/80">
                <div className="flex items-center gap-2 text-sm font-medium text-[#16357A] dark:text-sky-300">
                  <CheckCircle2 className="h-4 w-4 text-[#0084FF] dark:text-sky-400" />
                  Tiếp nhận nhanh
                </div>
                <p className="mt-1.5 text-xs font-normal leading-5 text-[#475569] dark:text-slate-300">
                  Theo dõi yêu cầu tư vấn khách hàng và đánh dấu trạng thái đã liên hệ chỉ với 1 chạm.
                </p>
              </div>
              <div className="rounded-xl border border-[#DCE8F8] bg-white p-4 dark:border-slate-700/70 dark:bg-slate-800/80">
                <div className="flex items-center gap-2 text-sm font-medium text-[#16357A] dark:text-sky-300">
                  <ShieldCheck className="h-4 w-4 text-[#0084FF] dark:text-sky-400" />
                  Nhật ký an toàn
                </div>
                <p className="mt-1.5 text-xs font-normal leading-5 text-[#475569] dark:text-slate-300">
                  Lưu vết toàn bộ thay đổi dữ liệu và hỗ trợ khôi phục phiên bản trước đó.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#DCE8F8] pt-4 text-xs font-medium text-[#475569] dark:border-slate-700/70 dark:text-slate-400 sm:mt-8 sm:pt-5">
            <span>Hỗ trợ 8 Quận/Huyện TP. Cần Thơ</span>
            <Link
              href="/"
              className="inline-flex min-h-11 items-center gap-1.5 font-medium text-[#16357A] transition-colors hover:text-[#0084FF] dark:text-sky-300 dark:hover:text-sky-200"
            >
              Quay về trang chủ
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </section>

        {/* Right Frosted Glass Login Form */}
        <section className="mn-admin-login-card flex flex-col justify-center p-5 sm:p-8 lg:p-10">
          <div className="mb-5 sm:mb-6">
            <p className="text-xs font-medium text-[#475569] dark:text-slate-400">
              Xác thực quản trị viên
            </p>
            <h2 className="mt-1 text-2xl font-medium text-[#16357A] dark:text-white">
              Đăng nhập hệ thống
            </h2>
            <p className="mt-1 text-xs font-semibold text-[#475569] dark:text-slate-300">
              Nhập thông tin tài khoản quản trị để đăng nhập.
            </p>
          </div>

          <form
            className="grid gap-4"
            onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
          >
            <label className="grid gap-1.5 text-sm font-medium text-[#334155] dark:text-slate-200">
              Email quản trị
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#0084FF] dark:text-sky-400" />
                <input
                  className="h-12 w-full rounded-xl border border-[#DCE8F8]/90 bg-white pr-3.5 pl-10 text-base font-semibold text-[#16357A] outline-none transition-colors focus:border-[#0084FF] focus:bg-white focus:ring-4 focus:ring-[#00C2FF]/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:border-sky-400 dark:focus:bg-slate-800"
                  inputMode="email"
                  placeholder="admin@dienlanhminhnhat.vn"
                  {...form.register('email')}
                />
              </div>
              {form.formState.errors.email ? (
                <span className="text-xs font-semibold text-red-600 dark:text-red-400 normal-case">
                  {form.formState.errors.email.message}
                </span>
              ) : null}
            </label>

            <label className="grid gap-1.5 text-sm font-medium text-[#334155] dark:text-slate-200">
              Mật khẩu
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#0084FF] dark:text-sky-400" />
                <input
                  className="h-12 w-full rounded-xl border border-[#DCE8F8]/90 bg-white pr-3.5 pl-10 text-base font-semibold text-[#16357A] outline-none transition-colors focus:border-[#0084FF] focus:bg-white focus:ring-4 focus:ring-[#00C2FF]/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:border-sky-400 dark:focus:bg-slate-800"
                  type="password"
                  placeholder="Nhập mật khẩu"
                  autoComplete="current-password"
                  {...form.register('password')}
                />
              </div>
              {form.formState.errors.password ? (
                <span className="text-xs font-semibold text-red-600 dark:text-red-400 normal-case">
                  {form.formState.errors.password.message}
                </span>
              ) : null}
            </label>

            <Button
              className="mt-2 h-12 w-full rounded-lg bg-[#FF7A00] text-sm font-medium text-white shadow-none transition-colors hover:bg-[#E56D00]"
              type="submit"
              disabled={mutation.isPending}
            >
              {mutation.isPending ? 'Đang xác thực...' : 'Đăng nhập Quản trị'}
              <ArrowRight className="ml-2 h-4 w-4" />
            </Button>

            {mutation.isError ? (
              <p className="text-xs font-semibold text-red-600">Đăng nhập không thành công.</p>
            ) : null}
          </form>


        </section>
      </div>
    </main>
  );
}

export default function AdminLoginPage() {
  return (
    <QueryBoundary>
      <AdminLoginPageContent />
    </QueryBoundary>
  );
}
