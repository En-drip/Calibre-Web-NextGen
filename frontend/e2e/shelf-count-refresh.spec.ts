import { test, expect, type Page } from '@playwright/test';

async function csrfToken(page: Page): Promise<string> {
  const res = await page.request.get('/api/v1/auth/csrf');
  return ((await res.json()) as { csrf_token: string }).csrf_token;
}

test('compact navigation omits shelf links while shelf pages still reflect archive state', async ({ page }) => {
  const headers = { 'X-CSRFToken': await csrfToken(page) };
  const books = (await (await page.request.get('/api/v1/books?per_page=1')).json()) as {
    items: Array<{ id: number; title: string }>;
  };
  test.skip((books.items ?? []).length < 1, 'no seeded book to shelve');
  const book = books.items[0];

  const shelfName = `e2e-compact-nav-${Date.now()}`;
  const created = await page.request.post('/api/v1/shelves', { headers, data: { name: shelfName } });
  expect(created.ok(), 'shelf create should succeed').toBeTruthy();
  const shelfId = ((await created.json()) as { id: number }).id;
  const add = await page.request.post(`/api/v1/shelves/${shelfId}/books/${book.id}`, { headers });
  expect(add.ok(), 'adding the book to the shelf should succeed').toBeTruthy();

  try {
    await page.goto('/app');
    const nav = page.getByRole('navigation', { name: 'Browse' });
    await expect(nav.locator(`a[href$="/shelf/${shelfId}"]`)).toHaveCount(0);

    const bookLink = page.getByRole('link', { name: `Open details for ${book.title}`, exact: true });
    await page.goto(`/app/shelf/${shelfId}`);
    await expect(page.getByRole('heading', { name: shelfName, exact: true })).toBeVisible();
    await expect(bookLink).toBeVisible();

    await page.goto(`/app/book/${book.id}`);
    await page.getByTestId('book-actions-menu').click();
    await page.getByTestId('archive-book-toggle').click();
    await page.goto(`/app/shelf/${shelfId}`);
    await expect(page.getByRole('link', { name: `Open details for ${book.title}`, exact: true })).toHaveCount(0);

    await page.goto(`/app/book/${book.id}`);
    await page.getByTestId('book-actions-menu').click();
    await page.getByTestId('archive-book-toggle').click();
    await page.goto(`/app/shelf/${shelfId}`);
    await expect(page.getByRole('link', { name: `Open details for ${book.title}`, exact: true })).toBeVisible();
  } finally {
    const detail = await page.request.get(`/api/v1/books/${book.id}`);
    if (detail.ok() && ((await detail.json()) as { archived?: boolean }).archived) {
      await page.request.post(`/api/v1/books/${book.id}/archived`, { headers }).catch(() => {});
    }
    await page.request.post(`/api/v1/shelves/${shelfId}/delete`, { headers }).catch(() => {});
  }
});
