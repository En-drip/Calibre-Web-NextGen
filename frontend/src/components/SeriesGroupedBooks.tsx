import { Fragment, useMemo, type ReactNode } from 'react';
import type { Book } from '../lib/api';
import { groupBooksBySeries } from '../lib/seriesGroups';
import { useT } from '../lib/i18n';

interface SeriesGroupedBooksProps {
  books: Book[];
  groupClassName: string;
  groupBooksClassName: string;
  renderBook: (book: Book, index: number) => ReactNode;
}

export function SeriesGroupedBooks({
  books,
  groupClassName,
  groupBooksClassName,
  renderBook,
}: SeriesGroupedBooksProps) {
  const t = useT();
  const entries = useMemo(() => groupBooksBySeries(books), [books]);
  let bookIndex = 0;

  return (
    <>
      {entries.map((entry) => {
        if (entry.kind === 'book') {
          const index = bookIndex++;
          return <Fragment key={entry.book.id}>{renderBook(entry.book, index)}</Fragment>;
        }
        return (
          <details className={groupClassName} key={`series:${entry.name}`} data-testid="series-group">
            <summary>
              <span>{entry.name}</span>
              <span>{t(entry.books.length === 1 ? '{count} book' : '{count} books', { count: entry.books.length })}</span>
            </summary>
            <div className={groupBooksClassName}>
              {entry.books.map((book) => renderBook(book, bookIndex++))}
            </div>
          </details>
        );
      })}
    </>
  );
}
