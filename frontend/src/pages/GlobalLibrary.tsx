import { CardDisplayToggles, DensityChoice, ViewSettingsMenu } from '../components/ViewSettingsMenu';
import { useEffect, useRef, useState, type SetStateAction } from 'react';
import { Search, SlidersHorizontal } from 'lucide-react';
import { Link, useLocation, useSearch } from 'wouter';
import { BookCard } from '../components/BookCard';
import { LibraryGroupingToggle } from '../components/LibraryGroupingToggle';
import { ServerSeriesGroupedBooks } from '../components/SeriesGroupedBooks';
import { SelectControls, SelectionBar, useBookSelection } from '../components/BookSelection';
import { EmptyState } from '../components/EmptyState';
import { Spinner, SpinnerCentered } from '../components/Spinner';
import { apiGet, ApiError, type Book, type GroupedLibraryEntry } from '../lib/api';
import { useGlobalLibrary, useGroupedLibrary, useMe } from '../lib/queries';
import { useAddBookToLibrary } from '../lib/useAddBookToLibrary';
import { usePersistentBool } from '../lib/usePersistentBool';
import { useCatalogDensity } from '../lib/catalogDensity';
import { useCardDisplay } from '../lib/useCardDisplay';
import { useStickyToolbar } from '../lib/useStickyToolbar';
import { selectedCustomColumns } from '../lib/customColumnDisplay';
import { useT } from '../lib/i18n';
import { PageLayout } from '../components/PageLayout';
import { PAGE_ICONS } from '../lib/pageIcons';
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
  const me = useMe().data;
  const [, navigate] = useLocation();
  const rawSearch = useSearch();
  const initial = new URLSearchParams(rawSearch);
  const [onlyMissing, setOnlyMissing] = usePersistentBool(
    'cwng:global-unowned-v1', initial.get('scope') === 'unowned');
  const [query, setQuery] = useState(initial.get('q') ?? '');
  const [search, setSearch] = useState(initial.get('q') ?? '');
  const [sort, setSort] = useState('new');
  const [density, setDensity] = useCatalogDensity();
  const cardDisplay = useCardDisplay();
  const { markerRef, toolbarRef } = useStickyToolbar();
  const [page, setPage] = useState(1);
  const [books, setBooks] = useState<Book[]>([]);
  const filter = onlyMissing ? 'not_in_my_library' : 'all';
  const [groupedEntries, setGroupedEntries] = useState<GroupedLibraryEntry[]>([]);
  const addProps = useAddBookToLibrary((action: SetStateAction<Book[]>) => {
    setBooks(action);
    if (typeof action === 'function') setGroupedEntries((current) => current.map((entry) =>
      entry.kind === 'book' ? { ...entry, book: action([entry.book])[0] } : entry));
  });
  // Bumped after a bulk action: start again from the first page, even when that
  // page comes back unchanged.
  const [revision, setRevision] = useState(0);
  const selection = useBookSelection(books, async () => {
    const params = new URLSearchParams({ select_all: '1', sort, filter });
    if (search) params.set('search', search);
    return (await apiGet<{ ids: number[] }>(`/api/v1/library/global?${params.toString()}`)).ids;
  });

  // Multi-select always works on the flat books.
  const [groupBySeries, setGroupBySeries] = usePersistentBool('cwng:library-group-by-series-v1', true);
  const grouped = groupBySeries && !selection.selecting;
  const flatListing = useGlobalLibrary({ page, search, sort, filter, enabled: !grouped });
  const groupedListing = useGroupedLibrary({
    scope: 'global', page, perPage: 24, search, sort, filter, enabled: grouped,
  });
  const listing = grouped ? groupedListing : flatListing;

  useEffect(() => {
    if (me?.library_mode === 'monolibrary') navigate('/', { replace: true });
  }, [me?.library_mode, navigate]);

  const clearSelection = useRef(selection.clear);
  clearSelection.current = selection.clear;
  useEffect(() => { clearSelection.current(); }, [onlyMissing, search]);

  useEffect(() => {
    setPage(1);
    setBooks([]);
    setGroupedEntries([]);
    const params = new URLSearchParams();
    if (onlyMissing) params.set('scope', 'unowned');
    if (search) params.set('q', search);
    const suffix = params.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${suffix ? `?${suffix}` : ''}`);
  }, [onlyMissing, search, sort, grouped]);

  useEffect(() => {
    if (grouped || !flatListing.data || flatListing.isPlaceholderData) return;
    setBooks((current) => page === 1 ? flatListing.data!.items : appendUnique(current, flatListing.data!.items));
  }, [grouped, flatListing.data, flatListing.isPlaceholderData, page, revision]);

  useEffect(() => {
    if (!grouped || !groupedListing.data || groupedListing.isPlaceholderData) return;
    setGroupedEntries((current) => page === 1
      ? groupedListing.data!.entries
      : appendUniqueEntries(current, groupedListing.data!.entries));
  }, [grouped, groupedListing.data, groupedListing.isPlaceholderData, page, revision]);

  useEffect(() => {
    if (!listing.data || listing.isPlaceholderData || listing.data.sort_persistable === false
        || !listing.data.sort || listing.data.sort === sort) return;
    setSort(listing.data.sort);
  }, [listing.data, listing.isPlaceholderData, sort]);

  const layout = { title: t('Global Library'), icon: PAGE_ICONS.globalLibrary };
  if (me?.library_mode === 'monolibrary') return <PageLayout {...layout}><SpinnerCentered size={40} /></PageLayout>;

  const denied = listing.error instanceof ApiError && listing.error.status === 403;
  const total = grouped ? (groupedListing.data?.total_books ?? 0) : (flatListing.data?.total ?? 0);
  // A page holds entries, and a whole series is one entry.
  const shownEntries = grouped ? groupedEntries.length : books.length;
  const hasMore = shownEntries < (listing.data?.total ?? 0);
  const customColumns = selectedCustomColumns(listing.data?.custom_column_definitions, me);
  const sortOptions = [
    { value: 'recent', label: t('Recent') },
    { value: 'ratingdesc', label: t('Your rating, highest first') },
    { value: 'ratingasc', label: t('Your rating, lowest first') },
    { value: 'new', label: t('Recently added') },
    { value: 'old', label: t('Oldest') },
    { value: 'abc', label: t('Title A–Z') },
    { value: 'authaz', label: t('Author A–Z') },
    { value: 'seriesaz', label: t('Series A–Z') },
    ...(listing.data?.custom_sort_options ?? []),
  ];

  const renderBook = (book: Book) => {
    const owned = book.in_my_library !== false;
    return <BookCard key={book.id} book={book} membership={owned ? 'owned' : 'unowned'}
      detailsEnabled
      selectable={selection.selecting} selected={selection.selected.has(book.id)}
      selectionDisabled={selection.locked} onToggleSelect={selection.toggle}
      canRead={owned && !!me?.role?.viewer}
      hideActions={cardDisplay.actionsHidden}
      hideReadingTags={cardDisplay.readingTagsHidden}
      hideShelfTags={cardDisplay.shelfTagsHidden}
      customColumnDefinitions={customColumns}
      {...addProps(book)} />;
  };

  return (
    <PageLayout {...layout} data-testid="global-library-page" bulkBarOpen={selection.active}
      count={total > 0 && <span className={catalogStyles.count} role="status">{total === 1
        ? t('{count} book', { count: total })
        : t('{count} books', { count: total })}</span>}
      hint={t('The whole archive. Add books to your library from here.')}>

      <div ref={markerRef} aria-hidden="true" />
      <div ref={toolbarRef} className={catalogStyles.toolbar}>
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
        <select className={catalogStyles.sortSelect} data-sticky-from value={sort} onChange={(event) => setSort(event.target.value)}
          aria-label={t('Sort order')}>
          {sortOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <Link href={`/search?scope=${onlyMissing ? 'unowned' : 'global'}`} className={catalogStyles.advancedLink}
          title={t('Advanced search')} aria-label={t('Advanced search')}>
          <SlidersHorizontal size={15} aria-hidden="true" focusable={false} />
          <span className={catalogStyles.selectLabel}>{t('Advanced search')}</span>
        </Link>
        {(total > 0 || selection.selecting) && <SelectControls selection={selection} total={total}
          disabled={listing.isFetching} />}
        {total > 0 && <ViewSettingsMenu exportDisabled={listing.isLoading || listing.isPlaceholderData || !!listing.error}
          exportSource={{ source: 'global', params: { search, sort, filter } }}
          toggles={<CardDisplayToggles display={cardDisplay} />}>
          <DensityChoice density={density} onChange={setDensity} />
        </ViewSettingsMenu>}
      </div>

      {selection.error && <p className={catalogStyles.refreshStatusError}>{selection.error}</p>}

      {listing.isLoading && shownEntries === 0 ? (
        <div className={`${catalogStyles.grid} ${catalogStyles[`density_${density}`]}`}><div className={catalogStyles.gridLoading}><SpinnerCentered size={36} /></div></div>
      ) : denied ? (
        <EmptyState message={t("You don't have access to the global library. Ask an administrator to grant it.")} />
      ) : listing.error ? (
        <EmptyState message={listing.error instanceof Error ? listing.error.message : t('Failed to load books.')} />
      ) : shownEntries === 0 ? (
        <EmptyState message={onlyMissing
          ? t('Every book here is already in your library.')
          : t('No books here.')} />
      ) : (
        <>
          <div className={`${catalogStyles.grid} ${catalogStyles[`density_${density}`]}${grouped ? ` ${catalogStyles.gridGrouped}` : ''}`} data-testid="global-library-grid">
            {grouped ? (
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
            <button type="button" className={catalogStyles.loadMoreButton} disabled={listing.isFetching}
              onClick={() => setPage((current) => current + 1)}>{t('Load more')}</button>
            {listing.isFetching && <span className={catalogStyles.loadMoreStatus} role="status"><Spinner size={16} />{t('Loading…')}</span>}
          </div>}
        </>
      )}
      <SelectionBar selection={selection} books={books}
        onChanged={() => { setPage(1); setRevision((value) => value + 1); }} />
      <Link href="/" className={styles.back}>{t('My Library')}</Link>
    </PageLayout>
  );
}
