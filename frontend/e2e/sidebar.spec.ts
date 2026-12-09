import { test, expect, type Locator, type Page } from '@playwright/test';

async function expectCompactNavigation(page: Page, nav: Locator) {
  const me = await page.request.get('/api/v1/auth/me').then((response) => response.json());
  const expected = [me.library_mode === 'personal_library' ? 'My Library' : 'Library'];
  if (me.library_mode === 'personal_library' && me.role?.browse_global) expected.push('Global Library');
  expected.push('Download Books', 'Tasks');

  await expect(nav.getByRole('link')).toHaveText(expected);
  await expect(nav.getByRole('link', { name: 'Download Books', exact: true }))
    .toHaveAttribute('href', 'https://searchbooks.gottipros.de');
  await expect(nav.getByRole('link', { name: 'Download Books', exact: true }))
    .toHaveAttribute('target', '_blank');
  await expect(nav.getByRole('link', { name: 'Find books', exact: true })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: 'About', exact: true })).toHaveCount(0);
}

test.describe('compact library navigation', () => {
  test('desktop rail contains only the requested destinations', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'persistent rail exists only on the desktop project');

    await page.goto('/app');
    await expect(page.locator('main a[href*="/book/"]').first()).toBeVisible();
    await expectCompactNavigation(page, page.getByRole('navigation', { name: 'Browse' }));
  });

  test('mobile drawer contains only the requested destinations', async ({ page }, testInfo) => {
    test.skip(!['mobile', 'ipad-touch'].includes(testInfo.project.name), 'off-canvas drawer projects only');

    await page.goto('/app');
    await expect(page.locator('main a[href*="/book/"]').first()).toBeVisible();
    await page.getByRole('button', { name: /open navigation/i }).click();
    await expectCompactNavigation(page, page.getByRole('navigation', { name: 'Browse' }));
  });
});
