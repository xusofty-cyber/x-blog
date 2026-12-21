'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import { MailProvider, useMailContext } from './mail-context';

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <MailProvider>
      <AdminLayoutInner>{children}</AdminLayoutInner>
    </MailProvider>
  );
}

function AdminLayoutInner({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const { groups } = useMailContext();

  // /admin/mailboxes 以 "/admin/mail" 开头，但并不是邮箱管理页；
  // 判断“当前是否在邮箱管理页”必须精确匹配，否则在 ulife 邮箱页会误高亮“邮箱管理”
  const isMailPage = pathname === '/admin/mail' || pathname.startsWith('/admin/mail/');

  useEffect(() => {
    const token = localStorage.getItem('xblog_token');
    const isLoginRoute = pathname === '/admin/login';

    if (!token) {
      setIsAuthenticated(false);
      if (!isLoginRoute) {
        router.push('/admin/login');
      }
    } else {
      setIsAuthenticated(true);
      if (isLoginRoute) {
        router.push('/admin');
      }
    }
  }, [pathname, router]);

  const handleLogout = () => {
    localStorage.removeItem('xblog_token');
    setIsAuthenticated(false);
    router.push('/admin/login');
  };

  // If on login route, render without admin sidebar
  if (pathname === '/admin/login') {
    return <div className="min-h-screen bg-background">{children}</div>;
  }

  // Prevent flash while checking auth
  if (isAuthenticated === null) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="text-sm text-muted-foreground font-mono">
          AUTHENTICATING CREDENTIALS...
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return null;
  }

  const navItems = [
    { label: '仪表盘概览', href: '/admin', exact: true },
    { label: '优惠雷达', href: '/admin/perks', exact: false },
    { label: '文章管理', href: '/admin/posts', exact: false },
    { label: '媒体库', href: '/admin/media', exact: false },
    { label: '分类管理', href: '/admin/categories', exact: false },
    { label: '标签管理', href: '/admin/tags', exact: false },
    { label: '站点设置', href: '/admin/settings', exact: false },
    { label: '网址导航', href: '/admin/nav', exact: false },
    { label: '邮箱管理', href: '/admin/mail', exact: false },
    { label: 'ulife 邮箱', href: '/admin/mailboxes', exact: false },
    { label: 'MUSE 管理', href: '/admin/muse', exact: false },
    { label: 'GitHub 管理', href: '/admin/github', exact: false },
    { label: 'Google 管理', href: '/admin/google', exact: false },
  ];

  return (
    <div className="flex min-h-screen bg-background">
      {/* Sidebar：固定视口高度、随页面滚动时仍停在左侧，不再随主内容拉长而下方留白 */}
      <aside className="w-64 bg-zinc-950 border-r border-border text-zinc-300 flex flex-col justify-between shrink-0 shadow-lg sticky top-0 h-screen self-start">
        <div className="min-h-0 flex-1 overflow-y-auto">
          {/* Brand */}
          <div className="h-16 flex items-center px-6 border-b border-zinc-800 gap-3">
            <span className="font-serif flex h-8 w-8 items-center justify-center rounded-btn bg-white text-zinc-950 font-bold text-sm">
              X
            </span>
            <span className="font-serif text-base font-bold text-white tracking-wide">
              X-Blog 控制台
            </span>
          </div>

          {/* Navigation */}
          <nav className="p-4 space-y-1">
            {navItems.map((item) => {
              // “邮箱管理”只在 /admin/mail 本页高亮，在 /admin/mailboxes 不高亮
              const active =
                item.href === '/admin/mail'
                  ? isMailPage
                  : item.exact
                    ? pathname === item.href
                    : pathname.startsWith(item.href);

              if (item.href === '/admin/mail') {
                // 分组不在侧栏列了（太长、难找）：进邮箱管理页用搜索 + 卡片墙找邮箱；
                // “ulife 邮箱”“MUSE 管理”“GitHub 管理”“Google 管理”紧贴在“邮箱管理”下方渲染
                const ulifeActive = pathname.startsWith('/admin/mailboxes');
                const museActive = pathname.startsWith('/admin/muse');
                const githubActive = pathname.startsWith('/admin/github');
                const googleActive = pathname.startsWith('/admin/google');
                return (
                  <div key={item.href}>
                    <Link
                      href="/admin/mail"
                      className={`flex w-full items-center px-4 py-2.5 text-sm font-medium rounded-btn transition-colors duration-200 ${
                        active
                          ? 'bg-zinc-800 text-white font-semibold'
                          : 'text-zinc-400 hover:bg-zinc-900 hover:text-white'
                      }`}
                    >
                      <span className="flex-1 text-left">
                        {item.label}（{groups.length} 个分组）
                      </span>
                    </Link>
                    <Link
                      href="/admin/mailboxes"
                      className={`mt-1 flex items-center px-4 py-2.5 text-sm font-medium rounded-btn transition-colors duration-200 ${
                        ulifeActive
                          ? 'bg-zinc-800 text-white font-semibold'
                          : 'text-zinc-400 hover:bg-zinc-900 hover:text-white'
                      }`}
                    >
                      ulife 邮箱
                    </Link>
                    <Link
                      href="/admin/muse"
                      className={`mt-1 flex items-center px-4 py-2.5 text-sm font-medium rounded-btn transition-colors duration-200 ${
                        museActive
                          ? 'bg-zinc-800 text-white font-semibold'
                          : 'text-zinc-400 hover:bg-zinc-900 hover:text-white'
                      }`}
                    >
                      MUSE 管理
                    </Link>
                    <Link
                      href="/admin/github"
                      className={`mt-1 flex items-center px-4 py-2.5 text-sm font-medium rounded-btn transition-colors duration-200 ${
                        githubActive
                          ? 'bg-zinc-800 text-white font-semibold'
                          : 'text-zinc-400 hover:bg-zinc-900 hover:text-white'
                      }`}
                    >
                      GitHub 管理
                    </Link>
                    <Link
                      href="/admin/google"
                      className={`mt-1 flex items-center px-4 py-2.5 text-sm font-medium rounded-btn transition-colors duration-200 ${
                        googleActive
                          ? 'bg-zinc-800 text-white font-semibold'
                          : 'text-zinc-400 hover:bg-zinc-900 hover:text-white'
                      }`}
                    >
                      Google 管理
                    </Link>
                  </div>
                );
              }

              if (
                item.href === '/admin/mailboxes' ||
                item.href === '/admin/muse' ||
                item.href === '/admin/github' ||
                item.href === '/admin/google'
              ) {
                // 已在“邮箱管理”下方单独渲染，这里跳过，避免重复出现
                return null;
              }

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center px-4 py-2.5 text-sm font-medium rounded-btn transition-colors duration-200 ${
                    active
                      ? 'bg-zinc-800 text-white font-semibold'
                      : 'text-zinc-400 hover:bg-zinc-900 hover:text-white'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Bottom Actions */}
        <div className="p-4 border-t border-zinc-800 space-y-2">
          <Link
            href="/"
            className="flex items-center justify-center w-full px-3 py-2 text-xs font-medium text-zinc-400 hover:text-white hover:bg-zinc-900 rounded-btn transition-colors"
          >
            ← 返回博客前台
          </Link>
          <button
            onClick={handleLogout}
            className="flex items-center justify-center w-full px-3 py-2 text-xs font-medium text-red-400 hover:text-red-300 hover:bg-red-950/30 rounded-btn transition-colors"
          >
            退出登录
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        <header className="h-16 bg-card border-b border-border px-8 flex items-center justify-between">
          <h2 className="font-serif text-lg font-bold text-foreground">
            {navItems.find((item) =>
              item.href === '/admin/mail'
                ? isMailPage
                : item.exact
                  ? pathname === item.href
                  : pathname.startsWith(item.href)
            )?.label || '管理中心'}
          </h2>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
              ● 已登录认证
            </span>
          </div>
        </header>

        <main className="p-8 flex-1">{children}</main>
      </div>
    </div>
  );
}
