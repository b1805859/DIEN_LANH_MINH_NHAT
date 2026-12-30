'use client';

import Link from 'next/link';
import { ReactNode, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAdminMobile } from './use-admin-mobile';
import styles from './admin-shell.module.css';
import {
  BookOpen,
  ExternalLink,
  FolderTree,
  Globe,
  Headset,
  HelpCircle,
  History,
  Image as ImageIcon,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  X,
  ChevronRight,
  PanelLeft,
  Users,
  Wrench,
} from 'lucide-react';
import { MinhNhatLogoMark } from '@/components/brand/minh-nhat-logo';
import { ThemeToggle } from '@/components/layout/theme-toggle';
import { apiClient } from '@/lib/api/client';
import {
  AUTH_TOKEN_CHANGE_EVENT,
  clearStoredAuthTokens,
  getStoredAccessToken,
  getStoredRefreshToken,
} from '@/lib/auth/tokens';
import { useModalFocus } from '@/components/ui/use-modal-focus';

type AdminShellProps = {
  children: ReactNode;
};

const adminNavGroups = [
  {
    title: 'Vận hành',
    items: [
      { href: '/admin/dashboard', label: 'Tổng quan', icon: LayoutDashboard },
      { href: '/admin/consultations', label: 'Yêu cầu tư vấn', icon: Headset },
    ],
  },
  {
    title: 'Nội dung website',
    items: [
      { href: '/admin/services', label: 'Dịch vụ', icon: Wrench },
      { href: '/admin/blog', label: 'Bài viết', icon: BookOpen },
      { href: '/admin/categories', label: 'Danh mục', icon: FolderTree },
      { href: '/admin/faqs', label: 'Hỏi đáp', icon: HelpCircle },
      { href: '/admin/media', label: 'Thư viện ảnh', icon: ImageIcon },
      { href: '/admin/seo', label: 'Cấu hình SEO', icon: Globe },
    ],
  },
  {
    title: 'Hệ thống',
    items: [
      { href: '/admin/history', label: 'Lịch sử thao tác', icon: History },
      { href: '/admin/users', label: 'Tài khoản', icon: Users },
      { href: '/admin/change-password', label: 'Đổi mật khẩu', icon: KeyRound },
    ],
  },
];

