import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import type { Book } from '../src/lib/api.ts';
import { groupBooksBySeries } from '../src/lib/seriesGroups.ts';

function book(id: number, series: string | null, series_index: number | null): Book {
  return {
    id,
    title: `Book ${id}`,
    authors: [],
    series,
    series_index,
    cover_url: null,
    formats: [],
  };
}

test('series groups retain first-seen order and sort their books by series index', () => {
  const grouped = groupBooksBySeries([
    book(1, 'Second series', 2),
    book(2, null, null),
    book(3, 'First series', null),
    book(4, 'Second series', 1),
    book(5, 'First series', 1),
    book(6, '   ', null),
  ]);

  assert.deepEqual(grouped.map((entry) => entry.kind === 'series' ? entry.name : entry.book.id), [
    'Second series',
    2,
    'First series',
    6,
  ]);
  assert.deepEqual(
    grouped.filter((entry) => entry.kind === 'series').map((entry) => entry.books.map(({ id }) => id)),
    [[4, 1], [5, 3]],
  );
});

test('books without a non-empty series remain individual entries in input order', () => {
  const noSeries = book(1, null, null);
  const blankSeries = book(2, '  ', 1);
  const one = book(3, 'Series', 2);
  const two = book(4, ' Series ', 1);

  assert.deepEqual(groupBooksBySeries([noSeries, blankSeries, one, two]), [
    { kind: 'book', book: noSeries },
    { kind: 'book', book: blankSeries },
    { kind: 'series', name: 'Series', books: [two, one] },
  ]);
});

test('a series with only one book stays an individual book entry', () => {
  const solo = book(10, 'Solo Series', 1);
  const first = book(11, 'Multi Series', 1);
  const second = book(12, 'Multi Series', 2);

  assert.deepEqual(groupBooksBySeries([solo, second, first]), [
    { kind: 'book', book: solo },
    { kind: 'series', name: 'Multi Series', books: [first, second] },
  ]);
});

test('mobile catalog CSS pins explicit grid columns for expanded series groups', () => {
  const css = readFileSync(new URL('../src/pages/Catalog.module.css', import.meta.url), 'utf8');
  // The file has more than one phone block; find the one that sets the grid's tracks.
  const mobileBlock = css.split('@media ').find((block) =>
    block.startsWith('(max-width: 600px)') && block.includes('.grid.density_comfortable')) ?? '';
  assert.notEqual(mobileBlock, '', 'expected the mobile grid media query in Catalog.module.css');
  assert.match(mobileBlock, /\.seriesGroupBooks\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(mobileBlock, /\.grid\.density_compact\s*\.seriesGroupBooks/);
  assert.match(mobileBlock, /\.grid\.density_dense\s*\.seriesGroupBooks/);
});
