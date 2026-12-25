import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  BookMarked,
  Check,
  CheckCircle2,
  ChevronRight,
  ListTree,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { Link } from 'wouter';
import {
  getSourceSigil,
  staticLibrary,
  type LibraryChapter as Chapter,
  type LibrarySection as Section,
  type LibrarySource as Source,
} from '@/lib/static-library';
import { useReaderSettings } from '@/hooks/use-reader-settings';

const FILTER_STORAGE_KEY = 'ayurveda-library-filter';
const INITIAL_VISIBLE_CHAPTERS = 80;

function readSavedFilters(): { sourceFilter: string; sectionFilter: string } {
  try {
    const raw = sessionStorage.getItem(FILTER_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        sourceFilter: typeof parsed.sourceFilter === 'string' ? parsed.sourceFilter : 'all',
        sectionFilter: typeof parsed.sectionFilter === 'string' ? parsed.sectionFilter : 'all',
      };
    }
  } catch {
    // ignore storage errors
  }
  return { sourceFilter: 'all', sectionFilter: 'all' };
}

function SourceMark({ source, active }: { source: Source; active: boolean }) {
  const sigil = getSourceSigil(source);
  return (
    <span
      className={`grid h-10 w-10 shrink-0 place-items-center rounded-full border font-mono-custom text-xs font-medium tracking-tight transition-colors ${
        active ? 'border-accent bg-accent text-accent-foreground' : 'border-border bg-secondary text-primary'
      }`}
    >
      {sigil}
    </span>
  );
}

