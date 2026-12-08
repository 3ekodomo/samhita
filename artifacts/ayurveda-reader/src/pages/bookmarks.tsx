import { useEffect, useMemo, useState } from 'react';
import { Link } from 'wouter';
import { ArrowRight, Bookmark, BookOpen, Highlighter, Trash2 } from 'lucide-react';
import { useReaderSettings } from '@/hooks/use-reader-settings';
import { getStaticChapterContent, staticLibrary } from '@/lib/static-library';

export default function BookmarksPage() {
  const {
    chapterBookmarks,
    bookmarks,
    highlights,
    toggleChapterBookmark,
    toggleBookmark,
    toggleHighlight,
  } = useReaderSettings();

  const [blockPreviews, setBlockPreviews] = useState<Record<string, string[]>>({});
  const [filter, setFilter] = useState<'all' | 'chapters' | 'shlokas' | 'highlights'>('all');

  const referencedChapterIds = useMemo(() => {
    const ids = new Set<string>();
    bookmarks.forEach((b) => ids.add(b.chapterId));
    highlights.forEach((h) => ids.add(h.chapterId));
    return Array.from(ids);
  }, [bookmarks, highlights]);

  useEffect(() => {
    let cancelled = false;
    referencedChapterIds.forEach((id) => {
      if (blockPreviews[id]) return;
      getStaticChapterContent(id)
        .then((res) => {
          if (cancelled || !res?.content) return;
          const blocks = res.content
            .split(/\n{2,}/)
            .map((b) => b.trim())
            .filter(Boolean);
          setBlockPreviews((prev) => ({ ...prev, [id]: blocks }));
        })
        .catch(() => {
          // ignore fetch error
        });
    });
    return () => {
      cancelled = true;
    };
  }, [referencedChapterIds, blockPreviews]);

  const sourceMap = useMemo(() => new Map(staticLibrary.sources.map((s) => [s.id, s])), []);
  const sectionMap = useMemo(() => new Map(staticLibrary.sections.map((s) => [s.id, s])), []);
  const chapterMap = useMemo(() => new Map(staticLibrary.chapters.map((c) => [c.id, c])), []);

  const hasItems = chapterBookmarks.length > 0 || bookmarks.length > 0 || highlights.length > 0;

  return (
    <div className="mx-auto max-w-[1140px] px-5 pb-24 pt-8 md:px-10 md:pt-12">
      <header className="mb-8 flex flex-col gap-6 border-b border-border pb-7 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-center gap-4">
          <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-accent/15 text-accent">
            <Bookmark size={22} />
          </div>
          <div>
            <h1 className="font-display text-3xl font-medium tracking-tight text-primary">Bookmarks & Highlights</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Your saved chapters, shlokas, and highlighted passages.
            </p>
          </div>
        </div>

        {hasItems && (
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: 'All', count: chapterBookmarks.length + bookmarks.length + highlights.length },
                { id: 'chapters', label: 'Chapters', count: chapterBookmarks.length },
                { id: 'shlokas', label: 'Shlokas', count: bookmarks.length },
                { id: 'highlights', label: 'Highlights', count: highlights.length },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  filter === tab.id
                    ? 'border-accent bg-accent text-accent-foreground'
                    : 'border-border bg-card text-muted-foreground hover:border-accent/60 hover:text-foreground'
                }`}
              >
                {tab.label} ({tab.count})
              </button>
            ))}
          </div>
        )}
      </header>

      {!hasItems ? (
        <div className="rounded-xl border border-dashed border-border py-20 text-center">
          <BookOpen className="mx-auto text-muted-foreground/50" size={32} strokeWidth={1.5} />
          <h2 className="mt-4 font-display text-2xl text-primary">No saved items yet</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Bookmark chapters or highlight shlokas while reading and they will appear here.
          </p>
          <Link
            href="/"
            className="mt-6 inline-block rounded-md bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
          >
            Browse Library
          </Link>
        </div>
      ) : (
        <div className="space-y-10">
          {(filter === 'all' || filter === 'chapters') && chapterBookmarks.length > 0 && (
            <section>
              <h2 className="mb-4 flex items-center gap-2 font-display text-2xl text-primary">
                <BookOpen size={18} className="text-accent" />
                Bookmarked Chapters
              </h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {chapterBookmarks.map((chapterId) => {
                  const chapter = chapterMap.get(chapterId);
                  if (!chapter) return null;
                  const source = sourceMap.get(chapter.sourceId);
                  const section = sectionMap.get(chapter.sectionId);

                  return (
                    <div
                      key={`chap-${chapterId}`}
                      className="group flex items-start justify-between gap-3 rounded-xl border border-border bg-card p-4 transition-all hover:border-accent/70 hover:shadow-sm"
                    >
                      <Link href={`/chapter/${chapter.id}`} className="min-w-0 flex-1">
                        <p className="font-mono-custom text-[10px] uppercase tracking-[0.14em] text-accent">
                          {source?.name ?? 'Source'}
                          {section && section.name !== 'Chapters' ? ` · ${section.name}` : ''}
                        </p>
                        <p className="mt-1.5 font-devanagari text-base font-medium text-primary group-hover:text-accent">
                          {chapter.sanskritTitle ?? chapter.title}
                        </p>
                        {chapter.sanskritTitle && (
                          <p className="mt-0.5 text-xs text-muted-foreground">{chapter.title}</p>
                        )}
                      </Link>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => toggleChapterBookmark(chapterId)}
                          className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          aria-label="Remove chapter bookmark"
                          title="Remove"
                        >
                          <Trash2 size={14} />
                        </button>
                        <Link
                          href={`/chapter/${chapter.id}`}
                          className="rounded-md p-1.5 text-muted-foreground hover:text-accent"
                          aria-label="Open chapter"
                        >
                          <ArrowRight size={15} />
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {(filter === 'all' || filter === 'shlokas') && bookmarks.length > 0 && (
            <section>
              <h2 className="mb-4 flex items-center gap-2 font-display text-2xl text-primary">
                <Bookmark size={18} className="text-accent" />
                Bookmarked Shlokas
              </h2>
              <div className="grid gap-3 md:grid-cols-2">
                {bookmarks.map((b) => {
                  const chapter = chapterMap.get(b.chapterId);
                  if (!chapter) return null;
                  const source = sourceMap.get(chapter.sourceId);
                  const preview = blockPreviews[b.chapterId]?.[b.blockIndex];

                  return (
                    <div
                      key={`bm-${b.chapterId}-${b.blockIndex}`}
                      className="group flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-4 transition-all hover:border-accent/70 hover:shadow-sm"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <Link href={`/chapter/${chapter.id}`} className="min-w-0 flex-1">
                          <p className="font-mono-custom text-[10px] uppercase tracking-[0.14em] text-accent">
                            {source?.name} · Section {b.blockIndex + 1}
                          </p>
                          <p className="mt-1 font-devanagari text-sm font-medium text-primary group-hover:text-accent">
                            {chapter.sanskritTitle ?? chapter.title}
                          </p>
                        </Link>
                        <button
                          type="button"
                          onClick={() => toggleBookmark(b.chapterId, b.blockIndex)}
                          className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          aria-label="Remove shloka bookmark"
                          title="Remove"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                      {preview && (
                        <Link
                          href={`/chapter/${chapter.id}`}
                          className="line-clamp-3 whitespace-pre-line rounded-lg bg-secondary/45 px-3 py-2 font-devanagari text-sm leading-relaxed text-foreground/90"
                        >
                          {preview}
                        </Link>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {(filter === 'all' || filter === 'highlights') && highlights.length > 0 && (
            <section>
              <h2 className="mb-4 flex items-center gap-2 font-display text-2xl text-primary">
                <Highlighter size={18} className="text-accent" />
                Highlights
              </h2>
              <div className="grid gap-3 md:grid-cols-2">
                {highlights.map((h) => {
                  const chapter = chapterMap.get(h.chapterId);
                  if (!chapter) return null;
                  const source = sourceMap.get(chapter.sourceId);
                  const preview = blockPreviews[h.chapterId]?.[h.blockIndex];

                  return (
                    <div
                      key={`hl-${h.chapterId}-${h.blockIndex}`}
                      className="group flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-4 transition-all hover:border-accent/70 hover:shadow-sm"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <Link href={`/chapter/${chapter.id}`} className="min-w-0 flex-1">
                          <p className="font-mono-custom text-[10px] uppercase tracking-[0.14em] text-accent">
                            {source?.name} · Section {h.blockIndex + 1}
                          </p>
                          <p className="mt-1 font-devanagari text-sm font-medium text-primary group-hover:text-accent">
                            {chapter.sanskritTitle ?? chapter.title}
                          </p>
                        </Link>
                        <button
                          type="button"
                          onClick={() => toggleHighlight(h.chapterId, h.blockIndex)}
                          className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          aria-label="Remove highlight"
                          title="Remove"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                      {preview && (
                        <Link
                          href={`/chapter/${chapter.id}`}
                          className="line-clamp-3 whitespace-pre-line rounded-lg border border-amber-400/40 bg-amber-400/15 px-3 py-2 font-devanagari text-sm leading-relaxed text-foreground/95"
                        >
                          {preview}
                        </Link>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
