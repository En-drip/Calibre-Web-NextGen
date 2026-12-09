import { test, expect } from '@playwright/test';

test('browse sidebar exposes only the compact navigation, without the removed editor', async ({ page }) => {
  await page.goto('/app');
  await expect(page.locator('main a[href*="/book/"]').first()).toBeVisible();

  const me = await page.request.get('/api/v1/auth/me').then((response) => response.json());
  const expected = [me.library_mode === 'personal_library' ? 'My Library' : 'Library'];
  if (me.library_mode === 'personal_library' && me.role?.browse_global) expected.push('Global Library');
  expected.push('Download Books', 'Tasks');

  const nav = page.getByRole('navigation', { name: 'Browse' });
  await expect(nav.getByRole('link')).toHaveText(expected);
  await expect(nav.getByRole('button', { name: 'Customize navigation' })).toHaveCount(0);
});