export default function LibraryPage() {
  const initial = useMemo(readSavedFilters, []);
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState(initial.sourceFilter);
  const [sectionFilter, setSectionFilter] = useState(initial.sectionFilter);
  const [showAllResults, setShowAllResults] = useState(false);
  const browseSectionRef = useRef<HTMLElement>(null);
  const { lastRead, recentChapters, isChapterBookmarked, isChapterRead, readChapters } = useReaderSettings();

  const library = staticLibrary;
  const sources = library.sources;
  const sections = library.sections;
  const chapters = library.chapters;

  const sourceMap = useMemo(() => new Map(sources.map((s) => [s.id, s])), [sources]);
  const sectionMap = useMemo(() => new Map(sections.map((s) => [s.id, s])), [sections]);
  const chapterMap = useMemo(() => new Map(chapters.map((c) => [c.id, c])), [chapters]);

  useEffect(() => {
    try {
      sessionStorage.setItem(FILTER_STORAGE_KEY, JSON.stringify({ sourceFilter, sectionFilter }));
    } catch {
      // ignore storage errors
    }
  }, [sourceFilter, sectionFilter]);

  useEffect(() => {
    setShowAllResults(false);
  }, [search, sourceFilter, sectionFilter]);

  const activeSource = sourceMap.get(sourceFilter);
  const activeSection = sectionMap.get(sectionFilter);

  const sectionsForSource = useMemo(
    () => sections.filter((section) => section.chapterCount > 0 && (sourceFilter === 'all' || section.sourceId === sourceFilter)),
    [sections, sourceFilter],
  );

  const hasSearch = search.trim().length > 0;
  const isSingleSectionSource = Boolean(activeSource && sectionsForSource.length === 1);
  const shouldShowChapters = hasSearch || sectionFilter !== 'all' || isSingleSectionSource;

  const filteredChapters = useMemo(() => {
    if (!shouldShowChapters) return [];
    const normalized = search.trim().toLowerCase();
    return chapters.filter((chapter) => {
      const sourceMatch = sourceFilter === 'all' || chapter.sourceId === sourceFilter;
      const sectionMatch = sectionFilter === 'all' || chapter.sectionId === sectionFilter;
      if (!sourceMatch || !sectionMatch) return false;
      if (!normalized) return true;
      const source = sourceMap.get(chapter.sourceId);
      const section = sectionMap.get(chapter.sectionId);
      return [
        chapter.title,
        chapter.sanskritTitle ?? '',
        chapter.excerpt,
        source?.name ?? '',
        source?.shortName ?? '',
        section?.name ?? '',
      ].some((value) => value.toLowerCase().includes(normalized));
    });
  }, [chapters, search, sectionFilter, sourceFilter, shouldShowChapters, sourceMap, sectionMap]);

  const visibleChapters = showAllResults
    ? filteredChapters
    : filteredChapters.slice(0, INITIAL_VISIBLE_CHAPTERS);

  const lastReadChapter = lastRead ? chapterMap.get(lastRead.chapterId) : undefined;
  const lastReadSource = lastReadChapter ? sourceMap.get(lastReadChapter.sourceId) : undefined;
  const lastReadSection = lastReadChapter ? sectionMap.get(lastReadChapter.sectionId) : undefined;

  const recentList = useMemo(
    () =>
      recentChapters
        .map((id) => chapterMap.get(id))
        .filter((c): c is Chapter => Boolean(c))
        .filter((c) => c.id !== lastReadChapter?.id)
        .slice(0, 5),
    [recentChapters, chapterMap, lastReadChapter?.id],
  );

  const clearFilters = () => {
    setSearch('');
    setSourceFilter('all');
    setSectionFilter('all');
  };

  const chooseSource = (sourceId: string) => {
    if (sourceFilter === sourceId) {
      setSourceFilter('all');
      setSectionFilter('all');
      return;
    }
    setSourceFilter(sourceId);
    const matchingSections = sections.filter((s) => s.sourceId === sourceId && s.chapterCount > 0);
    setSectionFilter(matchingSections.length === 1 ? matchingSections[0].id : 'all');
    requestAnimationFrame(() => {
      browseSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const chooseSection = (secId: string) => {
    setSectionFilter(secId);
  };

  return (
    <div className="mx-auto max-w-[1220px] px-5 pb-20 pt-7 md:px-10 md:pt-10">
      <section className="relative overflow-hidden rounded-2xl border border-border/60 bg-gradient-to-br from-card via-card to-secondary/35 px-6 py-8 md:px-10 md:py-10">
        <div className="pointer-events-none absolute -right-12 -top-24 h-72 w-72 rounded-full border-[30px] border-accent/10" />
        <div className="pointer-events-none absolute -right-2 -top-16 h-48 w-48 rounded-full border border-accent/15" />
        <div className="relative flex flex-col gap-7 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <div className="fade-up flex items-center gap-3">
              <span className="h-px w-8 bg-accent/80" />
              <span className="font-mono-custom text-[11px] uppercase tracking-[0.24em] text-muted-foreground">
                The reading room
              </span>
            </div>
            <h1 className="fade-up fade-up-delay-1 mt-3.5 font-display text-4xl leading-[1.04] tracking-[-0.03em] text-primary md:text-5xl">
              Classical Ayurvedic <em className="text-accent">Samhitas</em>, neatly arranged.
            </h1>
            <p className="fade-up fade-up-delay-2 mt-3.5 max-w-xl text-[15px] leading-7 text-muted-foreground">
              Browse by Samhita and Sthana, or search across all {library.totalChapters} chapters by title or verse opening.
            </p>
            <div className="fade-up fade-up-delay-3 mt-5 flex flex-wrap items-center gap-x-6 gap-y-2">
              <div className="flex items-baseline gap-2">
                <span className="font-display text-2xl text-primary">{library.availableSources}</span>
                <span className="font-mono-custom text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Samhitas</span>
              </div>
              <div className="h-4 w-px bg-border" />
              <div className="flex items-baseline gap-2">
                <span className="font-display text-2xl text-primary">{sections.length}</span>
                <span className="font-mono-custom text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Sthanas</span>
              </div>
              <div className="h-4 w-px bg-border" />
              <div className="flex items-baseline gap-2">
                <span className="font-display text-2xl text-primary">{library.totalChapters}</span>
                <span className="font-mono-custom text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Chapters</span>
              </div>
            </div>
          </div>

          {lastReadChapter && (
            <Link
              href={`/chapter/${lastReadChapter.id}`}
              className="group relative flex w-full max-w-sm flex-col gap-1.5 rounded-xl border border-border/70 bg-background/85 p-4 backdrop-blur-xs transition-all hover:border-accent/70 hover:bg-card hover:shadow-sm lg:w-80"
            >
              <span className="flex items-center justify-between font-mono-custom text-[10px] uppercase tracking-[0.2em] text-accent">
                <span>Continue reading</span>
                <ArrowRight size={13} className="transition-transform group-hover:translate-x-1" />
              </span>
              <span className="truncate font-devanagari text-base font-medium text-primary group-hover:text-accent">
                {lastReadChapter.sanskritTitle ?? lastReadChapter.title}
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {lastReadSource?.name}
                {lastReadSection && lastReadSection.name !== 'Chapters' ? ` · ${lastReadSection.name}` : ''}
              </span>
            </Link>
          )}
        </div>
      </section>

      {recentList.length > 0 && (
        <section className="mt-6 flex flex-wrap items-center gap-2" aria-label="Recently opened chapters">
          <span className="mr-1 font-mono-custom text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
            Recent:
          </span>
          {recentList.map((ch) => (
            <Link
              key={ch.id}
              href={`/chapter/${ch.id}`}
              className="inline-flex max-w-[220px] items-center gap-1.5 truncate rounded-full border border-border/70 bg-card/80 px-3 py-1 font-devanagari text-xs text-foreground/85 transition-colors hover:border-accent/60 hover:text-primary"
            >
              <span className="truncate">{ch.sanskritTitle ?? ch.title}</span>
            </Link>
          ))}
        </section>
      )}

      <section className="mt-12" aria-labelledby="sources-heading">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="font-mono-custom text-[11px] uppercase tracking-[0.24em] text-accent">01 · Samhitas</p>
            <h2 id="sources-heading" className="mt-1.5 font-display text-3xl leading-none text-primary">
              Select a Collection
            </h2>
          </div>
          {activeSource && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:underline"
            >
              <RotateCcw size={13} /> Show all Samhitas
            </button>
          )}
        </div>

        {sources.length ? (
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {sources.map((source) => {
              const active = sourceFilter === source.id;
              const sthanaCount = sections.filter((s) => s.sourceId === source.id && s.chapterCount > 0).length;
              return (
                <button
                  type="button"
                  key={source.id}
                  onClick={() => chooseSource(source.id)}
                  className={`group relative flex flex-col justify-between gap-3 rounded-xl border p-5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md ${
                    active ? 'border-accent bg-accent/10 shadow-sm' : 'border-border bg-card hover:border-accent/60'
                  }`}
                  data-testid={`button-source-${source.id}`}
                >
                  <div className="flex items-start gap-3.5">
                    <SourceMark source={source} active={active} />
                    <div className="min-w-0 flex-1 pr-5">
                      <div className="font-devanagari text-lg font-semibold leading-snug text-primary">
                        {source.shortName}
                      </div>
                      <div className="mt-0.5 text-sm font-medium text-foreground">{source.name}</div>
                    </div>
                    <span
                      className={`absolute right-4 top-4 text-accent transition-opacity ${
                        active ? 'opacity-100' : 'opacity-0 group-hover:opacity-60'
                      }`}
                    >
                      <Check size={16} />
                    </span>
                  </div>
                  <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">{source.description}</p>
                  <div className="flex items-center gap-2 border-t border-border/60 pt-2.5 font-mono-custom text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                    <span>{sthanaCount > 1 ? `${sthanaCount} Sthanas` : 'Single collection'}</span>
                    <span>·</span>
                    <span>{source.chapterCount} chapters</span>
                    {readChapters.length > 0 && (() => {
                      const readInSource = chapters.filter((c) => c.sourceId === source.id && isChapterRead(c.id)).length;
                      return readInSource > 0 ? (
                        <span className="ml-auto text-emerald-600 dark:text-emerald-400">{readInSource} read</span>
                      ) : null;
                    })()}
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="mt-6 rounded-lg border border-dashed border-border p-10 text-center" data-testid="status-sources-empty">
            <BookMarked className="mx-auto text-muted-foreground" size={25} strokeWidth={1.4} />
            <p className="mt-3 font-display text-xl text-primary">No Samhitas indexed.</p>
          </div>
        )}
      </section>

      <section ref={browseSectionRef} id="chapter-index" className="mt-14 scroll-mt-24" aria-labelledby="chapters-heading">
        <div className="flex flex-col gap-4 border-b border-border pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="font-mono-custom text-[11px] uppercase tracking-[0.24em] text-accent">
              {!activeSource ? '02 · Search & Browse' : shouldShowChapters ? '03 · Chapters' : '02 · Sthanas'}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-2">
              <h2 id="chapters-heading" className="font-display text-3xl leading-none text-primary">
                {hasSearch
                  ? `Search results`
                  : !activeSource
                    ? 'Search across all chapters'
                    : activeSection
                      ? `${activeSection.name === 'Chapters' ? activeSource.name : activeSection.name}`
                      : `${activeSource.name} · Sthanas`}
              </h2>
              {activeSource && (
                <span className="rounded-full bg-accent/15 px-3 py-1 font-devanagari text-xs font-medium text-primary">
                  {activeSource.shortName}
                </span>
              )}
            </div>
          </div>

          <div className="flex w-full flex-col gap-2 sm:flex-row lg:w-auto lg:min-w-[380px]">
            <label className="relative flex-1">
              <span className="sr-only">Search chapters</span>
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" size={16} />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={
                  activeSource
                    ? `Search in ${activeSource.name}…`
                    : `Search all ${library.totalChapters} chapters (e.g. ज्वर, Marma, कर्ण)…`
                }
                className="h-11 w-full rounded-lg border border-border bg-card pl-10 pr-9 text-sm outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-accent focus:ring-2 focus:ring-accent/20"
                data-testid="input-search-chapters"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
                  aria-label="Clear search"
                  data-testid="button-clear-search"
                >
                  <X size={15} />
                </button>
              )}
            </label>
          </div>
        </div>

        {/* Sthana quick-switch pill bar when a multi-section Samhita is active */}
        {activeSource && sectionsForSource.length > 1 && (
          <div className="mt-5 flex flex-wrap items-center gap-2" aria-label={`${activeSource.name} Sthanas`}>
            <button
              type="button"
              onClick={() => chooseSection('all')}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                sectionFilter === 'all'
                  ? 'border-accent bg-accent text-accent-foreground'
                  : 'border-border bg-card text-muted-foreground hover:border-accent/60 hover:text-foreground'
              }`}
            >
              All Sthanas ({activeSource.chapterCount})
            </button>
            {sectionsForSource.map((sec) => {
              const active = sectionFilter === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => chooseSection(sec.id)}
                  className={`rounded-full border px-3.5 py-1.5 font-devanagari text-xs font-medium transition-colors ${
                    active
                      ? 'border-accent bg-accent text-accent-foreground'
                      : 'border-border bg-card text-foreground/85 hover:border-accent/60 hover:text-primary'
                  }`}
                  data-testid={`pill-sthana-${sec.id}`}
                >
                  {sec.name} <span className="ml-1 opacity-70">({sec.chapterCount})</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Sthana Grid when a multi-section Samhita is selected, no Sthana picked yet, and no search query */}
        {activeSource && !shouldShowChapters && sectionsForSource.length > 1 && (
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="sthana-chooser">
            {sectionsForSource.map((section, index) => (
              <button
                key={section.id}
                type="button"
                onClick={() => chooseSection(section.id)}
                className="group flex min-h-[116px] flex-col items-start rounded-xl border border-border bg-card p-5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/70 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                data-testid={`button-sthana-${section.id}`}
              >
                <span className="flex w-full items-center justify-between gap-3 font-mono-custom text-[11px] uppercase tracking-[0.16em] text-accent">
                  <span>Sthana {String(index + 1).padStart(2, '0')}</span>
                  <ChevronRight size={16} className="transition-transform group-hover:translate-x-1" />
                </span>
                <span className="mt-3 font-devanagari text-xl font-medium leading-tight text-primary transition-colors group-hover:text-accent">
                  {section.name}
                </span>
                <span className="mt-auto pt-3 font-mono-custom text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                  {section.chapterCount} chapters
                </span>
              </button>
            ))}
          </div>
        )}

        {/* Prompt when nothing is selected and search is empty */}
        {!activeSource && !hasSearch && (
          <div className="mt-6 rounded-xl border border-dashed border-border bg-card/40 p-10 text-center" data-testid="status-select-samhita">
            <ListTree className="mx-auto text-accent" size={26} strokeWidth={1.4} />
            <p className="mt-3 font-display text-xl text-primary">Choose a Samhita above, or type in the search bar.</p>
            <p className="mt-1 text-sm text-muted-foreground">
              You can search in Sanskrit (Devanagari) or English titles across all {library.totalChapters} chapters.
            </p>
          </div>
        )}

        {/* Chapter Results */}
        {shouldShowChapters && filteredChapters.length > 0 && (
          <div className="mt-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 font-mono-custom text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
              <span data-testid="text-results-count">
                {filteredChapters.length} {filteredChapters.length === 1 ? 'chapter' : 'chapters'}
              </span>
              {(hasSearch || sourceFilter !== 'all' || sectionFilter !== 'all') && (
                <button type="button" onClick={clearFilters} className="text-accent hover:underline" data-testid="button-clear-filters">
                  Reset view
                </button>
              )}
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              {visibleChapters.map((chapter) => (
                <ChapterCard
                  key={chapter.id}
                  chapter={chapter}
                  source={sourceMap.get(chapter.sourceId)}
                  section={sectionMap.get(chapter.sectionId)}
                  bookmarked={isChapterBookmarked(chapter.id)}
                  read={isChapterRead(chapter.id)}
                />
              ))}
            </div>

            {filteredChapters.length > INITIAL_VISIBLE_CHAPTERS && !showAllResults && (
              <div className="pt-2 text-center">
                <button
                  type="button"
                  onClick={() => setShowAllResults(true)}
                  className="rounded-lg border border-border bg-card px-5 py-2.5 text-xs font-semibold text-primary transition-colors hover:border-accent hover:text-accent"
                >
                  Show all {filteredChapters.length} matching chapters
                </button>
              </div>
            )}
          </div>
        )}

        {shouldShowChapters && filteredChapters.length === 0 && (
          <div className="mt-6 rounded-xl border border-dashed border-border bg-card/40 p-12 text-center" data-testid="status-chapters-empty">
            <Sparkles className="mx-auto text-accent" size={25} strokeWidth={1.4} />
            <p className="mt-3 font-display text-xl text-primary">No chapters match this search.</p>
            <p className="mt-1 text-sm text-muted-foreground">Try a different keyword or clear your filters.</p>
            <button type="button" onClick={clearFilters} className="mt-5 text-xs font-semibold text-accent hover:underline" data-testid="button-reset-empty-search">
              Reset filters
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

function ChapterCard({
  chapter,
  source,
  section,
  bookmarked,
  read,
}: {
  chapter: Chapter;
  source?: Source;
  section?: Section;
  bookmarked: boolean;
  read: boolean;
}) {
  return (
    <Link
      href={`/chapter/${chapter.id}`}
      className="group flex flex-col justify-between rounded-xl border border-border/80 bg-card p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/70 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      data-testid={`link-chapter-${chapter.id}`}
    >
      <div>
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="rounded bg-secondary px-2 py-0.5 font-mono-custom text-[10px] font-medium uppercase tracking-[0.12em] text-primary">
            Ch. {String(chapter.chapterNumber).padStart(2, '0')}
          </span>
          <span className="font-mono-custom text-[10px] uppercase tracking-[0.14em] text-accent">
            {source?.name ?? 'Source'}
          </span>
          {section && section.name !== 'Chapters' && (
            <>
              <span className="h-1 w-1 rounded-full bg-border" />
              <span className="font-devanagari text-xs text-muted-foreground">{section.name}</span>
            </>
          )}
          <span className="ml-auto flex items-center gap-1.5">
            {read && (
              <span title="Marked as read" className="text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 size={14} />
              </span>
            )}
            {bookmarked && <Bookmark size={13} className="fill-accent text-accent" />}
            <ArrowUpRight
              size={16}
              className="text-muted-foreground transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-accent"
            />
          </span>
        </div>

        <h3 className="mt-3 font-devanagari text-lg font-medium leading-snug text-primary transition-colors group-hover:text-accent">
          {chapter.sanskritTitle ?? chapter.title}
        </h3>
        {chapter.sanskritTitle && (
          <p className="mt-0.5 text-xs font-medium text-muted-foreground">{chapter.title}</p>
        )}
      </div>

      {chapter.excerpt && (
        <p className="mt-3 line-clamp-2 border-t border-border/50 pt-2.5 font-devanagari text-[13px] leading-relaxed text-muted-foreground">
          {chapter.excerpt}
        </p>
      )}
    </Link>
  );
}
