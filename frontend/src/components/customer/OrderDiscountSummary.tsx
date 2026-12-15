'use client';

interface OrderDiscountSummaryProps {
  subtotalAmount: number;
  discountAmount: number;
  totalAmount: number;
  discountReason?: string | null;
  discountCode?: string | null;
  subtotalLabel?: string;
  totalLabel?: string;
}

interface ParsedDiscountLine {
  label: string;
  amountText: string | null;
}

const formatVnd = (value: number) =>
  `${Math.round(Number(value || 0)).toLocaleString('vi-VN')} ₫`;

function parseDiscountReasonLines(
  reason?: string | null,
  fallbackCode?: string | null,
): ParsedDiscountLine[] {
  const raw = (reason || '').trim();
  if (!raw) {
    return fallbackCode
      ? [{ label: `Mã khuyến mãi ${fallbackCode}`, amountText: null }]
      : [];
  }

  return raw
    .split(/\s+\+\s+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      // Match trailing amount like "(-42.000đ)" or "(-30.240 ₫)"
      const match = part.match(/\s*\(([−-]\s?[\d.,]+\s?[đ₫])\)\s*$/i);
      if (match) {
        const label = part.slice(0, match.index).trim();
        const normalizedAmount = match[1]
          .replace(/^-/, '−')
          .replace(/\s*[đ₫]$/i, ' ₫');
        return { label: label || part, amountText: normalizedAmount };
      }
      return { label: part, amountText: null };
    });
}

export default function OrderDiscountSummary({
  subtotalAmount,
  discountAmount,
  totalAmount,
  discountReason,
  discountCode,
  subtotalLabel = 'Giá trước giảm:',
  totalLabel = 'Giá sau giảm (Tổng đơn):',
}: OrderDiscountSummaryProps) {
  const hasDiscount = Number(discountAmount) > 0;
  const lines = hasDiscount
    ? parseDiscountReasonLines(discountReason, discountCode)
    : [];

  return (
    <div
      data-testid="order-discount-summary"
      className="bg-[#F5F5F0] border border-[#DADCD3] rounded-xl p-3.5 space-y-2 text-xs"
    >
      {/* Giá trước giảm */}
      <div className="flex items-center justify-between gap-3">
        <span className="text-[#5E625A]">{subtotalLabel}</span>
        <span
          className={`shrink-0 whitespace-nowrap tabular-nums ${
            hasDiscount
              ? 'line-through text-[#8A8E85]'
              : 'font-bold text-[#111310]'
          }`}
        >
          {formatVnd(subtotalAmount)}
        </span>
      </div>

      {/* Chi tiết từng khuyến mãi & Tổng tiền đã giảm */}
      {hasDiscount && (
        <div className="pt-2 border-t border-dashed border-[#DADCD3] space-y-1.5">
          {lines.length > 0 && (
            <div className="space-y-1">
              <p className="text-[11px] font-semibold text-[#5E625A]">
                Khuyến mãi đã áp dụng:
              </p>
              {lines.map((item, idx) => (
                <div
                  key={`${item.label}-${idx}`}
                  data-testid="discount-breakdown-row"
                  className="flex items-start justify-between gap-3 pl-2 text-[#3F5300]"
                >
                  <span className="leading-snug flex items-start gap-1.5 min-w-0">
                    <span className="text-[#657F00] font-bold shrink-0">•</span>
                    <span>{item.label}</span>
                  </span>
                  {item.amountText && (
                    <span className="shrink-0 whitespace-nowrap font-semibold tabular-nums">
                      {item.amountText}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pt-1 text-[#526B00] font-bold">
            <span>Tổng tiền đã giảm:</span>
            <span className="shrink-0 whitespace-nowrap tabular-nums">
              −{formatVnd(discountAmount)}
            </span>
          </div>
        </div>
      )}

      {/* Giá sau giảm */}
      <div className="flex items-center justify-between gap-3 text-base font-black text-[#111310] pt-2 border-t border-[#DADCD3]">
        <span>{totalLabel}</span>
        <span className="shrink-0 whitespace-nowrap tabular-nums">
          {formatVnd(totalAmount)}
        </span>
      </div>
    </div>
  );
}
