'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import api from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import Footer from '@/components/Footer';
import OrderDiscountSummary from '@/components/customer/OrderDiscountSummary';
import {
  CustomerAiCoachPanel,
  CustomerBookPanel,
  CustomerHubTab,
  CustomerOrderHistoryModal,
  CustomerPaymentsPanel,
  CustomerProfilePanel,
  CustomerProgressPanel,
  CustomerWorkoutPanel,
} from '@/components/customer/CustomerMemberPanels';
import {
  AvailableVoucherDto,
  CategoryDto,
  PAYMENT_METHODS,
  PricingPreviewDto,
  PromotionDto,
  RetailOrderDto,
  VipStatusDto,
  fetchPublicCustomerOrders,
  resolveImageUrl,
} from '@/lib/retailApi';

// ==========================================
// KIỂU DỮ LIỆU STOREFRONT CÔNG KHAI
// ==========================================

interface PublicProduct {
  id: number;
  sku: string;
  barcode?: string | null;
  name: string;
  description?: string | null;
  categoryId?: number | null;
  categoryName?: string | null;
  unit: string;
  unitLabel: string;
  sellPrice: number;
  vatRate: number;
  stockQuantity: number;
  trackInventory: boolean;
  imageUrl?: string | null;
  lowStock: boolean;
  outOfStock: boolean;
}

interface PublicPlan {
  id: number;
  name: string;
  planType: string;
  price: number;
  durationDays: number;
  sessionCount?: number | null;
  description?: string | null;
  isActive: boolean;
}

interface CustomerVipLookup {
  found: boolean;
  customerId?: number | null;
  fullName?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  vip: VipStatusDto;
}

interface StorefrontCatalog {
  studioId: number;
  categories: CategoryDto[];
  products: PublicProduct[];
  plans: PublicPlan[];
  promotions: PromotionDto[];
  loggedInCustomer?: CustomerVipLookup | null;
}

interface StoreCartItem {
  key: string;
  itemType: 'PRODUCT' | 'PLAN';
  productId?: number;
  planId?: number;
  name: string;
  subtitle: string;
  unitPrice: number;
  quantity: number;
  maxStock: number;
  imageUrl?: string | null;
}

type SortMode = 'POPULAR' | 'PRICE_ASC' | 'PRICE_DESC' | 'PROMO';
type PriceBand = 'ALL' | 'UNDER_200K' | '200K_800K' | 'OVER_800K';

const CART_STORAGE_KEY = 'fitos_storefront_cart_v1';
const PHONE_STORAGE_KEY = 'fitos_storefront_vip_phone_v1';
const ORDERS_STORAGE_KEY = 'fitos_storefront_recent_orders_v1';

const HOT_KEYWORDS = ['Whey', 'Creatine', 'BCAA', 'Bình lắc', 'Găng tay', 'Đai lưng', 'Nước khoáng'];

const SHOPPING_FAQS = [
  {
    q: 'Quy định "Mua nhiều giảm sâu" hoạt động như thế nào?',
    a: 'Hệ thống tự động áp dụng quy tắc bậc thang: cứ mỗi 1.000.000 ₫ giá trị đơn hàng sẽ được giảm trực tiếp 100.000 ₫ (ví dụ đơn 2.000.000 ₫ giảm ngay 200.000 ₫, tối đa 500.000 ₫) mà không cần nhập mã.',
  },
  {
    q: 'Làm sao để trở thành Khách hàng VIP và nhận ưu đãi tự động?',
    a: 'Khi tổng chi tiêu tích lũy đạt từ 5.000.000 ₫ (hoặc được Studio đặc cách VIP), số điện thoại của bạn tự động lên hạng 👑 Vàng VIP (giảm thêm 5% mọi đơn + mở khóa mã VIP15). Từ 15.000.000 ₫ lên hạng Kim Cương VVIP (giảm 8%).',
  },
  {
    q: 'Tôi có được cộng dồn Mua nhiều giảm sâu + Ưu đãi VIP + Mã Voucher không?',
    a: 'Có! FITOS cho phép cộng dồn cả 3 tầng ưu đãi trong cùng một giỏ hàng. Khung thanh toán luôn hiển thị minh bạch Giá trước giảm, từng khoản giảm chi tiết và Giá sau giảm cuối cùng.',
  },
  {
    q: 'Mua hàng trên trang chủ cần tạo tài khoản trước không?',
    a: 'Không bắt buộc. Bạn có thể chọn sản phẩm vào giỏ, nhập Họ tên + Số điện thoại để kiểm tra quyền lợi VIP và đặt mua ngay như trên sàn TMĐT, hoặc đăng nhập tài khoản Hội viên để đồng bộ lịch sử đơn.',
  },
  {
    q: 'Tôi có thể mua chung Thực phẩm bổ sung và Gói tập Hội viên trong 1 đơn không?',
    a: 'Hoàn toàn được! Bạn có thể thêm cả sản phẩm dinh dưỡng, phụ kiện phòng tập và gói thẻ hội viên / PT vào chung một giỏ hàng để đạt mốc giảm giá bậc thang cao hơn.',
  },
  {
    q: 'Nhận hàng và thanh toán như thế nào?',
    a: 'Hỗ trợ đầy đủ Chuyển khoản QR, VNPay, MoMo, Thẻ ngân hàng hoặc Thanh toán khi nhận hàng / nhận trực tiếp tại quầy lễ tân FITOS Studio.',
  },
];

