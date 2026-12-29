import { Fragment, useMemo, useState, type MouseEvent, type ReactNode } from 'react';
import { ChevronUp, Layers } from 'lucide-react';
import type { Book, GroupedLibraryEntry } from '../lib/api';
import { groupBooksBySeries } from '../lib/seriesGroups';
import { useGroupedSeriesBooks } from '../lib/queries';
import { formatAuthors } from '../lib/authors';
import { useT } from '../lib/i18n';
import { useSeriesDisclosure } from '../lib/useSeriesDisclosure';
import { BookCover } from './BookCover';
import { Spinner } from './Spinner';
import styles from './SeriesGroupedBooks.module.css';

interface SeriesSummaryProps {
  open: boolean;
  name: string;
  count: number;
  coverUrl: string | null | undefined;
  authors: string[];
  pending?: boolean;
  onClick: (event: MouseEvent) => void;
}

function SeriesSummary({ open, name, count, coverUrl, authors, pending = false, onClick }: SeriesSummaryProps) {
  const t = useT();
  const countLabel = t(count === 1 ? '{count} book' : '{count} books', { count });
  const authorStr = formatAuthors(authors);

  if (open) {
    return (
      <summary onClick={onClick}>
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
    <summary className={styles.cardSummary} onClick={onClick} aria-busy={pending || undefined}>
      <div className={styles.coverStack}>
        <div className={styles.coverFace}>
          <BookCover coverUrl={coverUrl ?? null} title={name} authors={authors} />
          <span className={styles.countBadge}>
            {pending
              ? <span className={styles.pending}><Spinner size={12} /></span>
              : <Layers size={12} aria-hidden="true" focusable={false} />}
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
  const { ref, open, batch, onClick } = useSeriesDisclosure(true);
  const lead = books[0];

  return (
    <details
      ref={ref}
      open={open}
      className={styles.seriesDetails}
      data-testid="series-group"
    >
      <SeriesSummary
        open={open}
        name={name}
        count={books.length}
        coverUrl={lead?.cover_url}
        authors={lead?.authors ?? []}
        onClick={onClick}
      />
      {open && (
        <div className={groupBooksClassName} data-settled={batch === Infinity ? '' : undefined}>
          {books.slice(0, batch).map((book, index) => renderBook(book, index))}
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
  // Pointing at a series or tabbing to it is enough to fetch its books.
  const [wanted, setWanted] = useState(false);
  const query = useGroupedSeriesBooks({
    scope,
    seriesId,
    search,
    filter,
    showHidden,
    enabled: wanted,
  });
  const { ref, open, pending, batch, onClick } = useSeriesDisclosure(!!query.data || query.isError);
  const want = () => setWanted(true);
  const count = query.data ? query.data.total : bookCount;
  const resolvedCover = coverUrl ?? query.data?.items[0]?.cover_url ?? null;
  const resolvedAuthors = authors.length > 0 ? authors : (query.data?.items[0]?.authors ?? []);

  return (
    <details
      ref={ref}
      open={open}
      className={styles.seriesDetails}
      data-testid="series-group"
      onPointerEnter={want}
      onFocus={want}
    >
      <SeriesSummary
        open={open}
        name={name}
        count={count}
        coverUrl={resolvedCover}
        authors={resolvedAuthors}
        pending={pending}
        onClick={(event) => {
          want();
          if (!open && query.isError) void query.refetch();
          onClick(event);
        }}
      />
      {open && (
        <div className={groupBooksClassName} data-settled={batch === Infinity ? '' : undefined}>
          {query.error ? (
            <p role="alert">{t('Failed to load books.')}</p>
          ) : (
            (query.data?.items ?? []).slice(0, batch).map((book, index) => renderBook(book, index))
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
