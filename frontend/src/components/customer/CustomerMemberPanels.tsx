'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import api, {
  Exercise,
  ProgressSummary,
  WorkoutLogItem,
  completeWorkoutSession,
  getExercises,
  getProgressSummary,
  logWorkoutSet,
  startWorkoutSession,
} from '@/lib/api';
import { User } from '@/context/AuthContext';
import BookConfirmModal from '@/components/BookConfirmModal';
import ExerciseDetailDrawer from '@/components/ExerciseDetailDrawer';
import MembershipBadge from '@/components/MembershipBadge';
import PasswordInput from '@/components/PasswordInput';
import OrderDiscountSummary from './OrderDiscountSummary';
import {
  BookingDto,
  ClassSessionDto,
  MembershipDto,
  PaymentDto,
  formatCurrency,
  formatDate,
} from '@/lib/contracts';
import { RetailOrderDto, VipStatusDto, fetchPublicCustomerOrders } from '@/lib/retailApi';

export type CustomerHubTab =
  | 'shop'
  | 'book'
  | 'workout'
  | 'progress'
  | 'ai-coach'
  | 'payments'
  | 'profile';

function fmtVnd(value?: number | null): string {
  const safe = Number(value ?? 0);
  return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 }).format(Math.round(safe))} ₫`;
}

// ============================================================================
// KHUNG MỜI ĐĂNG NHẬP CHO TÍNH NĂNG CÁ NHÂN HÓA KHI KHÁCH CHƯA ĐĂNG NHẬP
// ============================================================================

function GuestAuthPrompt({
  eyebrow,
  title,
  description,
  tab,
  features,
}: {
  eyebrow: string;
  title: string;
  description: string;
  tab: CustomerHubTab;
  features: string[];
}) {
  const redirectParam = encodeURIComponent(`/?tab=${tab}`);
  return (
    <div className="bg-white border border-[#DADCD3] rounded-2xl p-8 md:p-10 max-w-3xl mx-auto shadow-sm">
      <div className="inline-flex items-center gap-2 bg-[#171A16] text-[#D7FF3F] rounded-full px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider mb-4">
        <span>✨</span>
        <span>{eyebrow}</span>
      </div>
      <h2 className="text-2xl md:text-3xl font-bold text-[#111310] mb-2">{title}</h2>
      <p className="text-sm text-[#5E625A] leading-relaxed mb-6">{description}</p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-7">
        {features.map((f) => (
          <div key={f} className="flex items-start gap-2.5 bg-[#F5F5F0] border border-[#DADCD3]/70 rounded-xl p-3.5 text-xs font-medium text-[#111310]">
            <span className="text-[#526B00] font-bold">✓</span>
            <span>{f}</span>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Link
          href={`/login?portal=customer&redirect=${redirectParam}`}
          className="bg-[#D7FF3F] hover:bg-[#C4E82E] text-[#111310] font-bold rounded-xl px-6 py-3 text-sm transition-colors"
        >
          Đăng nhập tài khoản Khách hàng →
        </Link>
        <Link
          href="/register"
          className="bg-[#171A16] hover:bg-black text-[#ECEDE6] font-semibold rounded-xl px-6 py-3 text-sm transition-colors"
        >
          Tạo tài khoản mới miễn phí
        </Link>
      </div>
    </div>
  );
}

// ============================================================================
// 1. PHÂN KHU ĐẶT LỊCH LỚP TẬP & PT 1-1 (XEM CÔNG KHAI, ĐẶT KHI ĐĂNG NHẬP)
// ============================================================================

function addDays(date: Date, days: number): Date {
  const clone = new Date(date);
  clone.setDate(clone.getDate() + days);
  return clone;
}

function toIso(date: Date): string {
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

export function CustomerBookPanel({
  user,
  onSwitchTab,
}: {
  user: User | null;
  onSwitchTab: (tab: CustomerHubTab) => void;
}) {
  const [subTab, setSubTab] = useState<'CLASSES' | 'PT'>('CLASSES');
  const [dayOffset, setDayOffset] = useState(0);
  const [sessions, setSessions] = useState<ClassSessionDto[]>([]);
  const [myBookings, setMyBookings] = useState<BookingDto[]>([]);
  const [category, setCategory] = useState('ALL');
  const [selected, setSelected] = useState<ClassSessionDto | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const days = useMemo(
    () =>
      Array.from({ length: 7 }, (_, index) => {
        const date = addDays(new Date(), index);
        return {
          iso: toIso(date),
          day: date.toLocaleDateString('vi-VN', { weekday: 'short' }),
          dayNumber: date.getDate(),
          month: date.toLocaleDateString('vi-VN', { month: 'short' }),
        };
      }),
    []
  );

  const activeDay = days[Math.min(dayOffset, days.length - 1)];

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const sessionPromise = api.get('/sessions', { params: { from: activeDay.iso, to: activeDay.iso } });
      const bookingPromise = user ? api.get('/bookings/me').catch(() => ({ data: [] })) : Promise.resolve({ data: [] });
      const [sessionRes, bookingRes] = await Promise.all([sessionPromise, bookingPromise]);
      setSessions(Array.isArray(sessionRes.data) ? sessionRes.data : []);
      setMyBookings(Array.isArray(bookingRes.data) ? bookingRes.data : []);
    } catch {
      setSessions([]);
      setError('Không tải được lịch lớp học. Vui lòng thử lại.');
    } finally {
      setIsLoading(false);
    }
  }, [activeDay.iso, user]);

  useEffect(() => {
    load();
  }, [load]);

  const categories = useMemo(
    () => ['ALL', ...Array.from(new Set(sessions.map((item) => item.category).filter(Boolean)))],
    [sessions]
  );

  const bookedSessionIds = useMemo(
    () =>
      new Set(
        myBookings.filter((booking) => booking.status !== 'CANCELLED').map((booking) => booking.sessionId)
      ),
    [myBookings]
  );

  const isPastOrCancelled = (session: ClassSessionDto) => {
    if (session.status && session.status !== 'SCHEDULED') return true;
    if (!session.sessionDate || !session.startTime) return false;
    const [y, m, d] = session.sessionDate.split('-').map(Number);
    const [hh, mm] = session.startTime.split(':').map(Number);
    if (!y || !m || !d) return false;
    const start = new Date(y, m - 1, d, hh || 0, mm || 0, 0, 0);
    return start.getTime() <= Date.now();
  };

  const filtered = useMemo(
    () =>
      sessions.filter(
        (session) => (category === 'ALL' || session.category === category) && !isPastOrCancelled(session)
      ),
    [sessions, category]
  );

  const confirmBooking = async (session: ClassSessionDto) => {
    await api.post('/bookings', { sessionId: session.id });
    setSelected(null);
    setNotice(`✓ Đã giữ chỗ lớp "${session.className}" lúc ${session.startTime?.slice(0, 5)}! Nhớ đến đúng giờ nhé.`);
    await load();
  };

  const cancelBooking = async (booking: BookingDto) => {
    try {
      await api.patch(`/bookings/${booking.id}/cancel`, { reason: 'Khách hàng tự huỷ trên trang chủ' });
      setNotice('Đã huỷ lượt đặt chỗ thành công.');
      await load();
    } catch {
      setError('Không thể huỷ lượt đặt chỗ này.');
    }
  };

  const upcoming = myBookings.filter((b) => b.status === 'CONFIRMED' || b.status === 'PENDING');

  return (
    <section className="py-10 bg-[#F5F5F0]">
      <div className="max-w-[1280px] mx-auto px-6 md:px-10 space-y-6">
        <div className="bg-white border border-[#DADCD3] rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#526B00] mb-1">
              LỊCH TẬP STUDIO &amp; ĐẶT CHỖ TRỰC TUYẾN
            </p>
            <h1 className="text-2xl md:text-3xl font-bold text-[#111310]">Đặt lớp tập &amp; Lịch PT 1-1</h1>
            <p className="text-xs md:text-sm text-[#5E625A] mt-1">
              Xem thời khóa biểu thực tế 7 ngày tới, chọn khung giờ phù hợp và giữ chỗ chỉ với 1 chạm.
            </p>
          </div>

          <div className="flex items-center gap-4">
            {user ? (
              <div className="bg-[#F5F5F0] border border-[#DADCD3] rounded-xl px-4 py-2.5 text-right">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#5E625A]">Lượt đặt sắp tới</p>
                <p className="text-xl font-black text-[#111310]">{upcoming.length} buổi</p>
              </div>
            ) : (
              <Link
                href={`/login?portal=customer&redirect=${encodeURIComponent('/?tab=book')}`}
                className="bg-[#D7FF3F] hover:bg-[#C4E82E] text-[#111310] font-bold rounded-xl px-4 py-2.5 text-xs"
              >
                Đăng nhập để giữ chỗ
              </Link>
            )}

            <div className="flex gap-1.5 bg-[#F5F5F0] p-1 rounded-xl border border-[#DADCD3]">
              {(['CLASSES', 'PT'] as const).map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setSubTab(item)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    subTab === item ? 'bg-[#171A16] text-[#D7FF3F]' : 'text-[#5E625A] hover:text-[#111310]'
                  }`}
                >
                  {item === 'CLASSES' ? 'Lớp học nhóm' : 'PT 1-1'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {error && (
          <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
            {error}
          </p>
        )}
        {notice && (
          <p className="text-sm text-[#111310] bg-[#D7FF3F]/40 border border-[#526B00]/30 rounded-xl px-4 py-3 font-medium">
            {notice}
          </p>
        )}

        {subTab === 'PT' ? (
          <div className="bg-white border border-[#DADCD3] rounded-2xl p-10 text-center">
            <p className="text-4xl mb-3">🏋️</p>
            <h2 className="text-lg font-bold text-[#111310]">Huấn luyện cá nhân PT 1-1</h2>
            <p className="text-xs md:text-sm text-[#5E625A] mt-2 max-w-lg mx-auto leading-relaxed">
              Bạn có thể mua trực tiếp các Gói PT ngay tại mục Cửa hàng, sau đó Lễ tân và Huấn luyện viên sẽ xếp lịch
              1-1 riêng theo khung giờ trống của bạn để tối ưu hiệu quả tập luyện.
            </p>
            <button
              type="button"
              onClick={() => onSwitchTab('shop')}
              className="mt-5 bg-[#D7FF3F] hover:bg-[#C4E82E] text-[#111310] font-bold rounded-xl px-5 py-2.5 text-xs"
            >
              Xem các Gói tập &amp; Gói PT →
            </button>
          </div>
        ) : (
          <>
            {/* Dải chọn 7 ngày */}
            <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
              {days.map((day, index) => (
                <button
                  key={day.iso}
                  type="button"
                  onClick={() => setDayOffset(index)}
                  className={`rounded-xl border py-3 text-center transition-colors ${
                    index === dayOffset
                      ? 'bg-[#171A16] border-[#171A16] text-[#ECEDE6] shadow-sm'
                      : 'bg-white border-[#DADCD3] text-[#5E625A] hover:border-[#171A16]'
                  }`}
                >
                  <p className="text-[10px] font-semibold uppercase tracking-wider">{day.day}</p>
                  <p className={`text-lg font-extrabold mt-0.5 ${index === dayOffset ? 'text-[#D7FF3F]' : 'text-[#111310]'}`}>
                    {day.dayNumber}
                  </p>
                  <p className="text-[10px] opacity-75">{day.month}</p>
                </button>
              ))}
            </div>

            {/* Bộ lọc môn học */}
            <div className="flex flex-wrap gap-2">
              {categories.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setCategory(item)}
                  className={`text-xs font-semibold px-4 py-1.5 rounded-full border transition-colors ${
                    category === item
                      ? 'bg-[#D7FF3F] border-[#D7FF3F] text-[#111310] font-bold'
                      : 'bg-white border-[#DADCD3] text-[#5E625A] hover:border-[#171A16]'
                  }`}
                >
                  {item === 'ALL' ? 'Tất cả bộ môn' : item}
                </button>
              ))}
            </div>

            {isLoading ? (
              <div className="p-12 text-center bg-white border border-[#DADCD3] rounded-2xl">
                <div className="w-8 h-8 border-3 border-[#171A16] border-t-[#D7FF3F] rounded-full animate-spin mx-auto" />
              </div>
            ) : filtered.length === 0 ? (
              <div className="bg-white border border-[#DADCD3] rounded-2xl p-12 text-center">
                <p className="text-base font-bold text-[#111310]">Ngày này hiện không còn ca lớp trống</p>
                <p className="text-xs text-[#5E625A] mt-1">Hãy chọn ngày tiếp theo trên thanh lịch tuần phía trên.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filtered.map((session) => {
                  const alreadyBooked = bookedSessionIds.has(session.id);
                  return (
                    <div key={session.id} className="bg-white border border-[#DADCD3] rounded-2xl p-5 flex flex-col justify-between">
                      <div>
                        <div className="flex items-start justify-between mb-3">
                          <span className="text-[10px] font-bold uppercase tracking-wider bg-[#F5F5F0] text-[#526B00] px-2.5 py-1 rounded-full">
                            {session.category}
                          </span>
                          <span className="text-xs font-extrabold text-[#111310] bg-[#D7FF3F] px-2.5 py-0.5 rounded-full">
                            {session.startTime?.slice(0, 5)}
                          </span>
                        </div>
                        <h3 className="text-base font-bold text-[#111310] mb-1">{session.className}</h3>
                        <p className="text-xs text-[#5E625A] mb-1">HLV: {session.trainerName || 'Đội ngũ HLV FITOS'}</p>
                        <p className="text-[11px] text-[#6B6F66] mb-4">
                          Phòng {session.room} · {formatDate(session.sessionDate)}
                        </p>
                      </div>

                      <div className="flex items-center justify-between pt-3 border-t border-[#ECEDE6]">
                        <span
                          className={`text-xs font-semibold ${
                            session.availableSpots <= 3 ? 'text-orange-600' : 'text-[#5E625A]'
                          }`}
                        >
                          {session.availableSpots <= 0 ? 'Hết chỗ' : `Còn ${session.availableSpots} chỗ trống`}
                        </span>

                        {user ? (
                          <button
                            type="button"
                            disabled={alreadyBooked || session.availableSpots <= 0}
                            onClick={() => setSelected(session)}
                            className="bg-[#171A16] text-[#D7FF3F] font-bold rounded-lg px-3.5 py-1.5 text-xs hover:bg-black disabled:opacity-40"
                          >
                            {alreadyBooked ? '✓ Đã đặt' : 'Đặt chỗ'}
                          </button>
                        ) : (
                          <Link
                            href={`/login?portal=customer&redirect=${encodeURIComponent('/?tab=book')}`}
                            className="bg-[#D7FF3F] text-[#111310] font-bold rounded-lg px-3.5 py-1.5 text-xs hover:bg-[#C4E82E]"
                          >
                            Đăng nhập đặt chỗ
                          </Link>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Lượt đặt sắp tới của khách đã đăng nhập */}
            {user && upcoming.length > 0 && (
              <div className="bg-white border border-[#DADCD3] rounded-2xl overflow-hidden">
                <div className="px-6 py-4 bg-[#171A16] text-white flex items-center justify-between">
                  <h2 className="text-sm font-bold text-[#D7FF3F]">Lượt đặt lớp sắp tới của bạn ({upcoming.length})</h2>
                </div>
                <div className="divide-y divide-[#ECEDE6]">
                  {upcoming.map((booking) => (
                    <div key={booking.id} className="flex items-center justify-between gap-3 px-6 py-3.5">
                      <div>
                        <p className="text-sm font-bold text-[#111310]">{booking.className}</p>
                        <p className="text-xs text-[#5E625A]">
                          {formatDate(booking.sessionDate)} · {booking.startTime?.slice(0, 5)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => cancelBooking(booking)}
                        className="text-xs font-bold px-3 py-1.5 rounded-lg border border-[#DADCD3] text-red-600 hover:bg-red-50"
                      >
                        Huỷ lịch
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {selected && (
        <BookConfirmModal session={selected} onConfirm={confirmBooking} onClose={() => setSelected(null)} />
      )}
    </section>
  );
}

// ============================================================================
// 2. PHÂN KHU GHI NHẬT KÝ BUỔI TẬP & XEM VIDEO FORM CHUẨN
// ============================================================================

export function CustomerWorkoutPanel({
  user,
  onSwitchTab,
}: {
  user: User | null;
  onSwitchTab: (tab: CustomerHubTab) => void;
}) {
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [selectedMuscle, setSelectedMuscle] = useState('ALL');
  const [selectedExercise, setSelectedExercise] = useState<Exercise | null>(null);
  const [drawerExercise, setDrawerExercise] = useState<Exercise | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  const [sessionId, setSessionId] = useState<number | null>(null);
  const [sessionActive, setSessionActive] = useState(false);
  const [secondsElapsed, setSecondsElapsed] = useState(0);

  const [setNumber, setSetNumber] = useState(1);
  const [reps, setReps] = useState(10);
  const [weightKg, setWeightKg] = useState(60);
  const [rpe, setRpe] = useState(8);

  const [loggedSets, setLoggedSets] = useState<WorkoutLogItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      setExercises([]);
      setSelectedExercise(null);
      return;
    }
    getExercises().then((list) => {
      setExercises(list);
      if (list.length > 0) setSelectedExercise(list[0]);
    });
  }, [user]);

  useEffect(() => {
    if (!sessionActive) return;
    const interval = setInterval(() => setSecondsElapsed((prev) => prev + 1), 1000);
    return () => clearInterval(interval);
  }, [sessionActive]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  const formatTime = (totalSecs: number) => {
    const mins = Math.floor(totalSecs / 60);
    const secs = totalSecs % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const handleStartSession = async () => {
    setLoading(true);
    try {
      const session = user ? await startWorkoutSession(user.id || 1, 1) : { id: Date.now() };
      setSessionId(session.id || Date.now());
      setSessionActive(true);
      setSecondsElapsed(0);
      setLoggedSets([]);
      showToast('🔥 Buổi tập đã bắt đầu! Chúc bạn bứt phá kỷ lục!');
    } catch (err: any) {
      showToast(`❌ ${err?.response?.data?.message || 'Không thể bắt đầu buổi tập. Vui lòng thử lại.'}`);
    } finally {
      setLoading(false);
    }
  };

  const handleLogSet = async () => {
    if (!selectedExercise) return;
    if (user && !sessionId) {
      showToast('⚠️ Vui lòng bấm "Bắt đầu buổi tập mới" trước khi ghi nhận hiệp tập.');
      return;
    }
    setLoading(true);
    const currentSessionId = sessionId || Date.now();
    try {
      if (user) {
        await logWorkoutSet(currentSessionId, selectedExercise.id, setNumber, reps, weightKg, rpe);
      }
      const newLogItem: WorkoutLogItem = {
        id: Date.now(),
        exerciseId: selectedExercise.id,
        exerciseName: selectedExercise.name,
        muscleGroup: selectedExercise.muscleGroup,
        setNumber,
        repsActual: reps,
        weightKg,
        rpe,
        loggedAt: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
      };
      setLoggedSets((prev) => [newLogItem, ...prev]);
      setSetNumber((prev) => prev + 1);
      showToast(`✅ Đã ghi Set #${setNumber}: ${selectedExercise.name} (${weightKg}kg × ${reps} reps)`);
    } catch (err: any) {
      showToast(`❌ ${err?.response?.data?.message || 'Không thể ghi nhận hiệp tập. Vui lòng thử lại.'}`);
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteSession = async () => {
    if (!sessionId) return;
    setLoading(true);
    try {
      const burnedEst = Math.max(10, Math.round((secondsElapsed / 60) * 8.5));
      if (user) {
        await completeWorkoutSession(sessionId, burnedEst, 'Hoàn thành buổi tập trên Trang Khách Hàng FITOS');
      }
      setSessionActive(false);
      showToast(`🏆 Đã hoàn thành buổi tập trong ${formatTime(secondsElapsed)} (~${burnedEst} kcal)!`);
    } catch (err: any) {
      showToast(`❌ ${err?.response?.data?.message || 'Không thể hoàn thành buổi tập. Vui lòng thử lại.'}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="py-10 bg-[#F5F5F0]">
      <div className="max-w-[1280px] mx-auto px-6 md:px-10 space-y-6">
        {toast && (
          <div className="fixed top-28 right-5 z-50 bg-[#171A16] text-[#D7FF3F] px-4 py-2.5 rounded-xl shadow-xl text-xs font-bold border border-[#D7FF3F]">
            {toast}
          </div>
        )}

        <div className="bg-white border border-[#DADCD3] rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <button
                type="button"
                onClick={() => onSwitchTab('progress')}
                className="text-xs text-[#526B00] font-bold hover:underline"
              >
                ← Xem Tiến độ &amp; Kỷ lục PRs
              </button>
              <span className="text-[#DADCD3]">|</span>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#5E625A]">WORKOUT LOG</span>
            </div>
            <h1 className="text-2xl md:text-3xl font-bold text-[#111310]">Ghi Nhận Buổi Tập &amp; Sets/Reps</h1>
          </div>

          <div className="flex items-center gap-3">
            {sessionActive ? (
              <>
                <div className="bg-[#171A16] text-[#D7FF3F] px-4 py-2.5 rounded-xl text-sm font-black flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-ping" />
                  <span>{formatTime(secondsElapsed)}</span>
                </div>
                <button
                  type="button"
                  onClick={handleCompleteSession}
                  disabled={loading}
                  className="bg-[#D7FF3F] hover:bg-[#C4E82E] text-[#111310] font-bold rounded-xl px-4 py-2.5 text-xs md:text-sm"
                >
                  🏁 Hoàn thành buổi tập
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleStartSession}
                disabled={loading}
                className="bg-[#171A16] hover:bg-black text-[#D7FF3F] font-bold rounded-xl px-5 py-2.5 text-xs md:text-sm flex items-center gap-2"
              >
                <span>🚀</span>
                <span>Bắt đầu buổi tập mới</span>
              </button>
            )}
          </div>
        </div>

        {!user && (
          <div className="bg-[#171A16] text-[#ECEDE6] rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 border border-[#D7FF3F]/40 text-xs">
            <span>
              💡 Bạn đang dùng chế độ Tập thử. Đăng nhập tài khoản Khách hàng để lưu vĩnh viễn lịch sử các hiệp tập và
              tự động tính Kỷ lục cá nhân (PRs).
            </span>
            <Link
              href={`/login?portal=customer&redirect=${encodeURIComponent('/?tab=workout')}`}
              className="bg-[#D7FF3F] text-[#111310] font-bold px-3.5 py-1.5 rounded-lg whitespace-nowrap"
            >
              Đăng nhập lưu kết quả
            </Link>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-[#DADCD3] rounded-2xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#5E625A]">
                Thông Số Set Đang Thực Hiện
              </h2>
              {selectedExercise && (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerExercise(selectedExercise);
                    setIsDrawerOpen(true);
                  }}
                  className="text-xs font-bold text-[#111310] bg-[#D7FF3F] hover:bg-[#C4E82E] px-3 py-1.5 rounded-full transition-colors flex items-center gap-1"
                >
                  <span>🎥</span> Xem video &amp; Form chuẩn
                </button>
              )}
            </div>

            <div className="mb-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <span className="text-xs font-bold text-[#5E625A]">Chọn bài tập theo nhóm cơ:</span>
                <div className="flex flex-wrap gap-1">
                  {['ALL', 'CHEST', 'BACK', 'LEGS', 'SHOULDERS', 'ARMS', 'CORE'].map((mg) => (
                    <button
                      key={mg}
                      type="button"
                      onClick={() => setSelectedMuscle(mg)}
                      className={`text-[10px] font-bold px-2.5 py-1 rounded-lg transition-colors ${
                        selectedMuscle === mg
                          ? 'bg-[#171A16] text-[#D7FF3F]'
                          : 'bg-[#F5F5F0] text-[#5E625A] hover:bg-[#ECEDE6]'
                      }`}
                    >
                      {mg}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-52 overflow-y-auto p-1.5 border border-[#DADCD3] rounded-xl bg-[#F5F5F0]">
                {exercises
                  .filter((ex) => selectedMuscle === 'ALL' || ex.muscleGroup.toUpperCase() === selectedMuscle)
                  .map((ex) => {
                    const isSelected = selectedExercise?.id === ex.id;
                    return (
                      <button
                        key={ex.id}
                        type="button"
                        onClick={() => {
                          setSelectedExercise(ex);
                          setSetNumber(1);
                        }}
                        className={`text-left p-2.5 rounded-lg border text-xs font-semibold transition-all flex items-center justify-between ${
                          isSelected
                            ? 'bg-[#171A16] text-[#D7FF3F] border-[#171A16]'
                            : 'bg-white text-[#111310] border-[#DADCD3] hover:border-[#171A16]'
                        }`}
                      >
                        <span className="truncate">{ex.name}</span>
                        <span
                          className={`text-[9px] px-1.5 py-0.5 rounded uppercase font-bold ${
                            isSelected ? 'bg-[#D7FF3F] text-[#111310]' : 'bg-[#ECEDE6] text-[#5E625A]'
                          }`}
                        >
                          {ex.muscleGroup}
                        </span>
                      </button>
                    );
                  })}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
              <div>
                <label htmlFor="hub-setNumber" className="block text-xs font-bold text-[#5E625A] mb-1">
                  Hiệp (Set #)
                </label>
                <input
                  id="hub-setNumber"
                  type="number"
                  min="1"
                  value={setNumber}
                  onChange={(e) => setSetNumber(parseInt(e.target.value, 10) || 1)}
                  className="w-full border border-[#DADCD3] rounded-xl px-3 py-2 text-center text-sm font-black bg-[#F5F5F0]"
                />
              </div>
              <div>
                <label htmlFor="hub-reps" className="block text-xs font-bold text-[#5E625A] mb-1">
                  Số Reps
                </label>
                <input
                  id="hub-reps"
                  type="number"
                  min="1"
                  value={reps}
                  onChange={(e) => setReps(parseInt(e.target.value, 10) || 1)}
                  className="w-full border border-[#DADCD3] rounded-xl px-3 py-2 text-center text-sm font-black bg-[#F5F5F0]"
                />
              </div>
              <div>
                <label htmlFor="hub-weightKg" className="block text-xs font-bold text-[#5E625A] mb-1">
                  Mức tạ (kg)
                </label>
                <input
                  id="hub-weightKg"
                  type="number"
                  min="0"
                  step="2.5"
                  value={weightKg}
                  onChange={(e) => setWeightKg(parseFloat(e.target.value) || 0)}
                  className="w-full border border-[#DADCD3] rounded-xl px-3 py-2 text-center text-sm font-black bg-[#F5F5F0]"
                />
              </div>
              <div>
                <label htmlFor="hub-rpe" className="block text-xs font-bold text-[#5E625A] mb-1">
                  RPE (1-10)
                </label>
                <input
                  id="hub-rpe"
                  type="number"
                  min="1"
                  max="10"
                  value={rpe}
                  onChange={(e) => setRpe(parseInt(e.target.value, 10) || 8)}
                  className="w-full border border-[#DADCD3] rounded-xl px-3 py-2 text-center text-sm font-black bg-[#F5F5F0]"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={handleLogSet}
              disabled={loading || !selectedExercise}
              className="w-full bg-[#171A16] hover:bg-black text-[#D7FF3F] text-sm font-bold py-3 rounded-xl transition-colors"
            >
              ➕ Ghi nhận Set #{setNumber} cho bài {selectedExercise?.name}
            </button>
          </div>

          <div className="lg:col-span-5 bg-white border border-[#DADCD3] rounded-2xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#5E625A]">
                Nhật Ký Các Set Đã Tập ({loggedSets.length})
              </h2>
              {sessionActive && (
                <span className="text-[10px] font-bold text-[#111310] bg-[#D7FF3F] px-2.5 py-0.5 rounded-full uppercase">
                  Đang tập
                </span>
              )}
            </div>

            {loggedSets.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed border-[#DADCD3] rounded-xl bg-[#F5F5F0]">
                <p className="text-3xl mb-1">📋</p>
                <p className="text-sm font-bold text-[#111310]">Chưa có set nào được ghi</p>
                <p className="text-xs text-[#5E625A] mt-1">
                  Nhập mức tạ, số reps và bấm &quot;Ghi nhận Set&quot; sau mỗi hiệp tập xong.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto">
                {loggedSets.map((log, index) => (
                  <div
                    key={log.id || index}
                    className="p-3.5 bg-[#F5F5F0] border border-[#DADCD3] rounded-xl flex items-center justify-between"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded bg-[#171A16] text-[#D7FF3F] text-[10px] font-black flex items-center justify-center">
                          #{log.setNumber}
                        </span>
                        <span className="text-sm font-bold text-[#111310]">{log.exerciseName}</span>
                      </div>
                      <p className="text-xs text-[#5E625A] mt-1">
                        {log.weightKg ? `${log.weightKg} kg` : 'Bodyweight'} × {log.repsActual} reps · RPE {log.rpe || 8}
                      </p>
                    </div>
                    <span className="text-[11px] font-semibold text-[#5E625A]">{log.loggedAt}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <ExerciseDetailDrawer
        exercise={drawerExercise}
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
      />
    </section>
  );
}

// ============================================================================
// 3. PHÂN KHU TIẾN ĐỘ, CHỈ SỐ CƠ THỂ, KỶ LỤC PRs & HOẠT ĐỘNG GẦN ĐÂY
// ============================================================================

function buildMonthlyFrequencies(totalSessions: number) {
  const now = new Date();
  const months: { month: string; count: number; target: number }[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({ month: `Tháng ${d.getMonth() + 1}`, count: 0, target: 16 });
  }
  if (months.length && totalSessions > 0) {
    months[months.length - 1].count = totalSessions;
  }
  return months;
}

export function CustomerProgressPanel({
  user,
  onSwitchTab,
}: {
  user: User | null;
  onSwitchTab: (tab: CustomerHubTab) => void;
}) {
  const [progress, setProgress] = useState<ProgressSummary | null>(null);
  const [currentWeightKg, setCurrentWeightKg] = useState<number | null>(null);
  const [bodyFatPct, setBodyFatPct] = useState<number | null>(null);
  const [activities, setActivities] = useState<Array<{ kind: string; title: string; occurredAt: string }>>([]);
  const [loading, setLoading] = useState(false);

  const [showMetricModal, setShowMetricModal] = useState(false);
  const [weightInput, setWeightInput] = useState('');
  const [fatInput, setFatInput] = useState('');
  const [savingMetric, setSavingMetric] = useState(false);

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [prog, metricsRes, actRes] = await Promise.allSettled([
        getProgressSummary(user.id || 1),
        api.get('/body-metrics/me'),
        api.get('/member/activity'),
      ]);
      if (prog.status === 'fulfilled') setProgress(prog.value);
      if (metricsRes.status === 'fulfilled' && Array.isArray(metricsRes.value.data) && metricsRes.value.data[0]) {
        setCurrentWeightKg(metricsRes.value.data[0].weightKg ?? null);
        setBodyFatPct(metricsRes.value.data[0].bodyFatPercent ?? null);
      }
      if (actRes.status === 'fulfilled' && Array.isArray(actRes.value.data)) {
        setActivities(actRes.value.data);
      }
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSaveMetric = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!weightInput) return;
    setSavingMetric(true);
    try {
      await api.post('/body-metrics/me', {
        weightKg: parseFloat(weightInput),
        bodyFatPercent: fatInput ? parseFloat(fatInput) : undefined,
      });
      setShowMetricModal(false);
      setWeightInput('');
      setFatInput('');
      await loadData();
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Không thể lưu chỉ số cơ thể. Vui lòng thử lại.');
    } finally {
      setSavingMetric(false);
    }
  };

  if (!user) {
    return (
      <section className="py-12 bg-[#F5F5F0]">
        <div className="max-w-[1280px] mx-auto px-6 md:px-10">
          <GuestAuthPrompt
            eyebrow="THEO DÕI THỂ LỰC & CHỈ SỐ CƠ THỂ"
            title="Tiến Độ Tập Luyện & Kỷ Lục Cá Nhân (PRs)"
            description="Đăng nhập tài khoản Khách hàng để theo dõi chuỗi ngày đi tập liên tục, cập nhật cân nặng / % mỡ cơ thể, biểu đồ tần suất 6 tháng và bảng kỷ lục mức tạ (PRs)."
            tab="progress"
            features={[
              'Theo dõi chuỗi ngày tập liên tục (Streak 🔥)',
              'Biểu đồ tần suất đi tập 6 tháng gần nhất',
              'Ghi nhận cân nặng & tỷ lệ mỡ cơ thể theo thời gian',
              'Tự động tổng hợp Bảng Kỷ Lục Sức Mạnh Cá Nhân (PRs)',
            ]}
          />
        </div>
      </section>
    );
  }

  const streak = progress?.streak ?? 0;
  const totalSessions = progress?.totalSessionsCompleted ?? 0;
  const thisMonth = progress?.sessionsThisMonth ?? 0;
  const prs = progress?.personalRecords ?? [];
  const monthlyFrequencies = buildMonthlyFrequencies(thisMonth);
  const maxCount = Math.max(...monthlyFrequencies.map((m) => m.count), 1);
  const hasData = totalSessions > 0 || thisMonth > 0 || prs.length > 0;

  return (
    <section className="py-10 bg-[#F5F5F0]">
      <div className="max-w-[1280px] mx-auto px-6 md:px-10 space-y-6">
        <div className="bg-white border border-[#DADCD3] rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#526B00] mb-1">
              TRUNG TÂM THỂ LỰC KHÁCH HÀNG
            </p>
            <h1 className="text-2xl md:text-3xl font-bold text-[#111310]">Tiến Độ &amp; Kỷ Lục Thể Lực</h1>
            <p className="text-xs md:text-sm text-[#5E625A] mt-1">
              Xin chào <strong className="text-[#111310]">{user.fullName}</strong> — theo dõi chuỗi đi tập, chỉ số cơ
              thể và các mốc tạ kỷ lục của bạn.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => setShowMetricModal(true)}
              className="border border-[#171A16] text-[#111310] hover:bg-[#F5F5F0] font-bold rounded-xl px-4 py-2.5 text-xs"
            >
              + Ghi chỉ số cơ thể
            </button>
            <button
              type="button"
              onClick={() => onSwitchTab('workout')}
              className="bg-[#D7FF3F] hover:bg-[#C4E82E] text-[#111310] font-bold rounded-xl px-4 py-2.5 text-xs"
            >
              📝 Ghi nhật ký buổi tập
            </button>
          </div>
        </div>

        {loading && <p className="text-xs text-[#5E625A]">Đang đồng bộ dữ liệu tiến độ...</p>}

        {/* 4 Thẻ KPI */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-[#DADCD3] rounded-2xl p-5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5E625A] mb-1">
              Chuỗi đi tập liên tục
            </p>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-black text-[#111310]">{streak}</span>
              <span className="text-sm font-bold text-[#526B00]">ngày 🔥</span>
            </div>
          </div>

          <div className="bg-white border border-[#DADCD3] rounded-2xl p-5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5E625A] mb-1">
              Tổng số buổi tập
            </p>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-black text-[#111310]">{totalSessions}</span>
              <span className="text-sm font-semibold text-[#5E625A]">buổi</span>
            </div>
          </div>

          <div className="bg-white border border-[#DADCD3] rounded-2xl p-5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5E625A] mb-1">
              Buổi tập trong tháng
            </p>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-black text-[#111310]">{thisMonth}</span>
              <span className="text-xs font-semibold text-[#5E625A]">/ 16 mục tiêu</span>
            </div>
            <div className="w-full bg-[#F5F5F0] border border-[#DADCD3] h-2 rounded-full mt-2 overflow-hidden">
              <div
                className="bg-[#D7FF3F] h-full rounded-full"
                style={{ width: `${Math.min(100, (thisMonth / 16) * 100)}%` }}
              />
            </div>
          </div>

          <div className="bg-white border border-[#DADCD3] rounded-2xl p-5">
            <div className="flex items-center justify-between mb-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5E625A]">Cân nặng &amp; Mỡ</p>
              <button
                type="button"
                onClick={() => setShowMetricModal(true)}
                className="text-[11px] font-bold text-[#526B00] hover:underline"
              >
                Cập nhật
              </button>
            </div>
            <p className="text-2xl font-black text-[#111310]">
              {currentWeightKg != null ? `${currentWeightKg} kg` : 'Chưa ghi'}
            </p>
            {bodyFatPct != null && <p className="text-xs text-[#5E625A] mt-0.5">Mỡ cơ thể: {bodyFatPct}%</p>}
          </div>
        </div>

        {/* Biểu đồ tần suất 6 tháng */}
        <div className="bg-white border border-[#DADCD3] rounded-2xl p-6">
          <h2 className="text-sm font-bold uppercase tracking-wider text-[#111310] mb-1">
            Tần Suất Đi Tập 6 Tháng Gần Nhất
          </h2>
          <p className="text-xs text-[#5E625A] mb-6">Số buổi hoàn thành thực tế so với mục tiêu 16 buổi/tháng</p>

          <div className="h-48 flex items-end gap-4 sm:gap-10 pt-6 px-4 border-b border-[#DADCD3]">
            {monthlyFrequencies.map((m, idx) => {
              const heightPercent = (m.count / maxCount) * 100;
              const isExceed = m.count >= m.target;
              return (
                <div key={idx} className="flex-1 flex flex-col items-center h-full justify-end">
                  <span className="text-xs font-bold text-[#111310] mb-1.5">{m.count}</span>
                  <div
                    className={`w-full max-w-[48px] rounded-t-xl ${
                      isExceed ? 'bg-[#D7FF3F] border border-[#526B00]/30' : 'bg-[#171A16]'
                    }`}
                    style={{ height: `${Math.max(heightPercent, m.count > 0 ? 12 : 3)}%` }}
                  />
                  <span className="text-xs font-semibold text-[#5E625A] mt-2.5">{m.month}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Bảng PRs & Tóm tắt AI */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-[#DADCD3] rounded-2xl p-6">
            <h2 className="text-sm font-bold uppercase tracking-wider text-[#111310] mb-4">
              Bảng Kỷ Lục Sức Mạnh Cá Nhân (PRs)
            </h2>
            {prs.length === 0 ? (
              <p className="text-xs text-[#5E625A] py-6">
                Chưa có nhật ký mức tạ để tính kỷ lục. Hãy ghi nhận Set tập tại mục Nhật ký buổi tập!
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[#F5F5F0] border-b border-[#DADCD3] text-xs font-semibold text-[#5E625A] uppercase">
                    <tr>
                      <th className="px-4 py-3">Bài tập</th>
                      <th className="px-4 py-3">Mức tạ cao nhất</th>
                      <th className="px-4 py-3">Số reps</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECEDE6]">
                    {prs.map((pr, i) => (
                      <tr key={i}>
                        <td className="px-4 py-3 font-bold text-[#111310]">{pr.exerciseName}</td>
                        <td className="px-4 py-3 font-black text-[#111310]">{pr.maxWeightKg} kg</td>
                        <td className="px-4 py-3 text-[#5E625A]">{pr.maxReps} reps</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="lg:col-span-5 bg-[#171A16] text-white rounded-2xl p-6 border border-[#D7FF3F]/30 flex flex-col justify-between">
            <div>
              <span className="inline-block bg-[#D7FF3F] text-[#111310] text-[10px] font-extrabold uppercase px-2.5 py-1 rounded-full mb-3">
                FITOS AI Coach · Đánh giá nhanh
              </span>
              <h3 className="text-lg font-bold mb-3">
                {hasData ? `${thisMonth} buổi tập trong tháng này` : 'Sẵn sàng khởi động hành trình mới'}
              </h3>
              <p className="text-xs text-[#A8ADA2] leading-relaxed">
                {hasData
                  ? `Bạn đang duy trì chuỗi ${streak} ngày liên tục (${totalSessions} buổi tích lũy). Đừng quên bổ sung đủ đạm Whey và nước điện giải sau mỗi buổi tập nặng!`
                  : 'Hãy đặt lịch lớp hoặc bắt đầu ghi nhật ký buổi tập đầu tiên để AI Coach phân tích tiến độ cá nhân hóa cho bạn.'}
              </p>
            </div>
            <div className="mt-6 pt-4 border-t border-white/10 flex items-center justify-between">
              <button
                type="button"
                onClick={() => onSwitchTab('shop')}
                className="text-xs text-[#A8ADA2] hover:text-white"
              >
                🛒 Mua dinh dưỡng phục hồi
              </button>
              <button
                type="button"
                onClick={() => onSwitchTab('ai-coach')}
                className="text-xs font-bold text-[#D7FF3F] hover:underline"
              >
                Hỏi HLV AI chi tiết →
              </button>
            </div>
          </div>
        </div>

        {/* Hoạt động gần đây */}
        <div className="bg-white border border-[#DADCD3] rounded-2xl p-6">
          <h2 className="text-sm font-bold uppercase tracking-wider text-[#111310] mb-3">Hoạt động gần đây</h2>
          {activities.length > 0 ? (
            <ul className="divide-y divide-[#ECEDE6]">
              {activities.map((act, idx) => (
                <li key={`${act.kind}-${idx}`} className="py-3 flex flex-wrap justify-between gap-2 text-sm">
                  <span className="font-semibold text-[#111310]">{act.title}</span>
                  <time className="text-xs text-[#5E625A]" dateTime={act.occurredAt}>
                    {new Date(act.occurredAt).toLocaleString('vi-VN')}
                  </time>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-[#5E625A]">Chưa có hoạt động điểm danh hoặc buổi tập nào gần đây.</p>
          )}
        </div>
      </div>

      {showMetricModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveMetric} className="bg-white border border-[#DADCD3] rounded-2xl p-6 w-full max-w-sm space-y-4">
            <h2 className="text-lg font-bold text-[#111310]">Ghi nhận chỉ số cơ thể</h2>
            <label className="block text-xs font-semibold text-[#5E625A]">
              Cân nặng (kg) *
              <input
                type="number"
                min="1"
                step="0.1"
                required
                value={weightInput}
                onChange={(e) => setWeightInput(e.target.value)}
                className="w-full border border-[#DADCD3] rounded-xl px-3 py-2.5 mt-1 text-sm text-[#111310]"
              />
            </label>
            <label className="block text-xs font-semibold text-[#5E625A]">
              Tỷ lệ mỡ cơ thể (%)
              <input
                type="number"
                min="0"
                max="100"
                step="0.1"
                value={fatInput}
                onChange={(e) => setFatInput(e.target.value)}
                className="w-full border border-[#DADCD3] rounded-xl px-3 py-2.5 mt-1 text-sm text-[#111310]"
              />
            </label>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowMetricModal(false)}
                className="flex-1 border border-[#DADCD3] rounded-xl py-2.5 text-xs font-bold"
              >
                Huỷ
              </button>
              <button
                type="submit"
                disabled={savingMetric}
                className="flex-1 bg-[#D7FF3F] text-[#111310] rounded-xl py-2.5 text-xs font-extrabold"
              >
                {savingMetric ? 'Đang lưu...' : 'Lưu chỉ số'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}

// ============================================================================
// 4. PHÂN KHU TRỢ LÝ HUẤN LUYỆN VIÊN AI (AI WORKOUT COACH)
// ============================================================================

interface AiMessage {
  role: 'ai' | 'user';
  text: string;
  warning?: string | null;
  suggestedActions?: string[];
  timestamp?: string;
}

interface RecommendationData {
  analysis: string;
  suggested_changes: Array<{
    action: string;
    exercise_name: string;
    replacement_or_modification: string;
    reason: string;
  }>;
  recovery_advice: string;
}

const QUICK_AI_PROMPTS = [
  '🦵 Lên giáo án tập chân an toàn lưng',
  '💪 Giáo án tập ngực & tay sau hôm nay',
  '⚡ Đang mỏi cơ, có nên tập Active Recovery?',
  '⚠️ Đau khớp gối nên thay bài squat bằng gì?',
];

export function CustomerAiCoachPanel({ user }: { user: User | null }) {
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [recommendation, setRecommendation] = useState<RecommendationData | null>(null);
  const [recommendationError, setRecommendationError] = useState('');
  const [showRecModal, setShowRecModal] = useState(false);
  const [isLoadingRec, setIsLoadingRec] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const name = user?.fullName || 'bạn';
    setMessages([
      {
        role: 'ai',
        text: user
          ? `Chào ${name}! Tôi là FITOS AI Workout Coach. Tôi sẽ kết hợp hồ sơ thể lực của bạn để tư vấn bài tập, mức tạ và phục hồi an toàn. Bạn muốn hỏi về bài tập nào?`
          : 'Chào bạn! Tôi là FITOS AI Workout Coach. Hãy đăng nhập tài khoản Khách hàng để trò chuyện trực tiếp và nhận đề xuất điều chỉnh giáo án theo thể trạng cá nhân nhé!',
        timestamp: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  }, [user]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  if (!user) {
    return (
      <section className="py-12 bg-[#F5F5F0]">
        <div className="max-w-[1280px] mx-auto px-6 md:px-10">
          <GuestAuthPrompt
            eyebrow="TRỢ LÝ HUẤN LUYỆN VIÊN AI 24/7"
            title="Huấn luyện viên Thể hình AI (FITOS Coach)"
            description="Trò chuyện trực tiếp với AI Workout Coach để được tư vấn kỹ thuật bài tập, thay thế bài tập khi đau mỏi khớp và nhận đề xuất tối ưu giáo án dựa trên hồ sơ thể lực thật của bạn."
            tab="ai-coach"
            features={[
              'Tư vấn giáo án cá nhân hóa theo mục tiêu Tăng cơ / Giảm mỡ',
              'Gợi ý bài tập thay thế an toàn khi mỏi lưng, gối, vai',
              'Kiểm duyệt cảnh báo an toàn sinh học tự động',
              'Đề xuất điều chỉnh giáo án (Structured Recommendation)',
            ]}
          />
        </div>
      </section>
    );
  }

  const sendMessage = async (textToSend?: string) => {
    const messageText = (textToSend || input).trim();
    if (!messageText || isLoading) return;
    const timeStr = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    setMessages((prev) => [...prev, { role: 'user', text: messageText, timestamp: timeStr }]);
    if (!textToSend) setInput('');
    setIsLoading(true);

    try {
      const { data } = await api.post('/ai/chat', {
        message: messageText,
        conversation_history: messages.slice(-10).map((m) => ({
          role: m.role === 'ai' ? 'assistant' : 'user',
          content: m.text,
        })),
      });
      setMessages((prev) => [
        ...prev,
        {
          role: 'ai',
          text: data.reply,
          warning: data.safety_warning,
          suggestedActions: data.suggested_actions,
          timestamp: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: 'ai',
          text: 'Không thể kết nối HLV AI lúc này. Vui lòng thử lại sau giây lát.',
          timestamp: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchRecommendation = async () => {
    setIsLoadingRec(true);
    setRecommendation(null);
    setRecommendationError('');
    setShowRecModal(true);
    try {
      const { data } = await api.post('/ai/recommend', {});
      setRecommendation(data);
    } catch {
      setRecommendationError('Không thể tải đề xuất giáo án lúc này. Vui lòng thử lại sau.');
    } finally {
      setIsLoadingRec(false);
    }
  };

  return (
    <section className="py-8 bg-[#F5F5F0]">
      <div className="max-w-[1060px] mx-auto px-6 md:px-10">
        <div className="bg-white border border-[#DADCD3] rounded-2xl overflow-hidden shadow-sm flex flex-col h-[640px]">
          <div className="bg-[#171A16] text-white px-6 py-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#D7FF3F]">
                AI WORKOUT COACH · CÁ NHÂN HÓA
              </span>
              <h1 className="text-lg font-bold text-white mt-0.5">
                Huấn luyện viên Thể hình AI (FITOS Coach)
              </h1>
            </div>
            <button
              type="button"
              onClick={fetchRecommendation}
              className="bg-[#D7FF3F] hover:bg-[#C4E82E] text-[#111310] text-xs font-extrabold px-4 py-2 rounded-xl transition-colors"
            >
              ✨ Đề xuất Điều chỉnh Giáo án
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-6 space-y-4 bg-[#F5F5F0]">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`flex flex-col max-w-2xl ${
                  m.role === 'user' ? 'items-end ml-auto' : 'items-start mr-auto'
                }`}
              >
                <span className="text-[11px] font-bold text-[#5E625A] mb-1 px-1">
                  {m.role === 'user' ? user.fullName || 'Bạn' : 'FITOS AI Coach'}{' '}
                  {m.timestamp && <span className="font-normal opacity-75">· {m.timestamp}</span>}
                </span>
                <div
                  className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-[#171A16] text-[#ECEDE6]'
                      : 'bg-white border border-[#DADCD3] text-[#111310]'
                  }`}
                >
                  {m.text}
                  {m.warning && (
                    <div className="mt-2.5 p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                      ⚠️ {m.warning}
                    </div>
                  )}
                  {m.suggestedActions && m.suggestedActions.length > 0 && (
                    <div className="mt-3 pt-2.5 border-t border-[#ECEDE6] flex flex-wrap gap-1.5">
                      {m.suggestedActions.map((act, aIdx) => (
                        <button
                          key={aIdx}
                          type="button"
                          onClick={() => sendMessage(act)}
                          className="text-xs bg-[#F5F5F0] hover:bg-[#D7FF3F] text-[#111310] font-medium px-2.5 py-1 rounded-lg border border-[#DADCD3]"
                        >
                          {act}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {isLoading && (
              <div className="text-xs text-[#5E625A] bg-white border border-[#DADCD3] px-4 py-2.5 rounded-2xl w-fit">
                HLV AI đang phân tích câu hỏi...
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <div className="bg-white border-t border-[#DADCD3] px-5 py-2.5 flex items-center gap-2 overflow-x-auto no-scrollbar">
            <span className="text-[11px] font-bold text-[#5E625A] whitespace-nowrap">Gợi ý nhanh:</span>
            {QUICK_AI_PROMPTS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => sendMessage(p)}
                disabled={isLoading}
                className="text-xs bg-[#F5F5F0] hover:bg-[#D7FF3F]/50 border border-[#DADCD3] text-[#111310] px-3 py-1 rounded-full whitespace-nowrap"
              >
                {p}
              </button>
            ))}
          </div>

          <div className="bg-white border-t border-[#DADCD3] p-4 flex gap-2.5">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && sendMessage()}
              disabled={isLoading}
              aria-label="Nhập câu hỏi cho huấn luyện viên AI"
              placeholder="Hỏi HLV AI về kỹ thuật bài tập, điều chỉnh mức tạ, đau mỏi cơ..."
              className="flex-1 border border-[#DADCD3] rounded-xl px-4 py-2.5 text-sm bg-[#F5F5F0] focus:bg-white focus:outline-none focus:border-[#171A16]"
            />
            <button
              type="button"
              onClick={() => sendMessage()}
              disabled={!input.trim() || isLoading}
              className="bg-[#D7FF3F] hover:bg-[#C4E82E] text-[#111310] font-extrabold rounded-xl px-6 py-2.5 text-sm disabled:opacity-40"
            >
              Gửi
            </button>
          </div>
        </div>
      </div>

      {showRecModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 border border-[#DADCD3] max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-[#DADCD3]">
              <h3 className="text-lg font-bold text-[#111310]">Đề Xuất Giáo Án Cá Nhân Hóa</h3>
              <button
                type="button"
                onClick={() => setShowRecModal(false)}
                className="w-8 h-8 rounded-full bg-[#F5F5F0] font-bold"
              >
                ✕
              </button>
            </div>
            {isLoadingRec ? (
              <div className="py-10 text-center text-sm text-[#5E625A]">Đang phân tích hồ sơ thể lực...</div>
            ) : recommendationError ? (
              <p className="py-6 text-sm text-red-700">{recommendationError}</p>
            ) : recommendation ? (
              <div className="mt-4 space-y-4 text-sm">
                <div className="bg-[#F5F5F0] p-4 rounded-xl border border-[#DADCD3]">
                  <p className="text-xs font-bold text-[#526B00] uppercase mb-1">Đánh giá Cơ sinh học</p>
                  <p>{recommendation.analysis}</p>
                </div>
                <div className="space-y-2">
                  {recommendation.suggested_changes.map((item, idx) => (
                    <div key={idx} className="border border-[#DADCD3] p-3.5 rounded-xl">
                      <p className="text-xs font-bold text-red-600 line-through">{item.exercise_name}</p>
                      <p className="font-bold text-[#526B00] mt-1">➔ {item.replacement_or_modification}</p>
                      <p className="text-xs text-[#5E625A] mt-1">{item.reason}</p>
                    </div>
                  ))}
                </div>
                <div className="bg-[#ECEDE6] p-3.5 rounded-xl text-xs">
                  <strong>Lời khuyên phục hồi:</strong> {recommendation.recovery_advice}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}

// ============================================================================
// MODAL LỊCH SỬ MUA HÀNG & CHI TIẾT NHÂN VIÊN XÁC NHẬN ĐƠN
// ============================================================================

export function CustomerOrderHistoryModal({
  isOpen,
  onClose,
  orders,
  initialOrder,
  lookupPhone,
  isLoggedIn = false,
  onLookupByPhone,
  loading,
}: {
  isOpen: boolean;
  onClose: () => void;
  orders: RetailOrderDto[];
  initialOrder?: RetailOrderDto | null;
  lookupPhone: string;
  isLoggedIn?: boolean;
  onLookupByPhone: (phone: string) => void;
  loading?: boolean;
}) {
  const [selectedRef, setSelectedRef] = useState<string | null>(initialOrder?.orderReference || null);
  const [phoneDraft, setPhoneDraft] = useState(lookupPhone || '');

  useEffect(() => {
    setPhoneDraft(lookupPhone || '');
  }, [lookupPhone]);

  useEffect(() => {
    if (initialOrder?.orderReference) {
      setSelectedRef(initialOrder.orderReference);
    } else if (orders.length > 0) {
      setSelectedRef((prev) => (prev && orders.some((o) => o.orderReference === prev) ? prev : orders[0].orderReference));
    } else {
      setSelectedRef(null);
    }
  }, [initialOrder, orders, isOpen]);

  if (!isOpen) return null;

  const activeOrder =
    orders.find((o) => o.orderReference === selectedRef) || initialOrder || orders[0] || null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        data-testid="customer-order-history-modal"
        className="bg-white border border-[#DADCD3] rounded-2xl max-w-4xl w-full max-h-[88vh] overflow-hidden shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-[#171A16] text-white px-6 py-4 flex flex-wrap items-center justify-between gap-3 border-b border-white/10">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#D7FF3F]">
              LỊCH SỬ MUA HÀNG TẠI FITOS MALL
            </p>
            <h2 className="text-lg font-bold text-white mt-0.5">
              Đơn hàng của bạn ({orders.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold text-sm"
          >
            ✕
          </button>
        </div>

        {/* Thanh tra cứu theo SĐT cho khách hàng */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onLookupByPhone(isLoggedIn ? lookupPhone : phoneDraft);
          }}
          className="bg-[#F5F5F0] border-b border-[#DADCD3] px-6 py-3 flex flex-wrap items-center gap-2.5"
        >
          <span className="text-xs font-semibold text-[#5E625A]">
            {isLoggedIn ? 'Lịch sử đơn hàng của tài khoản đang đăng nhập:' : 'Tra cứu lịch sử theo SĐT mua hàng:'}
          </span>
          {!isLoggedIn ? (
            <input
              type="tel"
              value={phoneDraft}
              onChange={(e) => setPhoneDraft(e.target.value)}
              placeholder="Nhập số điện thoại đặt hàng..."
              className="flex-1 min-w-[180px] max-w-xs bg-white border border-[#DADCD3] rounded-lg px-3 py-1.5 text-xs font-semibold text-[#111310]"
            />
          ) : (
            lookupPhone && (
              <span className="bg-white border border-[#DADCD3] rounded-lg px-3 py-1.5 text-xs font-bold text-[#111310]">
                {lookupPhone}
              </span>
            )
          )}
          <button
            type="submit"
            disabled={loading}
            className="bg-[#171A16] text-[#D7FF3F] font-bold px-3.5 py-1.5 rounded-lg text-xs"
          >
            {loading ? 'Đang tải...' : 'Cập nhật lịch sử'}
          </button>
        </form>

        {/* Nội dung 2 cột: Danh sách lịch sử đơn hàng & Chi tiết đơn */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-[#DADCD3]">
          {/* Cột trái: Danh sách toàn bộ đơn mua */}
          <div className="md:col-span-5 max-h-[60vh] overflow-y-auto divide-y divide-[#ECEDE6]">
            {orders.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#5E625A]">
                <p className="text-2xl mb-2">🧾</p>
                <p className="font-bold text-sm text-[#111310]">Chưa có đơn hàng nào</p>
                <p className="mt-1">Hãy nhập số điện thoại đã đặt mua hoặc đặt đơn đầu tiên tại FITOS Mall.</p>
              </div>
            ) : (
              orders.map((ord) => {
                const isSelected = activeOrder?.orderReference === ord.orderReference;
                const isConfirmed = ord.status === 'PAID';
                return (
                  <div
                    key={ord.orderReference}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedRef(ord.orderReference)}
                    onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setSelectedRef(ord.orderReference)}
                    className={`w-full p-4 text-left cursor-pointer transition-colors ${
                      isSelected ? 'bg-[#F3F9E1] border-l-4 border-l-[#526B00]' : 'hover:bg-[#F5F5F0]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-extrabold text-[#111310]">{ord.orderReference}</span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          ord.status === 'CANCELLED'
                            ? 'bg-red-100 text-red-700'
                            : isConfirmed
                            ? 'bg-[#171A16] text-[#D7FF3F]'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {ord.status === 'CANCELLED'
                          ? 'Đã huỷ'
                          : isConfirmed
                          ? '✓ Đã xác nhận'
                          : 'Đang xử lý'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#5E625A] mt-1 line-clamp-1">
                      {(ord.items || []).map((i) => `${i.itemName} ×${i.quantity}`).join(', ') || `${ord.itemCount} mặt hàng`}
                    </p>
                    <div className="flex items-center justify-between mt-1.5 text-xs">
                      <span className="text-[11px] text-[#5E625A]">
                        {ord.createdAt ? new Date(ord.createdAt).toLocaleString('vi-VN') : ''}
                      </span>
                      <span className="font-black text-[#111310]">{fmtVnd(ord.totalAmount)}</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Cột phải: Chi tiết đơn hàng đang chọn */}
          <div className="md:col-span-7 p-6 space-y-4 text-xs max-h-[60vh] overflow-y-auto">
            {!activeOrder ? (
              <p className="text-center text-[#5E625A] py-12">Chọn một đơn hàng bên trái để xem chi tiết.</p>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-[#ECEDE6]">
                  <div>
                    <p className="text-[11px] text-[#5E625A]">Mã đơn hàng</p>
                    <h3 className="text-base font-black text-[#111310]">{activeOrder.orderReference}</h3>
                    <p className="text-[11px] text-[#5E625A] mt-0.5">
                      Đặt lúc: {activeOrder.createdAt ? new Date(activeOrder.createdAt).toLocaleString('vi-VN') : '—'}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] text-[#5E625A]">Người nhận</p>
                    <p className="font-bold text-sm text-[#111310]">
                      {activeOrder.customerName || 'Khách hàng'}
                      {activeOrder.customerPhone ? ` · ${activeOrder.customerPhone}` : ''}
                    </p>
                    {activeOrder.shippingAddress && (
                      <p className="text-[11px] text-[#5E625A] mt-0.5 max-w-[260px] ml-auto">
                        📍 {activeOrder.shippingAddress}
                      </p>
                    )}
                  </div>
                </div>

                {/* Trạng thái đơn hàng hiển thị cho khách (không lộ Mã NV & Tên NV nội bộ) */}
                <div
                  data-testid="order-history-status-box"
                  className={`rounded-xl px-4 py-3 border flex items-center justify-between ${
                    activeOrder.status === 'PAID'
                      ? 'bg-[#F3F9E1] text-[#3F4A12] border-[#C6D89A]'
                      : activeOrder.status === 'CANCELLED'
                      ? 'bg-red-50 text-red-700 border-red-200'
                      : 'bg-[#F5F5F0] text-[#111310] border-[#DADCD3]'
                  }`}
                >
                  <span className="text-xs font-semibold">Trạng thái đơn hàng:</span>
                  <span className="text-xs font-extrabold">
                    {activeOrder.status === 'PAID'
                      ? '✓ Đã xác nhận'
                      : activeOrder.status === 'CANCELLED'
                      ? 'Đã huỷ'
                      : 'Đang xử lý'}
                  </span>
                </div>

                {/* Danh sách món hàng */}
                <div className="border border-[#DADCD3] rounded-xl divide-y divide-[#ECEDE6]">
                  {(activeOrder.items || []).map((it) => (
                    <div key={it.id} className="p-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-bold text-[#111310]">{it.itemName}</p>
                        <p className="text-[11px] text-[#5E625A]">
                          {fmtVnd(it.unitPrice)} × {it.quantity}
                        </p>
                      </div>
                      <span className="font-extrabold text-[#111310]">{fmtVnd(it.totalPrice)}</span>
                    </div>
                  ))}
                </div>

                {/* Tổng kết Giá trước giảm & Giá sau giảm */}
                <OrderDiscountSummary
                  subtotalAmount={Number(activeOrder.subtotalAmount)}
                  discountAmount={Number(activeOrder.discountAmount)}
                  totalAmount={Number(activeOrder.totalAmount)}
                  discountReason={activeOrder.discountReason}
                  discountCode={activeOrder.discountCode}
                  subtotalLabel="Giá trước giảm (Tạm tính):"
                  totalLabel="Giá sau giảm:"
                />
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 5. PHÂN KHU GÓI TẬP HIỆN TẠI, ĐƠN HÀNG MUA SẮM & LỊCH SỬ THANH TOÁN
// ============================================================================

export function CustomerPaymentsPanel({
  user,
  recentOrders,
  lookupPhone,
  onOpenOrderHistory,
  onSwitchTab,
}: {
  user: User | null;
  recentOrders: RetailOrderDto[];
  lookupPhone?: string;
  onOpenOrderHistory: (order?: RetailOrderDto | null) => void;
  onSwitchTab: (tab: CustomerHubTab) => void;
}) {
  const [memberships, setMemberships] = useState<MembershipDto[]>([]);
  const [payments, setPayments] = useState<PaymentDto[]>([]);
  const [serverOrders, setServerOrders] = useState<RetailOrderDto[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const refs = recentOrders.map((o) => o.orderReference).filter(Boolean);
    fetchPublicCustomerOrders({ phone: lookupPhone, refs })
      .then((list) => {
        if (!cancelled) setServerOrders(list);
      })
      .catch(() => {});

    if (!user) return () => { cancelled = true; };
    setLoading(true);
    Promise.allSettled([
      api.get('/memberships/me'),
      api.get('/payments/me'),
    ])
      .then(([mRes, pRes]) => {
        if (cancelled) return;
        if (mRes.status === 'fulfilled' && Array.isArray(mRes.value.data)) setMemberships(mRes.value.data);
        if (pRes.status === 'fulfilled' && Array.isArray(pRes.value.data)) setPayments(pRes.value.data);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user, lookupPhone, recentOrders]);

  const activeMembership = useMemo(
    () => memberships.find((item) => item.status === 'ACTIVE') ?? memberships[0] ?? null,
    [memberships]
  );

  const totalPaid = useMemo(
    () =>
      payments
        .filter((payment) => payment.status === 'SUCCESS')
        .reduce((sum, payment) => sum + Number(payment.amount || 0), 0),
    [payments]
  );

  const mergedOrders = useMemo(() => {
    const map = new Map<string, RetailOrderDto>();
    // Ưu tiên bản ghi mới nhất từ serverOrders (đã có trạng thái xác nhận & Mã NV)
    [...recentOrders, ...serverOrders].forEach((o) => {
      if (o?.orderReference) map.set(o.orderReference, o);
    });
    return Array.from(map.values());
  }, [recentOrders, serverOrders]);

  return (
    <section className="py-10 bg-[#F5F5F0]">
      <div className="max-w-[1280px] mx-auto px-6 md:px-10 space-y-7">
        {/* Khối Đơn hàng của bạn — Click vào bất kỳ đâu để xem toàn bộ lịch sử mua hàng */}
        <div
          data-testid="payments-tab-orders-card"
          role="button"
          tabIndex={0}
          onClick={() => onOpenOrderHistory(mergedOrders[0] || null)}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onOpenOrderHistory(mergedOrders[0] || null)}
          className="bg-white border-2 border-[#DADCD3] hover:border-[#171A16] rounded-2xl p-6 cursor-pointer transition-all shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#526B00]">
                ĐƠN HÀNG MUA SẮM TẠI FITOS MALL · BẤM VÀO BẤT KỲ ĐÂU ĐỂ XEM LỊCH SỬ MUA HÀNG
              </p>
              <h2 className="text-xl font-bold text-[#111310]">
                Đơn hàng của bạn ({mergedOrders.length})
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[#526B00] underline">
                Xem toàn bộ lịch sử mua hàng →
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSwitchTab('shop');
                }}
                className="bg-[#D7FF3F] text-[#111310] font-bold px-4 py-2 rounded-xl text-xs"
              >
                + Mua thêm sản phẩm
              </button>
            </div>
          </div>

          {mergedOrders.length === 0 ? (
            <div className="bg-[#F5F5F0] rounded-xl p-5 text-xs text-[#5E625A] flex items-center justify-between">
              <span>Chưa có đơn hàng lưu trên phiên này. Bấm vào đây để tra cứu lịch sử mua hàng theo SĐT!</span>
              <span className="font-bold text-[#111310]">Tra cứu ngay →</span>
            </div>
          ) : (
            <div className="divide-y divide-[#ECEDE6]">
              {mergedOrders.map((ord) => {
                const isConfirmed = ord.status === 'PAID';
                return (
                  <div
                    key={ord.orderReference}
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenOrderHistory(ord);
                    }}
                    className="py-3.5 px-3 -mx-3 rounded-xl hover:bg-[#F5F5F0] flex flex-wrap items-center justify-between gap-3 text-xs cursor-pointer transition-colors"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-sm text-[#111310]">{ord.orderReference}</span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            ord.status === 'CANCELLED'
                              ? 'bg-red-100 text-red-700'
                              : isConfirmed
                                ? 'bg-[#171A16] text-[#D7FF3F]'
                                : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {ord.status === 'CANCELLED'
                            ? 'Đã huỷ'
                            : isConfirmed
                              ? '✓ Đã xác nhận'
                              : 'Đang xử lý'}
                        </span>
                      </div>
                      <p className="text-[#5E625A] mt-1">
                        {ord.itemCount} sản phẩm · Trước giảm: {fmtVnd(ord.subtotalAmount)}
                        {Number(ord.discountAmount) > 0 && ` · Giảm: −${fmtVnd(ord.discountAmount)}`}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-sm font-black text-[#111310]">{fmtVnd(ord.totalAmount)}</span>
                      <span className="border border-[#171A16] text-[#111310] font-bold px-3 py-1.5 rounded-lg">
                        Chi tiết &amp; Lịch sử →
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {!user ? (
          <GuestAuthPrompt
            eyebrow="QUẢN LÝ THẺ HỘI VIÊN & GIAO DỊCH"
            title="Gói tập & Lịch sử thanh toán"
            description="Đăng nhập tài khoản Khách hàng để kiểm tra thời hạn Gói tập hiện tại, số buổi PT còn lại và toàn bộ lịch sử hóa đơn giao dịch tại FITOS Studio."
            tab="payments"
            features={[
              'Xem trạng thái Gói tập đang hoạt động & ngày hết hạn',
              'Theo dõi tổng chi tiêu tích lũy lên hạng 👑 Khách hàng VIP',
              'Tra cứu toàn bộ mã giao dịch thanh toán điện tử',
              'Đồng bộ tất cả đơn mua hàng tại quầy POS và trên Web',
            ]}
          />
        ) : loading ? (
          <div className="bg-white border border-[#DADCD3] rounded-2xl p-12 text-center">
            <div className="w-8 h-8 border-3 border-[#171A16] border-t-[#D7FF3F] rounded-full animate-spin mx-auto" />
          </div>
        ) : (
          <>
            <div className="bg-[#171A16] rounded-2xl p-7 text-white border border-[#D7FF3F]/30">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#D7FF3F] mb-2">
                    THẺ HỘI VIÊN HIỆN TẠI
                  </p>
                  <h1 className="text-2xl md:text-3xl font-bold text-[#ECEDE6] mb-1">
                    {activeMembership?.planName ?? 'Chưa kích hoạt gói tập'}
                  </h1>
                  <p className="text-[#A8ADA2] text-sm">
                    {activeMembership
                      ? `Hiệu lực: ${formatDate(activeMembership.startDate)} – ${formatDate(activeMembership.endDate)}`
                      : 'Chọn mua gói tập ngay tại mục Cửa hàng để bắt đầu luyện tập.'}
                  </p>
                </div>
                {activeMembership && (
                  <MembershipBadge
                    status={activeMembership.status}
                    daysRemaining={activeMembership.daysRemaining}
                  />
                )}
              </div>

              <div className="flex flex-wrap items-end justify-between mt-6 pt-6 border-t border-white/10 gap-4">
                <div>
                  <p className="text-xs text-[#A8ADA2] mb-1">Tổng giao dịch thành công</p>
                  <p className="text-2xl font-bold text-[#D7FF3F]">{formatCurrency(totalPaid)}</p>
                  <p className="text-xs text-[#A8ADA2] mt-1">
                    {payments.length} giao dịch · {memberships.length} gói đã đăng ký
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSwitchTab('shop')}
                  className="bg-[#D7FF3F] hover:bg-[#C4E82E] text-[#111310] font-bold px-5 py-2.5 rounded-xl text-xs"
                >
                  Gia hạn / Mua thêm Gói tập →
                </button>
              </div>
            </div>

            <div className="bg-white border border-[#DADCD3] rounded-2xl overflow-hidden">
              <div className="px-6 py-4 border-b border-[#DADCD3]">
                <h2 className="text-base font-bold text-[#111310]">Lịch sử giao dịch thanh toán</h2>
              </div>
              {payments.length === 0 ? (
                <div className="p-10 text-center text-xs text-[#5E625A]">Chưa có giao dịch thanh toán nào.</div>
              ) : (
                <div className="divide-y divide-[#ECEDE6]">
                  {payments.map((payment) => (
                    <div
                      key={payment.id}
                      className="grid grid-cols-2 md:grid-cols-4 gap-2 px-6 py-3.5 items-center text-xs"
                    >
                      <span className="text-[#5E625A]">{formatDate(payment.paidAt || payment.createdAt)}</span>
                      <span className="font-bold text-[#111310]">
                        {payment.transactionRef}{' '}
                        <span className="font-normal text-[#5E625A]">({payment.paymentMethod})</span>
                      </span>
                      <span className="font-extrabold text-[#111310]">{formatCurrency(Number(payment.amount))}</span>
                      <span className="font-bold text-[#526B00]">{payment.status}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

// ============================================================================
// 6. PHÂN KHU HỒ SƠ CÁ NHÂN, MỤC TIÊU TẬP LUYỆN, ĐỔI MẬT KHẨU & HẠNG VIP
// ============================================================================

const FITNESS_GOALS = [
  { value: 'WEIGHT_LOSS', label: 'Giảm cân / Đốt mỡ' },
  { value: 'MUSCLE_GAIN', label: 'Tăng cơ bắp' },
  { value: 'STRENGTH', label: 'Tăng sức mạnh' },
  { value: 'MOBILITY', label: 'Linh hoạt & Dẻo dai' },
  { value: 'GENERAL_FITNESS', label: 'Sức khỏe tổng quát' },
];

export function CustomerProfilePanel({
  user,
  vipStatus,
  onProfileSaved,
}: {
  user: User | null;
  vipStatus: VipStatusDto | null;
  onProfileSaved?: (updated: { fullName: string; phone: string; address: string }) => void;
}) {
  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    address: '',
    dob: '',
    gender: '',
    fitnessGoal: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
  });
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '' });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [changingPw, setChangingPw] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setLoading(true);
    api
      .get('/profile/me')
      .then(({ data }) => {
        setForm({
          fullName: data.fullName ?? '',
          phone: data.phone ?? '',
          email: data.email ?? '',
          address: data.customer?.address ?? '',
          dob: data.customer?.dob ?? '',
          gender: data.customer?.gender ?? '',
          fitnessGoal: data.customer?.fitnessGoal ?? '',
          emergencyContactName: data.customer?.emergencyContactName ?? '',
          emergencyContactPhone: data.customer?.emergencyContactPhone ?? '',
        });
      })
      .catch(() => setError('Không tải được thông tin hồ sơ.'))
      .finally(() => setLoading(false));
  }, [user]);

  if (!user) {
    return (
      <section className="py-12 bg-[#F5F5F0]">
        <div className="max-w-[1280px] mx-auto px-6 md:px-10">
          <GuestAuthPrompt
            eyebrow="HỒ SƠ CÁ NHÂN & TÍCH HẠNG KH VIP"
            title="Quản lý Hồ sơ & Bảo mật Tài khoản"
            description="Đăng nhập để cập nhật thông tin giao hàng mặc định, thiết lập mục tiêu thể lực cho AI Coach và quản lý quyền lợi Khách hàng VIP theo số điện thoại của bạn."
            tab="profile"
            features={[
              'Lưu sẵn Họ tên & Số điện thoại nhận ưu đãi 👑 KH VIP tự động',
              'Cài đặt mục tiêu tập luyện cá nhân hóa cho HLV AI',
              'Cập nhật thông tin liên hệ & ngày sinh nhận ưu đãi',
              'Đổi mật khẩu bảo mật trực tiếp bất cứ lúc nào',
            ]}
          />
        </div>
      </section>
    );
  }

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await api.put('/profile/me', {
        fullName: form.fullName.trim(),
        phone: form.phone.trim() || null,
        address: form.address.trim() || null,
        dob: form.dob || null,
        gender: form.gender || null,
        fitnessGoal: form.fitnessGoal || null,
        emergencyContactName: form.emergencyContactName || null,
        emergencyContactPhone: form.emergencyContactPhone || null,
      });
      onProfileSaved?.({
        fullName: form.fullName.trim(),
        phone: form.phone.trim(),
        address: form.address.trim(),
      });
      setNotice('✓ Đã lưu cập nhật hồ sơ cá nhân thành công.');
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Cập nhật hồ sơ thất bại.');
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setChangingPw(true);
    setError(null);
    setNotice(null);
    try {
      await api.put('/profile/password', passwords);
      setPasswords({ currentPassword: '', newPassword: '' });
      setNotice('✓ Đã đổi mật khẩu thành công.');
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Đổi mật khẩu thất bại.');
    } finally {
      setChangingPw(false);
    }
  };

  return (
    <section className="py-10 bg-[#F5F5F0]">
      <div className="max-w-[1280px] mx-auto px-6 md:px-10 space-y-6">
        <div className="bg-white border border-[#DADCD3] rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#526B00] mb-1">
              TÀI KHOẢN KHÁCH HÀNG &amp; ĐẶC QUYỀN VIP
            </p>
            <h1 className="text-2xl font-bold text-[#111310]">Hồ sơ của tôi</h1>
          </div>
          <button
            type="submit"
            form="customer-hub-profile-form"
            disabled={saving || loading}
            className="bg-[#D7FF3F] hover:bg-[#C4E82E] text-[#111310] font-extrabold rounded-xl px-5 py-2.5 text-xs md:text-sm"
          >
            {saving ? 'Đang lưu...' : 'Lưu thay đổi hồ sơ'}
          </button>
        </div>

        {error && (
          <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
            {error}
          </p>
        )}
        {notice && (
          <p className="text-sm text-[#111310] bg-[#D7FF3F]/40 border border-[#526B00]/30 rounded-xl px-4 py-3 font-semibold">
            {notice}
          </p>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 space-y-6">
            <form
              id="customer-hub-profile-form"
              onSubmit={saveProfile}
              className="bg-white border border-[#DADCD3] rounded-2xl p-6 space-y-4"
            >
              <h2 className="text-base font-bold text-[#111310]">Thông tin cá nhân</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block text-xs font-semibold text-[#5E625A]">
                  Họ và tên *
                  <input
                    required
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    className="w-full border border-[#DADCD3] rounded-xl px-3.5 py-2.5 mt-1 text-sm text-[#111310]"
                  />
                </label>
                <label className="block text-xs font-semibold text-[#5E625A]">
                  Số điện thoại (tích điểm VIP)
                  <input
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full border border-[#DADCD3] rounded-xl px-3.5 py-2.5 mt-1 text-sm text-[#111310]"
                  />
                </label>
              </div>

              <label className="block text-xs font-semibold text-[#5E625A]">
                Email đăng nhập
                <input
                  readOnly
                  value={form.email}
                  className="w-full border border-[#DADCD3] rounded-xl px-3.5 py-2.5 mt-1 text-sm bg-[#F5F5F0] text-[#5E625A]"
                />
              </label>

              <label className="block text-xs font-semibold text-[#5E625A]">
                Địa chỉ nhận hàng mặc định
                <input
                  type="text"
                  data-testid="profile-address-input"
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder="VD: 123 Nguyễn Trãi, Quận 5, TP.HCM"
                  maxLength={255}
                  className="w-full border border-[#DADCD3] rounded-xl px-3.5 py-2.5 mt-1 text-sm text-[#111310]"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block text-xs font-semibold text-[#5E625A]">
                  Ngày sinh
                  <input
                    type="date"
                    value={form.dob}
                    onChange={(e) => setForm({ ...form, dob: e.target.value })}
                    className="w-full border border-[#DADCD3] rounded-xl px-3.5 py-2.5 mt-1 text-sm text-[#111310]"
                  />
                </label>
                <label className="block text-xs font-semibold text-[#5E625A]">
                  Giới tính
                  <select
                    value={form.gender}
                    onChange={(e) => setForm({ ...form, gender: e.target.value })}
                    className="w-full border border-[#DADCD3] rounded-xl px-3.5 py-2.5 mt-1 text-sm text-[#111310] bg-white"
                  >
                    <option value="">Chưa chọn</option>
                    <option value="MALE">Nam</option>
                    <option value="FEMALE">Nữ</option>
                    <option value="OTHER">Khác</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block text-xs font-semibold text-[#5E625A]">
                  Người liên hệ khẩn cấp
                  <input
                    value={form.emergencyContactName}
                    onChange={(e) => setForm({ ...form, emergencyContactName: e.target.value })}
                    className="w-full border border-[#DADCD3] rounded-xl px-3.5 py-2.5 mt-1 text-sm text-[#111310]"
                  />
                </label>
                <label className="block text-xs font-semibold text-[#5E625A]">
                  SĐT khẩn cấp
                  <input
                    value={form.emergencyContactPhone}
                    onChange={(e) => setForm({ ...form, emergencyContactPhone: e.target.value })}
                    className="w-full border border-[#DADCD3] rounded-xl px-3.5 py-2.5 mt-1 text-sm text-[#111310]"
                  />
                </label>
              </div>
            </form>

            <form
              onSubmit={handlePasswordChange}
              className="bg-white border border-[#DADCD3] rounded-2xl p-6 space-y-4"
            >
              <h2 className="text-base font-bold text-[#111310]">Đổi mật khẩu</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block text-xs font-semibold text-[#5E625A]">
                  Mật khẩu hiện tại
                  <PasswordInput
                    id="hub-current-password"
                    required
                    value={passwords.currentPassword}
                    onChange={(e) => setPasswords({ ...passwords, currentPassword: e.target.value })}
                    className="w-full border border-[#DADCD3] rounded-xl px-3.5 py-2.5 mt-1 text-sm bg-white"
                  />
                </label>
                <label className="block text-xs font-semibold text-[#5E625A]">
                  Mật khẩu mới (tối thiểu 6 ký tự)
                  <PasswordInput
                    id="hub-new-password"
                    required
                    minLength={6}
                    value={passwords.newPassword}
                    onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })}
                    className="w-full border border-[#DADCD3] rounded-xl px-3.5 py-2.5 mt-1 text-sm bg-white"
                  />
                </label>
              </div>
              <button
                type="submit"
                disabled={changingPw}
                className="bg-[#171A16] hover:bg-black text-[#D7FF3F] font-bold rounded-xl px-5 py-2.5 text-xs"
              >
                {changingPw ? 'Đang cập nhật...' : 'Cập nhật mật khẩu'}
              </button>
            </form>
          </div>

          <aside className="lg:col-span-4 space-y-6">
            {/* Thẻ Hạng KH VIP */}
            <div className="bg-[#171A16] text-white border border-[#D7FF3F] rounded-2xl p-6">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#D7FF3F] mb-1">
                HẠNG KHÁCH HÀNG CỦA BẠN
              </p>
              <h3 className="text-xl font-extrabold text-white mb-2">
                {vipStatus?.isVip ? `👑 ${vipStatus.vipLabel}` : vipStatus?.vipLabel || 'Thành viên FITOS'}
              </h3>
              <p className="text-xs text-[#A8ADA2] mb-4">
                Đã tích lũy: <strong className="text-white">{fmtVnd(vipStatus?.netSpent)}</strong> ({vipStatus?.paidOrders || 0} đơn)
              </p>
              {vipStatus?.isVip ? (
                <div className="bg-[#D7FF3F] text-[#111310] text-xs font-extrabold px-3 py-2 rounded-xl">
                  ✓ Đang hưởng chiết khấu tự động -{vipStatus.vipDiscountPercent}% mọi đơn &amp; mã VIP15
                </div>
              ) : (
                <p className="text-xs text-[#D7FF3F]">
                  Mua thêm {fmtVnd(vipStatus?.amountToVip ?? 5_000_000)} để lên hạng 👑 Vàng VIP (-5% tự động)!
                </p>
              )}
            </div>

            {/* Mục tiêu tập luyện */}
            <div className="bg-white border border-[#DADCD3] rounded-2xl p-6">
              <h3 className="text-sm font-bold text-[#111310] mb-3">Mục tiêu tập luyện</h3>
              <div className="space-y-2">
                {FITNESS_GOALS.map((goal) => (
                  <label
                    key={goal.value}
                    className={`flex items-center gap-2.5 cursor-pointer rounded-xl px-3 py-2 border text-xs font-semibold ${
                      form.fitnessGoal === goal.value
                        ? 'border-[#526B00] bg-[#D7FF3F]/25 text-[#111310]'
                        : 'border-[#ECEDE6] text-[#5E625A] hover:bg-[#F5F5F0]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="hubFitnessGoal"
                      value={goal.value}
                      checked={form.fitnessGoal === goal.value}
                      onChange={(e) => setForm({ ...form, fitnessGoal: e.target.value })}
                      className="accent-[#171A16]"
                    />
                    <span>{goal.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