function fmtVnd(value?: number | null): string {
  const safe = Number(value ?? 0);
  return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 }).format(Math.round(safe))} ₫`;
}

function categoryIcon(name: string): string {
  const lower = name.toLowerCase();
  if (lower.includes('bổ sung') || lower.includes('whey') || lower.includes('dinh dưỡng')) return '🥤';
  if (lower.includes('nước') || lower.includes('uống') || lower.includes('năng lượng')) return '⚡';
  if (lower.includes('dụng cụ') || lower.includes('tạ') || lower.includes('dây')) return '🏋️';
  if (lower.includes('phụ kiện') || lower.includes('găng') || lower.includes('bình')) return '🧤';
  if (lower.includes('trang phục') || lower.includes('áo')) return '👕';
  return '🛍️';
}

export default function CustomerStorefrontPage() {
  const { user, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<CustomerHubTab>('shop');

  // Tóm tắt nhanh hoạt động hội viên khi đã đăng nhập
  const [memberQuickStats, setMemberQuickStats] = useState<{
    streak: number;
    workoutsThisMonth: number;
    latestActivity?: string | null;
  } | null>(null);

  // Dữ liệu catalog từ backend
  const [catalog, setCatalog] = useState<StorefrontCatalog | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Bộ lọc kiểu Shopee
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | 'ALL'>('ALL');
  const [sortMode, setSortMode] = useState<SortMode>('POPULAR');
  const [priceBand, setPriceBand] = useState<PriceBand>('ALL');
  const [inStockOnly, setInStockOnly] = useState(false);

  // Giỏ hàng & Voucher
  const [cart, setCart] = useState<StoreCartItem[]>([]);
  const [cartHydrated, setCartHydrated] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [voucherInput, setVoucherInput] = useState('');
  const [appliedVoucherCode, setAppliedVoucherCode] = useState('');

  // Thông tin khách hàng & VIP lookup
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('BANK_TRANSFER');

  const [vipLookupPhone, setVipLookupPhone] = useState('');
  const [vipInfo, setVipInfo] = useState<CustomerVipLookup | null>(null);
  const [vipChecking, setVipChecking] = useState(false);
  const [loggedUserRole, setLoggedUserRole] = useState<string | null>(null);

  // Server-side Pricing Preview (Giá trước giảm / Giá sau giảm / Vouchers khả dụng)
  const [pricingPreview, setPricingPreview] = useState<PricingPreviewDto | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  // Quick-view chi tiết sản phẩm & Xác nhận đơn hàng
  const [quickViewProduct, setQuickViewProduct] = useState<PublicProduct | null>(null);
  const [quickViewQty, setQuickViewQty] = useState(1);
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [completedOrder, setCompletedOrder] = useState<RetailOrderDto | null>(null);
  const [recentOrders, setRecentOrders] = useState<RetailOrderDto[]>([]);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [historySelectedOrder, setHistorySelectedOrder] = useState<RetailOrderDto | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMessage(null), 3200);
  }, []);

  // Nạp catalog công khai
  const lastCatalogFetchRef = useRef<number>(0);
  const fetchCatalog = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setLoadError(null);
    }
    try {
      const res = await api.get<StorefrontCatalog>('/public/storefront/catalog');
      const data = res.data;
      setCatalog(data);
      lastCatalogFetchRef.current = Date.now();
      if (data.loggedInCustomer?.found) {
        setVipInfo(data.loggedInCustomer);
        setCustomerName(data.loggedInCustomer.fullName || '');
        setCustomerPhone(data.loggedInCustomer.phone || '');
        setVipLookupPhone(data.loggedInCustomer.phone || '');
        setCustomerEmail(data.loggedInCustomer.email || '');
        setCustomerAddress(data.loggedInCustomer.address || '');
      }
    } catch (err: any) {
      if (!silent) {
        setLoadError(err?.response?.data?.message || 'Không thể tải danh mục cửa hàng. Vui lòng thử lại.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  // Khôi phục giỏ hàng, SĐT VIP và đơn vừa đặt từ localStorage
  useEffect(() => {
    try {
      const rawCart = localStorage.getItem(CART_STORAGE_KEY);
      if (rawCart) {
        const parsed = JSON.parse(rawCart);
        if (Array.isArray(parsed)) setCart(parsed);
      }
      const savedPhone = localStorage.getItem(PHONE_STORAGE_KEY);
      if (savedPhone) {
        setCustomerPhone(savedPhone);
        setVipLookupPhone(savedPhone);
      }
      const rawOrders = localStorage.getItem(ORDERS_STORAGE_KEY);
      if (rawOrders) {
        const parsedOrders = JSON.parse(rawOrders);
        if (Array.isArray(parsedOrders)) setRecentOrders(parsedOrders.slice(0, 5));
      }
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get('tab') as CustomerHubTab | null;
      if (
        tabParam &&
        ['shop', 'book', 'workout', 'progress', 'ai-coach', 'payments', 'profile'].includes(tabParam)
      ) {
        setActiveTab(tabParam);
      }
    } catch {
      // ignore storage errors
    } finally {
      setCartHydrated(true);
    }
    fetchCatalog();
    const handleFocusRefresh = () => {
      if (document.visibilityState === 'hidden') return;
      if (Date.now() - lastCatalogFetchRef.current > 2500) {
        void fetchCatalog(true);
      }
    };
    window.addEventListener('focus', handleFocusRefresh);
    document.addEventListener('visibilitychange', handleFocusRefresh);
    return () => {
      window.removeEventListener('focus', handleFocusRefresh);
      document.removeEventListener('visibilitychange', handleFocusRefresh);
    };
  }, [fetchCatalog]);

  const switchHubTab = useCallback((nextTab: CustomerHubTab) => {
    setActiveTab(nextTab);
    if (typeof window !== 'undefined') {
      const url = nextTab === 'shop' ? '/' : `/?tab=${nextTab}`;
      window.history.replaceState(null, '', url);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  // Khi khách hàng đăng nhập/đăng xuất, đồng bộ lại thông tin VIP và tóm tắt buổi tập
  const hadLoggedUserRef = useRef(false);
  useEffect(() => {
    if (!user) {
      setLoggedUserRole(null);
      setMemberQuickStats(null);
      if (hadLoggedUserRef.current) {
        hadLoggedUserRef.current = false;
        setVipInfo(null);
        setCustomerName('');
        setCustomerPhone('');
        setCustomerEmail('');
        setCustomerAddress('');
        setVipLookupPhone('');
        setRecentOrders([]);
        try {
          localStorage.removeItem(PHONE_STORAGE_KEY);
          localStorage.removeItem(ORDERS_STORAGE_KEY);
        } catch {
          // ignore
        }
        fetchCatalog(true);
      }
      return;
    }
    hadLoggedUserRef.current = true;
    setLoggedUserRole(user.role || null);
    setCustomerName(user.fullName || '');
    setCustomerPhone(user.phone || '');
    setVipLookupPhone(user.phone || '');
    setCustomerEmail(user.email || '');
    setCustomerAddress('');
    setRecentOrders([]);
    try {
      localStorage.removeItem(PHONE_STORAGE_KEY);
      localStorage.removeItem(ORDERS_STORAGE_KEY);
    } catch {
      // ignore
    }
    fetchCatalog();

    if (user.role === 'MEMBER') {
      Promise.allSettled([api.get('/progress/me'), api.get('/member/activity')]).then(([progRes, actRes]) => {
        const p = progRes.status === 'fulfilled' ? progRes.value.data : null;
        const acts = actRes.status === 'fulfilled' && Array.isArray(actRes.value.data) ? actRes.value.data : [];
        setMemberQuickStats({
          streak: p?.currentStreakDays ?? 0,
          workoutsThisMonth: p?.workoutsThisMonth ?? 0,
          latestActivity: acts[0]?.title || null,
        });
      });
    }
  }, [user, fetchCatalog]);

  useEffect(() => {
    if (!cartHydrated) return;
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore
    }
  }, [cart, cartHydrated]);

  // Đồng bộ lịch sử đơn hàng & trạng thái Nhân viên xác nhận mới nhất từ Server
  const refreshCustomerOrderHistory = useCallback(
    async (phoneOverride?: string, currentList?: RetailOrderDto[]) => {
      const explicitPhoneLookup = phoneOverride !== undefined;
      const targetPhone = (phoneOverride ?? customerPhone).trim();
      const sourceList = currentList ?? recentOrders;
      const refs = user || explicitPhoneLookup ? [] : sourceList.map((o) => o.orderReference).filter(Boolean);
      if (!user && !targetPhone && refs.length === 0) return;

      setHistoryLoading(true);
      try {
        const fresh = await fetchPublicCustomerOrders(
          user
            ? {}
            : {
                phone: targetPhone || undefined,
                refs,
              }
        );
        if (user || explicitPhoneLookup || fresh.length > 0) {
          setRecentOrders(fresh);
          if (!user) {
            try {
              localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(fresh.slice(0, 15)));
            } catch {
              // ignore
            }
          }
        }
      } catch {
        // giữ nguyên danh sách local nếu offline
      } finally {
        setHistoryLoading(false);
      }
    },
    [customerPhone, recentOrders, user]
  );

  const openOrderHistoryModal = useCallback(
    (initial?: RetailOrderDto | null) => {
      setHistorySelectedOrder(initial || null);
      setHistoryModalOpen(true);
      void refreshCustomerOrderHistory();
    },
    [refreshCustomerOrderHistory]
  );

  // Tự động làm mới trạng thái xác nhận đơn khi khách tải trang hoặc vừa đăng nhập
  useEffect(() => {
    if (!cartHydrated) return;
    void refreshCustomerOrderHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cartHydrated, user]);

  // Tra cứu hạng KH VIP theo số điện thoại
  const checkVipByPhone = useCallback(
    async (phoneToCheck: string, silent = false) => {
      const clean = phoneToCheck.trim();
      if (clean.length < 8) {
        if (!silent) showToast('Vui lòng nhập số điện thoại hợp lệ (từ 8 chữ số) để tra cứu VIP.');
        return;
      }
      setVipChecking(true);
      try {
        const res = await api.get<CustomerVipLookup>('/public/storefront/vip-lookup', {
          params: { phone: clean },
        });
        setVipInfo(res.data);
        setCustomerPhone(clean);
        setVipLookupPhone(clean);
        try {
          localStorage.setItem(PHONE_STORAGE_KEY, clean);
        } catch {
          // ignore
        }
        if (res.data.found && res.data.fullName) {
          setCustomerName((prev) => prev || res.data.fullName || '');
          if (res.data.email) setCustomerEmail((prev) => prev || res.data.email || '');
          if (res.data.address) setCustomerAddress((prev) => prev || res.data.address || '');
        }
        if (!silent) {
          if (res.data.vip?.isVip) {
            showToast(
              `👑 Xin chào ${res.data.fullName || clean}! Bạn đang là ${res.data.vip.vipLabel} (giảm tự động ${res.data.vip.vipDiscountPercent}%).`
            );
          } else if (res.data.found) {
            showToast(
              `Đã nhận diện hồ sơ ${res.data.fullName}: tích lũy ${fmtVnd(res.data.vip?.netSpent)} (còn ${fmtVnd(res.data.vip?.amountToVip)} lên KH VIP).`
            );
          } else {
            showToast('Số điện thoại mới — tích lũy từ 5.000.000 ₫ sẽ được nâng hạng 👑 Vàng VIP (-5%)!');
          }
        }
      } catch {
        if (!silent) showToast('Không thể tra cứu hạng VIP lúc này.');
      } finally {
        setVipChecking(false);
      }
    },
    [showToast]
  );

  // Tự động tra cứu VIP khi đã có SĐT lưu trước đó
  useEffect(() => {
    if (!cartHydrated) return;
    if (customerPhone.trim().length >= 9 && !vipInfo) {
      const timer = setTimeout(() => {
        checkVipByPhone(customerPhone, true);
      }, 350);
      return () => clearTimeout(timer);
    }
  }, [cartHydrated, customerPhone, vipInfo, checkVipByPhone]);

  // Tự động gọi Server Pricing Preview mỗi khi giỏ hàng / mã giảm giá / SĐT thay đổi
  useEffect(() => {
    if (cart.length === 0) {
      setPricingPreview(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setPreviewLoading(true);
      try {
        const res = await api.post<PricingPreviewDto>('/public/storefront/preview', {
          items: cart.map((c) =>
            c.itemType === 'PRODUCT'
              ? { productId: c.productId, quantity: c.quantity }
              : { planId: c.planId, quantity: 1 }
          ),
          discountCode: appliedVoucherCode || undefined,
          customerPhone: customerPhone.trim().length >= 8 ? customerPhone.trim() : undefined,
        });
        if (!cancelled) {
          setPricingPreview(res.data);
        }
      } catch (err: any) {
        if (!cancelled && appliedVoucherCode) {
          showToast(err?.response?.data?.message || `Không áp dụng được mã ${appliedVoucherCode}.`);
          setAppliedVoucherCode('');
        }
      } finally {
        if (!cancelled) setPreviewLoading(false);
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [cart, appliedVoucherCode, customerPhone]);

  // ==========================================
  // THAO TÁC GIỎ HÀNG & VOUCHER
  // ==========================================

  const addProductToCart = useCallback(
    (product: PublicProduct, qty = 1, openDrawerAfter = false) => {
      if (product.outOfStock || (product.trackInventory && product.stockQuantity <= 0)) {
        showToast(`Sản phẩm "${product.name}" hiện đang tạm hết hàng.`);
        return;
      }
      const key = `PRODUCT-${product.id}`;
      setCart((prev) => {
        const existing = prev.find((item) => item.key === key);
        const maxStock = product.trackInventory ? Math.max(1, product.stockQuantity) : 999;
        if (existing) {
          const nextQty = Math.min(maxStock, existing.quantity + qty);
          return prev.map((item) => (item.key === key ? { ...item, quantity: nextQty, maxStock } : item));
        }
        return [
          ...prev,
          {
            key,
            itemType: 'PRODUCT',
            productId: product.id,
            name: product.name,
            subtitle: `${product.categoryName || 'Sản phẩm'} · ${product.unitLabel || product.unit}`,
            unitPrice: Number(product.sellPrice),
            quantity: Math.min(maxStock, qty),
            maxStock,
            imageUrl: product.imageUrl,
          },
        ];
      });
      if (openDrawerAfter) {
        setCheckoutError(null);
        setCartOpen(true);
      } else {
        showToast(`Đã thêm "${product.name}" vào giỏ hàng!`);
      }
    },
    [showToast]
  );

  const addPlanToCart = useCallback(
    (plan: PublicPlan, openDrawerAfter = false) => {
      const key = `PLAN-${plan.id}`;
      setCart((prev) => {
        if (prev.some((item) => item.key === key)) {
          return prev;
        }
        return [
          ...prev,
          {
            key,
            itemType: 'PLAN',
            planId: plan.id,
            name: `Gói tập: ${plan.name}`,
            subtitle: `${plan.durationDays} ngày${plan.sessionCount ? ` · ${plan.sessionCount} buổi` : ''}`,
            unitPrice: Number(plan.price),
            quantity: 1,
            maxStock: 1,
            imageUrl: null,
          },
        ];
      });
      if (openDrawerAfter) {
        setCheckoutError(null);
        setCartOpen(true);
      } else {
        showToast(`Đã thêm gói "${plan.name}" vào giỏ hàng!`);
      }
    },
    [showToast]
  );

  const updateCartQuantity = (key: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.key !== key) return item;
          const next = item.quantity + delta;
          if (next <= 0) return null;
          return { ...item, quantity: Math.min(item.maxStock, next) };
        })
        .filter((x): x is StoreCartItem => Boolean(x))
    );
  };

  const removeCartItem = (key: string) => {
    setCart((prev) => prev.filter((item) => item.key !== key));
  };

  const collectAndApplyVoucher = (code: string) => {
    const normalized = code.trim().toUpperCase();
    setVoucherInput(normalized);
    setAppliedVoucherCode(normalized);
    showToast(`🎟️ Đã lưu & áp mã voucher "${normalized}" vào giỏ hàng!`);
  };

  // ==========================================
  // LỌC & SẮP XẾP SẢN PHẨM KIỂU SHOPEE
  // ==========================================

  const cartItemCount = useMemo(() => cart.reduce((sum, item) => sum + item.quantity, 0), [cart]);
  const rawSubtotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
    [cart]
  );

  const effectiveVip: VipStatusDto | null = pricingPreview?.customerVip || vipInfo?.vip || null;
  const displayOriginalAmount = pricingPreview ? Number(pricingPreview.originalAmount) : rawSubtotal;
  const displayTotalDiscount = pricingPreview ? Number(pricingPreview.totalDiscount) : 0;
  const displayFinalAmount = pricingPreview ? Number(pricingPreview.finalAmount) : rawSubtotal;

  const isPromoCurrentlyActive = useCallback(
    (p: PromotionDto) => {
      if (!p.isActive) return false;
      if (p.usageLimit != null && Number(p.usedCount || 0) >= Number(p.usageLimit)) return false;
      const now = new Date();
      const cfg = (p.config || {}) as Record<string, unknown>;
      if (typeof cfg.startAt === 'string' && cfg.startAt) {
        const s = new Date(cfg.startAt);
        if (!Number.isNaN(s.getTime()) && now < s) return false;
      } else if (p.validFrom) {
        const s = new Date(`${p.validFrom}T00:00:00`);
        if (!Number.isNaN(s.getTime()) && now < s) return false;
      }
      if (typeof cfg.endAt === 'string' && cfg.endAt) {
        const e = new Date(cfg.endAt);
        if (!Number.isNaN(e.getTime()) && now > e) return false;
      } else if (p.validUntil) {
        const e = new Date(`${p.validUntil}T23:59:59`);
        if (!Number.isNaN(e.getTime()) && now > e) return false;
      }
      if (p.vipOnly && !effectiveVip?.isVip) return false;
      if (cfg.targetAudience === 'NEW' && Number(effectiveVip?.paidOrders || 0) > 0) return false;
      return true;
    },
    [effectiveVip]
  );

  const activeProductPromos = useMemo(() => {
    return (catalog?.promotions || []).filter(
      (p) => p.campaignKind === 'PRODUCT' && isPromoCurrentlyActive(p)
    );
  }, [catalog, isPromoCurrentlyActive]);

  const activeOrderPromos = useMemo(() => {
    return (catalog?.promotions || []).filter(
      (p) =>
        (p.campaignKind === 'ORDER_TOTAL' || p.promoType === 'STEP_AMOUNT' || p.promoType === 'TIERED') &&
        p.autoApply &&
        isPromoCurrentlyActive(p)
    );
  }, [catalog, isPromoCurrentlyActive]);

  const activeStepPromo = useMemo(() => {
    return (
      catalog?.promotions?.find((p) => p.promoType === 'STEP_AMOUNT' && p.autoApply && p.isActive) ||
      activeOrderPromos[0] ||
      null
    );
  }, [catalog, activeOrderPromos]);

  const collectibleVouchers = useMemo(() => {
    return (catalog?.promotions || []).filter(
      (p) =>
        p.isActive &&
        !p.autoApply &&
        p.campaignKind !== 'PRODUCT' &&
        p.campaignKind !== 'ORDER_TOTAL'
    );
  }, [catalog]);

  // Ước tính giá trước giảm & sau giảm ngay trên từng thẻ sản phẩm (hỗ trợ cả 3 loại KM + VIP + Voucher đang chọn)
  const getCardPriceDisplay = useCallback(
    (price: number, opts?: { productId?: number; categoryId?: number | null; quantity?: number }) => {
      const qty = Math.max(1, opts?.quantity ?? 1);
      const unitPrice = price / qty;
      let remaining = price;

      // 1) Khuyến mãi Theo sản phẩm (PRODUCT)
      let productPromoOff = 0;
      let matchedProductPromo: PromotionDto | null = null;
      for (const p of activeProductPromos) {
        const cfg = (p.config || {}) as Record<string, unknown>;
        const scope = typeof cfg.productScope === 'string' ? cfg.productScope : 'ALL';
        const catIds = Array.isArray(cfg.categoryIds) ? cfg.categoryIds.map(Number) : [];
        const prodIds = Array.isArray(cfg.productIds) ? cfg.productIds.map(Number) : [];

        const matches =
          scope === 'ALL' ||
          (scope === 'CATEGORIES' && opts?.categoryId != null && catIds.includes(Number(opts.categoryId))) ||
          (scope === 'PRODUCTS' && opts?.productId != null && prodIds.includes(Number(opts.productId)));

        if (!matches) continue;

        let off = 0;
        const val = Number(p.discountValue || 0);
        if (p.promoType === 'PERCENT') {
          off = Math.round((price * val) / 100);
        } else if (p.promoType === 'FIXED') {
          off = Math.min(unitPrice, val) * qty;
        } else if (p.promoType === 'FLAT_PRICE') {
          off = Math.max(0, unitPrice - val) * qty;
        }
        if (p.maxDiscountAmount != null && Number(p.maxDiscountAmount) > 0) {
          off = Math.min(off, Number(p.maxDiscountAmount));
        }
        off = Math.min(remaining, Math.max(0, Math.round(off)));
        if (off > productPromoOff) {
          productPromoOff = off;
          matchedProductPromo = p;
        }
      }
      remaining = Math.max(0, remaining - productPromoOff);

      // 2) Khuyến mãi Theo tổng đơn tự động (TIERED hoặc STEP_AMOUNT)
      let autoStepOff = 0;
      let matchedOrderPromo: PromotionDto | null = null;
      for (const p of activeOrderPromos) {
        const cfg = (p.config || {}) as Record<string, unknown>;
        const stacking = (cfg.stacking || {}) as Record<string, unknown>;
        if (productPromoOff > 0 && stacking.withProductPromo === false) continue;

        let off = 0;
        if (p.promoType === 'TIERED' && Array.isArray(cfg.orderTiers)) {
          let bestMin = -1;
          for (const t of cfg.orderTiers as { minAmount?: number; discountAmount?: number }[]) {
            const minA = Number(t.minAmount || 0);
            const discA = Number(t.discountAmount || 0);
            if (minA > 0 && discA > 0 && remaining >= minA && minA > bestMin) {
              bestMin = minA;
              off = discA;
            }
          }
        } else if (p.promoType === 'STEP_AMOUNT') {
          const sUnit = Number(p.stepAmount || 1_000_000);
          const sReward = Number(p.discountValue || 100_000);
          const sCap = p.maxDiscountAmount != null ? Number(p.maxDiscountAmount) : 500_000;
          if (sUnit > 0 && remaining >= sUnit) {
            off = Math.min(sCap, Math.floor(remaining / sUnit) * sReward);
          }
        }
        off = Math.min(remaining, Math.max(0, Math.round(off)));
        if (off > autoStepOff) {
          autoStepOff = off;
          matchedOrderPromo = p;
        }
      }
      remaining = Math.max(0, remaining - autoStepOff);

      // 3) Mã Voucher người dùng đang chọn / áp dụng (nếu đủ điều kiện đơn tối thiểu)
      let voucherOff = 0;
      let matchedVoucher: PromotionDto | null = null;
      if (appliedVoucherCode.trim()) {
        const v = (catalog?.promotions || []).find(
          (item) => item.code.toUpperCase() === appliedVoucherCode.trim().toUpperCase() && isPromoCurrentlyActive(item)
        );
        if (v && price >= Number(v.minOrderAmount || 0)) {
          const cfg = (v.config || {}) as Record<string, unknown>;
          const stacking = (cfg.stacking || {}) as Record<string, unknown>;
          const blockedByProduct = productPromoOff > 0 && stacking.withProductPromo === false;
          const blockedByOrder = autoStepOff > 0 && stacking.withOrderPromo === false;
          if (!blockedByProduct && !blockedByOrder) {
            let off =
              v.promoType === 'PERCENT'
                ? Math.round((remaining * Number(v.discountValue || 0)) / 100)
                : Math.round(Number(v.discountValue || 0));
            if (v.maxDiscountAmount != null && Number(v.maxDiscountAmount) > 0) {
              off = Math.min(off, Number(v.maxDiscountAmount));
            }
            voucherOff = Math.min(remaining, Math.max(0, off));
            if (voucherOff > 0) {
              matchedVoucher = v;
              remaining = Math.max(0, remaining - voucherOff);
            }
          }
        }
      }

      // 4) Đặc quyền VIP tự động
      const usedDedicatedVip = Boolean(matchedVoucher?.vipOnly);
      const vipPct = effectiveVip?.isVip && !usedDedicatedVip ? Number(effectiveVip.vipDiscountPercent || 0) : 0;
      const vipOff = vipPct > 0 ? Math.min(300_000, Math.round((remaining * vipPct) / 100)) : 0;
      remaining = Math.max(0, remaining - vipOff);

      const totalInstantOff = price - remaining;

      let badgeText = '';
      if (matchedProductPromo) {
        if (matchedProductPromo.promoType === 'FLAT_PRICE') {
          badgeText = `Đồng giá ${Math.round(Number(matchedProductPromo.discountValue) / 1000)}K`;
        } else if (matchedProductPromo.promoType === 'PERCENT') {
          badgeText = `Giảm ${matchedProductPromo.discountValue}%`;
        } else {
          badgeText = `Giảm ${Math.round(Number(matchedProductPromo.discountValue) / 1000)}K`;
        }
      } else if (voucherOff > 0 && matchedVoucher) {
        badgeText = `Mã ${matchedVoucher.code} -${Math.round(voucherOff / 1000)}K`;
      } else if (autoStepOff > 0) {
        badgeText = `Giảm ngay ${Math.round(autoStepOff / 1000)}K`;
      } else if (vipOff > 0) {
        badgeText = `VIP -${vipPct}%`;
      }

      const promoTagText =
        matchedProductPromo?.name ||
        (matchedVoucher ? `Mã ${matchedVoucher.code}` : null) ||
        matchedOrderPromo?.name ||
        null;

      return {
        originalPrice: price,
        estimatedAfterPrice: remaining,
        instantDiscount: totalInstantOff,
        productPromoOff,
        autoStepOff,
        voucherOff,
        vipOff,
        badgeText,
        promoTagText,
      };
    },
    [activeProductPromos, activeOrderPromos, appliedVoucherCode, catalog, effectiveVip, isPromoCurrentlyActive]
  );

  const filteredProducts = useMemo(() => {
    const list = catalog?.products || [];
    const q = searchQuery.trim().toLowerCase();

    const filtered = list.filter((p) => {
      if (selectedCategoryId !== 'ALL' && p.categoryId !== selectedCategoryId) return false;
      if (inStockOnly && p.outOfStock) return false;
      const price = Number(p.sellPrice || 0);
      if (priceBand === 'UNDER_200K' && price >= 200_000) return false;
      if (priceBand === '200K_800K' && (price < 200_000 || price > 800_000)) return false;
      if (priceBand === 'OVER_800K' && price <= 800_000) return false;
      if (q) {
        const hay = `${p.name} ${p.sku} ${p.categoryName || ''} ${p.description || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...filtered];
    if (sortMode === 'PRICE_ASC') {
      sorted.sort((a, b) => Number(a.sellPrice) - Number(b.sellPrice));
    } else if (sortMode === 'PRICE_DESC') {
      sorted.sort((a, b) => Number(b.sellPrice) - Number(a.sellPrice));
    } else if (sortMode === 'PROMO') {
      sorted.sort((a, b) => {
        const da = getCardPriceDisplay(Number(a.sellPrice), { productId: a.id, categoryId: a.categoryId }).instantDiscount;
        const db = getCardPriceDisplay(Number(b.sellPrice), { productId: b.id, categoryId: b.categoryId }).instantDiscount;
        return db - da || Number(b.sellPrice) - Number(a.sellPrice);
      });
    } else {
      // POPULAR: ưu tiên còn hàng -> có khuyến mãi -> giá trị cao
      sorted.sort((a, b) => {
        if (a.outOfStock !== b.outOfStock) return a.outOfStock ? 1 : -1;
        return a.id - b.id;
      });
    }
    return sorted;
  }, [catalog, searchQuery, selectedCategoryId, inStockOnly, priceBand, sortMode, getCardPriceDisplay]);

  // Mốc mua nhiều giảm sâu
  const stepUnit = Number(activeStepPromo?.stepAmount || 1_000_000);
  const stepReward = Number(activeStepPromo?.discountValue || 100_000);
  const stepCap = Number(activeStepPromo?.maxDiscountAmount || 500_000);
  const currentStepsAchieved = Math.floor(rawSubtotal / stepUnit);
  const amountToNextStep = stepUnit - (rawSubtotal % stepUnit);
  const canUnlockMoreStep = currentStepsAchieved * stepReward < stepCap;

  // ==========================================
  // ĐẶT MUA HÀNG (CHECKOUT THẬT LƯU DB)
  // ==========================================

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) return;

    const cleanName = customerName.trim();
    const cleanPhone = customerPhone.trim();
    if (!cleanName || cleanPhone.length < 8) {
      setCheckoutError('Vui lòng nhập đầy đủ Họ tên và Số điện thoại nhận hàng (tối thiểu 8 số).');
      return;
    }

    setSubmittingOrder(true);
    setCheckoutError(null);
    try {
      const clientReqId = `WEB-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const res = await api.post<RetailOrderDto>('/public/storefront/checkout', {
        fullName: cleanName,
        phone: cleanPhone,
        email: customerEmail.trim() || undefined,
        address: customerAddress.trim() || undefined,
        items: cart.map((item) =>
          item.itemType === 'PRODUCT'
            ? { productId: item.productId, quantity: item.quantity }
            : { planId: item.planId, quantity: 1 }
        ),
        discountCode: appliedVoucherCode || undefined,
        paymentMethod,
        notes: orderNotes.trim() || undefined,
        clientRequestId: clientReqId,
      });

      const order = res.data;
      setCompletedOrder(order);
      setCart([]);
      setAppliedVoucherCode('');
      setVoucherInput('');
      setCartOpen(false);

      const updatedOrders = [order, ...recentOrders].slice(0, 5);
      setRecentOrders(updatedOrders);
      try {
        localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(updatedOrders));
        localStorage.setItem(PHONE_STORAGE_KEY, cleanPhone);
      } catch {
        // ignore
      }

      // Cập nhật lại tồn kho & hạng VIP mới của khách sau khi mua
      await Promise.all([fetchCatalog(), checkVipByPhone(cleanPhone, true)]);
    } catch (err: any) {
      setCheckoutError(
        err?.response?.data?.message || 'Đặt hàng không thành công. Vui lòng kiểm tra lại số lượng hoặc mã giảm giá.'
      );
    } finally {
      setSubmittingOrder(false);
    }
  };

  const scrollToSection = (id: string) => {
    if (activeTab !== 'shop') {
      switchHubTab('shop');
      setTimeout(() => {
        const el = document.getElementById(id);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
      return;
    }
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const cartQtyByProduct = useMemo(() => {
    const map = new Map<number, number>();
    cart.forEach((c) => {
      if (c.itemType === 'PRODUCT' && c.productId) {
        map.set(c.productId, c.quantity);
      }
    });
    return map;
  }, [cart]);

  const portalHref = useMemo(() => {
    if (!loggedUserRole || loggedUserRole === 'MEMBER') return '/login?portal=studio';
    if (loggedUserRole === 'ADMIN') return '/dashboard/users';
    if (loggedUserRole === 'RECEPTIONIST') return '/dashboard/leads';
    if (loggedUserRole === 'TRAINER') return '/dashboard/trainer';
    return '/dashboard';
  }, [loggedUserRole]);

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F5F0] text-[#111310]">
      {/* =====================================================================
          HEADER KIỂU SHOPEE — GIỮ NGUYÊN MÀU #171A16 & #D7FF3F CỦA FITOS
      ===================================================================== */}
      <header className="sticky top-0 left-0 right-0 bg-[#171A16] z-40 border-b border-white/10 shadow-md">
        {/* Thanh tiện ích trên cùng kiểu Shopee */}
        <div className="border-b border-white/10 bg-[#111310]/60">
          <div className="max-w-[1280px] mx-auto px-4 md:px-10 h-8 flex items-center justify-between text-[11px] text-[#A8ADA2]">
            <div className="flex items-center gap-3 md:gap-5 overflow-x-auto no-scrollbar whitespace-nowrap">
              <span className="inline-flex items-center gap-1.5 text-[#D7FF3F] font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-[#D7FF3F]" />
                FITOS Mall Chính Hãng
              </span>
              <span className="hidden sm:inline text-white/20">|</span>
              <button
                type="button"
                onClick={() => scrollToSection('khuyen-mai')}
                className="hover:text-[#ECEDE6] transition-colors"
              >
                ⚡ Mua 1.000.000 ₫ giảm ngay 100.000 ₫
              </button>
              <span className="hidden md:inline text-white/20">|</span>
              <button
                type="button"
                onClick={() => scrollToSection('khach-hang-vip')}
                className="hidden md:inline hover:text-[#ECEDE6] transition-colors"
              >
                👑 Đặc quyền Khách hàng VIP giảm tự động 5% – 8%
              </button>
            </div>

            <div className="flex items-center gap-3 md:gap-4 whitespace-nowrap">
              <button
                type="button"
                data-testid="header-my-orders-btn"
                onClick={() => openOrderHistoryModal(recentOrders[0] || null)}
                className="text-[#D7FF3F] font-semibold hover:underline"
              >
                🧾 Đơn hàng của bạn{recentOrders.length > 0 ? ` (${recentOrders.length})` : ''}
              </button>
              {user ? (
                <>
                  <button
                    type="button"
                    onClick={() => switchHubTab('profile')}
                    className="text-[#D7FF3F] font-semibold hover:underline"
                  >
                    👋 {user.fullName}
                  </button>
                  {user.role !== 'MEMBER' && (
                    <Link href={portalHref} className="text-[#ECEDE6] font-semibold hover:text-[#D7FF3F]">
                      🏢 Vào Cổng Quản lý →
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => logout()}
                    className="text-[#A8ADA2] hover:text-red-400 transition-colors"
                  >
                    Đăng xuất
                  </button>
                </>
              ) : (
                <>
                  <Link
                    href="/login?portal=customer"
                    className="text-[#D7FF3F] font-semibold hover:underline"
                  >
                    Đăng nhập Khách hàng
                  </Link>
                  <Link href="/register" className="hidden sm:inline hover:text-[#ECEDE6] transition-colors">
                    Đăng ký
                  </Link>
                  <span className="text-white/20">|</span>
                  <Link
                    href="/login?portal=studio"
                    className="hover:text-[#D7FF3F] font-semibold text-[#ECEDE6] transition-colors"
                  >
                    🏢 Cổng Quản lý Studio
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Thanh chính: Logo FITOS + Ô tìm kiếm trung tâm kiểu Shopee + Huy hiệu VIP + Giỏ hàng */}
        <div className="max-w-[1280px] mx-auto px-4 md:px-10 py-3">
          <div className="flex flex-wrap lg:flex-nowrap items-center justify-between gap-3 md:gap-6">
            {/* Logo nguyên bản FITOS */}
            <Link
              href="/"
              onClick={(e) => {
                e.preventDefault();
                switchHubTab('shop');
              }}
              className="flex items-center gap-2.5 flex-shrink-0"
            >
              <div className="w-9 h-9 bg-[#D7FF3F] rounded-lg flex items-center justify-center shadow-sm">
                <span className="font-black text-sm text-[#111310]">F</span>
              </div>
              <div>
                <span className="font-black text-[#ECEDE6] text-lg tracking-tight block leading-none">FITOS</span>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#D7FF3F]">Official Mall</span>
              </div>
            </Link>

            {/* Ô tìm kiếm trung tâm kiểu Shopee */}
            <div className="order-3 lg:order-2 w-full lg:flex-1 max-w-2xl">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  scrollToSection('san-pham');
                }}
                className="flex items-center bg-white rounded-xl p-1 border-2 border-transparent focus-within:border-[#D7FF3F] shadow-sm"
              >
                <input
                  type="text"
                  data-testid="storefront-search-input"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    if (activeTab !== 'shop') switchHubTab('shop');
                  }}
                  placeholder="Tìm Whey Protein, Creatine, BCAA, phụ kiện phòng tập..."
                  className="flex-1 bg-transparent px-3.5 py-1.5 text-sm text-[#111310] placeholder-[#5E625A] focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="px-2 text-xs text-[#5E625A] hover:text-[#111310]"
                    title="Xoá tìm kiếm"
                  >
                    ✕
                  </button>
                )}
                <button
                  type="submit"
                  className="bg-[#D7FF3F] hover:bg-[#C4E82E] text-[#111310] font-bold text-xs md:text-sm px-4 py-2 rounded-lg transition-colors flex items-center gap-1.5"
                >
                  <span>🔍</span>
                  <span className="hidden sm:inline">Tìm kiếm</span>
                </button>
              </form>

              {/* Từ khoá gợi ý nhanh kiểu Shopee dưới thanh search */}
              <div className="hidden md:flex items-center gap-3 mt-1.5 text-[11px] text-[#A8ADA2] overflow-x-auto no-scrollbar">
                <span className="text-[#8A8E85]">Phổ biến:</span>
                {HOT_KEYWORDS.map((kw) => (
                  <button
                    key={kw}
                    type="button"
                    onClick={() => {
                      setSearchQuery(kw);
                      scrollToSection('san-pham');
                    }}
                    className={`hover:text-[#D7FF3F] transition-colors ${searchQuery.toLowerCase() === kw.toLowerCase() ? 'text-[#D7FF3F] font-semibold' : ''
                      }`}
                  >
                    {kw}
                  </button>
                ))}
              </div>
            </div>

            {/* Cụm nút bên phải: Trạng thái KH VIP + Giỏ hàng */}
            <div className="order-2 lg:order-3 flex items-center gap-2.5 flex-shrink-0">
              <button
                type="button"
                data-testid="header-vip-badge"
                onClick={() => scrollToSection('khach-hang-vip')}
                className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-colors flex items-center gap-1.5 ${effectiveVip?.isVip
                  ? 'bg-[#D7FF3F]/15 border-[#D7FF3F] text-[#D7FF3F]'
                  : 'bg-white/5 border-white/15 text-[#ECEDE6] hover:border-[#D7FF3F]/60'
                  }`}
              >
                <span>👑</span>
                {effectiveVip?.isVip ? (
                  <span>
                    {effectiveVip.vipLabel} (-{effectiveVip.vipDiscountPercent}%)
                  </span>
                ) : (
                  <span className="hidden sm:inline">Tra cứu KH VIP</span>
                )}
              </button>

              <button
                type="button"
                data-testid="storefront-cart-button"
                onClick={() => {
                  setCheckoutError(null);
                  setCartOpen(true);
                }}
                className="relative bg-[#D7FF3F] hover:bg-[#C4E82E] text-[#111310] font-bold rounded-xl px-4 py-2 text-xs md:text-sm transition-colors flex items-center gap-2 shadow-sm"
              >
                <span>🛒 Giỏ hàng</span>
                <span
                  data-testid="storefront-cart-count"
                  className="bg-[#171A16] text-[#D7FF3F] text-[11px] font-extrabold px-2 py-0.5 rounded-full min-w-[24px] text-center"
                >
                  {cartItemCount}
                </span>
                {cartItemCount > 0 && (
                  <span className="hidden xl:inline text-xs font-extrabold border-l border-[#111310]/20 pl-2">
                    {fmtVnd(displayFinalAmount)}
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Thanh Điều Hướng Trung Tâm Khách Hàng (Hợp nhất toàn bộ tính năng Hội viên vào Trang Khách Hàng) */}
        <div className="border-t border-white/10 bg-[#121511]">
          <nav
            aria-label="Điều hướng trung tâm khách hàng"
            className="max-w-[1280px] mx-auto px-4 md:px-10 py-2 flex items-center gap-1.5 md:gap-2 overflow-x-auto no-scrollbar"
          >
            {(
              [
                { id: 'shop', label: '🛒 Mua sắm & Voucher' },
                { id: 'book', label: '📅 Đặt lịch tập' },
                { id: 'workout', label: '📝 Nhật ký tập' },
                { id: 'progress', label: '📊 Tiến độ & Chỉ số' },
                { id: 'ai-coach', label: '🤖 HLV AI Coach' },
                { id: 'payments', label: '💳 Gói tập & Giao dịch' },
                { id: 'profile', label: '👤 Hồ sơ & VIP' },
              ] as { id: CustomerHubTab; label: string }[]
            ).map((tab) => {
              const isCurrent = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`customer-tab-${tab.id}`}
                  onClick={() => switchHubTab(tab.id)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all ${isCurrent
                    ? 'bg-[#D7FF3F] text-[#111310] shadow-xs'
                    : 'text-[#A8ADA2] hover:text-white hover:bg-white/5'
                    }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Thông báo Toast nổi */}
      {toastMessage && (
        <div className="fixed top-28 right-5 z-50 max-w-sm bg-[#171A16] text-[#ECEDE6] border border-[#D7FF3F] rounded-xl px-4 py-3 shadow-2xl text-xs font-medium flex items-center gap-2.5">
          <span className="w-2 h-2 rounded-full bg-[#D7FF3F] flex-shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      <main className="flex-1">
        {activeTab === 'book' ? (
          <CustomerBookPanel user={user} onSwitchTab={switchHubTab} />
        ) : activeTab === 'workout' ? (
          <CustomerWorkoutPanel user={user} onSwitchTab={switchHubTab} />
        ) : activeTab === 'progress' ? (
          <CustomerProgressPanel user={user} onSwitchTab={switchHubTab} />
        ) : activeTab === 'ai-coach' ? (
          <CustomerAiCoachPanel user={user} />
        ) : activeTab === 'payments' ? (
          <CustomerPaymentsPanel
            user={user}
            recentOrders={recentOrders}
            lookupPhone={customerPhone}
            onOpenOrderHistory={(ord) => openOrderHistoryModal(ord)}
            onSwitchTab={switchHubTab}
          />
        ) : activeTab === 'profile' ? (
          <CustomerProfilePanel
            user={user}
            vipStatus={effectiveVip}
            onProfileSaved={(updated) => {
              if (updated.fullName) setCustomerName(updated.fullName);
              if (updated.phone) {
                setCustomerPhone(updated.phone);
                setVipLookupPhone(updated.phone);
              }
              setCustomerAddress(updated.address);
            }}
          />
        ) : (
          <>
            {/* Dải tóm tắt cá nhân hóa khi Khách hàng / Hội viên đã đăng nhập */}
            {user && user.role === 'MEMBER' && (
              <section className="bg-[#171A16] border-b border-white/10 py-4">
                <div className="max-w-[1280px] mx-auto px-6 md:px-10 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-4 text-xs text-[#ECEDE6]">
                    <span className="font-bold text-[#D7FF3F]">
                      👋 Chào mừng trở lại, {user.fullName}!
                    </span>
                    {memberQuickStats && (
                      <>
                        <span className="bg-white/10 px-2.5 py-1 rounded-full">
                          🔥 Chuỗi tập: <strong>{memberQuickStats.streak} ngày</strong>
                        </span>
                        <span className="bg-white/10 px-2.5 py-1 rounded-full">
                          🏋️ Tháng này: <strong>{memberQuickStats.workoutsThisMonth} buổi</strong>
                        </span>
                        {memberQuickStats.latestActivity && (
                          <span className="bg-[#D7FF3F]/15 text-[#D7FF3F] border border-[#D7FF3F]/40 px-2.5 py-1 rounded-full font-semibold">
                            ✓ {memberQuickStats.latestActivity}
                          </span>
                        )}
                      </>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => switchHubTab('book')}
                      className="bg-[#D7FF3F] text-[#111310] font-bold px-3 py-1.5 rounded-lg text-xs"
                    >
                      📅 Đặt lịch lớp
                    </button>
                    <button
                      type="button"
                      onClick={() => switchHubTab('workout')}
                      className="bg-white/10 hover:bg-white/20 text-white font-semibold px-3 py-1.5 rounded-lg text-xs"
                    >
                      📝 Ghi nhật ký
                    </button>
                    <button
                      type="button"
                      onClick={() => switchHubTab('ai-coach')}
                      className="bg-white/10 hover:bg-white/20 text-white font-semibold px-3 py-1.5 rounded-lg text-xs"
                    >
                      🤖 Hỏi HLV AI
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* =====================================================================
            HERO BANNER — GIỮ NGUYÊN FORMAT 2 CỘT + ẢNH VẬN ĐỘNG VIÊN CỦA FITOS
        ===================================================================== */}
            <section className="bg-[#F5F5F0] py-12 md:py-16">
              <div className="max-w-[1280px] mx-auto px-6 md:px-10 flex flex-col lg:flex-row items-center gap-10 lg:gap-12">
                {/* Cột trái */}
                <div className="flex-1">
                  <div className="inline-flex items-center gap-2 bg-white border border-[#DADCD3] rounded-full px-4 py-1.5 mb-5">
                    <span className="w-2 h-2 rounded-full bg-[#D7FF3F]" />
                    <span className="text-xs font-semibold text-[#111310]">
                      FITOS Official Mall — Sàn mua sắm Dinh dưỡng, Phụ kiện &amp; Gói tập
                    </span>
                  </div>

                  <h1 className="text-[38px] md:text-[52px] font-bold text-[#111310] leading-[1.1] mb-5">
                    Mua sắm thể thao.
                    <br />
                    <span className="text-[#526B00]">Ưu đãi chuẩn VIP.</span>
                  </h1>

                  <p className="text-base md:text-lg text-[#5E625A] max-w-xl mb-7 leading-relaxed">
                    Chọn mua thực phẩm bổ sung, phụ kiện tập luyện và thẻ hội viên chính hãng ngay trên một trang duy nhất.
                    Tự động cộng dồn <strong className="text-[#111310]">Mua nhiều giảm sâu (cứ 1 Triệu giảm 100K)</strong>,{' '}
                    <strong className="text-[#111310]">Kho Voucher</strong> và{' '}
                    <strong className="text-[#111310]">Đặc quyền 👑 Khách hàng VIP</strong>.
                  </p>

                  <div className="flex flex-wrap items-center gap-3.5 mb-10">
                    <button
                      type="button"
                      onClick={() => scrollToSection('san-pham')}
                      className="bg-[#D7FF3F] text-[#111310] font-semibold rounded-lg px-6 py-3 text-sm hover:bg-[#C4E82E] transition-colors"
                    >
                      Mua sắm ngay ↓
                    </button>
                    <button
                      type="button"
                      onClick={() => scrollToSection('khuyen-mai')}
                      className="bg-[#171A16] text-[#ECEDE6] font-semibold rounded-lg px-6 py-3 text-sm hover:bg-black/80 transition-colors"
                    >
                      Săn Voucher &amp; Quy định KM
                    </button>
                    <button
                      type="button"
                      onClick={() => scrollToSection('goi-tap')}
                      className="bg-white border border-[#DADCD3] text-[#111310] font-semibold rounded-lg px-5 py-3 text-sm hover:border-[#171A16] transition-colors"
                    >
                      Xem Gói tập Studio
                    </button>
                  </div>

                  {/* Chỉ số nổi bật */}
                  <div className="flex flex-wrap items-center gap-6 md:gap-8">
                    <div>
                      <p className="text-2xl font-bold text-[#111310]">-100.000 ₫</p>
                      <p className="text-xs text-[#5E625A] mt-0.5">Tự động mỗi 1.000.000 ₫</p>
                    </div>
                    <div className="w-px h-8 bg-[#DADCD3]" />
                    <div>
                      <p className="text-2xl font-bold text-[#111310]">👑 -5% ~ 8%</p>
                      <p className="text-xs text-[#5E625A] mt-0.5">Chiết khấu tự động KH VIP</p>
                    </div>
                    <div className="w-px h-8 bg-[#DADCD3]" />
                    <div>
                      <p className="text-2xl font-bold text-[#111310]">100%</p>
                      <p className="text-xs text-[#5E625A] mt-0.5">Chính hãng từ Nhà cung cấp</p>
                    </div>
                  </div>
                </div>

                {/* Cột phải — Giữ nguyên khung ảnh vận động viên & thẻ nổi của FITOS */}
                <div className="w-full lg:w-[490px] flex-shrink-0">
                  <div className="relative h-[340px] md:h-[440px] rounded-2xl overflow-hidden border border-[#DADCD3] shadow-sm">
                    <Image
                      src="/assets/hero_athlete.jpg"
                      alt="FITOS Official Storefront"
                      fill
                      className="object-cover"
                      priority
                    />
                    {/* Badge trên ảnh */}
                    <div className="absolute top-4 left-4 bg-[#171A16]/90 backdrop-blur-sm text-[#D7FF3F] border border-white/10 rounded-full px-3.5 py-1.5 text-xs font-bold">
                      ⚡ FLASH VOUCHER · CỘNG DỒN 3 TẦNG ƯU ĐÃI
                    </div>

                    {/* Thẻ nổi góc dưới phải giống bản gốc */}
                    <div className="absolute bottom-5 right-5 left-5 sm:left-auto bg-white/95 backdrop-blur-sm border border-[#DADCD3] rounded-xl p-4 sm:w-64 shadow-lg">
                      <p className="text-[11px] text-[#526B00] font-bold uppercase tracking-wider mb-1">
                        QUY ĐỊNH MUA NHIỀU GIẢM SÂU
                      </p>
                      <p className="text-sm font-bold text-[#111310]">Cứ 1.000.000 ₫ giảm 100.000 ₫</p>
                      <p className="text-xs text-[#5E625A] mt-1">
                        Áp dụng tự động tối đa 500.000 ₫ · Dùng chung với Voucher &amp; 👑 KH VIP
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* =====================================================================
            TRUST STRIP — GIỮ NGUYÊN MÀU #ECEDE6 & VIỀN #DADCD3
        ===================================================================== */}
            <section className="bg-[#ECEDE6] py-5 border-y border-[#DADCD3]">
              <div className="max-w-[1280px] mx-auto px-6 md:px-10 grid grid-cols-2 md:grid-cols-4 gap-6 text-center">
                {[
                  { value: '✓ 100% Chính hãng', label: 'Nhập trực tiếp từ Nhà cung cấp uy tín' },
                  { value: '⚡ Cứ 1M giảm 100K', label: 'Mua càng nhiều, trừ tiền tự động càng sâu' },
                  { value: '🏷️ Giá minh bạch', label: 'Hiện rõ Giá trước giảm & Giá sau giảm' },
                  { value: '👑 Tích hạng KH VIP', label: 'Từ 5.000.000 ₫ tự động lên VIP giảm 5%–8%' },
                ].map((m) => (
                  <div key={m.value}>
                    <p className="text-base md:text-lg font-bold text-[#111310]">{m.value}</p>
                    <p className="text-xs text-[#5E625A] mt-0.5">{m.label}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* =====================================================================
            KHỐI "ĐƠN HÀNG CỦA BẠN" TRÊN TRANG KHÁCH HÀNG — CLICK BẤT KỲ ĐÂU ĐỂ XEM LỊCH SỬ MUA HÀNG
        ===================================================================== */}
            <section className="bg-[#F5F5F0] pt-8 pb-2">
              <div className="max-w-[1280px] mx-auto px-6 md:px-10">
                <div
                  data-testid="customer-orders-section"
                  role="button"
                  tabIndex={0}
                  onClick={() => openOrderHistoryModal(recentOrders[0] || null)}
                  onKeyDown={(e) =>
                    (e.key === 'Enter' || e.key === ' ') && openOrderHistoryModal(recentOrders[0] || null)
                  }
                  className="bg-white border-2 border-[#DADCD3] hover:border-[#171A16] rounded-2xl p-5 md:p-6 cursor-pointer transition-all shadow-xs group"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#526B00]">
                        🧾 ĐƠN HÀNG CỦA BẠN · BẤM VÀO BẤT KỲ ĐÂU ĐỂ XEM TOÀN BỘ LỊCH SỬ MUA HÀNG
                      </p>
                      <h2 className="text-lg md:text-xl font-bold text-[#111310] mt-0.5 group-hover:text-[#526B00] transition-colors">
                        {recentOrders.length > 0
                          ? `Bạn có ${recentOrders.length} đơn hàng gần đây — Nhấn vào bất kỳ đâu để xem lịch sử mua hàng`
                          : 'Đơn hàng của bạn & Tra cứu lịch sử mua hàng'}
                      </h2>
                    </div>
                    <span className="bg-[#171A16] text-[#D7FF3F] font-bold text-xs px-4 py-2 rounded-xl whitespace-nowrap">
                      Xem lịch sử mua hàng →
                    </span>
                  </div>

                  {recentOrders.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 mt-4 pt-4 border-t border-[#ECEDE6]">
                      {recentOrders.slice(0, 3).map((ord) => {
                        const isConfirmed = ord.status === 'PAID';
                        return (
                          <div
                            key={ord.orderReference}
                            data-testid={`customer-order-card-${ord.orderReference}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              openOrderHistoryModal(ord);
                            }}
                            className="bg-[#F5F5F0] hover:bg-[#ECEDE6] border border-[#DADCD3] rounded-xl p-3.5 transition-colors cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-xs font-extrabold text-[#111310]">{ord.orderReference}</span>
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${isConfirmed
                                  ? 'bg-[#171A16] text-[#D7FF3F]'
                                  : 'bg-amber-100 text-amber-800'
                                  }`}
                              >
                                {isConfirmed ? '✓ Đã xác nhận' : 'Đang xử lý'}
                              </span>
                            </div>
                            <p className="text-xs text-[#5E625A] mt-1 truncate">
                              {(ord.items || []).map((i) => `${i.itemName} ×${i.quantity}`).join(', ')}
                            </p>
                            <div className="flex items-center justify-between mt-2 text-xs">
                              <span className="font-black text-[#111310]">{fmtVnd(ord.totalAmount)}</span>
                              <span className="text-[11px] font-semibold text-[#526B00]">Xem chi tiết →</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
              )}
            </div>
          </div>
        </section>

            {/* =====================================================================
            KHO VOUCHER & QUY ĐỊNH MUA NHIỀU GIẢM SÂU — NỀN #171A16 GIỐNG MEMBER JOURNEY
        ===================================================================== */}
            <section id="khuyen-mai" className="bg-[#171A16] py-16 scroll-mt-24">
              <div className="max-w-[1280px] mx-auto px-6 md:px-10">
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#D7FF3F] mb-2.5">
                      KHO VOUCHER &amp; QUY ĐỊNH KHUYẾN MÃI
                    </p>
                    <h2 className="text-[30px] md:text-[38px] font-bold text-white leading-tight">
                      Mua nhiều giảm sâu · Săn mã giảm giá
                    </h2>
                    <p className="text-sm md:text-base text-[#A8ADA2] max-w-2xl mt-2">
                      Lưu mã voucher chỉ với 1 chạm như Shopee. Hệ thống tự động cộng dồn khuyến mãi bậc thang, chiết khấu
                      hạng VIP và mã giảm giá bạn chọn.
                    </p>
                  </div>
                  {appliedVoucherCode && (
                    <div className="inline-flex items-center gap-2 bg-[#D7FF3F] text-[#111310] px-4 py-2 rounded-xl text-xs font-bold self-start md:self-auto">
                      <span>🎟️ Đang áp dụng mã: {appliedVoucherCode}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setAppliedVoucherCode('');
                          setVoucherInput('');
                        }}
                        className="ml-1 underline hover:opacity-75"
                      >
                        Bỏ chọn
                      </button>
                    </div>
                  )}
                </div>

                {/* 4 Mốc bậc thang "Mua nhiều giảm sâu" giữ đúng format 01 -> 02 -> 03 -> 04 của MemberJourney */}
                <div className="bg-white/5 border border-white/10 rounded-2xl p-6 mb-10">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#D7FF3F]">
                      ⚡ QUY ĐỊNH MUA NHIỀU GIẢM TỰ ĐỘNG ({activeStepPromo?.code || 'MUA1TR'}) — KHÔNG CẦN NHẬP MÃ
                    </span>
                    <span className="text-xs text-[#A8ADA2]">
                      {activeStepPromo?.ruleSummary || 'Cứ mỗi 1.000.000 ₫ giảm ngay 100.000 ₫ (tối đa 500.000 ₫)'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                    {[
                      {
                        num: 'Mốc 01',
                        title: 'Đơn từ 1.000.000 ₫',
                        desc: 'Tự động trừ ngay 100.000 ₫ vào tổng thanh toán + vẫn được áp thêm Voucher.',
                      },
                      {
                        num: 'Mốc 02',
                        title: 'Đơn từ 2.000.000 ₫',
                        desc: 'Tự động trừ ngay 200.000 ₫. Gợi ý ghép combo Whey + Creatine để đạt mốc nhanh.',
                      },
                      {
                        num: 'Mốc 03',
                        title: 'Đơn từ 3.000.000 ₫',
                        desc: 'Tự động trừ ngay 300.000 ₫ + Lên ngay Thành viên Bạc, tiến sát hạng 👑 Vàng VIP.',
                      },
                      {
                        num: 'Mốc 04',
                        title: 'Đơn từ 5.000.000 ₫',
                        desc: 'Chạm trần giảm tự động 500.000 ₫ + Chính thức đạt chuẩn 👑 Vàng VIP (-5% đơn kế tiếp).',
                      },
                    ].map((step, idx) => (
                      <div key={step.num} className="flex items-start gap-4">
                        <div className="flex-1">
                          <div className="inline-flex items-center gap-2 bg-[#D7FF3F] text-[#111310] rounded-full px-3 py-1 text-xs font-extrabold mb-3">
                            {step.num}
                          </div>
                          <h3 className="text-base font-bold text-white mb-1.5">{step.title}</h3>
                          <p className="text-xs text-[#A8ADA2] leading-relaxed">{step.desc}</p>
                        </div>
                        {idx < 3 && (
                          <div className="hidden lg:flex items-center pt-8 flex-shrink-0">
                            <span className="text-[#D7FF3F] text-xl">→</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Chương trình Tự động Theo sản phẩm & Theo tổng đơn đang kích hoạt */}
                {(activeProductPromos.length > 0 || activeOrderPromos.some((p) => p.promoType === 'TIERED')) && (
                  <div className="mb-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {[
                      ...activeProductPromos,
                      ...activeOrderPromos.filter((p) => p.promoType === 'TIERED'),
                    ].map((ap) => (
                      <div
                        key={ap.id}
                        className="rounded-xl border border-[#D7FF3F]/40 bg-[#21261E] p-4 flex flex-col justify-between gap-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="rounded-full bg-[#D7FF3F] px-2.5 py-0.5 text-[10px] font-extrabold text-[#111310]">
                            {ap.campaignKind === 'PRODUCT' ? '🏷️ GIẢM TRỰC TIẾP SẢN PHẨM' : '🛒 GIẢM BẬC THANG TỔNG ĐƠN'}
                          </span>
                          <span className="text-[11px] font-semibold text-[#D7FF3F]">Tự động áp dụng</span>
                        </div>
                        <h3 className="text-sm font-bold text-white">{ap.name}</h3>
                        <p className="text-xs text-[#A8ADA2]">{ap.ruleSummary}</p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Danh sách Thẻ Voucher kiểu Shopee */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {collectibleVouchers.map((v) => {
                    const isSelected = appliedVoucherCode.toUpperCase() === v.code.toUpperCase();
                    const remaining =
                      v.usageLimit != null ? Math.max(0, Number(v.usageLimit) - Number(v.usedCount || 0)) : null;

                    return (
                      <div
                        key={v.id}
                        data-testid={`voucher-card-${v.code}`}
                        className={`rounded-xl border transition-all flex overflow-hidden ${isSelected
                          ? 'bg-[#242920] border-[#D7FF3F] shadow-lg'
                          : 'bg-[#1F231E] border-white/10 hover:border-[#D7FF3F]/60'
                          }`}
                      >
                        {/* Cuống vé bên trái */}
                        <div className="w-24 bg-[#D7FF3F] text-[#111310] p-3 flex flex-col items-center justify-center text-center flex-shrink-0 border-r border-dashed border-[#171A16]/30">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider opacity-80">
                            {v.vipOnly ? '👑 VIP ONLY' : 'VOUCHER'}
                          </span>
                          <span className="text-lg font-black leading-tight mt-0.5">
                            {v.promoType === 'PERCENT' ? `-${v.discountValue}%` : `-${Math.round(v.discountValue / 1000)}K`}
                          </span>
                          <span className="text-[10px] font-bold mt-1 px-1.5 py-0.5 rounded bg-[#171A16] text-[#D7FF3F]">
                            {v.code}
                          </span>
                        </div>

                        {/* Nội dung vé bên phải */}
                        <div className="flex-1 p-3.5 flex flex-col justify-between gap-2">
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <h3 className="text-sm font-bold text-white line-clamp-1">{v.name}</h3>
                              {v.vipOnly && (
                                <span className="text-[10px] font-bold bg-[#D7FF3F]/20 text-[#D7FF3F] px-2 py-0.5 rounded-full whitespace-nowrap">
                                  👑 KH VIP
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-[#A8ADA2] mt-1 line-clamp-2">{v.ruleSummary}</p>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-1">
                            <span className="text-[11px] text-[#8A8E85]">
                              {remaining !== null ? `Còn ${remaining} lượt` : `Đã dùng ${v.usedCount || 0} lượt`}
                            </span>
                            <button
                              type="button"
                              onClick={() => collectAndApplyVoucher(v.code)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${isSelected
                                ? 'bg-[#D7FF3F] text-[#111310]'
                                : 'bg-white/10 text-[#ECEDE6] hover:bg-[#D7FF3F] hover:text-[#111310]'
                                }`}
                            >
                              {isSelected ? '✓ Đang áp mã' : 'Lưu & Áp mã'}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* =====================================================================
            SÀN MUA SẮM SẢN PHẨM KIỂU SHOPEE — NỀN #F5F5F0 & THẺ TRẮNG VIỀN #DADCD3
        ===================================================================== */}
            <section id="san-pham" className="bg-[#F5F5F0] py-16 scroll-mt-24">
              <div className="max-w-[1280px] mx-auto px-6 md:px-10">
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#526B00] mb-2">
                      DANH MỤC &amp; KỆ HÀNG TRỰC TUYẾN
                    </p>
                    <h2 className="text-[30px] md:text-[38px] font-bold text-[#111310]">
                      Gợi ý mua sắm hôm nay
                    </h2>
                  </div>
                  <p className="text-xs md:text-sm text-[#5E625A]">
                    Hiển thị <strong className="text-[#111310]">{filteredProducts.length}</strong> sản phẩm chính hãng sẵn
                    kho
                  </p>
                </div>

                {/* Thanh Danh mục Ngành hàng kiểu Shopee */}
                <div className="flex items-center gap-3 overflow-x-auto pb-3 mb-5 no-scrollbar">
                  <button
                    type="button"
                    onClick={() => setSelectedCategoryId('ALL')}
                    className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border text-xs md:text-sm font-bold whitespace-nowrap transition-all ${selectedCategoryId === 'ALL'
                      ? 'bg-[#171A16] text-[#D7FF3F] border-[#171A16] shadow-sm'
                      : 'bg-white text-[#111310] border-[#DADCD3] hover:border-[#171A16]'
                      }`}
                  >
                    <span>🏪</span>
                    <span>Tất cả sản phẩm ({catalog?.products?.length || 0})</span>
                  </button>

                  {(catalog?.categories || []).map((cat) => {
                    const active = selectedCategoryId === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setSelectedCategoryId(cat.id)}
                        className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border text-xs md:text-sm font-semibold whitespace-nowrap transition-all ${active
                          ? 'bg-[#171A16] text-[#D7FF3F] border-[#171A16] shadow-sm'
                          : 'bg-white text-[#111310] border-[#DADCD3] hover:border-[#171A16]'
                          }`}
                      >
                        <span>{categoryIcon(cat.name)}</span>
                        <span>{cat.name}</span>
                        <span
                          className={`text-[11px] px-1.5 py-0.5 rounded-full ${active ? 'bg-[#D7FF3F] text-[#111310]' : 'bg-[#F5F5F0] text-[#5E625A]'
                            }`}
                        >
                          {cat.productCount}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Thanh Sắp xếp & Bộ lọc Giá kiểu Shopee */}
                <div className="bg-white border border-[#DADCD3] rounded-xl p-3.5 mb-7 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-[#5E625A] mr-1">Sắp xếp theo:</span>
                    {[
                      { id: 'POPULAR', label: 'Phổ biến' },
                      { id: 'PROMO', label: 'Đủ mốc giảm sâu' },
                      { id: 'PRICE_ASC', label: 'Giá: Thấp → Cao' },
                      { id: 'PRICE_DESC', label: 'Giá: Cao → Thấp' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSortMode(opt.id as SortMode)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${sortMode === opt.id
                          ? 'bg-[#D7FF3F] text-[#111310] font-bold'
                          : 'bg-[#F5F5F0] text-[#111310] hover:bg-[#ECEDE6]'
                          }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <select
                      aria-label="Lọc theo khoảng giá"
                      value={priceBand}
                      onChange={(e) => setPriceBand(e.target.value as PriceBand)}
                      className="bg-[#F5F5F0] border border-[#DADCD3] rounded-lg px-3 py-1.5 text-xs font-semibold text-[#111310] focus:outline-none focus:border-[#171A16]"
                    >
                      <option value="ALL">Mọi mức giá</option>
                      <option value="UNDER_200K">Dưới 200.000 ₫</option>
                      <option value="200K_800K">Từ 200.000 ₫ – 800.000 ₫</option>
                      <option value="OVER_800K">Trên 800.000 ₫</option>
                    </select>

                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111310] cursor-pointer select-none bg-[#F5F5F0] px-3 py-1.5 rounded-lg border border-[#DADCD3]">
                      <input
                        type="checkbox"
                        checked={inStockOnly}
                        onChange={(e) => setInStockOnly(e.target.checked)}
                        className="accent-[#171A16]"
                      />
                      <span>Còn hàng</span>
                    </label>

                    {(searchQuery || selectedCategoryId !== 'ALL' || priceBand !== 'ALL' || inStockOnly) && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setSelectedCategoryId('ALL');
                          setPriceBand('ALL');
                          setInStockOnly(false);
                        }}
                        className="text-xs font-semibold text-[#526B00] hover:underline px-2"
                      >
                        Đặt lại bộ lọc
                      </button>
                    )}
                  </div>
                </div>

                {/* Trạng thái Loading / Lỗi / Danh sách sản phẩm */}
                {loading ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
                    {Array.from({ length: 8 }).map((_, idx) => (
                      <div
                        key={idx}
                        className="bg-white border border-[#DADCD3] rounded-2xl p-4 h-[360px] animate-pulse flex flex-col justify-between"
                      >
                        <div className="h-44 bg-[#ECEDE6] rounded-xl" />
                        <div className="space-y-2">
                          <div className="h-3 bg-[#ECEDE6] rounded w-1/3" />
                          <div className="h-4 bg-[#ECEDE6] rounded w-4/5" />
                          <div className="h-5 bg-[#ECEDE6] rounded w-1/2" />
                        </div>
                        <div className="h-9 bg-[#ECEDE6] rounded-lg" />
                      </div>
                    ))}
                  </div>
                ) : loadError ? (
                  <div className="bg-white border border-[#DADCD3] rounded-2xl p-10 text-center">
                    <p className="text-base font-bold text-[#111310] mb-2">{loadError}</p>
                    <button
                      type="button"
                      onClick={() => fetchCatalog()}
                      className="bg-[#D7FF3F] text-[#111310] font-bold px-5 py-2.5 rounded-lg text-sm hover:bg-[#C4E82E]"
                    >
                      Tải lại cửa hàng
                    </button>
                  </div>
                ) : filteredProducts.length === 0 ? (
                  <div className="bg-white border border-[#DADCD3] rounded-2xl p-12 text-center">
                    <p className="text-lg font-bold text-[#111310] mb-1">Không tìm thấy sản phẩm phù hợp</p>
                    <p className="text-sm text-[#5E625A] mb-5">
                      Thử từ khoá khác hoặc xoá bộ lọc để xem toàn bộ kệ hàng chính hãng tại FITOS Mall.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setSelectedCategoryId('ALL');
                        setPriceBand('ALL');
                        setInStockOnly(false);
                      }}
                      className="bg-[#171A16] text-[#D7FF3F] font-bold px-5 py-2.5 rounded-lg text-sm"
                    >
                      Xem tất cả sản phẩm
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
                    {filteredProducts.map((p) => {
                      const imgSrc = resolveImageUrl(p.imageUrl);
                      const inCartQty = cartQtyByProduct.get(p.id) || 0;
                      const priceView = getCardPriceDisplay(Number(p.sellPrice), {
                        productId: p.id,
                        categoryId: p.categoryId,
                        quantity: 1,
                      });

                      return (
                        <article
                          key={p.id}
                          data-testid={`storefront-product-${p.id}`}
                          className="bg-white border border-[#DADCD3] rounded-2xl overflow-hidden hover:border-[#171A16] hover:shadow-lg transition-all flex flex-col justify-between group"
                        >
                          <div>
                            {/* Khung ảnh sản phẩm kiểu Shopee Mall */}
                            <div
                              onClick={() => {
                                setQuickViewProduct(p);
                                setQuickViewQty(1);
                              }}
                              className="relative h-48 bg-[#ECEDE6] overflow-hidden cursor-pointer flex items-center justify-center"
                            >
                              {imgSrc ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={imgSrc}
                                  alt={p.name}
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                />
                              ) : (
                                <div className="text-center p-4">
                                  <span className="text-4xl block mb-1">{categoryIcon(p.categoryName || '')}</span>
                                  <span className="text-[11px] font-semibold text-[#5E625A]">{p.sku}</span>
                                </div>
                              )}

                              {/* Nhãn FITOS Mall góc trái */}
                              <span className="absolute top-2.5 left-2.5 bg-[#171A16] text-[#D7FF3F] text-[10px] font-extrabold px-2 py-0.5 rounded shadow-sm">
                                FITOS Mall
                              </span>

                              {/* Nhãn giảm giá góc phải */}
                              <span className="absolute top-2.5 right-2.5 bg-[#D7FF3F] text-[#111310] text-[10px] font-extrabold px-2 py-0.5 rounded shadow-sm">
                                {priceView.badgeText || 'Voucher -10%~20%'}
                              </span>

                              {p.outOfStock && (
                                <div className="absolute inset-0 bg-[#171A16]/65 flex items-center justify-center">
                                  <span className="bg-white text-[#111310] text-xs font-extrabold px-3 py-1 rounded-full">
                                    Tạm hết hàng
                                  </span>
                                </div>
                              )}
                            </div>

                            {/* Nội dung thẻ */}
                            <div className="p-4 pb-3">
                              <div className="flex items-center justify-between gap-2 mb-1.5">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-[#526B00] bg-[#F5F5F0] px-2 py-0.5 rounded-full truncate">
                                  {p.categoryName || 'Chính hãng'}
                                </span>
                                <span className="text-[11px] text-[#5E625A] whitespace-nowrap">
                                  {p.outOfStock ? 'Hết hàng' : `Kho: ${p.stockQuantity} ${p.unitLabel || ''}`}
                                </span>
                              </div>

                              <h3
                                onClick={() => {
                                  setQuickViewProduct(p);
                                  setQuickViewQty(1);
                                }}
                                className="text-sm font-bold text-[#111310] line-clamp-2 min-h-[40px] cursor-pointer hover:text-[#526B00] transition-colors"
                              >
                                {p.name}
                              </h3>

                              {/* Tag khuyến mãi kiểu Shopee */}
                              <div className="flex flex-wrap gap-1.5 mt-2 mb-3">
                                {priceView.promoTagText ? (
                                  <span className="text-[10px] font-bold text-[#14532D] border border-[#14532D]/30 bg-[#ECFDF5] px-1.5 py-0.5 rounded truncate max-w-[160px]">
                                    🏷️ {priceView.promoTagText}
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-semibold text-[#526B00] border border-[#526B00]/35 bg-[#F5F5F0] px-1.5 py-0.5 rounded">
                                    Mua 1M giảm 100K
                                  </span>
                                )}
                                {effectiveVip?.isVip ? (
                                  <span className="text-[10px] font-bold text-[#111310] bg-[#D7FF3F] px-1.5 py-0.5 rounded">
                                    👑 VIP -{effectiveVip.vipDiscountPercent}%
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-semibold text-[#111310] bg-[#ECEDE6] px-1.5 py-0.5 rounded">
                                    Tích điểm VIP
                                  </span>
                                )}
                              </div>

                              {/* Hiển thị rõ Giá trước giảm & Giá sau giảm ước tính */}
                              <div className="pt-2 border-t border-[#ECEDE6]">
                                {priceView.instantDiscount > 0 ? (
                                  <div>
                                    <div className="flex items-center gap-2">
                                      <span className="text-[11px] text-[#8A8E85] line-through">
                                        Trước giảm: {fmtVnd(priceView.originalPrice)}
                                      </span>
                                    </div>
                                    <div className="flex items-baseline justify-between gap-1 mt-0.5">
                                      <span className="text-base font-extrabold text-[#111310]">
                                        {fmtVnd(priceView.estimatedAfterPrice)}
                                      </span>
                                      <span className="text-[10px] font-bold text-[#526B00]">
                                        Tiết kiệm {fmtVnd(priceView.instantDiscount)}
                                      </span>
                                    </div>
                                  </div>
                                ) : (
                                  <div>
                                    <span className="text-[11px] text-[#5E625A] block">Giá niêm yết:</span>
                                    <div className="flex items-baseline justify-between gap-1">
                                      <span className="text-base font-extrabold text-[#111310]">
                                        {fmtVnd(priceView.originalPrice)}
                                      </span>
                                      <span className="text-[10px] text-[#526B00] font-semibold">
                                        /{p.unitLabel || p.unit}
                                      </span>
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Nút thao tác nhanh: Thêm giỏ & Mua ngay */}
                          <div className="px-4 pb-4 pt-1 flex items-center gap-2">
                            <button
                              type="button"
                              disabled={p.outOfStock}
                              onClick={() => addProductToCart(p, 1, false)}
                              className="flex-1 border border-[#171A16] text-[#111310] hover:bg-[#ECEDE6] disabled:opacity-40 font-semibold rounded-lg px-2.5 py-2 text-xs transition-colors"
                            >
                              {inCartQty > 0 ? `+ Giỏ (${inCartQty})` : '+ Thêm giỏ'}
                            </button>
                            <button
                              type="button"
                              disabled={p.outOfStock}
                              onClick={() => addProductToCart(p, 1, true)}
                              className="flex-1 bg-[#D7FF3F] hover:bg-[#C4E82E] text-[#111310] disabled:opacity-40 font-bold rounded-lg px-2.5 py-2 text-xs transition-colors"
                            >
                              Mua ngay
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            {/* =====================================================================
            GÓI TẬP & THẺ HỘI VIÊN — GIỮ NGUYÊN FORMAT 3 CỘT ĐẶC TRƯNG CỦA TRANG GIỚI THIỆU
        ===================================================================== */}
            <section id="goi-tap" className="bg-white py-20 border-t border-[#DADCD3] scroll-mt-24">
              <div className="max-w-[1280px] mx-auto px-6 md:px-10">
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#526B00] mb-3">
                  THẺ HỘI VIÊN &amp; GÓI HUẤN LUYỆN PT
                </p>
                <h2 className="text-[30px] md:text-[38px] font-bold text-[#111310] mb-3">
                  Bảng giá gói tập minh bạch, thêm thẳng vào giỏ hàng
                </h2>
                <p className="text-sm md:text-base text-[#5E625A] max-w-2xl mb-12">
                  Mua gói tập trực tuyến hoặc gộp chung với sản phẩm dinh dưỡng để chạm mốc{' '}
                  <strong className="text-[#111310]">cứ 1.000.000 ₫ giảm ngay 100.000 ₫</strong>.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-7 max-w-5xl">
                  {(catalog?.plans || []).slice(0, 6).map((plan, idx) => {
                    const highlight = idx === 1;
                    const inCart = cart.some((c) => c.key === `PLAN-${plan.id}`);
                    const planPriceView = getCardPriceDisplay(Number(plan.price));

                    return (
                      <div
                        key={plan.id}
                        className={`rounded-2xl p-7 border flex flex-col justify-between transition-all ${highlight ? 'bg-[#171A16] border-[#D7FF3F] shadow-xl' : 'bg-white border-[#DADCD3]'
                          }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 mb-3">
                            <span
                              className={`text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-full ${highlight ? 'bg-[#D7FF3F] text-[#111310]' : 'bg-[#F5F5F0] text-[#526B00]'
                                }`}
                            >
                              {highlight ? 'Được chọn nhiều nhất' : plan.planType}
                            </span>
                            <span className={`text-xs ${highlight ? 'text-[#A8ADA2]' : 'text-[#5E625A]'}`}>
                              {plan.durationDays} ngày
                            </span>
                          </div>

                          <h3 className={`text-lg font-bold mb-1 ${highlight ? 'text-white' : 'text-[#111310]'}`}>
                            {plan.name}
                          </h3>
                          <p className={`text-xs mb-5 ${highlight ? 'text-[#A8ADA2]' : 'text-[#5E625A]'}`}>
                            {plan.description || 'Kích hoạt tự động ngay sau khi thanh toán đơn hàng.'}
                          </p>

                          {planPriceView.instantDiscount > 0 && (
                            <p className={`text-xs line-through mb-0.5 ${highlight ? 'text-[#8A8E85]' : 'text-[#8A8E85]'}`}>
                              Giá trước giảm: {fmtVnd(planPriceView.originalPrice)}
                            </p>
                          )}
                          <div className="flex items-baseline gap-1.5 mb-6">
                            <span className={`text-3xl font-bold ${highlight ? 'text-[#D7FF3F]' : 'text-[#111310]'}`}>
                              {fmtVnd(
                                planPriceView.instantDiscount > 0
                                  ? planPriceView.estimatedAfterPrice
                                  : planPriceView.originalPrice
                              )}
                            </span>
                            <span className={`text-xs ${highlight ? 'text-[#A8ADA2]' : 'text-[#5E625A]'}`}>
                              /{plan.durationDays} ngày
                            </span>
                          </div>

                          <ul className="space-y-2 mb-7">
                            {[
                              plan.sessionCount ? `${plan.sessionCount} buổi tập cùng HLV` : 'Tập luyện không giới hạn khung giờ',
                              'Áp dụng chung Mua nhiều giảm sâu & Voucher',
                              'Tích lũy doanh số lên hạng 👑 Khách hàng VIP',
                              'Quản lý lịch tập & tiến độ ngay trên ứng dụng',
                            ].map((feat) => (
                              <li
                                key={feat}
                                className={`flex items-start gap-2 text-xs md:text-sm ${highlight ? 'text-[#ECEDE6]' : 'text-[#5E625A]'
                                  }`}
                              >
                                <span className={`mt-0.5 ${highlight ? 'text-[#D7FF3F]' : 'text-[#526B00]'}`}>✓</span>
                                <span>{feat}</span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => addPlanToCart(plan, false)}
                            className={`flex-1 font-semibold rounded-lg px-3 py-2.5 text-xs border transition-colors ${highlight
                              ? 'border-white/25 text-[#ECEDE6] hover:bg-white/10'
                              : 'border-[#171A16] text-[#111310] hover:bg-[#F5F5F0]'
                              }`}
                          >
                            {inCart ? '✓ Đã trong giỏ' : '+ Thêm giỏ'}
                          </button>
                          <button
                            type="button"
                            onClick={() => addPlanToCart(plan, true)}
                            className={`flex-1 font-bold rounded-lg px-3 py-2.5 text-xs transition-colors ${highlight
                              ? 'bg-[#D7FF3F] text-[#111310] hover:bg-[#C4E82E]'
                              : 'bg-[#171A16] text-[#ECEDE6] hover:bg-black/80'
                              }`}
                          >
                            Đăng ký ngay
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* =====================================================================
            ĐẶC QUYỀN & TRA CỨU KHÁCH HÀNG VIP — NỀN #F5F5F0
        ===================================================================== */}
            <section id="khach-hang-vip" className="bg-[#F5F5F0] py-16 border-t border-[#DADCD3] scroll-mt-24">
              <div className="max-w-[1280px] mx-auto px-6 md:px-10">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                  {/* Khung Tra cứu KH VIP trực tiếp */}
                  <div className="lg:col-span-5 bg-white border border-[#DADCD3] rounded-2xl p-6 shadow-sm">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#526B00] mb-2">
                      TRA CỨU QUYỀN LỢI THÀNH VIÊN &amp; KH VIP
                    </p>
                    <h2 className="text-2xl font-bold text-[#111310] mb-2">Kiểm tra hạng 👑 Khách hàng VIP</h2>
                    <p className="text-xs text-[#5E625A] mb-5 leading-relaxed">
                      Nhập số điện thoại mua hàng để hệ thống tự động nhận diện hạng VIP, áp chiết khấu trực tiếp vào giỏ
                      hàng và mở khóa mã giảm giá độc quyền <strong className="text-[#111310]">VIP15</strong>.
                    </p>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        checkVipByPhone(vipLookupPhone, false);
                      }}
                      className="flex gap-2 mb-4"
                    >
                      <input
                        type="tel"
                        data-testid="vip-lookup-input"
                        value={vipLookupPhone}
                        onChange={(e) => setVipLookupPhone(e.target.value)}
                        placeholder="Nhập số điện thoại (VD: 0901234567)..."
                        className="flex-1 bg-[#F5F5F0] border border-[#DADCD3] rounded-xl px-3.5 py-2.5 text-sm text-[#111310] focus:outline-none focus:border-[#171A16]"
                      />
                      <button
                        type="submit"
                        data-testid="vip-lookup-submit"
                        disabled={vipChecking}
                        className="bg-[#171A16] hover:bg-black text-[#D7FF3F] font-bold px-4 py-2.5 rounded-xl text-xs whitespace-nowrap transition-colors"
                      >
                        {vipChecking ? 'Đang tra...' : 'Kiểm tra VIP'}
                      </button>
                    </form>

                    {vipInfo && (
                      <div
                        data-testid="vip-lookup-result"
                        className={`rounded-xl p-4 border ${vipInfo.vip?.isVip ? 'bg-[#171A16] border-[#D7FF3F] text-white' : 'bg-[#F5F5F0] border-[#DADCD3]'
                          }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <div>
                            <p className="text-xs opacity-80">
                              {vipInfo.found ? `Khách hàng: ${vipInfo.fullName}` : 'Khách hàng mới'}
                            </p>
                            <p
                              className={`text-base font-extrabold ${vipInfo.vip?.isVip ? 'text-[#D7FF3F]' : 'text-[#111310]'
                                }`}
                            >
                              {vipInfo.vip?.isVip ? `👑 ${vipInfo.vip.vipLabel}` : vipInfo.vip?.vipLabel || 'Thành viên Mới'}
                            </p>
                          </div>
                          {vipInfo.vip?.isVip && (
                            <span className="bg-[#D7FF3F] text-[#111310] text-xs font-black px-3 py-1 rounded-full">
                              Giảm tự động -{vipInfo.vip.vipDiscountPercent}%
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-3 text-xs mt-3 pt-3 border-t border-current/10">
                          <div>
                            <span className="opacity-70 block">Chi tiêu tích lũy</span>
                            <strong className="text-sm">{fmtVnd(vipInfo.vip?.netSpent)}</strong>
                          </div>
                          <div>
                            <span className="opacity-70 block">Số đơn hoàn tất</span>
                            <strong className="text-sm">{vipInfo.vip?.paidOrders || 0} đơn</strong>
                          </div>
                        </div>

                        {!vipInfo.vip?.isVip && (
                          <p className="text-[11px] text-[#526B00] font-semibold mt-3">
                            Mua thêm {fmtVnd(vipInfo.vip?.amountToVip)} để chính thức lên hạng 👑 Khách hàng VIP (-5% mọi
                            đơn)!
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* 3 Cấp bậc quyền lợi VIP */}
                  <div className="lg:col-span-7">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#526B00] mb-2">
                      CHÍNH SÁCH HẠNG THÀNH VIÊN MINH BẠCH
                    </p>
                    <h3 className="text-2xl md:text-3xl font-bold text-[#111310] mb-6">
                      Mua sắm tích lũy — Quyền lợi tăng dần
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      {[
                        {
                          tier: 'Thành viên & Hạng Bạc',
                          cond: 'Dưới 5.000.000 ₫',
                          perk1: 'Áp dụng Mua 1 Triệu giảm 100K',
                          perk2: 'Sử dụng toàn bộ Voucher công khai',
                          perk3: 'Từ 2.000.000 ₫ lên Thành viên Bạc',
                          dark: false,
                        },
                        {
                          tier: '👑 Vàng VIP',
                          cond: 'Từ 5.000.000 ₫ (hoặc Đặc cách)',
                          perk1: 'Giảm tự động 5% trên mọi đơn hàng',
                          perk2: 'Mở khóa Voucher độc quyền VIP15 (-15%)',
                          perk3: 'Cộng dồn cùng Mua nhiều giảm sâu',
                          dark: true,
                        },
                        {
                          tier: '👑 Kim Cương VVIP',
                          cond: 'Tích lũy từ 15.000.000 ₫',
                          perk1: 'Giảm tự động 8% trên mọi đơn hàng',
                          perk2: 'Ưu tiên giữ suất lớp & quà tặng định kỳ',
                          perk3: 'Hưởng trọn 3 tầng ưu đãi cao nhất',
                          dark: false,
                        },
                      ].map((t) => (
                        <div
                          key={t.tier}
                          className={`rounded-2xl p-5 border ${t.dark ? 'bg-[#171A16] border-[#D7FF3F] text-white' : 'bg-white border-[#DADCD3]'
                            }`}
                        >
                          <span
                            className={`inline-block text-[10px] font-bold px-2.5 py-0.5 rounded-full mb-3 ${t.dark ? 'bg-[#D7FF3F] text-[#111310]' : 'bg-[#ECEDE6] text-[#526B00]'
                              }`}
                          >
                            {t.cond}
                          </span>
                          <h4 className={`text-base font-bold mb-3 ${t.dark ? 'text-[#D7FF3F]' : 'text-[#111310]'}`}>
                            {t.tier}
                          </h4>
                          <ul className={`space-y-2 text-xs ${t.dark ? 'text-[#ECEDE6]' : 'text-[#5E625A]'}`}>
                            <li>✓ {t.perk1}</li>
                            <li>✓ {t.perk2}</li>
                            <li>✓ {t.perk3}</li>
                          </ul>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* =====================================================================
            CÂU HỎI THƯỜNG GẶP KHI MUA HÀNG — GIỮ FORMAT FAQ GỐC CỦA FITOS
        ===================================================================== */}
            <section className="bg-white py-16 border-t border-[#DADCD3]">
              <div className="max-w-[1280px] mx-auto px-6 md:px-10">
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#526B00] mb-2.5">
                  HƯỚNG DẪN &amp; CÂU HỎI THƯỜNG GẶP
                </p>
                <h2 className="text-[30px] md:text-[36px] font-bold text-[#111310] mb-10">
                  Mua sắm tiện lợi, rõ ràng từng khoản giảm
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 max-w-5xl">
                  {SHOPPING_FAQS.map((f) => (
                    <div key={f.q} className="bg-[#F5F5F0] border border-[#DADCD3]/60 rounded-xl p-5">
                      <h3 className="text-sm font-bold text-[#111310] mb-2">{f.q}</h3>
                      <p className="text-xs md:text-sm text-[#5E625A] leading-relaxed">{f.a}</p>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* =====================================================================
            DARK CTA CUỐI TRANG — GIỮ NGUYÊN MÀU #171A16 & #D7FF3F
        ===================================================================== */}
            <section className="bg-[#171A16] py-16">
              <div className="max-w-[1280px] mx-auto px-6 md:px-10 text-center">
                <h2 className="text-[30px] md:text-[38px] font-bold text-white mb-3">
                  Sẵn sàng chốt đơn ưu đãi cùng FITOS?
                </h2>
                <p className="text-sm md:text-base text-[#A8ADA2] max-w-xl mx-auto mb-7">
                  Kiểm tra giỏ hàng để xem chi tiết Giá trước giảm, Khuyến mãi bậc thang, Ưu đãi VIP và Giá thanh toán sau
                  cùng.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-4">
                  <button
                    type="button"
                    onClick={() => setCartOpen(true)}
                    className="bg-[#D7FF3F] text-[#111310] font-semibold rounded-lg px-6 py-3 text-sm hover:bg-[#C4E82E] transition-colors"
                  >
                    Mở giỏ hàng &amp; Thanh toán ({cartItemCount})
                  </button>
                  {user ? (
                    <button
                      type="button"
                      onClick={() => switchHubTab('book')}
                      className="border border-white/20 text-[#ECEDE6] font-semibold rounded-lg px-6 py-3 text-sm hover:bg-white/5 transition-colors"
                    >
                      Đặt lịch tập luyện ngay
                    </button>
                  ) : (
                    <Link
                      href="/login?portal=customer"
                      className="border border-white/20 text-[#ECEDE6] font-semibold rounded-lg px-6 py-3 text-sm hover:bg-white/5 transition-colors"
                    >
                      Đăng nhập tài khoản Khách hàng
                    </Link>
                  )}
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      <Footer />

      {/* =====================================================================
          THANH TÓM TẮT GIỎ HÀNG NỔI KIỂU SHOPEE KHI CÓ HÀNG TRONG GIỎ
      ===================================================================== */}
      {cart.length > 0 && !cartOpen && (
        <div className="fixed bottom-4 left-4 right-4 z-30 pointer-events-none">
          <div className="max-w-[1024px] mx-auto bg-[#171A16] text-[#ECEDE6] border border-[#D7FF3F] rounded-2xl px-4 md:px-6 py-3.5 shadow-2xl pointer-events-auto flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="text-xs md:text-sm text-center sm:text-left">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <span className="bg-[#D7FF3F] text-[#111310] font-extrabold text-xs px-2.5 py-0.5 rounded-full">
                  {cartItemCount} món
                </span>
                {displayTotalDiscount > 0 && (
                  <span className="text-[#8A8E85] line-through text-xs">
                    Trước giảm: {fmtVnd(displayOriginalAmount)}
                  </span>
                )}
                <span className="font-extrabold text-[#D7FF3F] text-base">
                  Sau giảm: {fmtVnd(displayFinalAmount)}
                </span>
                {displayTotalDiscount > 0 && (
                  <span className="text-[11px] bg-white/10 text-[#D7FF3F] px-2 py-0.5 rounded font-semibold">
                    Tiết kiệm {fmtVnd(displayTotalDiscount)}
                  </span>
                )}
              </div>
              {canUnlockMoreStep && (
                <p className="text-[11px] text-[#A8ADA2] mt-1">
                  ⚡ Mua thêm <strong className="text-[#D7FF3F]">{fmtVnd(amountToNextStep)}</strong> để được giảm tự
                  động thêm <strong className="text-[#D7FF3F]">{fmtVnd(stepReward)}</strong>!
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setCheckoutError(null);
                setCartOpen(true);
              }}
              className="bg-[#D7FF3F] hover:bg-[#C4E82E] text-[#111310] font-extrabold rounded-xl px-5 py-2.5 text-xs md:text-sm whitespace-nowrap transition-colors"
            >
              Mua hàng &amp; Áp Voucher →
            </button>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL XEM NHANH CHI TIẾT SẢN PHẨM KIỂU SHOPEE
      ===================================================================== */}
      {quickViewProduct && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setQuickViewProduct(null)}
        >
          <div
            className="bg-white border border-[#DADCD3] rounded-2xl max-w-2xl w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="grid grid-cols-1 md:grid-cols-2">
              <div className="bg-[#ECEDE6] min-h-[260px] flex items-center justify-center relative">
                {resolveImageUrl(quickViewProduct.imageUrl) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={resolveImageUrl(quickViewProduct.imageUrl)!}
                    alt={quickViewProduct.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="text-6xl">{categoryIcon(quickViewProduct.categoryName || '')}</span>
                )}
                <span className="absolute top-3 left-3 bg-[#171A16] text-[#D7FF3F] text-[10px] font-extrabold px-2.5 py-1 rounded">
                  FITOS Mall Chính Hãng
                </span>
              </div>

              <div className="p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#526B00]">
                      {quickViewProduct.categoryName || 'Sản phẩm'} · Mã {quickViewProduct.sku}
                    </span>
                    <button
                      type="button"
                      onClick={() => setQuickViewProduct(null)}
                      className="text-sm text-[#5E625A] hover:text-[#111310] font-bold"
                    >
                      ✕
                    </button>
                  </div>

                  <h3 className="text-xl font-bold text-[#111310] mb-2">{quickViewProduct.name}</h3>
                  <p className="text-xs text-[#5E625A] leading-relaxed mb-4">
                    {quickViewProduct.description ||
                      'Sản phẩm chính hãng phân phối tại hệ thống FITOS Studio, kiểm định nguồn gốc rõ ràng.'}
                  </p>

                  {(() => {
                    const pv = getCardPriceDisplay(Number(quickViewProduct.sellPrice) * quickViewQty, {
                      productId: quickViewProduct.id,
                      categoryId: quickViewProduct.categoryId,
                      quantity: quickViewQty,
                    });
                    return (
                      <div className="bg-[#F5F5F0] border border-[#DADCD3] rounded-xl p-3.5 mb-4">
                        {pv.instantDiscount > 0 && (
                          <p className="text-xs text-[#8A8E85] line-through">
                            Giá trước giảm ({quickViewQty} {quickViewProduct.unitLabel}): {fmtVnd(pv.originalPrice)}
                          </p>
                        )}
                        <p className="text-2xl font-extrabold text-[#111310]">
                          {fmtVnd(pv.instantDiscount > 0 ? pv.estimatedAfterPrice : pv.originalPrice)}
                        </p>
                        <p className="text-[11px] text-[#526B00] font-semibold mt-1">
                          ⚡ Đơn từ 1.000.000 ₫ tự động giảm 100.000 ₫ · Cộng dồn thêm Voucher ở bước Thanh toán
                        </p>
                      </div>
                    );
                  })()}

                  <div className="flex items-center justify-between mb-5">
                    <span className="text-xs font-semibold text-[#5E625A]">
                      Số lượng (Tồn kho: {quickViewProduct.stockQuantity} {quickViewProduct.unitLabel})
                    </span>
                    <div className="inline-flex items-center border border-[#DADCD3] rounded-lg overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setQuickViewQty((q) => Math.max(1, q - 1))}
                        className="px-3 py-1 bg-[#F5F5F0] font-bold text-sm"
                      >
                        −
                      </button>
                      <span className="px-4 py-1 text-sm font-bold">{quickViewQty}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setQuickViewQty((q) =>
                            Math.min(
                              quickViewProduct.trackInventory ? Math.max(1, quickViewProduct.stockQuantity) : 99,
                              q + 1
                            )
                          )
                        }
                        className="px-3 py-1 bg-[#F5F5F0] font-bold text-sm"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex gap-2.5">
                  <button
                    type="button"
                    disabled={quickViewProduct.outOfStock}
                    onClick={() => {
                      addProductToCart(quickViewProduct, quickViewQty, false);
                      setQuickViewProduct(null);
                    }}
                    className="flex-1 border border-[#171A16] text-[#111310] font-bold py-2.5 rounded-xl text-xs hover:bg-[#F5F5F0]"
                  >
                    + Thêm vào giỏ
                  </button>
                  <button
                    type="button"
                    disabled={quickViewProduct.outOfStock}
                    onClick={() => {
                      addProductToCart(quickViewProduct, quickViewQty, true);
                      setQuickViewProduct(null);
                    }}
                    className="flex-1 bg-[#D7FF3F] hover:bg-[#C4E82E] text-[#111310] font-extrabold py-2.5 rounded-xl text-xs"
                  >
                    Mua ngay
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          DRAWER GIỎ HÀNG & THANH TOÁN KIỂU SHOPEE (HIỆN RÕ GIÁ TRƯỚC & SAU GIẢM + KH VIP)
      ===================================================================== */}
      {cartOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex justify-end"
          onClick={() => setCartOpen(false)}
        >
          <div
            data-testid="storefront-cart-drawer"
            className="w-full max-w-xl bg-[#F5F5F0] h-full flex flex-col shadow-2xl border-l border-[#DADCD3]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header Drawer */}
            <div className="bg-[#171A16] text-[#ECEDE6] px-6 py-4 flex items-center justify-between border-b border-white/10">
              <div>
                <h2 className="text-base font-bold flex items-center gap-2">
                  <span>🛒 Giỏ hàng &amp; Thanh toán FITOS</span>
                  <span className="bg-[#D7FF3F] text-[#111310] text-xs font-extrabold px-2 py-0.5 rounded-full">
                    {cartItemCount}
                  </span>
                </h2>
                <p className="text-[11px] text-[#A8ADA2] mt-0.5">
                  Tự động tính Mua nhiều giảm sâu + 👑 KH VIP + Voucher
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white text-sm font-bold"
              >
                ✕
              </button>
            </div>

            {/* Nội dung cuộn */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {cart.length === 0 ? (
                <div className="bg-white border border-[#DADCD3] rounded-2xl p-10 text-center">
                  <p className="text-3xl mb-2">🛍️</p>
                  <p className="text-base font-bold text-[#111310] mb-1">Giỏ hàng của bạn đang trống</p>
                  <p className="text-xs text-[#5E625A] mb-5">
                    Hãy chọn sản phẩm hoặc gói tập để nhận ưu đãi cứ 1.000.000 ₫ giảm ngay 100.000 ₫!
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setCartOpen(false);
                      scrollToSection('san-pham');
                    }}
                    className="bg-[#D7FF3F] text-[#111310] font-bold px-5 py-2.5 rounded-xl text-xs"
                  >
                    Tiếp tục mua sắm
                  </button>
                </div>
              ) : (
                <form id="storefront-checkout-form" onSubmit={handleCheckout} className="space-y-5">
                  {/* Thanh tiến độ Mua nhiều giảm sâu ngay đầu giỏ hàng */}
                  <div className="bg-[#171A16] text-white rounded-xl p-3.5 border border-[#D7FF3F]/50">
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="font-bold text-[#D7FF3F]">
                        ⚡ Khuyến mãi bậc thang ({activeStepPromo?.code || 'MUA1TR'})
                      </span>
                      {currentStepsAchieved > 0 ? (
                        <span className="bg-[#D7FF3F] text-[#111310] font-extrabold px-2 py-0.5 rounded text-[11px]">
                          Đã giảm tự động -{fmtVnd(Math.min(stepCap, currentStepsAchieved * stepReward))}
                        </span>
                      ) : (
                        <span className="text-[#A8ADA2] text-[11px]">Mốc 1.000.000 ₫ giảm 100.000 ₫</span>
                      )}
                    </div>
                    {canUnlockMoreStep ? (
                      <p className="text-[11px] text-[#ECEDE6]">
                        Mua thêm <strong className="text-[#D7FF3F]">{fmtVnd(amountToNextStep)}</strong> nữa để được trừ
                        thêm <strong className="text-[#D7FF3F]">{fmtVnd(stepReward)}</strong>!
                      </p>
                    ) : (
                      <p className="text-[11px] text-[#D7FF3F]">
                        🎉 Tuyệt vời! Giỏ hàng đã đạt mức giảm tự động tối đa {fmtVnd(stepCap)}.
                      </p>
                    )}
                  </div>

                  {/* Danh sách món trong giỏ */}
                  <div className="bg-white border border-[#DADCD3] rounded-2xl divide-y divide-[#ECEDE6]">
                    {cart.map((item) => {
                      const img = resolveImageUrl(item.imageUrl);
                      return (
                        <div key={item.key} className="p-3.5 flex items-center gap-3">
                          <div className="w-14 h-14 rounded-xl bg-[#ECEDE6] overflow-hidden flex-shrink-0 flex items-center justify-center">
                            {img ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={img} alt={item.name} className="w-full h-full object-cover" />
                            ) : (
                              <span className="text-xl">{item.itemType === 'PLAN' ? '🎫' : '📦'}</span>
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-bold text-[#111310] truncate">{item.name}</p>
                            <p className="text-[11px] text-[#5E625A]">{item.subtitle}</p>
                            <p className="text-xs font-extrabold text-[#526B00] mt-0.5">
                              {fmtVnd(item.unitPrice)} × {item.quantity} = {fmtVnd(item.unitPrice * item.quantity)}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {item.itemType === 'PRODUCT' && (
                              <div className="inline-flex items-center border border-[#DADCD3] rounded-lg overflow-hidden">
                                <button
                                  type="button"
                                  onClick={() => updateCartQuantity(item.key, -1)}
                                  className="px-2 py-1 bg-[#F5F5F0] text-xs font-bold"
                                >
                                  −
                                </button>
                                <span className="px-2.5 py-1 text-xs font-bold">{item.quantity}</span>
                                <button
                                  type="button"
                                  onClick={() => updateCartQuantity(item.key, 1)}
                                  className="px-2 py-1 bg-[#F5F5F0] text-xs font-bold"
                                >
                                  +
                                </button>
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={() => removeCartItem(item.key)}
                              className="text-xs text-[#8A8E85] hover:text-red-600 px-1.5 py-1"
                              title="Xoá khỏi giỏ"
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Khung Chọn / Nhập Mã Voucher kiểu Shopee */}
                  <div className="bg-white border border-[#DADCD3] rounded-2xl p-4">
                    <div className="flex items-center justify-between mb-2.5">
                      <span className="text-xs font-bold text-[#111310]">🎟️ FITOS Voucher</span>
                      {appliedVoucherCode && (
                        <span className="text-[11px] font-bold text-[#526B00]">
                          Đang chọn: {appliedVoucherCode}
                        </span>
                      )}
                    </div>
                    <div className="flex gap-2 mb-3">
                      <input
                        type="text"
                        data-testid="drawer-voucher-input"
                        value={voucherInput}
                        onChange={(e) => setVoucherInput(e.target.value.toUpperCase())}
                        placeholder="Nhập mã giảm giá (VD: FITOS10, FITOS20, VIP15)..."
                        className="flex-1 bg-[#F5F5F0] border border-[#DADCD3] rounded-lg px-3 py-2 text-xs font-semibold uppercase focus:outline-none focus:border-[#171A16]"
                      />
                      <button
                        type="button"
                        data-testid="drawer-voucher-apply"
                        onClick={() => setAppliedVoucherCode(voucherInput.trim().toUpperCase())}
                        className="bg-[#171A16] text-[#D7FF3F] font-bold px-4 py-2 rounded-lg text-xs"
                      >
                        Áp dụng
                      </button>
                    </div>

                    {/* Danh sách voucher khả dụng từ server preview */}
                    {pricingPreview?.availableVouchers && pricingPreview.availableVouchers.length > 0 && (
                      <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                        {pricingPreview.availableVouchers
                          .filter((v: AvailableVoucherDto) => !v.autoApply)
                          .map((v: AvailableVoucherDto) => {
                            const active = appliedVoucherCode === v.code;
                            return (
                              <div
                                key={v.id}
                                className={`flex items-center justify-between gap-2 p-2 rounded-lg border text-xs ${active
                                  ? 'bg-[#D7FF3F]/25 border-[#171A16]'
                                  : v.eligible
                                    ? 'bg-[#F5F5F0] border-[#DADCD3]'
                                    : 'bg-[#F5F5F0]/60 border-[#ECEDE6] opacity-65'
                                  }`}
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-extrabold text-[#111310]">{v.code}</span>
                                    {v.vipOnly && <span className="text-[10px]">👑</span>}
                                    {v.eligible && v.estimatedDiscount > 0 && (
                                      <span className="text-[10px] font-bold text-[#526B00]">
                                        (Giảm {fmtVnd(v.estimatedDiscount)})
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[11px] text-[#5E625A] truncate">
                                    {v.eligible ? v.ruleSummary : v.ineligibleReason || v.ruleSummary}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  disabled={!v.eligible}
                                  onClick={() => {
                                    if (active) {
                                      setAppliedVoucherCode('');
                                      setVoucherInput('');
                                    } else {
                                      setVoucherInput(v.code);
                                      setAppliedVoucherCode(v.code);
                                    }
                                  }}
                                  className={`px-2.5 py-1 rounded text-[11px] font-bold whitespace-nowrap ${active
                                    ? 'bg-[#171A16] text-[#D7FF3F]'
                                    : 'bg-[#D7FF3F] text-[#111310] disabled:opacity-40'
                                    }`}
                                >
                                  {active ? 'Bỏ chọn' : 'Dùng mã'}
                                </button>
                              </div>
                            );
                          })}
                      </div>
                    )}
                  </div>

                  {/* Thông tin người mua & Nhận diện KH VIP */}
                  <div className="bg-white border border-[#DADCD3] rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#111310]">👤 Thông tin nhận hàng &amp; KH VIP</span>
                      {effectiveVip?.isVip && (
                        <span
                          data-testid="drawer-vip-pill"
                          className="bg-[#171A16] text-[#D7FF3F] text-[11px] font-extrabold px-2.5 py-0.5 rounded-full"
                        >
                          👑 {effectiveVip.vipLabel} (-{effectiveVip.vipDiscountPercent}%)
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#5E625A] mb-1">
                          Số điện thoại * (tự kiểm tra VIP)
                        </label>
                        <div className="flex gap-1.5">
                          <input
                            type="tel"
                            required
                            data-testid="checkout-phone-input"
                            value={customerPhone}
                            onChange={(e) => setCustomerPhone(e.target.value)}
                            onBlur={() => {
                              if (customerPhone.trim().length >= 8) {
                                checkVipByPhone(customerPhone, true);
                              }
                            }}
                            placeholder="0901234567"
                            className="w-full bg-[#F5F5F0] border border-[#DADCD3] rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none focus:border-[#171A16]"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-[#5E625A] mb-1">
                          Họ và tên người nhận *
                        </label>
                        <input
                          type="text"
                          required
                          data-testid="checkout-name-input"
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          placeholder="Nguyễn Văn A"
                          className="w-full bg-[#F5F5F0] border border-[#DADCD3] rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none focus:border-[#171A16]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        value={customerAddress}
                        onChange={(e) => setCustomerAddress(e.target.value)}
                        placeholder="Địa chỉ giao hàng (hoặc nhận tại Studio)"
                        className="bg-[#F5F5F0] border border-[#DADCD3] rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-[#171A16]"
                      />
                      <select
                        value={paymentMethod}
                        onChange={(e) => setPaymentMethod(e.target.value)}
                        className="bg-[#F5F5F0] border border-[#DADCD3] rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none focus:border-[#171A16]"
                      >
                        {PAYMENT_METHODS.map((pm) => (
                          <option key={pm.value} value={pm.value}>
                            Thanh toán: {pm.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <input
                      type="text"
                      value={orderNotes}
                      onChange={(e) => setOrderNotes(e.target.value)}
                      placeholder="Ghi chú đơn hàng (khung giờ giao, hương vị...)"
                      className="w-full bg-[#F5F5F0] border border-[#DADCD3] rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-[#171A16]"
                    />
                  </div>

                  {/* ===========================================================
                      BẢNG CHI TIẾT GIÁ TRƯỚC GIẢM & GIÁ SAU GIẢM MINH BẠCH
                  =========================================================== */}
                  <div
                    data-testid="checkout-pricing-box"
                    className="bg-white border-2 border-[#171A16] rounded-2xl p-4 space-y-2.5"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#5E625A]">Giá trước giảm (Tạm tính):</span>
                      <span
                        data-testid="price-before-discount"
                        className={`font-bold ${displayTotalDiscount > 0 ? 'line-through text-[#8A8E85]' : 'text-[#111310]'
                          }`}
                      >
                        {fmtVnd(displayOriginalAmount)}
                      </span>
                    </div>

                    {/* Chi tiết từng khoản giảm từ Server */}
                    {pricingPreview?.breakdown && pricingPreview.breakdown.length > 0 ? (
                      <div className="space-y-1.5 py-2 border-y border-dashed border-[#DADCD3]">
                        {pricingPreview.breakdown.map((b, i) => (
                          <div key={`${b.code}-${i}`} className="flex items-center justify-between text-xs">
                            <span className="text-[#526B00] font-medium">{b.label}</span>
                            <span className="font-bold text-[#526B00]">−{fmtVnd(b.amount)}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-[#8A8E85] py-1 border-y border-dashed border-[#ECEDE6]">
                        Chưa áp dụng khoản giảm giá nào (Đơn từ 1.000.000 ₫ tự động giảm 100.000 ₫).
                      </p>
                    )}

                    {displayTotalDiscount > 0 && (
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-[#526B00]">Tổng tiền được giảm:</span>
                        <span className="bg-[#D7FF3F] text-[#111310] font-extrabold px-2 py-0.5 rounded">
                          −{fmtVnd(displayTotalDiscount)}
                        </span>
                      </div>
                    )}

                    <div className="flex items-baseline justify-between pt-1">
                      <span className="text-sm font-extrabold text-[#111310]">Giá sau giảm (Thanh toán):</span>
                      <span data-testid="price-after-discount" className="text-2xl font-black text-[#111310]">
                        {previewLoading ? '...' : fmtVnd(displayFinalAmount)}
                      </span>
                    </div>
                  </div>

                  {checkoutError && (
                    <div className="bg-red-50 border border-red-300 text-red-700 rounded-xl p-3 text-xs font-semibold">
                      {checkoutError}
                    </div>
                  )}
                </form>
              )}
            </div>

            {/* Footer nút Đặt mua ngay */}
            {cart.length > 0 && (
              <div className="bg-white border-t border-[#DADCD3] p-4 flex items-center justify-between gap-4">
                <div>
                  <span className="text-[11px] text-[#5E625A] block">Tổng thanh toán sau giảm</span>
                  <span className="text-lg font-black text-[#111310]">{fmtVnd(displayFinalAmount)}</span>
                </div>
                <button
                  type="submit"
                  form="storefront-checkout-form"
                  data-testid="checkout-submit-button"
                  disabled={submittingOrder}
                  className="bg-[#D7FF3F] hover:bg-[#C4E82E] text-[#111310] font-extrabold rounded-xl px-6 py-3 text-sm transition-colors disabled:opacity-50"
                >
                  {submittingOrder ? 'Đang xử lý đơn...' : 'Đặt mua ngay →'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL BIÊN LAI XÁC NHẬN ĐẶT HÀNG THÀNH CÔNG
      ===================================================================== */}
      {completedOrder && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setCompletedOrder(null)}
        >
          <div
            data-testid="order-success-modal"
            className="bg-white border border-[#DADCD3] rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#171A16] text-white p-6 text-center border-b border-white/10">
              <div className="w-12 h-12 rounded-full bg-[#D7FF3F] text-[#111310] font-black text-xl flex items-center justify-center mx-auto mb-3">
                ✓
              </div>
              <h3 className="text-xl font-bold">Đặt hàng thành công!</h3>
              <p className="text-xs text-[#D7FF3F] font-semibold mt-1">
                Mã đơn hàng: {completedOrder.orderReference}
              </p>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <div className="flex items-center justify-between bg-[#F5F5F0] rounded-xl p-3">
                <div>
                  <p className="text-[#5E625A]">Khách hàng</p>
                  <p className="font-bold text-sm text-[#111310]">
                    {completedOrder.customerName} ({completedOrder.customerPhone})
                  </p>
                  {completedOrder.shippingAddress && (
                    <p className="text-xs text-[#5E625A] mt-0.5">
                      📍 Địa chỉ nhận hàng: <span className="font-semibold text-[#111310]">{completedOrder.shippingAddress}</span>
                    </p>
                  )}
                </div>
                {completedOrder.customerIsVip && (
                  <span className="bg-[#171A16] text-[#D7FF3F] font-extrabold px-3 py-1 rounded-full">
                    👑 {completedOrder.customerVipLabel || 'KH VIP'}
                  </span>
                )}
              </div>

              <div className="divide-y divide-[#ECEDE6] max-h-44 overflow-y-auto">
                {(completedOrder.items || []).map((it) => (
                  <div key={it.id} className="py-2 flex justify-between gap-2">
                    <span className="text-[#111310] font-medium">
                      {it.itemName} × {it.quantity}
                    </span>
                    <span className="font-bold text-[#111310]">{fmtVnd(it.totalPrice)}</span>
                  </div>
                ))}
              </div>

              <OrderDiscountSummary
                subtotalAmount={Number(completedOrder.subtotalAmount)}
                discountAmount={Number(completedOrder.discountAmount)}
                totalAmount={Number(completedOrder.totalAmount)}
                discountReason={completedOrder.discountReason}
                discountCode={completedOrder.discountCode}
              />

              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    const ord = completedOrder;
                    setCompletedOrder(null);
                    openOrderHistoryModal(ord);
                  }}
                  className="flex-1 border border-[#171A16] text-[#111310] hover:bg-[#F5F5F0] font-bold py-3 rounded-xl text-xs"
                >
                  🧾 Xem lịch sử mua hàng
                </button>
                <button
                  type="button"
                  onClick={() => setCompletedOrder(null)}
                  className="flex-1 bg-[#D7FF3F] hover:bg-[#C4E82E] text-[#111310] font-extrabold py-3 rounded-xl text-xs"
                >
                  Tiếp tục mua sắm
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Lịch sử mua hàng & Chi tiết Nhân viên xác nhận */}
      <CustomerOrderHistoryModal
        isOpen={historyModalOpen}
        onClose={() => setHistoryModalOpen(false)}
        orders={recentOrders}
        initialOrder={historySelectedOrder}
        lookupPhone={customerPhone}
        isLoggedIn={Boolean(user)}
        loading={historyLoading}
        onLookupByPhone={(ph) => {
          if (user) {
            void refreshCustomerOrderHistory();
            return;
          }
          setCustomerPhone(ph);
          try {
            localStorage.setItem(PHONE_STORAGE_KEY, ph.trim());
          } catch {
            // ignore
          }
          void refreshCustomerOrderHistory(ph);
        }}
      />
    </div>
  );
}
