import { test, expect, type Page } from '@playwright/test';

async function csrfToken(page: Page): Promise<string> {
  const res = await page.request.get('/api/v1/auth/csrf');
  return ((await res.json()) as { csrf_token: string }).csrf_token;
}

test('ordinary navigation omits shelf shortcuts while shelves remain available for drag targets', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'desktop fine-pointer rail only');

  const headers = { 'X-CSRFToken': await csrfToken(page) };
  const name = `Compact nav shelf ${Date.now()}`;
  const created = await page.request.post('/api/v1/shelves', { headers, data: { name } });
  expect(created.ok(), 'shelf create should succeed').toBeTruthy();
  const shelfId = ((await created.json()) as { id: number }).id;

  try {
    await page.addInitScript(() => localStorage.setItem('cwng:sidebar-pinned', '0'));
    await page.goto('/app/');
    const nav = page.getByRole('navigation', { name: 'Browse' });
    const me = await page.request.get('/api/v1/auth/me').then((response) => response.json());
    await expect(nav.getByRole('link')).toHaveCount(
      me.library_mode === 'personal_library' && me.role?.browse_global ? 4 : 3,
    );
    await expect(nav.locator(`a[href$="/shelf/${shelfId}"]`)).toHaveCount(0);
    await expect(nav.locator('[data-shelf-drop]')).toHaveCount(0);
    await expect(nav.getByRole('link', { name: 'Tasks', exact: true })).toBeVisible();
  } finally {
    await page.request.post(`/api/v1/shelves/${shelfId}/delete`, { headers }).catch(() => {});
  }
});
