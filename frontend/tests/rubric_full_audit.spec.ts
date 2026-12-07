import { expect, test, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const frontend = process.env.FITOS_TEST_FRONTEND_URL ?? 'http://127.0.0.1:3000';
const demoAccountsPath = path.resolve('..', '.dsh', 'demo-accounts.json');
const DEMO_PW =
  process.env.FITOS_DEMO_PASSWORD ??
  (existsSync(demoAccountsPath) ? JSON.parse(readFileSync(demoAccountsPath, 'utf8')).password : '');

function attachStrictMonitor(page: Page) {
  const issues: string[] = [];
  page.on('pageerror', (err) => issues.push(`PAGEERROR: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      issues.push(`CONSOLE_ERROR: ${msg.text()}`);
    }
  });
  page.on('response', (res) => {
    if (res.url().includes('/api/') && res.status() >= 400) {
      issues.push(`HTTP_${res.status()}: ${res.request().method()} ${res.url()}`);
    }
  });
  return issues;
}

test('Deep End-to-End Audit of All 11 Grading Rubric Features (Zero Console/API Errors)', async ({ page }) => {
  const issues = attachStrictMonitor(page);

  // Đăng nhập Quản lý Studio
  await page.goto(`${frontend}/login`);
  await page.getByRole('button', { name: /Studio/ }).click();
  await page.locator('#login-email').fill('manager.demo@example.com');
  await page.locator('#login-password').fill(DEMO_PW);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL('**/dashboard');

  // =========================================================================
  // 1) ĐỌC / GHI EXCEL SẢN PHẨM LƯU VÀO DATABASE (ROUND-TRIP EXPORT -> IMPORT)
  // =========================================================================
  await page.goto(`${frontend}/dashboard/retail`);
  await expect(page.getByRole('heading', { name: 'Hàng hoá & tồn kho' })).toBeVisible();

  const prodXlsxDownloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Xuất Excel' }).click();
  const prodXlsxDownload = await prodXlsxDownloadPromise;
  const prodXlsxPath = await prodXlsxDownload.path();
  expect(prodXlsxPath).toBeTruthy();
  const prodXlsxBytes = readFileSync(prodXlsxPath!);
  // File .xlsx chuẩn ZIP PK\x03\x04
  expect(prodXlsxBytes[0]).toBe(0x50);
  expect(prodXlsxBytes[1]).toBe(0x4b);

  // Nhập lại chính file Excel đó vào Database qua nút "Nhập Excel" (giữ đúng tên file .xlsx như người dùng chọn từ Finder)
  const fileInput = page.locator('label:has-text("Nhập Excel") input[type="file"]');
  await fileInput.setInputFiles({
    name: 'fitos-products.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: prodXlsxBytes,
  });
  await expect(page.getByRole('status')).toContainText(/Excel: thêm \d+, cập nhật \d+ sản phẩm/);

  // =========================================================================
  // 2) MAIN-SUB FORM PHIẾU NHẬP HÀNG (PNH - CTPNH)
  // =========================================================================
  await page.getByRole('tab', { name: 'Phiếu nhập' }).click();
  await expect(page.getByText('PNH-20260205-Q1')).toBeVisible();
  await page.getByText('PNH-20260205-Q1').click();

  // =========================================================================
  // 3) ĐẦY ĐỦ 3 LOẠI KHUYẾN MÃI & MAIN-SUB FORM KHUYẾN MÃI (KM - HÓA ĐƠN ÁP DỤNG)
  // =========================================================================
  await page.goto(`${frontend}/dashboard/promotions`);
  await expect(page.getByText('LOẠI 1 · GIẢM PHẦN TRĂM (%)')).toBeVisible();
  await expect(page.getByText('LOẠI 2 · GIẢM TIỀN THEO ĐƠN / SỐ LƯỢNG')).toBeVisible();
  await expect(page.getByText('LOẠI 3 · MUA NHIỀU LŨY TIẾN BẬC THANG')).toBeVisible();

  const promoSubform = page.getByTestId('promotion-subform-orders');
  await expect(promoSubform).toBeVisible();

  // Click chuyển đổi giữa 3 loại KM: FITOS10 (PERCENT), COMBO5 (FIXED), MUA1TR (STEP_AMOUNT)
  for (const code of ['FITOS10', 'COMBO5', 'MUA1TR']) {
    await page.locator('tbody tr', { hasText: code }).first().click();
    await expect(promoSubform).toContainText(`[${code}]`);
    // Đều có hóa đơn thật hiển thị trong Sub-form
    await expect(promoSubform.locator('tbody tr').first()).toBeVisible();
  }

  // =========================================================================
  // 4) HÓA ĐƠN: MAIN-SUB (HD - CTHD), TÌM KIẾM NÂNG CAO (OR vs AND) & XUẤT PDF IN ẤN
  // =========================================================================
  await page.goto(`${frontend}/dashboard/invoices`);
  const invoiceList = page.getByRole('region', { name: 'Danh sách hóa đơn' });
  const invoiceDetail = page.getByRole('region', { name: 'Chi tiết hóa đơn' });
  await expect(invoiceList.getByRole('button').first()).toBeVisible();
  await expect(invoiceDetail.getByRole('table')).toBeVisible();

  // Bấm chọn hóa đơn thứ 2 ở Main -> Sub cập nhật ngay không reload
  const secondInvBtn = invoiceList.locator('button[aria-pressed]').nth(1);
  if ((await secondInvBtn.count()) > 0) {
    const secondRef = ((await secondInvBtn.locator('span').first().textContent()) || '').trim();
    await secondInvBtn.click();
    await expect(invoiceDetail).toContainText(secondRef);
  }

  // Kiểm tra tải file PDF in ấn của từng Hóa đơn (phải đúng header %PDF-)
  const invPdfPromise = page.waitForEvent('download');
  await page.getByTestId('export-invoice-pdf-btn').click();
  const invPdfDownload = await invPdfPromise;
  expect(invPdfDownload.suggestedFilename()).toMatch(/^fitos-hoa-don-.*\.pdf$/);
  const invPdfBytes = readFileSync((await invPdfDownload.path())!);
  expect(invPdfBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-');
  expect(invPdfBytes.length).toBeGreaterThan(1000);

  // Kiểm tra Tìm kiếm nâng cao OR vs AND
  await page.getByTestId('toggle-invoice-adv-search').click();
  await page.getByTestId('adv-employee-input').fill('NV-0101');
  await page.getByTestId('adv-discount-input').fill('COMBO5');

  // Chế độ OR: lấy mọi hóa đơn của NV-0101 HOẶC có mã COMBO5
  await page.getByTestId('invoice-mode-or').click();
  const orSearchRespPromise = page.waitForResponse(
    (r) => r.url().includes('/api/invoices/search') && r.status() === 200,
  );
  await page.getByRole('button', { name: 'Tìm', exact: true }).click();
  const orData = await (await orSearchRespPromise).json();
  expect(orData.totalElements).toBeGreaterThan(0);

  // Chế độ AND: phải thỏa ĐỒNG THỜI cả NV-0101 VÀ COMBO5 -> số kết quả <= chế độ OR
  await page.getByTestId('invoice-mode-and').click();
  const andSearchRespPromise = page.waitForResponse(
    (r) => r.url().includes('/api/invoices/search') && r.status() === 200,
  );
  await page.getByRole('button', { name: 'Tìm', exact: true }).click();
  const andData = await (await andSearchRespPromise).json();
  expect(andData.totalElements).toBeLessThanOrEqual(orData.totalElements);

  // =========================================================================
  // 5) NHÂN SỰ: TÌM MÃ NV RA ĐÚNG NHÂN VIÊN & TÌM NÂNG CAO OR/AND
  // =========================================================================
  await page.goto(`${frontend}/dashboard/staff`);
  const empSection = page.getByTestId('studio-employees-section');
  await page.getByTestId('employee-search-input').fill('NV-0102');
  await expect(empSection.getByTestId('employee-row-NV-0102')).toContainText('Trần Hoàng Nam');
  await expect(empSection.getByTestId('employee-row-NV-0101')).toHaveCount(0);
  await page.getByTestId('employee-search-input').fill('');

  // Tìm nâng cao OR trên Nhân sự: Mã NV-0101 HOẶC Tên "Thảo Vy" -> ra đúng 2 nhân viên
  await page.getByTestId('toggle-emp-adv-search').click();
  await empSection.getByPlaceholder('Mã nhân viên (VD: NV-0101)').fill('NV-0101');
  await empSection.getByPlaceholder('Họ tên nhân viên (VD: Nam)').fill('Thảo Vy');
  await expect(empSection.getByTestId('employee-row-NV-0101')).toBeVisible();
  await expect(empSection.getByTestId('employee-row-NV-0103')).toBeVisible();
  await expect(empSection.getByTestId('employee-row-NV-0102')).toHaveCount(0);

  // =========================================================================
  // 6) THỐNG KÊ TOÀN DIỆN: 3 NĂM, THU-CHI, NV/KH (THÁNG/QUÝ/NĂM + DRILLDOWN),
  //    TOP 10 SP 4 QUÝ + BIỂU ĐỒ + DRILLDOWN, XUẤT EXCEL & PDF THỐNG KÊ
  // =========================================================================
  await page.goto(`${frontend}/dashboard/reports`);
  const report = page.getByRole('main', { name: 'Trang báo cáo thống kê' });

  // 6a) Thu - Chi - Lợi nhuận 3 năm gần nhất (2024, 2025, 2026)
  await report.getByRole('tab', { name: 'Thu–Chi–LN' }).click();
  await report.getByRole('radio', { name: 'Năm' }).check();
  await expect(report.getByRole('columnheader', { name: '2024' })).toBeVisible();
  await expect(report.getByRole('columnheader', { name: '2025' })).toBeVisible();
  await expect(report.getByRole('columnheader', { name: '2026' })).toBeVisible();

  // 6b) Doanh thu Nhân viên theo Năm -> Quý -> Tháng + Bấm đúp xem hóa đơn gốc (Drilldown)
  await report.getByRole('tab', { name: 'Theo NV / KH' }).click();
  await expect(report.getByRole('rowheader', { name: '[NV-0101] Nguyễn Thị Minh Anh' })).toBeVisible();

  await report.getByRole('radio', { name: 'Theo Quý' }).check();
  await expect(report.getByRole('columnheader', { name: 'Q1' })).toBeVisible();
  await expect(report.getByRole('columnheader', { name: 'Q4' })).toBeVisible();
  // Bấm đúp vào ô Q1 của nhân viên đầu tiên -> mở popup chứng từ tạo nên số liệu
  const firstEmpRow = report.locator('tbody tr').first();
  await firstEmpRow.locator('td').first().dblclick();
  const drillDialog = page.getByRole('dialog', { name: 'Hóa đơn tạo nên số liệu' });
  await expect(drillDialog).toBeVisible();
  await drillDialog.getByRole('button', { name: 'Đóng' }).click();

  await report.getByRole('radio', { name: 'Theo Tháng' }).check();
  await expect(report.getByRole('columnheader', { name: 'T01' })).toBeVisible();
  await expect(report.getByRole('columnheader', { name: 'T12' })).toBeVisible();

  // Chuyển sang Khách hàng mua hàng theo Quý
  await report.getByRole('combobox', { name: 'Thống kê theo' }).selectOption('customers');
  await report.getByRole('radio', { name: 'Theo Quý' }).check();
  await expect(report.locator('tbody tr').first()).toBeVisible();

  // 6c) Top 10 sản phẩm theo 4 Quý của năm hiện hành + Biểu đồ cột nhóm 4 Quý
  await report.getByRole('tab', { name: 'Theo Sản phẩm' }).click();
  const top10Chart = report.getByTestId('top10-products-quarterly-chart');
  await expect(top10Chart).toBeVisible();
  await expect(top10Chart).toContainText('#1');
  await expect(top10Chart).toContainText('#10');
  // Bảng Top 10 SP có đúng 10 dòng sản phẩm + 1 dòng Tổng cộng (TC) = 11 dòng trong tbody
  await expect(report.locator('table tbody tr')).toHaveCount(11);

  // Bấm nút chuyển sang Hiện tất cả SP -> nhiều hơn 11 dòng
  await report.getByRole('button', { name: /Đang lọc Top 10 SP/ }).click();
  expect(await report.locator('table tbody tr').count()).toBeGreaterThan(11);

  // 6d) Kiểm tra file Xuất Excel & Xuất PDF Thống kê có dung lượng & header chuẩn
  const repXlsxPromise = page.waitForEvent('download');
  await report.getByRole('button', { name: 'Xuất Excel' }).click();
  const repXlsxBytes = readFileSync((await (await repXlsxPromise).path())!);
  expect(repXlsxBytes[0]).toBe(0x50);
  expect(repXlsxBytes[1]).toBe(0x4b);

  const repPdfPromise = page.waitForEvent('download');
  await report.getByRole('button', { name: 'Xuất PDF' }).click();
  const repPdfBytes = readFileSync((await (await repPdfPromise).path())!);
  expect(repPdfBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-');

  // Tuyệt đối không có bất kỳ lỗi Console Error, Page Error hay HTTP 4xx/5xx nào!
  expect(issues).toEqual([]);
});
