import { test, expect, type Page } from '@playwright/test';

type ListedBook = {
  id: number;
  title: string;
  series: string | null;
  series_index: number | null;
  [key: string]: unknown;
};

function orderedFixture(items: ListedBook[]): ListedBook[] | null {
  const seriesBooks = items.filter((book) => book.series?.trim());
  const series = seriesBooks.find((candidate) =>
    seriesBooks.filter((book) => book.series?.trim() === candidate.series?.trim()).length >= 2,
  )?.series?.trim();
  const standalone = items.find((book) => !book.series?.trim());
  if (!series || !standalone) return null;

  const members = seriesBooks.filter((book) => book.series?.trim() === series).slice(0, 2);
  return [
    { ...members[0], series: 'E2E Ordered Series', series_index: 2 },
    { ...members[1], series: 'E2E Ordered Series', series_index: 1 },
    { ...standalone, series: null, series_index: null },
  ];
}

async function interceptListings(page: Page, scope: 'my' | 'global', books: ListedBook[]) {
  const seriesId = 9001;
  let seriesRequests = 0;

  await page.route('**/api/v1/library/grouped?*', async (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('scope') !== scope) {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      json: {
        entries: [
          {
            kind: 'series',
            series_id: seriesId,
            name: 'E2E Ordered Series',
            book_count: 2,
            cover_book_id: books[1].id,
            cover_url: (books[1].cover_url as string | null | undefined) ?? null,
            authors: (books[1].authors as string[] | undefined) ?? [],
          },
          { kind: 'book', book: books[2] },
        ],
        page: 1,
        per_page: 24,
        total: 2,
        total_books: books.length,
        sort: 'new',
        sort_persistable: true,
        filter: 'all',
      },
    });
  });

  await page.route(`**/api/v1/library/grouped/series/${seriesId}?*`, async (route) => {
    seriesRequests += 1;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      json: {
        series_id: seriesId,
        items: [books[1], books[0]],
        total: 2,
      },
    });
  });

  const flatPattern = scope === 'my' ? '**/api/v1/books?*' : '**/api/v1/library/global?*';
  await page.route(flatPattern, async (route) => {
    const response = await route.fetch();
    const payload = await response.json();
    await route.fulfill({
      response,
      json: { ...payload, items: books, page: 1, per_page: books.length, total: books.length },
    });
  });

  return () => seriesRequests;
}

async function expectLazyOrderedGroup(
  page: Page,
  gridTestId: string,
  fixture: ListedBook[],
  getSeriesRequests: () => number,
) {
  const group = page.getByTestId(gridTestId).getByTestId('series-group');
  await expect(group).toHaveCount(1);
  await expect(group.locator('summary')).toContainText('E2E Ordered Series');
  expect(await group.evaluate((details) => (details as HTMLDetailsElement).open)).toBe(false);
  expect(getSeriesRequests()).toBe(0);

  await group.locator('summary').click();
  const bookLinks = group.locator('a[aria-label^="Open details for"]');
  await expect(bookLinks).toHaveCount(2);
  expect(getSeriesRequests()).toBe(1);
  await expect(bookLinks.nth(0)).toHaveAttribute('href', new RegExp(`/book/${fixture[1].id}$`));
  await expect(bookLinks.nth(1)).toHaveAttribute('href', new RegExp(`/book/${fixture[0].id}$`));
}

test('My Library groups series server-side by default, lazy-loads on expand, and remembers flat mode', async ({ page }) => {
  const me = await page.request.get('/api/v1/auth/me').then((response) => response.json());
  test.skip(me.library_mode !== 'personal_library', 'My Library is available only in personal-library mode');
  const response = await page.request.get('/api/v1/books?per_page=500&sort=new');
  expect(response.ok(), await response.text()).toBeTruthy();
  const fixture = orderedFixture(((await response.json()) as { items: ListedBook[] }).items);
  if (!fixture) {
    test.skip(true, 'the seeded My Library needs a series with two books and a standalone book');
    return;
  }

  const getSeriesRequests = await interceptListings(page, 'my', fixture);
  await page.addInitScript(() => localStorage.removeItem('cwng:library-group-by-series-v1'));
  await page.goto('/app');
  const toggle = page.getByTestId('library-grouping-toggle');
  await expect(toggle.getByRole('button', { name: 'By series' })).toHaveAttribute('aria-pressed', 'true');
  await expectLazyOrderedGroup(page, 'catalog-grid', fixture, getSeriesRequests);
  await expect(page.getByRole('link', { name: `Open details for ${fixture[2].title}`, exact: true })).toBeVisible();

  await toggle.getByRole('button', { name: 'Flat list' }).click();
  await expect(page.getByTestId('catalog-grid').getByTestId('series-group')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Flat list' })).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => localStorage.getItem('cwng:library-group-by-series-v1'))).toBe('0');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Flat list' })).toHaveAttribute('aria-pressed', 'true');
});

test('Global Library groups the full archive server-side and lazy-loads series members', async ({ page }) => {
  const me = await page.request.get('/api/v1/auth/me').then((response) => response.json());
  test.skip(me.library_mode !== 'personal_library' || !me.role?.browse_global,
    'Global Library requires personal-library mode and browse permission');
  const response = await page.request.get(
    '/api/v1/library/global?page=1&per_page=500&sort=new&filter=all',
  );
  expect(response.ok(), await response.text()).toBeTruthy();
  const fixture = orderedFixture(((await response.json()) as { items: ListedBook[] }).items);
  if (!fixture) {
    test.skip(true, 'the seeded Global Library needs a series with two books and a standalone book');
    return;
  }

  const getSeriesRequests = await interceptListings(page, 'global', fixture);
  await page.addInitScript(() => localStorage.removeItem('cwng:library-group-by-series-v1'));
  await page.goto('/app/global');
  const toggle = page.getByTestId('library-grouping-toggle');
  await expect(toggle.getByRole('button', { name: 'By series' })).toHaveAttribute('aria-pressed', 'true');
  await expectLazyOrderedGroup(page, 'global-library-grid', fixture, getSeriesRequests);

  await toggle.getByRole('button', { name: 'Flat list' }).click();
  await expect(page.getByTestId('global-library-grid').getByTestId('series-group')).toHaveCount(0);
  await expect(page.getByRole('link', { name: `Open details for ${fixture[2].title}`, exact: true })).toBeVisible();
});
