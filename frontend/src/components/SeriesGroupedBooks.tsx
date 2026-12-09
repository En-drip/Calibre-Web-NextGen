import { Fragment, useMemo, useState, type ReactNode } from 'react';
import type { Book, GroupedLibraryEntry } from '../lib/api';
import { groupBooksBySeries } from '../lib/seriesGroups';
import { useGroupedSeriesBooks } from '../lib/queries';
import { useT } from '../lib/i18n';
import { SpinnerCentered } from './Spinner';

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

interface LazySeriesGroupProps {
  seriesId: number;
  name: string;
  bookCount: number;
  scope: 'my' | 'global';
  search?: string;
  filter?: string;
  showHidden?: boolean;
  groupClassName: string;
  groupBooksClassName: string;
  renderBook: (book: Book, index: number) => ReactNode;
}

function LazySeriesGroup({
  seriesId,
  name,
  bookCount,
  scope,
  search,
  filter,
  showHidden,
  groupClassName,
  groupBooksClassName,
  renderBook,
}: LazySeriesGroupProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const query = useGroupedSeriesBooks({
    scope,
    seriesId,
    search,
    filter,
    showHidden,
    enabled: open,
  });
  const count = query.data ? query.data.total : bookCount;

  return (
    <details
      className={groupClassName}
      data-testid="series-group"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>
        <span>{name}</span>
        <span>{t(count === 1 ? '{count} book' : '{count} books', { count })}</span>
      </summary>
      {open && (
        <div className={groupBooksClassName}>
          {query.isLoading ? (
            <SpinnerCentered size={24} />
          ) : query.error ? (
            <p role="alert">{t('Failed to load books.')}</p>
          ) : (
            (query.data?.items ?? []).map((book, index) => renderBook(book, index))
          )}
        </div>
      )}
    </details>
  );
}

interface ServerSeriesGroupedBooksProps {
  entries: GroupedLibraryEntry[];
  scope: 'my' | 'global';
  search?: string;
  filter?: string;
  showHidden?: boolean;
  groupClassName: string;
  groupBooksClassName: string;
  renderBook: (book: Book, index: number) => ReactNode;
}

export function ServerSeriesGroupedBooks({
  entries,
  scope,
  search,
  filter,
  showHidden,
  groupClassName,
  groupBooksClassName,
  renderBook,
}: ServerSeriesGroupedBooksProps) {
  let bookIndex = 0;

  return (
    <>
      {entries.map((entry) => {
        if (entry.kind === 'book') {
          const index = bookIndex++;
          return <Fragment key={`book:${entry.book.id}`}>{renderBook(entry.book, index)}</Fragment>;
        }
        return (
          <LazySeriesGroup
            key={`series:${entry.series_id}`}
            seriesId={entry.series_id}
            name={entry.name}
            bookCount={entry.book_count}
            scope={scope}
            search={search}
            filter={filter}
            showHidden={showHidden}
            groupClassName={groupClassName}
            groupBooksClassName={groupBooksClassName}
            renderBook={renderBook}
          />
        );
      })}
    </>
  );
}
