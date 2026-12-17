'use client';

import { useMemo, useState } from 'react';
import { formatCurrency } from '@/lib/contracts';

export type ProductMatrixRow = {
  id: number | null;
  name: string;
  values: number[];
  total: number;
};

export type ProductMatrix = {
  columns: string[];
  rows: ProductMatrixRow[];
  totals: number[];
  grandTotal: number;
};

const RANK_COLORS = ['#598326', '#2E8B57', '#3A5B61', '#D99116', '#B55D4C'] as const;
const QUARTER_LABELS = ['Quý 1', 'Quý 2', 'Quý 3', 'Quý 4'] as const;

const moneyPlain = (value: number | null | undefined) =>
  Math.round(Number(value ?? 0)).toLocaleString('vi-VN');

const moneyFull = (value: number | null | undefined) =>
  formatCurrency(Number(value ?? 0));

export function computeNiceAxis(maxValue: number): { maxAxis: number; ticks: number[] } {
  if (maxValue <= 0) {
    return { maxAxis: 1_000_000, ticks: [0, 250_000, 500_000, 750_000, 1_000_000] };
  }
  const targetSteps = 5;
  const rawStep = maxValue / targetSteps;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const residual = rawStep / magnitude;
  let niceMultiplier = 1;
  if (residual <= 1) niceMultiplier = 1;
  else if (residual <= 2) niceMultiplier = 2;
  else if (residual <= 2.5) niceMultiplier = 2.5;
  else if (residual <= 5) niceMultiplier = 5;
  else niceMultiplier = 10;

  const step = niceMultiplier * magnitude;
  const maxAxis = Math.ceil(maxValue / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= maxAxis + step * 0.001; v += step) {
    ticks.push(Math.round(v));
  }
  return { maxAxis, ticks };
}

export function formatAxisTick(value: number): string {
  if (value === 0) return '0 đ';
  if (value >= 1_000_000_000) {
    const num = value / 1_000_000_000;
    return `${Number.isInteger(num) ? num : num.toFixed(1).replace('.', ',')} tỷ`;
  }
  if (value >= 1_000_000) {
    const num = value / 1_000_000;
    return `${Number.isInteger(num) ? num : num.toFixed(1).replace('.', ',')} tr`;
  }
  if (value >= 1_000) {
    return `${Math.round(value / 1_000)} k`;
  }
  return `${Math.round(value)} đ`;
}

interface ProductsTopQuarterlySectionProps {
  year: number;
  activeMatrix: ProductMatrix;
  allProductsMatrix: ProductMatrix;
  productSearch: string;
  top10Only: boolean;
  onToggleTop10: () => void;
  onCellDoubleClick: (row: ProductMatrixRow, quarterIndex: number | null) => void;
}

