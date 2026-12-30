'use client';

import Image from 'next/image';
import { useState } from 'react';
import Link from 'next/link';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Eye, EyeOff, LockKeyhole, Mail } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { MinhNhatLogoMark } from '@/components/brand/minh-nhat-logo';
import { QueryBoundary } from '@/components/layout/query-boundary';
import { ThemeToggle } from '@/components/layout/theme-toggle';
import styles from './login.module.css';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/client';
import { setStoredAuthTokens } from '@/lib/auth/tokens';

const loginSchema = z.object({
  email: z.string().trim().email('Email không hợp lệ.'),
  password: z.string().min(8, 'Mật khẩu cần ít nhất 8 ký tự.'),
});

type LoginInput = z.infer<typeof loginSchema>;

function AdminLoginPageContent() {
  const router = useRouter();
  const [visible, setVisible] = useState(false);
  const { toast } = useToast();
  const form = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const mutation = useMutation({
    mutationFn: (input: LoginInput) => apiClient.post('/auth/login', input),
    onSuccess: (response) => {
      setStoredAuthTokens(response.data.accessToken, response.data.refreshToken);
      router.replace('/admin/dashboard');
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
    <main className={styles.scene}>
      <div className={styles.panel}>
        <div className={styles.photo}>
          <Image
            src="/images/redesign/sua-may-lanh-realism-v2-uniform-v1.webp"
            alt=""
            fill
            priority
            quality={92}
            sizes="(min-width: 768px) 960px, 100vw"
          />
        </div>
        <div className={styles.content}>
          <div className={styles.topRow}>
            <Link href="/" className={styles.brand}>
              <MinhNhatLogoMark idPrefix="login-logo" />
              <span>
                ĐIỆN LẠNH<strong>MINH NHẬT</strong>
              </span>
            </Link>
            <ThemeToggle />
          </div>
          <h1>Đăng nhập quản trị</h1>
          <p>Quản lý yêu cầu tư vấn và nội dung website.</p>
          <form noValidate onSubmit={form.handleSubmit((values) => mutation.mutate(values))}>
            <label htmlFor="admin-email">Email</label>
            <div className={styles.field}>
              <Mail size={18} aria-hidden />
              <input
                id="admin-email"
                type="email"
                autoComplete="username"
                placeholder="Nhập email"
                {...form.register('email')}
                aria-invalid={!!form.formState.errors.email}
                aria-describedby="email-error"
              />
            </div>
            <small id="email-error" role="alert">
              {form.formState.errors.email?.message}
            </small>
            <label htmlFor="admin-password">Mật khẩu</label>
            <div className={styles.field}>
              <LockKeyhole size={18} aria-hidden />
              <input
                id="admin-password"
                type={visible ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Nhập mật khẩu"
                {...form.register('password')}
                aria-invalid={!!form.formState.errors.password}
                aria-describedby="password-error"
              />
              <button
                type="button"
                aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                onClick={() => setVisible(!visible)}
              >
                {visible ? <EyeOff size={19} /> : <Eye size={19} />}
              </button>
            </div>
            <small id="password-error" role="alert">
              {form.formState.errors.password?.message}
            </small>
            <button className={styles.submit} type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? 'Đang đăng nhập…' : 'Đăng nhập'} <ArrowRight size={18} />
            </button>
          </form>
          <Link href="/" className={styles.back}>
            <ArrowLeft size={16} /> Về trang chủ
          </Link>
        </div>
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