export function AdminShell({ children }: AdminShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const isLoginPage = pathname === '/admin/login';
  const [menuOpen, setMenuOpen] = useState(false);
  const drawerMode = useAdminMobile();
  const [collapsed, setCollapsed] = useState(false);
  const sidebarRef = useRef<HTMLDivElement>(null);
  useModalFocus(menuOpen && drawerMode, sidebarRef);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname, drawerMode]);
  const [authChecked, setAuthChecked] = useState(false);
  const [hasAdminSession, setHasAdminSession] = useState(false);

  useEffect(() => {
    const syncAuthState = () => {
      const hasSession = Boolean(getStoredAccessToken() || getStoredRefreshToken());
      setHasAdminSession(hasSession);
      setAuthChecked(true);

      if (!isLoginPage && !hasSession) {
        router.replace('/admin/login');
      }
      if (isLoginPage && hasSession) {
        router.replace('/admin/dashboard');
      }
    };

    syncAuthState();
    window.addEventListener('pageshow', syncAuthState);
    window.addEventListener('focus', syncAuthState);
    window.addEventListener('storage', syncAuthState);
    window.addEventListener(AUTH_TOKEN_CHANGE_EVENT, syncAuthState);

    return () => {
      window.removeEventListener('pageshow', syncAuthState);
      window.removeEventListener('focus', syncAuthState);
      window.removeEventListener('storage', syncAuthState);
      window.removeEventListener(AUTH_TOKEN_CHANGE_EVENT, syncAuthState);
    };
  }, [isLoginPage, router]);

  const handleLogout = async () => {
    const accessToken = getStoredAccessToken();
    const refreshToken = getStoredRefreshToken();

    if (accessToken && refreshToken) {
      try {
        await apiClient.post(
          '/auth/logout',
          { refreshToken },
          { headers: { Authorization: `Bearer ${accessToken}` } },
        );
      } catch {
        // Ignore network errors when clearing local session.
      }
    }

    clearStoredAuthTokens();
    setHasAdminSession(false);
    router.replace('/admin/login');
  };

  if (isLoginPage) return children;
  if (!authChecked || !hasAdminSession) return null;

  const current = adminNavGroups
    .flatMap((group) => group.items)
    .find((item) => item.href === pathname);
  const compact = collapsed && !drawerMode;

  return (
    <div className={`mn-admin-root ${styles.workspace}`} data-compact={compact}>
      {drawerMode && menuOpen && (
        <div className={styles.backdrop} onClick={() => setMenuOpen(false)} />
      )}
      <div
        ref={sidebarRef}
        id="admin-sidebar"
        className={styles.sidebar}
        role={drawerMode ? 'dialog' : 'complementary'}
        aria-label="Menu quản trị"
        aria-modal={(drawerMode && menuOpen) || undefined}
        inert={drawerMode && !menuOpen}
        data-open={menuOpen}
        onClick={(event) => {
          if ((event.target as Element).closest('a')) setMenuOpen(false);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setMenuOpen(false);
        }}
      >
        <div className={styles.brandRow}>
          <Link href="/admin/dashboard" className={styles.brand} aria-label="Điện Lạnh Minh Nhật">
            <MinhNhatLogoMark idPrefix="admin-logo" />
            {!compact && (
              <span>
                ĐIỆN LẠNH<strong>MINH NHẬT</strong>
                <small>Quản trị hệ thống</small>
              </span>
            )}
          </Link>
          {drawerMode && (
            <button
              type="button"
              aria-label="Đóng menu quản trị"
              onClick={() => setMenuOpen(false)}
            >
              <X size={21} />
            </button>
          )}
        </div>
        {adminNavGroups.map((group) => (
          <nav key={group.title} className={styles.group} aria-label={group.title}>
            {!compact && <p>{group.title}</p>}
            {group.items.map(({ href, label, icon: Icon }) => (
              <Link
                href={href}
                key={href}
                title={compact ? label : undefined}
                aria-label={label}
                aria-current={pathname === href ? 'page' : undefined}
              >
                <Icon size={19} aria-hidden />
                {!compact && label}
              </Link>
            ))}
          </nav>
        ))}
        <div className={styles.footer}>
          {!compact && (
            <span>
              <b>MN</b>Quản trị viên
            </span>
          )}
          <button type="button" onClick={handleLogout} aria-label="Đăng xuất" title="Đăng xuất">
            <LogOut size={19} />
          </button>
        </div>
      </div>
      <div inert={drawerMode && menuOpen} className={styles.body}>
        <header className={styles.bar}>
          <button
            type="button"
            className={styles.menuToggle}
            aria-controls="admin-sidebar"
            aria-expanded={drawerMode ? menuOpen : !compact}
            aria-label={drawerMode || compact ? 'Mở menu quản trị' : 'Thu gọn menu quản trị'}
            onClick={() => (drawerMode ? setMenuOpen(true) : setCollapsed(!collapsed))}
          >
            {drawerMode ? <Menu size={22} /> : <PanelLeft size={20} />}
          </button>
          <div className={styles.crumbs}>
            {drawerMode ? (
              <>
                <MinhNhatLogoMark idPrefix="admin-mobile" />
                Minh Nhật
              </>
            ) : (
              <>
                <span>Quản trị</span>
                <ChevronRight size={16} />
                {current?.label}
              </>
            )}
          </div>
          <div className={styles.barActions}>
            <ThemeToggle />
            <Link
              href="/"
              target="_blank"
              rel="noopener"
              className={styles.siteLink}
              aria-label="Xem website trong thẻ mới"
            >
              <ExternalLink size={16} />
              <span>Xem website</span>
            </Link>
          </div>
        </header>
        <div className={styles.scroll} key={pathname}>
          {children}
        </div>
        <nav className={styles.bottom} aria-label="Điều hướng quản trị">
          {[
            { href: '/admin/dashboard', label: 'Tổng quan', icon: LayoutDashboard },
            { href: '/admin/consultations', label: 'Tư vấn', icon: Headset },
            { href: '/admin/services', label: 'Dịch vụ', icon: Wrench },
          ].map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} aria-current={pathname === href ? 'page' : undefined}>
              <Icon size={21} />
              {label}
            </Link>
          ))}
          <button
            type="button"
            aria-controls="admin-sidebar"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(true)}
          >
            <Menu size={21} />
            Thêm
          </button>
        </nav>
      </div>
    </div>
  );
}
