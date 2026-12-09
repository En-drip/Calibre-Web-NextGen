import type { Book } from './api';

export type SeriesGroupEntry =
  | { kind: 'series'; name: string; books: Book[] }
  | { kind: 'book'; book: Book };

export function groupBooksBySeries(books: Book[]): SeriesGroupEntry[] {
  const groups = new Map<string, Book[]>();
  for (const book of books) {
    const series = book.series?.trim();
    if (!series) continue;
    const members = groups.get(series) ?? [];
    members.push(book);
    groups.set(series, members);
  }

  const entries: SeriesGroupEntry[] = [];
  const emitted = new Set<string>();
  for (const book of books) {
    const series = book.series?.trim();
    if (!series) {
      entries.push({ kind: 'book', book });
    } else if (!emitted.has(series)) {
      emitted.add(series);
      const members = groups.get(series)!;
      if (members.length < 2) {
        entries.push({ kind: 'book', book: members[0] });
        continue;
      }
      members.sort((a, b) => {
        const left = a.series_index ?? Number.POSITIVE_INFINITY;
        const right = b.series_index ?? Number.POSITIVE_INFINITY;
        return left - right;
      });
      entries.push({ kind: 'series', name: series, books: members });
    }
  }
  return entries;
}
