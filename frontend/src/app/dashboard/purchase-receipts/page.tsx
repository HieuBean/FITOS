'use client';

import { useCallback, useEffect, useState } from 'react';
import RoleGuard from '@/components/RoleGuard';
import PurchaseReceiptsPanel from '@/components/PurchaseReceiptsPanel';
import { type ProductDto, searchProducts } from '@/lib/retailApi';

export default function PurchaseReceiptsStandalonePage() {
  return (
    <RoleGuard allowedRoles={['RECEPTIONIST', 'MANAGER']}>
      <PurchaseReceiptsWorkspace />
    </RoleGuard>
  );
}

function PurchaseReceiptsWorkspace() {
  const [products, setProducts] = useState<ProductDto[]>([]);
  const [loading, setLoading] = useState(true);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    try {
      const first = await searchProducts({ activeOnly: false, size: 100, page: 0 });
      const all = [...first.content];
      for (let p = 1; p < first.totalPages; p += 1) {
        const next = await searchProducts({ activeOnly: false, size: 100, page: p });
        all.push(...next.content);
      }
      setProducts(all);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  return (
    <div className="min-h-screen bg-[#F5F5F0]">
      <header className="bg-white border-b border-[#DADCD3] px-4 sm:px-8 py-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#526B00] mb-1">
          NHẬP KHO &amp; CHỨNG TỪ
        </p>
        <h1 className="text-2xl font-black text-[#111310]">Quản lý Phiếu nhập hàng</h1>
        <p className="text-sm text-[#5E625A] mt-1">
          Lập phiếu nhập từ nhà cung cấp, lưu thông tin nhân viên chịu trách nhiệm vào hệ thống và xác nhận tăng tồn kho.
        </p>
      </header>

      <main className="p-4 sm:p-8">
        {loading ? (
          <div className="h-48 rounded-2xl bg-white border border-[#DADCD3] animate-pulse" />
        ) : (
          <PurchaseReceiptsPanel products={products} onConfirmed={loadProducts} />
        )}
      </main>
    </div>
  );
}
