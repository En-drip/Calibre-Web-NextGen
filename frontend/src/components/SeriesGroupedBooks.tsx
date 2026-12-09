import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { ChevronUp, Layers } from 'lucide-react';
import type { Book, GroupedLibraryEntry } from '../lib/api';
import { groupBooksBySeries } from '../lib/seriesGroups';
import { useGroupedSeriesBooks } from '../lib/queries';
import { formatAuthors } from '../lib/authors';
import { useT } from '../lib/i18n';
import { BookCover } from './BookCover';
import { SpinnerCentered } from './Spinner';
import styles from './SeriesGroupedBooks.module.css';

interface SeriesSummaryProps {
  open: boolean;
  name: string;
  count: number;
  coverUrl: string | null | undefined;
  authors: string[];
}

function SeriesSummary({ open, name, count, coverUrl, authors }: SeriesSummaryProps) {
  const t = useT();
  const countLabel = t(count === 1 ? '{count} book' : '{count} books', { count });
  const authorStr = formatAuthors(authors);

  if (open) {
    return (
      <summary>
        <div className={styles.openHeader}>
          <div className={styles.openHeaderLeft}>
            <div className={styles.openThumb}>
              <BookCover coverUrl={coverUrl ?? null} title={name} authors={authors} />
            </div>
            <div className={styles.openTitles}>
              <span className={styles.openName} dir="auto">{name}</span>
              {authorStr && <span className={styles.openAuthor} dir="auto">{authorStr}</span>}
            </div>
          </div>
          <div className={styles.openHeaderRight}>
            <span>{countLabel}</span>
            <ChevronUp size={18} aria-hidden="true" focusable={false} />
          </div>
        </div>
      </summary>
    );
  }

  return (
    <summary className={styles.cardSummary}>
      <div className={styles.coverStack}>
        <div className={styles.coverFace}>
          <BookCover coverUrl={coverUrl ?? null} title={name} authors={authors} />
          <span className={styles.countBadge}>
            <Layers size={12} aria-hidden="true" focusable={false} />
            <span>{countLabel}</span>
          </span>
        </div>
      </div>
      <div className={styles.info}>
        <span className={styles.title} dir="auto">{name}</span>
        {authorStr && <span className={styles.author} dir="auto">{authorStr}</span>}
      </div>
    </summary>
  );
}

interface ClientSeriesGroupProps {
  name: string;
  books: Book[];
  groupBooksClassName: string;
  renderBook: (book: Book, index: number) => ReactNode;
}

function ClientSeriesGroup({
  name,
  books,
  groupBooksClassName,
  renderBook,
}: ClientSeriesGroupProps) {
  const [open, setOpen] = useState(false);
  const lead = books[0];

  return (
    <details
      className={styles.seriesDetails}
      data-testid="series-group"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <SeriesSummary
        open={open}
        name={name}
        count={books.length}
        coverUrl={lead?.cover_url}
        authors={lead?.authors ?? []}
      />
      {open && (
        <div className={groupBooksClassName}>
          {books.map((book, index) => renderBook(book, index))}
        </div>
      )}
    </details>
  );
}

interface SeriesGroupedBooksProps {
  books: Book[];
  groupClassName?: string;
  groupBooksClassName: string;
  renderBook: (book: Book, index: number) => ReactNode;
}

export function SeriesGroupedBooks({
  books,
  groupBooksClassName,
  renderBook,
}: SeriesGroupedBooksProps) {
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
          <ClientSeriesGroup
            key={`series:${entry.name}`}
            name={entry.name}
            books={entry.books}
            groupBooksClassName={groupBooksClassName}
            renderBook={renderBook}
          />
        );
      })}
    </>
  );
}

interface LazySeriesGroupProps {
  seriesId: number;
  name: string;
  bookCount: number;
  coverUrl?: string | null;
  authors?: string[];
  scope: 'my' | 'global';
  search?: string;
  filter?: string;
  showHidden?: boolean;
  groupBooksClassName: string;
  renderBook: (book: Book, index: number) => ReactNode;
}

function LazySeriesGroup({
  seriesId,
  name,
  bookCount,
  coverUrl,
  authors = [],
  scope,
  search,
  filter,
  showHidden,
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
  const resolvedCover = coverUrl ?? query.data?.items[0]?.cover_url ?? null;
  const resolvedAuthors = authors.length > 0 ? authors : (query.data?.items[0]?.authors ?? []);

  return (
    <details
      className={styles.seriesDetails}
      data-testid="series-group"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <SeriesSummary
        open={open}
        name={name}
        count={count}
        coverUrl={resolvedCover}
        authors={resolvedAuthors}
      />
      {open && (
        <div className={groupBooksClassName}>
          {query.isLoading ? (
            <div className={styles.loadingBox}>
              <SpinnerCentered size={24} />
            </div>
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
  groupClassName?: string;
  groupBooksClassName: string;
  renderBook: (book: Book, index: number) => ReactNode;
}

export function ServerSeriesGroupedBooks({
  entries,
  scope,
  search,
  filter,
  showHidden,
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
            coverUrl={entry.cover_url}
            authors={entry.authors}
            scope={scope}
            search={search}
            filter={filter}
            showHidden={showHidden}
            groupBooksClassName={groupBooksClassName}
            renderBook={renderBook}
          />
        );
      })}
    </>
  );
}
