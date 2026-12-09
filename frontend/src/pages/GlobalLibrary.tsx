import { BookListExport } from '../components/BookListExport';
import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { Link, useLocation, useSearch } from 'wouter';
import { BookCard } from '../components/BookCard';
import { LibraryGroupingToggle } from '../components/LibraryGroupingToggle';
import { ServerSeriesGroupedBooks } from '../components/SeriesGroupedBooks';
import { EmptyState } from '../components/EmptyState';
import { Spinner, SpinnerCentered } from '../components/Spinner';
import { ApiError, type Book, type GroupedLibraryEntry } from '../lib/api';
import { useAnnouncer } from '../lib/a11y/announcer';
import { useAddToMyLibrary, useGlobalLibrary, useGroupedLibrary, useMe } from '../lib/queries';
import { usePersistentBool } from '../lib/usePersistentBool';
import { useCatalogDensity } from '../lib/catalogDensity';
import { useCardActionsHidden } from '../lib/useCardActionsHidden';
import { useReadingTagsHidden } from '../lib/useReadingTagsHidden';
import { useShelfBadgesHidden } from '../lib/useShelfBadgesHidden';
import { selectedCustomColumns } from '../lib/customColumnDisplay';
import { useT } from '../lib/i18n';
import catalogStyles from './Catalog.module.css';
import styles from './GlobalLibrary.module.css';

function appendUnique(previous: Book[], incoming: Book[]) {
  const byId = new Map(previous.map((book) => [book.id, book]));
  incoming.forEach((book) => byId.set(book.id, book));
  return [...byId.values()];
}

function groupedEntryKey(entry: GroupedLibraryEntry): string {
  return entry.kind === 'series' ? `series:${entry.series_id}` : `book:${entry.book.id}`;
}

function appendUniqueEntries(previous: GroupedLibraryEntry[], incoming: GroupedLibraryEntry[]) {
  const byKey = new Map(previous.map((entry) => [groupedEntryKey(entry), entry]));
  incoming.forEach((entry) => byKey.set(groupedEntryKey(entry), entry));
  return [...byKey.values()];
}

