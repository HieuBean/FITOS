import { test, expect } from '@playwright/test';

const frontend = process.env.FITOS_TEST_FRONTEND_URL ?? 'http://127.0.0.1:3000';

test('has brand name and Shopee-style customer storefront sections', async ({ page }) => {
  await page.goto(frontend);
  await expect(page.locator('span:has-text("FITOS")').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: /Mua sắm thể thao/ })).toBeVisible();
  await expect(page.getByTestId('storefront-search-input')).toBeVisible();
  await expect(page.getByTestId('storefront-cart-button')).toBeVisible();
});
