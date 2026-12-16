'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { canAccessDashboardPath, portalHome } from '@/lib/portalAccess';
import api from '@/lib/api';
import PasswordInput from '@/components/PasswordInput';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectUrl = searchParams.get('redirect');
  const portalParam = searchParams.get('portal');

  const { login, logout } = useAuth();
  const [accountType, setAccountType] = useState<'customer' | 'staff'>(
    portalParam === 'studio' || redirectUrl?.startsWith('/dashboard') ? 'staff' : 'customer'
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [studios, setStudios] = useState<Array<{ id: number; name: string }>>([]);
  const [studioId, setStudioId] = useState<number | undefined>();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotSubmitting, setForgotSubmitting] = useState(false);
  const [forgotFeedback, setForgotFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = forgotEmail.trim();
    if (!trimmed) {
      setForgotFeedback({ kind: 'error', text: 'Vui lòng nhập địa chỉ email tài khoản.' });
      return;
    }
    setForgotSubmitting(true);
    setForgotFeedback(null);
    try {
      const res = await api.post('/auth/forgot-password', { email: trimmed });
      setForgotFeedback({
        kind: 'success',
        text:
          res.data?.message ||
          'Nếu email tồn tại trong hệ thống, hướng dẫn đặt lại mật khẩu đã được gửi.',
      });
    } catch (err: any) {
      setForgotFeedback({
        kind: 'error',
        text: err?.response?.data?.message || 'Không thể gửi yêu cầu đặt lại mật khẩu. Vui lòng thử lại.',
      });
    } finally {
      setForgotSubmitting(false);
    }
  };

  useEffect(() => {
    if (portalParam === 'studio') {
      setAccountType('staff');
    } else if (portalParam === 'customer') {
      setAccountType('customer');
    }
  }, [portalParam]);

  useEffect(() => {
    api
      .get('/studios')
      .then((res) => {
        const list = Array.isArray(res.data) ? res.data : [];
        setStudios(list);
        if (list.length === 1) setStudioId(list[0].id);
      })
      .catch(() => setStudios([]));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      setErrorMsg('Vui lòng nhập đầy đủ cả email và mật khẩu.');
      return;
    }

    setErrorMsg(null);
    setIsSubmitting(true);

    try {
      const user = await login(email, password, studioId);

      // Bảo vệ chống đăng nhập nhầm cổng: nếu người dùng chủ động chọn tab "Quản Lý Studio"
      // nhưng nhập tài khoản Khách hàng (MEMBER), báo rõ thay vì âm thầm đẩy sang trang khách hàng.
      if (accountType === 'staff' && user.role === 'MEMBER') {
        await logout();
        setErrorMsg(
          'Tài khoản này là tài khoản Khách hàng (không có quyền Quản lý Studio). Vui lòng chọn tab "Khách Hàng" để đăng nhập.'
        );
        return;
      }

      if (user.role === 'ADMIN' || user.role === 'PLATFORM_ADMIN') {
        router.replace('/dashboard/users');
      } else if (user.role === 'MEMBER') {
        // Khách hàng / Hội viên sử dụng toàn bộ tính năng ngay trên Trang Khách Hàng (/)
        if (redirectUrl && redirectUrl.startsWith('/') && !redirectUrl.startsWith('/dashboard')) {
          router.push(redirectUrl);
        } else {
          router.push('/');
        }
      } else if (redirectUrl && redirectUrl.startsWith('/dashboard') && canAccessDashboardPath(user.role, redirectUrl)) {
        router.push(redirectUrl);
      } else {
        router.push(portalHome(user.role));
      }
    } catch (err: any) {
      console.error('Login error', err);
      const message =
        err.response?.data?.message ||
        (err.response?.status === 401
          ? 'Email hoặc mật khẩu không chính xác.'
          : 'Không thể kết nối đến máy chủ. Vui lòng thử lại.');
      setErrorMsg(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-[#DADCD3] p-8 md:p-10 w-full max-w-[440px] shadow-sm">
      <div className="mb-6">
        <h1 className="text-[26px] font-bold text-[#111310] tracking-tight">Chào mừng trở lại</h1>
        <p className="text-sm text-[#5E625A] mt-1">
          {accountType === 'customer'
            ? 'Đăng nhập để mua sắm VIP, đặt lịch lớp, ghi nhật ký & hỏi HLV AI ngay trên Trang Khách Hàng'
            : 'Đăng nhập vào Cổng Quản Lý vận hành dành cho Quản lý, Lễ tân, HLV & Admin'}
        </p>
      </div>

      {errorMsg && (
        <div className="mb-5 p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-start gap-2 animate-fadeIn">
          <span className="font-bold">✕</span>
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Chọn loại tài khoản rõ ràng: Khách Hàng (Trang chủ /) vs Quản Lý Studio (/dashboard) */}
      <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#F5F5F0] rounded-xl mb-5 border border-[#DADCD3]">
        <button
          type="button"
          onClick={() => {
            setAccountType('customer');
            setErrorMsg(null);
          }}
          className={`py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 ${
            accountType === 'customer'
              ? 'bg-[#171A16] text-[#D7FF3F] shadow-sm'
              : 'text-[#5E625A] hover:text-[#111310]'
          }`}
        >
          <span>🛍️</span>
          <span>Khách Hàng</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setAccountType('staff');
            setErrorMsg(null);
          }}
          className={`py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 ${
            accountType === 'staff'
              ? 'bg-[#171A16] text-[#D7FF3F] shadow-sm'
              : 'text-[#5E625A] hover:text-[#111310]'
          }`}
        >
          <span>👔</span>
          <span>Quản Lý Studio</span>
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {studios.length > 1 && (
          <div>
            <label htmlFor="login-studio" className="block text-xs font-semibold text-[#111310] mb-1.5 uppercase">
              Studio
            </label>
            <select
              id="login-studio"
              required
              value={studioId ?? ''}
              onChange={(e) => setStudioId(Number(e.target.value))}
              className="w-full border border-[#DADCD3] rounded-lg px-3.5 py-2.5 text-sm"
            >
              <option value="">Chọn Studio</option>
              {studios.map((studio) => (
                <option key={studio.id} value={studio.id}>
                  {studio.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label
            htmlFor="login-email"
            className="block text-xs font-semibold text-[#111310] mb-1.5 uppercase tracking-[0.05em]"
          >
            Địa chỉ Email
          </label>
          <input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={accountType === 'customer' ? 'khachhang@fitos.io' : 'quanly@fitos.io'}
            aria-invalid={!!errorMsg}
            disabled={isSubmitting}
            className="w-full border border-[#DADCD3] rounded-lg px-3.5 py-2.5 text-sm text-[#111310] placeholder:text-[#5E625A] bg-white focus:outline-none focus:ring-2 focus:ring-[#D7FF3F] focus:border-transparent transition-all disabled:opacity-60"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label
              htmlFor="login-password"
              className="block text-xs font-semibold text-[#111310] uppercase tracking-[0.05em]"
            >
              Mật khẩu
            </label>
            <button
              type="button"
              onClick={() => {
                setForgotEmail(email);
                setForgotFeedback(null);
                setShowForgotModal(true);
              }}
              className="text-xs text-[#526B00] font-medium hover:underline cursor-pointer"
            >
              Quên mật khẩu?
            </button>
          </div>
          <PasswordInput
            id="login-password"
            name="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            aria-invalid={!!errorMsg}
            disabled={isSubmitting}
            className="w-full border border-[#DADCD3] rounded-lg px-3.5 py-2.5 text-sm text-[#111310] placeholder:text-[#5E625A] bg-white focus:outline-none focus:ring-2 focus:ring-[#D7FF3F] focus:border-transparent transition-all disabled:opacity-60"
          />
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full bg-[#D7FF3F] text-[#111310] font-bold rounded-lg py-3 text-sm hover:bg-[#C4E82E] active:scale-[0.99] transition-all flex items-center justify-center gap-2 mt-2 shadow-sm disabled:opacity-60 cursor-pointer"
        >
          {isSubmitting ? (
            <>
              <div className="w-4 h-4 border-2 border-[#111310] border-t-transparent rounded-full animate-spin"></div>
              <span>Đang đăng nhập...</span>
            </>
          ) : (
            <span>{accountType === 'customer' ? 'Về Trang Khách Hàng' : 'Vào Cổng Quản Lý Studio'}</span>
          )}
        </button>
      </form>

      <div className="mt-6 pt-4 border-t border-[#ECEDE6] flex items-center justify-between text-xs text-[#5E625A]">
        <Link href="/" className="hover:text-[#111310] font-medium">
          ← Tiếp tục mua sắm không cần đăng nhập
        </Link>
        <Link href="/register" className="text-[#526B00] font-semibold hover:underline">
          Tạo tài khoản ngay
        </Link>
      </div>

      {showForgotModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="forgot-password-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-[#DADCD3] p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3 mb-3">
              <div>
                <h2 id="forgot-password-title" className="text-lg font-bold text-[#111310]">
                  Quên mật khẩu
                </h2>
                <p className="text-xs text-[#5E625A] mt-1">
                  Nhập email đã đăng ký để nhận hướng dẫn đặt lại mật khẩu.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowForgotModal(false)}
                className="text-[#5E625A] hover:text-[#111310] text-lg leading-none px-1 cursor-pointer"
                aria-label="Đóng"
              >
                ×
              </button>
            </div>

            {forgotFeedback && (
              <div
                role={forgotFeedback.kind === 'error' ? 'alert' : 'status'}
                className={`mb-4 rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
                  forgotFeedback.kind === 'error'
                    ? 'bg-red-50 border-red-200 text-red-700'
                    : 'bg-[#F3F9E1] border-[#C5DC6E] text-[#3F4A12]'
                }`}
              >
                {forgotFeedback.text}
              </div>
            )}

            <form onSubmit={handleForgotSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="forgot-email"
                  className="block text-xs font-semibold text-[#111310] uppercase tracking-[0.05em] mb-1.5"
                >
                  Email tài khoản
                </label>
                <input
                  id="forgot-email"
                  type="email"
                  required
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="khachhang@fitos.io"
                  disabled={forgotSubmitting}
                  className="w-full border border-[#DADCD3] rounded-lg px-3.5 py-2.5 text-sm text-[#111310] bg-white focus:outline-none focus:ring-2 focus:ring-[#D7FF3F]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowForgotModal(false)}
                  className="px-4 py-2 rounded-lg border border-[#DADCD3] text-xs font-semibold text-[#5E625A] hover:bg-[#F5F5F0] cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={forgotSubmitting}
                  className="px-4 py-2 rounded-lg bg-[#D7FF3F] hover:bg-[#C4E82E] text-[#111310] text-xs font-bold disabled:opacity-60 cursor-pointer"
                >
                  {forgotSubmitting ? 'Đang gửi...' : 'Gửi yêu cầu'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="min-h-screen flex bg-[#F5F5F0]">
      <div className="hidden lg:flex w-[480px] bg-[#171A16] flex-col justify-between p-12 flex-shrink-0 relative overflow-hidden">
        <div className="absolute -top-24 -left-24 w-96 h-96 bg-[#D7FF3F]/10 rounded-full blur-3xl pointer-events-none"></div>

        <Link href="/" className="flex items-center gap-2.5 z-10">
          <div className="w-8 h-8 bg-[#D7FF3F] rounded-lg flex items-center justify-center shadow-lg shadow-[#D7FF3F]/20">
            <span className="font-black text-sm text-[#111310]">F</span>
          </div>
          <span className="font-black text-[#ECEDE6] text-xl tracking-tight">FITOS</span>
        </Link>

        <div className="z-10 my-auto py-12">
          <div className="bg-white/5 border border-white/10 backdrop-blur-md rounded-2xl p-8 shadow-xl">
            <div className="inline-block bg-[#D7FF3F]/20 text-[#D7FF3F] text-[11px] font-semibold px-2.5 py-1 rounded-full mb-4">
              NỀN TẢNG THÔNG MINH BẰNG AI
            </div>
            <p className="text-[22px] font-bold text-white leading-snug mb-4">
              &quot;Mua sắm chính hãng, đặt lịch tập luyện, theo dõi kỷ lục thể lực và hỏi HLV AI ngay trên một trang Khách hàng duy nhất.&quot;
            </p>
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-[#D7FF3F] flex items-center justify-center font-bold text-xs text-[#111310]">
                FT
              </div>
              <div>
                <p className="text-xs font-semibold text-white">Đội ngũ Huấn Luyện FITOS</p>
                <p className="text-[10px] text-[#A8ADA2]">Hệ Thống Studio &amp; Official Mall</p>
              </div>
            </div>
          </div>
        </div>

        <div className="z-10 flex items-center justify-between text-xs text-[#A8ADA2]">
          <span>© 2026 Hệ thống FITOS</span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#D7FF3F] inline-block animate-pulse"></span>
            Hệ thống đang hoạt động
          </span>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center px-6 py-12">
        <Suspense
          fallback={
            <div className="bg-white rounded-2xl border border-[#DADCD3] p-10 w-full max-w-[440px] flex justify-center items-center">
              <div className="w-8 h-8 border-3 border-[#171A16] border-t-[#D7FF3F] rounded-full animate-spin"></div>
            </div>
          }
        >
          <LoginForm />
        </Suspense>
      </div>
    </div>
  );
}