export default function ProductsTopQuarterlySection({
  year,
  activeMatrix,
  allProductsMatrix,
  productSearch,
  top10Only,
  onToggleTop10,
  onCellDoubleClick,
}: ProductsTopQuarterlySectionProps) {
  const [sort, setSort] = useState<{ index: number; ascending: boolean }>({
    index: -1,
    ascending: false,
  });
  const [hoveredBar, setHoveredBar] = useState<{
    quarterIndex: number;
    rankIndex: number;
    name: string;
    value: number;
  } | null>(null);

  const normalizedSearch = productSearch.trim().toLocaleLowerCase('vi');

  // Table rows (from activeMatrix: Top 10 or All)
  const tableRows = useMemo(() => {
    const matched = normalizedSearch
      ? activeMatrix.rows.filter((r) =>
          r.name.toLocaleLowerCase('vi').includes(normalizedSearch),
        )
      : activeMatrix.rows;

    return [...matched].sort((a, b) => {
      const left = sort.index < 0 ? a.total : (a.values[sort.index] ?? 0);
      const right = sort.index < 0 ? b.total : (b.values[sort.index] ?? 0);
      return (
        (Number(left) - Number(right)) * (sort.ascending ? 1 : -1) ||
        a.name.localeCompare(b.name, 'vi')
      );
    });
  }, [activeMatrix.rows, normalizedSearch, sort]);

  const tableTotals = useMemo(() => {
    if (!normalizedSearch) return activeMatrix.totals;
    return [0, 1, 2, 3].map((qi) =>
      tableRows.reduce((sum, r) => sum + Number(r.values[qi] ?? 0), 0),
    );
  }, [activeMatrix.totals, normalizedSearch, tableRows]);

  const tableGrandTotal = useMemo(() => {
    if (!normalizedSearch) return activeMatrix.grandTotal;
    return tableRows.reduce((sum, r) => sum + Number(r.total ?? 0), 0);
  }, [activeMatrix.grandTotal, normalizedSearch, tableRows]);

  // Top 5 products per quarter independently (computed from allProductsMatrix, filtered by search if any)
  const top5ByQuarter = useMemo(() => {
    const sourceRows = normalizedSearch
      ? allProductsMatrix.rows.filter((r) =>
          r.name.toLocaleLowerCase('vi').includes(normalizedSearch),
        )
      : allProductsMatrix.rows;

    return [0, 1, 2, 3].map((qi) =>
      [...sourceRows]
        .map((row) => ({
          row,
          value: Number(row.values[qi] ?? 0),
        }))
        .filter((item) => item.value > 0)
        .sort(
          (a, b) =>
            b.value - a.value || a.row.name.localeCompare(b.row.name, 'vi'),
        )
        .slice(0, 5),
    );
  }, [allProductsMatrix.rows, normalizedSearch]);

  const { maxAxis, ticks } = useMemo(() => {
    let highest = 0;
    for (const qList of top5ByQuarter) {
      for (const item of qList) {
        if (item.value > highest) highest = item.value;
      }
    }
    return computeNiceAxis(highest);
  }, [top5ByQuarter]);

  const changeSort = (index: number) =>
    setSort((cur) => ({
      index,
      ascending: cur.index === index ? !cur.ascending : false,
    }));

  const sortIndicator = (index: number) => {
    if (sort.index !== index) return '';
    return sort.ascending ? ' ↑' : ' ↓';
  };

  const totalCatalogCount = allProductsMatrix.rows.length;

  return (
    <div
      data-testid="products-table-chart-layout"
      className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,55fr)_minmax(0,45fr)] lg:items-start"
    >
      {/* CỘT TRÁI: BẢNG 2 TẦNG HEADER TOP 10 SẢN PHẨM */}
      <div className="min-w-0 space-y-3">
        <div className="overflow-hidden rounded-xl border border-[#DADDD3] bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] lg:min-w-0 border-collapse text-sm">
              <thead>
                <tr className="bg-[#171B16] text-[#ECEDE6]">
                  <th
                    rowSpan={2}
                    scope="col"
                    className="w-[30%] border-r border-white/10 px-3.5 py-3 text-left text-xs font-bold tracking-wide align-middle"
                  >
                    {top10Only ? 'Top 10 sản phẩm' : 'Tất cả sản phẩm'}
                  </th>
                  <th
                    colSpan={5}
                    scope="colgroup"
                    className="border-b border-white/10 px-3 py-2 text-center text-xs font-bold tracking-wide text-[#D7FF3F]"
                  >
                    Năm {year}
                  </th>
                </tr>
                <tr className="bg-[#252B22] text-[#ECEDE6]">
                  {QUARTER_LABELS.map((label, qi) => (
                    <th
                      key={label}
                      scope="col"
                      className="whitespace-nowrap px-2.5 py-2 text-right text-xs font-semibold"
                    >
                      <button
                        type="button"
                        onClick={() => changeSort(qi)}
                        className="cursor-pointer underline-offset-2 hover:text-[#D7FF3F] hover:underline"
                        aria-label={`Sắp xếp theo ${label}`}
                      >
                        {label}
                        {sortIndicator(qi)}
                      </button>
                    </th>
                  ))}
                  <th
                    scope="col"
                    className="whitespace-nowrap border-l border-white/10 px-3 py-2 text-right text-xs font-bold text-[#D7FF3F]"
                  >
                    <button
                      type="button"
                      onClick={() => changeSort(-1)}
                      className="cursor-pointer underline-offset-2 hover:underline"
                      aria-label="Sắp xếp theo Tổng cộng"
                    >
                      Tổng cộng{sortIndicator(-1)}
                    </button>
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-[#E7EAE2]">
                {tableRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-10 text-center text-sm text-[#697165]"
                    >
                      Không có sản phẩm nào phát sinh doanh thu trong năm {year}.
                    </td>
                  </tr>
                ) : (
                  tableRows.map((row) => (
                    <tr
                      key={row.id ?? row.name}
                      className="bg-white transition-colors even:bg-[#FAFBF8] hover:bg-[#F3F7EA]"
                    >
                      <td className="px-3.5 py-2.5 font-semibold text-[#171B16]">
                        <span className="block leading-snug">{row.name}</span>
                      </td>
                      {[0, 1, 2, 3].map((qi) => {
                        const val = Number(row.values[qi] ?? 0);
                        return (
                          <td
                            key={qi}
                            onDoubleClick={() => onCellDoubleClick(row, qi)}
                            title={`Bấm đúp để xem hóa đơn ${row.name} · ${QUARTER_LABELS[qi]}/${year}: ${moneyFull(val)}`}
                            className="cursor-pointer whitespace-nowrap px-2.5 py-2.5 text-right font-mono text-xs tabular-nums text-[#3F453C]"
                          >
                            {moneyPlain(val)}
                          </td>
                        );
                      })}
                      <td
                        onDoubleClick={() => onCellDoubleClick(row, null)}
                        title={`Bấm đúp để xem hóa đơn ${row.name} · Cả năm ${year}: ${moneyFull(row.total)}`}
                        className="cursor-pointer whitespace-nowrap border-l border-[#E7EAE2] px-3 py-2.5 text-right font-mono text-xs font-bold tabular-nums text-[#171B16]"
                      >
                        {moneyPlain(row.total)} đ
                      </td>
                    </tr>
                  ))
                )}
              </tbody>

              <tfoot>
                <tr className="border-t border-[#D2DFB1] bg-[#EEF5DC] text-[#283316]">
                  <th
                    scope="row"
                    className="px-3.5 py-3 text-left text-xs font-bold"
                  >
                    Tổng doanh thu trong kỳ
                  </th>
                  {[0, 1, 2, 3].map((qi) => (
                    <td
                      key={qi}
                      className="whitespace-nowrap px-2.5 py-3 text-right font-mono text-xs font-bold tabular-nums"
                    >
                      {moneyPlain(tableTotals[qi] ?? 0)}
                    </td>
                  ))}
                  <td className="whitespace-nowrap border-l border-[#D2DFB1] px-3 py-3 text-right font-mono text-xs font-extrabold tabular-nums">
                    {moneyPlain(tableGrandTotal)} đ
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Ghi chú & nút Xem thêm / Thu gọn */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
          <p className="text-xs text-[#5E625A]">
            {top10Only
              ? `Đang hiển thị ${tableRows.length} sản phẩm dẫn đầu theo bộ lọc Top 10.`
              : `Đang hiển thị toàn bộ ${tableRows.length} sản phẩm năm ${year}.`}
            <span className="ml-1.5 text-[11px] text-[#7A8074]">
              (Bấm đúp vào ô số liệu để xem hóa đơn)
            </span>
          </p>
          {totalCatalogCount > 10 && (
            <button
              type="button"
              onClick={onToggleTop10}
              className="rounded-lg border border-[#D2D7CA] bg-white px-3.5 py-2 text-xs font-bold text-[#171B16] shadow-2xs transition-colors hover:bg-[#F5F7F0] cursor-pointer"
            >
              {top10Only
                ? `Xem thêm · Tất cả (${totalCatalogCount})`
                : 'Thu gọn · Top 10'}
            </button>
          )}
        </div>
      </div>

      {/* CỘT PHẢI: BIỂU ĐỒ CỘT DỌC NHÓM TOP 5 SẢN PHẨM THEO TỪNG QUÝ */}
      <section
        data-testid="top10-products-quarterly-chart"
        aria-label="Biểu đồ Top 5 sản phẩm theo kỳ"
        className="relative flex min-w-0 flex-col rounded-xl border border-[#DADDD3] bg-white p-5 shadow-xs"
      >
        <div>
          <h3 className="text-base font-bold text-[#171B16]">
            Top 5 sản phẩm theo kỳ
          </h3>
          <p className="mt-0.5 text-xs text-[#5E625A]">
            Xếp theo doanh thu trong từng kỳ · Đơn vị VNĐ
          </p>
        </div>

        {hoveredBar && (
          <div className="pointer-events-none absolute top-4 right-5 z-20 rounded-lg border border-[#37422C] bg-[#171B16]/95 px-2.5 py-1.5 text-right text-[11px] text-[#ECEDE6] shadow-md">
            <div className="font-semibold text-[#D7FF3F]">
              {QUARTER_LABELS[hoveredBar.quarterIndex]} · #{hoveredBar.rankIndex + 1}
            </div>
            <div className="max-w-[180px] truncate font-medium">{hoveredBar.name}</div>
            <div className="font-mono font-bold">{moneyFull(hoveredBar.value)}</div>
          </div>
        )}

        {/* Vùng biểu đồ cột dọc theo 4 Quý */}
        <div className="mt-5">
          <div className="flex items-stretch gap-2">
            {/* Trục Y */}
            <div className="flex h-[260px] w-12 shrink-0 flex-col-reverse justify-between text-right text-[11px] font-medium tabular-nums text-[#697165]">
              {ticks.map((tick) => (
                <span key={tick} className="leading-none">
                  {formatAxisTick(tick)}
                </span>
              ))}
            </div>

            {/* Khung lưới & các cột */}
            <div className="flex-1 min-w-0">
              <div className="relative h-[260px]">
                {/* Đường lưới ngang nét đứt */}
                <div className="pointer-events-none absolute inset-0 flex flex-col-reverse justify-between">
                  {ticks.map((tick, idx) => (
                    <div
                      key={tick}
                      className={`w-full border-t ${
                        idx === 0
                          ? 'border-[#D2D7CA]'
                          : 'border-dashed border-[#E7EAE2]'
                      }`}
                    />
                  ))}
                </div>

                {/* 4 nhóm Quý */}
                <div className="relative z-10 grid h-full grid-cols-4 gap-3 px-2">
                  {QUARTER_LABELS.map((qLabel, qi) => {
                    const items = top5ByQuarter[qi] ?? [];
                    return (
                      <div
                        key={qLabel}
                        className="flex h-full items-end justify-center gap-[3px]"
                      >
                        {items.length === 0 ? (
                          <span className="mb-2 text-[10px] text-[#8E9489]">—</span>
                        ) : (
                          items.map((item, rankIdx) => {
                            const heightPct =
                              maxAxis > 0
                                ? Math.max(2, (item.value / maxAxis) * 100)
                                : 0;
                            const color = RANK_COLORS[rankIdx % RANK_COLORS.length];
                            return (
                              <button
                                key={`${qi}-${item.row.id ?? item.row.name}`}
                                type="button"
                                onClick={() => onCellDoubleClick(item.row, qi)}
                                onMouseEnter={() =>
                                  setHoveredBar({
                                    quarterIndex: qi,
                                    rankIndex: rankIdx,
                                    name: item.row.name,
                                    value: item.value,
                                  })
                                }
                                onMouseLeave={() => setHoveredBar(null)}
                                title={`${qLabel} · #${rankIdx + 1} ${item.row.name}: ${moneyFull(item.value)}`}
                                aria-label={`${qLabel} hạng ${rankIdx + 1} ${item.row.name} ${moneyFull(item.value)}`}
                                className="flex-1 max-w-[22px] min-w-[8px] cursor-pointer rounded-t-[4px] transition-opacity hover:opacity-80 focus:outline-none focus:ring-2 focus:ring-[#526B00]"
                                style={{
                                  height: `${heightPct}%`,
                                  backgroundColor: color,
                                }}
                              />
                            );
                          })
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Nhãn trục X nằm gọn bên dưới đường trục 0 đ */}
              <div className="mt-2 grid grid-cols-4 gap-3 px-2 text-center">
                {QUARTER_LABELS.map((qLabel) => (
                  <span key={qLabel} className="text-xs font-semibold text-[#37422C]">
                    {qLabel}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Chú thích 4 cột theo từng Quý (Top 5 mỗi Quý) */}
        <div className="mt-5 grid grid-cols-2 gap-4 border-t border-[#E7EAE2] pt-4 sm:grid-cols-4">
          {QUARTER_LABELS.map((qLabel, qi) => {
            const items = top5ByQuarter[qi] ?? [];
            return (
              <div key={qLabel} className="min-w-0 space-y-1.5">
                <p className="text-xs font-bold text-[#171B16]">{qLabel}</p>
                {items.length === 0 ? (
                  <p className="text-[11px] text-[#8E9489]">Chưa có dữ liệu</p>
                ) : (
                  <ul className="space-y-1.5">
                    {items.map((item, rankIdx) => (
                      <li
                        key={`${qi}-legend-${item.row.id ?? item.row.name}`}
                        className="flex items-start gap-1.5 text-[11px] leading-snug text-[#5E625A]"
                        title={`${item.row.name}: ${moneyFull(item.value)}`}
                      >
                        <span
                          className="mt-0.5 inline-block h-2.5 w-2.5 shrink-0 rounded-[3px]"
                          style={{
                            backgroundColor:
                              RANK_COLORS[rankIdx % RANK_COLORS.length],
                          }}
                        />
                        <span className="line-clamp-2 break-words">
                          {item.row.name}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
