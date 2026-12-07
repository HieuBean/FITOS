import { expect, test, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const frontend = process.env.FITOS_TEST_FRONTEND_URL ?? 'http://127.0.0.1:3000';
const demoAccountsPath = path.resolve('..', '.dsh', 'demo-accounts.json');
const DEMO_PW =
  process.env.FITOS_DEMO_PASSWORD ??
  (existsSync(demoAccountsPath) ? JSON.parse(readFileSync(demoAccountsPath, 'utf8')).password : '');

function trackRuntimeErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`PAGEERROR: ${err.message}`));
  page.on('response', (res) => {
    if (res.url().includes('/api/') && res.status() >= 500) {
      errors.push(`API_${res.status()}: ${res.request().method()} ${res.url()}`);
    }
  });
  return errors;
}

test('Manager UI flow: Customers VIP, Product Images, Suppliers, Promotions, Invoices, Extended Reports', async ({ page }) => {
  const errors = trackRuntimeErrors(page);

  await page.goto(`${frontend}/login`);
  await page.getByRole('button', { name: /Studio/ }).click();
  await page.locator('#login-email').fill('manager.demo@example.com');
  await page.locator('#login-password').fill(DEMO_PW);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL('**/dashboard');

  // 1) Trang Khách hàng & KH VIP
  await page.goto(`${frontend}/dashboard/customers`);
  await expect(page.getByRole('heading', { name: /Quản lý Khách hàng & Hội viên VIP/ })).toBeVisible();
  await page.getByRole('button', { name: /Chỉ hiện KH VIP/ }).click();
  await expect(page.getByText(/VIP/).first()).toBeVisible();
  await page.getByRole('link', { name: 'Chi tiết 360°' }).first().click();
  await expect(page.getByText('Tiến độ tích lũy VIP')).toBeVisible();

  // 2) Trang Sản phẩm (Ảnh SP), Nhà cung cấp & Phiếu nhập
  await page.goto(`${frontend}/dashboard/retail`);
  await expect(page.getByRole('heading', { name: 'Hàng hoá & tồn kho' })).toBeVisible();
  const firstImg = page.locator('table img').first();
  await expect(firstImg).toBeVisible();
  await expect.poll(() => firstImg.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);

  await page.getByRole('button', { name: 'Sửa' }).first().click();
  await expect(page.getByLabel('URL ảnh sản phẩm')).toBeVisible();
  await page.getByRole('button', { name: 'Huỷ' }).click();

  await page.getByRole('tab', { name: /Nhà cung cấp/ }).click();
  await expect(page.getByText('NCC-NUTRI-01')).toBeVisible();

  await page.getByRole('tab', { name: 'Phiếu nhập' }).click();
  await expect(page.getByLabel(/Nhân viên nhập hàng chịu trách nhiệm/)).toBeVisible();

  // 3) Trang Khuyến mãi & Mã giảm giá (Đủ 3 loại KM + Main-Sub Form xem hóa đơn áp dụng KM)
  await page.goto(`${frontend}/dashboard/promotions`);
  await expect(page.getByRole('heading', { name: /Quản lý Khuyến mãi, Voucher & Quy định Mua nhiều/ })).toBeVisible();
  await expect(page.getByText('LOẠI 1 · GIẢM PHẦN TRĂM (%)')).toBeVisible();
  await expect(page.getByText('LOẠI 2 · GIẢM TIỀN THEO ĐƠN / SỐ LƯỢNG')).toBeVisible();
  await expect(page.getByText('LOẠI 3 · MUA NHIỀU LŨY TIẾN BẬC THANG')).toBeVisible();
  await expect(page.getByText('MUA1TR').first()).toBeVisible();
  await expect(page.getByTestId('promotion-subform-orders')).toBeVisible();
  await expect(page.getByText('Giá trước giảm (Tạm tính):').first()).toBeVisible();
  await expect(page.getByText('Giá sau giảm:').first()).toBeVisible();

  // 4) Trang Hóa đơn (Main-Sub HD-CTHD + Tìm kiếm nâng cao OR/AND + Xuất PDF in ấn)
  await page.goto(`${frontend}/dashboard/invoices`);
  await expect(page.getByText('Giá trước giảm (Tạm tính):')).toBeVisible();
  await expect(page.getByText('Giá sau giảm (Tổng hóa đơn):')).toBeVisible();
  await expect(page.getByTestId('export-invoice-pdf-btn')).toBeVisible();
  await page.getByTestId('toggle-invoice-adv-search').click();
  await expect(page.getByTestId('invoice-advanced-search-panel')).toBeVisible();
  await page.getByTestId('adv-employee-input').fill('NV-0101');
  await page.getByTestId('adv-discount-input').fill('FITOS10');
  await page.getByTestId('invoice-mode-or').click();
  await page.getByRole('button', { name: 'Tìm', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Danh sách hóa đơn' }).getByRole('button').first()).toBeVisible();

  // 5) Trang Báo cáo & Thống kê (Top 10 SP theo 4 Quý + Biểu đồ, Doanh thu NV theo Tháng/Quý/Năm, 3 năm gần nhất)
  await page.goto(`${frontend}/dashboard/reports`);
  await page.getByRole('tab', { name: 'Theo NV / KH' }).click();
  await page.getByRole('radio', { name: 'Theo Quý' }).check();
  await expect(page.getByRole('columnheader', { name: 'Q1' })).toBeVisible();
  await page.getByRole('radio', { name: 'Theo Tháng' }).check();
  await expect(page.getByRole('columnheader', { name: 'T01' })).toBeVisible();
  await page.getByRole('tab', { name: 'Theo Sản phẩm' }).click();
  await expect(page.getByTestId('top10-products-quarterly-chart')).toBeVisible();
  await page.getByRole('tab', { name: 'NCC · KM · KH VIP' }).click();
  await expect(page.getByText('Nhập hàng theo Nhà cung cấp')).toBeVisible();
  await expect(page.getByText('Nhân viên nhập hàng chịu trách nhiệm')).toBeVisible();
  await expect(page.getByText('Hiệu quả Mã giảm giá & Khuyến mãi')).toBeVisible();
  await expect(page.getByText('Bảng xếp hạng Khách hàng VIP & Tích lũy')).toBeVisible();

  // 6) Trang Nhân sự (/dashboard/staff): Tìm kiếm theo Mã NV ra đúng Nhân viên & Cấp mã NV mới
  await page.goto(`${frontend}/dashboard/staff`);
  const empSection = page.getByTestId('studio-employees-section');
  await expect(empSection).toBeVisible();
  await expect(empSection.getByTestId('employee-row-NV-0101')).toContainText('Nguyễn Thị Minh Anh');
  await expect(empSection.getByTestId('employee-row-NV-0102')).toContainText('Trần Hoàng Nam');
  await page.getByTestId('employee-search-input').fill('NV-0101');
  await expect(empSection.getByTestId('employee-row-NV-0101')).toBeVisible();
  await expect(empSection.getByTestId('employee-row-NV-0102')).toHaveCount(0);
  await page.getByTestId('employee-search-input').fill('');
  await page.getByTestId('open-create-employee-btn').click();
  const uniqueEmpName = `Đặng Quốc Huy ${Date.now().toString().slice(-4)}`;
  await page.getByTestId('employee-fullname-input').fill(uniqueEmpName);
  await page.getByTestId('employee-position-input').fill('Lễ tân ca tối');
  await page.getByTestId('save-employee-btn').click();
  await expect(empSection).toContainText(uniqueEmpName);

  expect(errors).toEqual([]);
});

test('Receptionist UI flow: POS with Voucher, VIP & Before/After Discount + Purchase Receipts', async ({ page }) => {
  const errors = trackRuntimeErrors(page);

  await page.goto(`${frontend}/login`);
  await page.getByRole('button', { name: /Studio/ }).click();
  await page.locator('#login-email').fill('reception.demo@example.com');
  await page.locator('#login-password').fill(DEMO_PW);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL('**/dashboard/**');

  await page.goto(`${frontend}/dashboard/pos`);
  const posProductBtn = page.getByRole('button', { name: /Thêm Creatine Monohydrate 300g vào giỏ/ });
  await expect(posProductBtn).toBeVisible();
  await posProductBtn.click();
  await expect(page.getByText('Giá trước giảm (Tạm tính):')).toBeVisible();
  await expect(page.getByText('Giá sau giảm:')).toBeVisible();
  await page.getByRole('button', { name: 'FITOS10', exact: true }).click();
  await expect(page.getByText(/Voucher FITOS10/)).toBeVisible();

  await page.goto(`${frontend}/dashboard/purchase-receipts`);
  await expect(page.getByRole('heading', { name: 'Quản lý Phiếu nhập hàng' })).toBeVisible();
  await expect(page.getByLabel(/Nhân viên nhập hàng chịu trách nhiệm/)).toBeVisible();

  expect(errors).toEqual([]);
});

test('Member & Portal Guard flow: Unified Customer Hub (7 tabs), /dashboard/member removed, wrong-portal blocked', async ({ page }) => {
  const errors = trackRuntimeErrors(page);

  // 1) Kiểm tra bảo vệ chống đăng nhập nhầm cổng: chọn "Quản Lý Studio" nhưng nhập tài khoản Khách hàng -> báo lỗi rõ ràng
  await page.goto(`${frontend}/login?portal=studio`);
  await page.locator('#login-email').fill('minh.demo@example.com');
  await page.locator('#login-password').fill(DEMO_PW);
  await page.locator('button[type="submit"]').click();
  await expect(page.getByText(/không có quyền Quản lý Studio/)).toBeVisible();

  // 2) Chuyển sang tab "Khách Hàng" -> đăng nhập dẫn thẳng về Trang Khách Hàng (/)
  await page.getByRole('button', { name: /Khách Hàng/ }).click();
  await page.locator('#login-password').fill(DEMO_PW);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(`${frontend}/`);
  await expect(page.getByText(/Chào mừng trở lại, Demo Hội viên Minh/)).toBeVisible();

  // 3) Kiểm tra Cổng Hội viên cũ (/dashboard/member) đã xoá và /dashboard tự đẩy MEMBER về /
  const oldMemberRes = await page.request.get(`${frontend}/dashboard/member`);
  expect(oldMemberRes.status()).toBe(404);
  await page.goto(`${frontend}/dashboard`);
  await page.waitForURL(`${frontend}/`);

  // 4) Kiểm tra toàn bộ các Tab Hội viên hợp nhất ngay trên Trang Khách Hàng (/)
  // Tab Đặt lịch tập
  await page.getByTestId('customer-tab-book').click();
  await expect(page.getByRole('heading', { name: /Đặt lớp tập & Lịch PT 1-1/ })).toBeVisible();
  await expect(page.getByText('Lượt đặt sắp tới')).toBeVisible();

  // Tab Nhật ký tập
  await page.getByTestId('customer-tab-workout').click();
  await expect(page.getByRole('heading', { name: /Ghi Nhận Buổi Tập/ })).toBeVisible();
  await page.getByRole('button', { name: /Bắt đầu buổi tập mới/ }).click();
  await expect(page.getByRole('button', { name: /Hoàn thành buổi tập/ })).toBeVisible();
  await page.getByRole('button', { name: /Xem video & Form chuẩn/ }).click();

  // Tab Tiến độ & Chỉ số
  await page.goto(`${frontend}/?tab=progress`);
  await expect(page.getByRole('heading', { name: /Tiến Độ & Kỷ Lục Thể Lực/ })).toBeVisible();
  await expect(page.getByText('Chuỗi đi tập liên tục')).toBeVisible();
  await expect(page.getByText('Tần Suất Đi Tập 6 Tháng Gần Nhất')).toBeVisible();
  await expect(page.getByText('Bảng Kỷ Lục Sức Mạnh Cá Nhân (PRs)')).toBeVisible();

  // Tab HLV AI Coach
  await page.getByTestId('customer-tab-ai-coach').click();
  await expect(page.getByRole('heading', { name: /Huấn luyện viên Thể hình AI/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Đề xuất Điều chỉnh Giáo án/ })).toBeVisible();

  // Tab Gói tập & Giao dịch
  await page.getByTestId('customer-tab-payments').click();
  await expect(page.getByText('THẺ HỘI VIÊN HIỆN TẠI')).toBeVisible();
  await expect(page.getByText('Lịch sử giao dịch thanh toán')).toBeVisible();

  // Tab Hồ sơ & VIP
  await page.getByTestId('customer-tab-profile').click();
  await expect(page.getByRole('heading', { name: 'Hồ sơ của tôi' })).toBeVisible();
  await expect(page.getByText('HẠNG KHÁCH HÀNG CỦA BẠN')).toBeVisible();

  expect(errors).toEqual([]);
});

test('Public Landing Storefront (/): Shopee-style Customer Shopping, Search, Voucher, VIP Lookup & Before/After Checkout', async ({ page }) => {
  const errors = trackRuntimeErrors(page);

  await page.goto(`${frontend}/`);
  await expect(page.locator('span:has-text("FITOS")').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: /Mua sắm thể thao/ })).toBeVisible();
  await expect(page.getByText('FITOS Mall Chính Hãng').first()).toBeVisible();
  await expect(page.getByText(/Mua nhiều giảm sâu · Săn mã giảm giá/)).toBeVisible();

  // Xác nhận 100% thẻ sản phẩm trên trang chủ đều có ảnh thật đã load (naturalWidth > 0)
  const productCards = page.locator('[data-testid^="storefront-product-"]');
  await expect(productCards.first()).toBeVisible();
  const cardCount = await productCards.count();
  expect(cardCount).toBeGreaterThanOrEqual(15);
  const brokenImages = await productCards.evaluateAll((cards) =>
    cards.filter((card) => {
      const img = card.querySelector('img') as HTMLImageElement | null;
      return !img || !img.complete || img.naturalWidth === 0;
    }).length
  );
  expect(brokenImages).toBe(0);

  // Lưu & áp mã voucher FITOS10 ngay trên kho voucher
  await page.getByTestId('voucher-card-FITOS10').getByRole('button', { name: /Lưu & Áp mã/ }).click();

  // Tìm kiếm sản phẩm kiểu Shopee
  await page.getByTestId('storefront-search-input').fill('Creatine');
  await expect(page.getByText('Creatine Monohydrate 300g')).toBeVisible();

  // Bấm Mua ngay để mở ngăn Giỏ hàng & Thanh toán
  await page.getByRole('button', { name: 'Mua ngay' }).first().click();
  const drawer = page.getByTestId('storefront-cart-drawer');
  await expect(drawer).toBeVisible();

  // Kiểm tra hiển thị rõ Giá trước giảm & Giá sau giảm
  await expect(drawer.getByText('Giá trước giảm (Tạm tính):')).toBeVisible();
  await expect(drawer.getByText('Giá sau giảm (Thanh toán):')).toBeVisible();
  await expect(drawer.getByTestId('price-before-discount')).toBeVisible();
  await expect(drawer.getByTestId('price-after-discount')).toBeVisible();

  // Điền thông tin khách mua trực tiếp không cần đăng nhập và đặt mua
  await drawer.getByTestId('checkout-phone-input').fill('0912345688');
  await drawer.getByTestId('checkout-name-input').fill('Khách Hàng Shopee Test');
  await drawer.getByTestId('checkout-submit-button').click();

  const successModal = page.getByTestId('order-success-modal');
  await expect(successModal).toBeVisible();
  await expect(successModal.getByText('Đặt hàng thành công!')).toBeVisible();
  // Tuyệt đối không lộ dòng thông báo nội bộ về Mã NV / Tên NV cho khách hàng
  await expect(successModal.getByText(/sẽ hiển thị Mã NV/)).toHaveCount(0);
  await expect(successModal.getByText(/Chờ nhân viên Studio xác nhận đơn hàng/)).toHaveCount(0);

  // Trích xuất mã đơn POS-... vừa tạo
  const refText = (await successModal.getByText(/Mã đơn hàng: POS-/).textContent()) || '';
  const orderRef = refText.replace('Mã đơn hàng:', '').trim();
  expect(orderRef).toMatch(/^POS-/);
  await successModal.getByRole('button', { name: 'Tiếp tục mua sắm' }).click();

  // Khách hàng click vào vùng tiêu đề / nền của khối "Đơn hàng của bạn" để mở Lịch sử mua hàng
  await page.getByTestId('customer-orders-section').locator('h2').click();
  const historyModal = page.getByTestId('customer-order-history-modal');
  await expect(historyModal).toBeVisible();
  await expect(historyModal.getByTestId('order-history-status-box')).toContainText('Đang xử lý');
  await expect(historyModal).not.toContainText('NV-');
  await historyModal.getByRole('button', { name: '✕' }).click();

  // Nhân viên Lễ tân đăng nhập tài khoản nhân viên dùng chung để xác nhận đơn:
  // Bắt buộc nhập tên nhân viên -> hệ thống tra DB và tự điền Mã NV riêng (VD: Nguyễn Thị Minh Anh -> NV-0101)
  const staffPage = await page.context().newPage();
  await staffPage.goto(`${frontend}/login?portal=studio`);
  await staffPage.locator('#login-email').fill('reception.demo@example.com');
  await staffPage.locator('#login-password').fill(DEMO_PW);
  await staffPage.locator('button[type="submit"]').click();
  await staffPage.waitForURL('**/dashboard/**');

  await staffPage.goto(`${frontend}/dashboard/retail-orders`);
  await expect(staffPage.getByTestId(`confirm-order-btn-${orderRef}`)).toBeVisible();
  await staffPage.getByTestId(`confirm-order-btn-${orderRef}`).click();

  const nameInput = staffPage.getByTestId('confirm-employee-name-input');
  const codeDisplay = staffPage.getByTestId('confirm-employee-code-display');
  await expect(nameInput).toBeVisible();
  await expect(nameInput).toHaveValue('');
  await expect(codeDisplay).toHaveValue('');

  // 1) Bấm xác nhận khi chưa nhập tên -> bị chặn và nhắc bắt buộc nhập tên
  await staffPage.getByTestId('submit-confirm-order').click();
  await expect(staffPage.getByTestId('confirm-employee-lookup-error')).toContainText('Bắt buộc nhập họ và tên');

  // 2) Nhập tên không có trong Database -> Mã NV vẫn trống và báo không tìm thấy
  await nameInput.fill('Người Lạ Chưa Cấp Mã');
  await expect(codeDisplay).toHaveValue('');
  await expect(staffPage.getByTestId('confirm-employee-not-found-hint')).toBeVisible();

  // 3) Nhập tên nhân viên có trong Database (không dấu/hoa thường cũng tự hiểu) -> tự động điền đúng Mã NV-0101
  await nameInput.fill('nguyen thi minh anh');
  await expect(codeDisplay).toHaveValue('NV-0101');
  await expect(staffPage.getByTestId('confirm-employee-matched-badge')).toContainText('Nguyễn Thị Minh Anh');
  await staffPage.getByTestId('submit-confirm-order').click();

  const confirmedRow = staffPage.getByTestId(`staff-order-row-${orderRef}`);
  await expect(confirmedRow).toContainText('NV-0101');
  await expect(confirmedRow).toContainText('Nguyễn Thị Minh Anh');
  await staffPage.close();

  // Khách hàng click vào bất kỳ đâu trong phần "Đơn hàng của bạn": thấy trạng thái Đã xác nhận, KHÔNG lộ Mã NV/Tên NV nội bộ
  await page.getByTestId(`customer-order-card-${orderRef}`).click();
  await expect(historyModal).toBeVisible();
  await expect(historyModal.getByTestId('order-history-status-box')).toContainText('Đã xác nhận');
  await expect(historyModal).not.toContainText('NV-0101');
  await expect(historyModal).not.toContainText('Nguyễn Thị Minh Anh');
  await historyModal.getByRole('button', { name: '✕' }).click();

  // Kiểm tra click bất kỳ đâu trên khối "Đơn hàng của bạn" ở tab Gói tập & Giao dịch cũng mở lịch sử
  await page.getByTestId('customer-tab-payments').click();
  await page.getByTestId('payments-tab-orders-card').locator('h2').click();
  await expect(historyModal).toBeVisible();

  expect(errors).toEqual([]);
});
