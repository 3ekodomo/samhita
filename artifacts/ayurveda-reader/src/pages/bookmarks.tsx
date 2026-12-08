import { useEffect, useMemo, useState } from 'react';
import { Link } from 'wouter';
import { ArrowRight, Bookmark, BookOpen, Copy, Highlighter, Square, StickyNote, Trash2, Volume2 } from 'lucide-react';
import { useReaderSettings } from '@/hooks/use-reader-settings';
import { getStaticChapterContent, staticLibrary } from '@/lib/static-library';
import { useToast } from '@/hooks/use-toast';

export default function BookmarksPage() {
  const {
    settings,
    chapterBookmarks,
    bookmarks,
    highlights,
    notes,
    toggleChapterBookmark,
    toggleBookmark,
    toggleHighlight,
    deleteNote,
  } = useReaderSettings();
  const { toast } = useToast();

  const [blockPreviews, setBlockPreviews] = useState<Record<string, string[]>>({});
  const [filter, setFilter] = useState<'all' | 'chapters' | 'shlokas' | 'highlights' | 'notes'>('all');
  const [playingHighlightPos, setPlayingHighlightPos] = useState<number | null>(null);

  const referencedChapterIds = useMemo(() => {
    const ids = new Set<string>();
    bookmarks.forEach((b) => ids.add(b.chapterId));
    highlights.forEach((h) => ids.add(h.chapterId));
    notes.forEach((n) => ids.add(n.chapterId));
    return Array.from(ids);
  }, [bookmarks, highlights, notes]);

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

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const playableHighlights = useMemo(
    () =>
      highlights
        .map((h) => ({
          ...h,
          text: blockPreviews[h.chapterId]?.[h.blockIndex],
        }))
        .filter((h): h is { chapterId: string; blockIndex: number; text: string } => Boolean(h.text)),
    [highlights, blockPreviews],
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();

    if (playingHighlightPos === null) return;
    const item = playableHighlights[playingHighlightPos];
    if (!item) {
      setPlayingHighlightPos(null);
      return;
    }

    const utterance = new SpeechSynthesisUtterance(item.text.replace(/[।॥]+/g, '। '));
    utterance.lang = 'hi-IN';
    utterance.rate = settings.ttsRate;
    if (settings.ttsVoiceURI) {
      const voice = window.speechSynthesis.getVoices().find((v) => v.voiceURI === settings.ttsVoiceURI);
      if (voice) utterance.voice = voice;
    }

    utterance.onend = () => {
      setPlayingHighlightPos((cur) => {
        if (cur === null) return null;
        return cur + 1 < playableHighlights.length ? cur + 1 : null;
      });
    };
    utterance.onerror = () => setPlayingHighlightPos(null);

    window.speechSynthesis.speak(utterance);

    return () => {
      utterance.onend = null;
      utterance.onerror = null;
      window.speechSynthesis.cancel();
    };
  }, [playingHighlightPos, playableHighlights, settings.ttsRate, settings.ttsVoiceURI]);

  const sourceMap = useMemo(() => new Map(staticLibrary.sources.map((s) => [s.id, s])), []);
  const sectionMap = useMemo(() => new Map(staticLibrary.sections.map((s) => [s.id, s])), []);
  const chapterMap = useMemo(() => new Map(staticLibrary.chapters.map((c) => [c.id, c])), []);

  const hasItems = chapterBookmarks.length > 0 || bookmarks.length > 0 || highlights.length > 0 || notes.length > 0;
  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const handleCopyAllHighlights = async () => {
    if (playableHighlights.length === 0) return;
    const text = playableHighlights
      .map((item) => {
        const chap = chapterMap.get(item.chapterId);
        const src = chap ? sourceMap.get(chap.sourceId) : undefined;
        const label = chap ? `${src?.name ?? ''} — ${chap.sanskritTitle ?? chap.title}` : item.chapterId;
        return `${label}\n${item.text}`;
      })
      .join('\n\n---\n\n');
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: 'Highlights copied', description: `Copied ${playableHighlights.length} highlighted shlokas.` });
    } catch {
      toast({ title: 'Copy failed', description: 'Clipboard access was blocked.', variant: 'destructive' });
    }
  };

  return (
    <div className="mx-auto max-w-[1140px] px-5 pb-24 pt-8 md:px-10 md:pt-12">
      <header className="mb-8 flex flex-col gap-6 border-b border-border pb-7 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex items-center gap-4">
          <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-accent/15 text-accent">
            <Bookmark size={22} />
          </div>
          <div>
            <h1 className="font-display text-3xl font-medium tracking-tight text-primary">Saved & Study Notes</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Your bookmarked chapters, shlokas, highlighted lines, and study notes.
            </p>
          </div>
        </div>

        {hasItems && (
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: 'All', count: chapterBookmarks.length + bookmarks.length + highlights.length + notes.length },
                { id: 'chapters', label: 'Chapters', count: chapterBookmarks.length },
                { id: 'shlokas', label: 'Shlokas', count: bookmarks.length },
                { id: 'highlights', label: 'Highlights', count: highlights.length },
                { id: 'notes', label: 'Notes', count: notes.length },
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
            Bookmark chapters, highlight shlokas, or add notes while reading and they will appear here.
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

          {(filter === 'all' || filter === 'highlights') && highlights.length > 0 && (
            <section>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 font-display text-2xl text-primary">
                  <Highlighter size={18} className="text-accent" />
                  Highlighted Lines
                </h2>
                <div className="flex items-center gap-2">
                  {ttsSupported && playableHighlights.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setPlayingHighlightPos((cur) => (cur !== null ? null : 0))
                      }
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        playingHighlightPos !== null
                          ? 'border-amber-500 bg-amber-500 text-amber-950'
                          : 'border-amber-500/50 bg-amber-500/10 text-primary hover:bg-amber-500/20'
                      }`}
                    >
                      {playingHighlightPos !== null ? (
                        <>
                          <Square size={12} className="fill-current" />
                          Stop ({playingHighlightPos + 1}/{playableHighlights.length})
                        </>
                      ) : (
                        <>
                          <Volume2 size={14} />
                          Play All Highlights
                        </>
                      )}
                    </button>
                  )}
                  {playableHighlights.length > 0 && (
                    <button
                      type="button"
                      onClick={handleCopyAllHighlights}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground hover:border-accent hover:text-primary"
                    >
                      <Copy size={13} /> Copy All
                    </button>
                  )}
                </div>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {highlights.map((h) => {
                  const chapter = chapterMap.get(h.chapterId);
                  if (!chapter) return null;
                  const source = sourceMap.get(chapter.sourceId);
                  const preview = blockPreviews[h.chapterId]?.[h.blockIndex];
                  const isPlaying =
                    playingHighlightPos !== null &&
                    playableHighlights[playingHighlightPos]?.chapterId === h.chapterId &&
                    playableHighlights[playingHighlightPos]?.blockIndex === h.blockIndex;

                  return (
                    <div
                      key={`hl-${h.chapterId}-${h.blockIndex}`}
                      className={`group flex flex-col justify-between gap-3 rounded-xl border bg-card p-4 transition-all hover:border-accent/70 hover:shadow-sm ${
                        isPlaying ? 'border-emerald-500 ring-1 ring-emerald-500/40' : 'border-border'
                      }`}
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

          {(filter === 'all' || filter === 'notes') && notes.length > 0 && (
            <section>
              <h2 className="mb-4 flex items-center gap-2 font-display text-2xl text-primary">
                <StickyNote size={18} className="text-accent" />
                Study Notes
              </h2>
              <div className="grid gap-3 md:grid-cols-2">
                {notes.map((n) => {
                  const chapter = chapterMap.get(n.chapterId);
                  if (!chapter) return null;
                  const source = sourceMap.get(chapter.sourceId);
                  const preview = blockPreviews[n.chapterId]?.[n.blockIndex];

                  return (
                    <div
                      key={`note-${n.chapterId}-${n.blockIndex}`}
                      className="group flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-4 transition-all hover:border-accent/70 hover:shadow-sm"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <Link href={`/chapter/${chapter.id}`} className="min-w-0 flex-1">
                          <p className="font-mono-custom text-[10px] uppercase tracking-[0.14em] text-accent">
                            {source?.name} · Section {n.blockIndex + 1}
                          </p>
                          <p className="mt-1 font-devanagari text-sm font-medium text-primary group-hover:text-accent">
                            {chapter.sanskritTitle ?? chapter.title}
                          </p>
                        </Link>
                        <button
                          type="button"
                          onClick={() => deleteNote(n.chapterId, n.blockIndex)}
                          className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          aria-label="Delete note"
                          title="Delete note"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                      {preview && (
                        <Link
                          href={`/chapter/${chapter.id}`}
                          className="line-clamp-2 whitespace-pre-line rounded-lg bg-secondary/45 px-3 py-2 font-devanagari text-xs leading-relaxed text-muted-foreground"
                        >
                          {preview}
                        </Link>
                      )}
                      <p className="whitespace-pre-wrap rounded-lg border border-border/70 bg-background/80 px-3 py-2 text-sm leading-relaxed text-foreground">
                        {n.text}
                      </p>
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