export function GlobalLibrary() {
  const t = useT();
  const announce = useAnnouncer();
  const me = useMe().data;
  const [, navigate] = useLocation();
  const rawSearch = useSearch();
  const initial = new URLSearchParams(rawSearch);
  const [onlyMissing, setOnlyMissing] = usePersistentBool(
    'cwng:global-unowned-v1', initial.get('scope') === 'unowned');
  const [groupBySeries, setGroupBySeries] = usePersistentBool('cwng:library-group-by-series-v1', true);
  const [query, setQuery] = useState(initial.get('q') ?? '');
  const [search, setSearch] = useState(initial.get('q') ?? '');
  const [sort, setSort] = useState('new');
  const [density] = useCatalogDensity();
  const [cardActionsHidden] = useCardActionsHidden();
  const [readingTagsHidden] = useReadingTagsHidden();
  const [shelfBadgesHidden] = useShelfBadgesHidden();
  const [page, setPage] = useState(1);
  const [books, setBooks] = useState<Book[]>([]);
  const [groupedEntries, setGroupedEntries] = useState<GroupedLibraryEntry[]>([]);
  const filter = onlyMissing ? 'not_in_my_library' : 'all';
  const flatListing = useGlobalLibrary({ page, search, sort, filter, enabled: !groupBySeries });
  const groupedListing = useGroupedLibrary({
    scope: 'global', page, perPage: 24, search, sort, filter, enabled: groupBySeries,
  });
  const add = useAddToMyLibrary();

  useEffect(() => {
    if (me?.library_mode === 'monolibrary') navigate('/', { replace: true });
  }, [me?.library_mode, navigate]);

  useEffect(() => {
    setPage(1);
    setBooks([]);
    setGroupedEntries([]);
    const params = new URLSearchParams();
    if (onlyMissing) params.set('scope', 'unowned');
    if (search) params.set('q', search);
    const suffix = params.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${suffix ? `?${suffix}` : ''}`);
  }, [onlyMissing, search, sort, groupBySeries]);

  useEffect(() => {
    if (groupBySeries || !flatListing.data || flatListing.isPlaceholderData) return;
    setBooks((current) => page === 1 ? flatListing.data!.items : appendUnique(current, flatListing.data!.items));
  }, [groupBySeries, flatListing.data, flatListing.isPlaceholderData, page]);

  useEffect(() => {
    if (!groupBySeries || !groupedListing.data || groupedListing.isPlaceholderData) return;
    setGroupedEntries((current) => page === 1
      ? groupedListing.data!.entries
      : appendUniqueEntries(current, groupedListing.data!.entries));
  }, [groupBySeries, groupedListing.data, groupedListing.isPlaceholderData, page]);

  const activeData = groupBySeries ? groupedListing.data : flatListing.data;
  const activeError = groupBySeries ? groupedListing.error : flatListing.error;
  const activeLoading = groupBySeries ? groupedListing.isLoading : flatListing.isLoading;
  const activeFetching = groupBySeries ? groupedListing.isFetching : flatListing.isFetching;
  const activePlaceholder = groupBySeries ? groupedListing.isPlaceholderData : flatListing.isPlaceholderData;

  useEffect(() => {
    if (!activeData || activePlaceholder || activeData.sort_persistable === false
        || !activeData.sort || activeData.sort === sort) return;
    setSort(activeData.sort);
  }, [activeData, activePlaceholder, sort]);

  if (me?.library_mode === 'monolibrary') return <SpinnerCentered size={40} />;

  const denied = activeError instanceof ApiError && activeError.status === 403;
  const total = groupBySeries ? (groupedListing.data?.total_books ?? 0) : (flatListing.data?.total ?? 0);
  const hasMore = groupBySeries
    ? groupedEntries.length < (groupedListing.data?.total ?? 0)
    : books.length < (flatListing.data?.total ?? 0);
  const hasItems = groupBySeries ? groupedEntries.length > 0 : books.length > 0;
  const customColumns = selectedCustomColumns(activeData?.custom_column_definitions, me);
  const sortOptions = [
    { value: 'recent', label: t('Recent') },
    { value: 'ratingdesc', label: t('Your rating, highest first') },
    { value: 'ratingasc', label: t('Your rating, lowest first') },
    { value: 'new', label: t('Recently added') },
    { value: 'old', label: t('Oldest') },
    { value: 'abc', label: t('Title A–Z') },
    { value: 'authaz', label: t('Author A–Z') },
    ...(activeData?.custom_sort_options ?? []),
  ];

  const addBook = (book: Book) => add.mutate(book.id, {
    onSuccess: () => announce(t('Added to your library')),
    onError: () => announce(t('Could not add the book. Please try again.'), { assertive: true }),
  });
  const renderBook = (book: Book) => {
    const owned = book.in_my_library !== false;
    return <BookCard key={book.id} book={book} membership={owned ? 'owned' : 'unowned'}
      detailsEnabled
      canRead={owned && !!me?.role?.viewer}
      hideActions={cardActionsHidden}
      hideReadingTags={readingTagsHidden}
      hideShelfTags={shelfBadgesHidden}
      customColumnDefinitions={customColumns}
      onAddToLibrary={owned ? undefined : addBook}
      addPending={add.isPending && add.variables === book.id} />;
  };

  return (
    <main className={catalogStyles.container} data-testid="global-library-page">
      <div className={catalogStyles.header}>
        <h1 className={catalogStyles.title}>{t('Global Library')}</h1>
        {total > 0 && <span className={catalogStyles.count} role="status">{t('{count} books', { count: total })}</span>}
      </div>
      <p className={styles.intro}>{t('The whole archive. Add books to your library from here.')}</p>

      <div className={catalogStyles.toolbar}>
        <BookListExport disabled={activeLoading || activePlaceholder || !!activeError} source={{ source: 'global', params: { search, sort, filter } }} />
        <LibraryGroupingToggle grouped={groupBySeries} onChange={setGroupBySeries} />

        <div className={styles.scope} role="group" aria-label={t('Library scope')}>
          <button type="button" aria-pressed={!onlyMissing} onClick={() => setOnlyMissing(false)}>{t('All')}</button>
          <button type="button" aria-pressed={onlyMissing} onClick={() => setOnlyMissing(true)}>{t('Not in your library')}</button>
        </div>
        <form className={catalogStyles.searchWrap} onSubmit={(event) => { event.preventDefault(); setSearch(query.trim()); }}>
          <Search size={15} className={catalogStyles.searchIcon} aria-hidden="true" focusable={false} />
          <label className="sr-only" htmlFor="global-library-search">{t('Search')}</label>
          <input id="global-library-search" type="search" className={catalogStyles.searchInput}
            value={query} onChange={(event) => setQuery(event.target.value)}
            placeholder={t('Search title, author…')} />
        </form>
        <select className={catalogStyles.sortSelect} value={sort} onChange={(event) => setSort(event.target.value)}
          aria-label={t('Sort order')}>
          {sortOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </div>

      {activeLoading && !hasItems ? (
        <div className={`${catalogStyles.grid} ${catalogStyles[`density_${density}`]}`}><div className={catalogStyles.gridLoading}><SpinnerCentered size={36} /></div></div>
      ) : denied ? (
        <EmptyState message={t("You don't have access to the global library. Ask an administrator to grant it.")} />
      ) : activeError ? (
        <EmptyState message={activeError instanceof Error ? activeError.message : t('Failed to load books.')} />
      ) : !hasItems ? (
        <EmptyState message={onlyMissing
          ? t('Every book here is already in your library.')
          : t('No books here.')} />
      ) : (
        <>
          <div className={`${catalogStyles.grid} ${catalogStyles[`density_${density}`]} ${catalogStyles.gridGrouped}`} data-testid="global-library-grid">
            {groupBySeries ? (
              <ServerSeriesGroupedBooks
                entries={groupedEntries}
                scope="global"
                search={search}
                filter={filter}
                groupClassName={catalogStyles.seriesGroup}
                groupBooksClassName={catalogStyles.seriesGroupBooks}
                renderBook={renderBook}
              />
            ) : books.map(renderBook)}
          </div>
          {hasMore && <div className={catalogStyles.loadMore}>
            <button type="button" className={catalogStyles.loadMoreButton} disabled={activeFetching}
              onClick={() => setPage((current) => current + 1)}>{t('Load more')}</button>
            {activeFetching && <span className={catalogStyles.loadMoreStatus} role="status"><Spinner size={16} />{t('Loading…')}</span>}
          </div>}
        </>
      )}
      <Link href="/" className={styles.back}>{t('My Library')}</Link>
    </main>
  );
}
