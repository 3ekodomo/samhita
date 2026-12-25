import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'wouter';
import { ArrowRight, Bookmark, BookOpen, Check, Copy, Download, Highlighter, Pencil, Search, Square, StickyNote, Trash2, Volume2, X } from 'lucide-react';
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
    upsertNote,
    deleteNote,
  } = useReaderSettings();
  const { toast } = useToast();

  const [blockPreviews, setBlockPreviews] = useState<Record<string, string[]>>({});
  const fetchedIdsRef = useRef<Set<string>>(new Set());
  const [filter, setFilter] = useState<'all' | 'chapters' | 'shlokas' | 'highlights' | 'notes'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [playingHighlightPos, setPlayingHighlightPos] = useState<number | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [editingNoteKey, setEditingNoteKey] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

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
      if (fetchedIdsRef.current.has(id)) return;
      fetchedIdsRef.current.add(id);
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
          fetchedIdsRef.current.delete(id);
        });
    });
    return () => {
      cancelled = true;
    };
  }, [referencedChapterIds]);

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

  const q = searchQuery.trim().toLowerCase();
  const matchesQuery = (chapterId: string, blockIndex?: number, extraText?: string) => {
    if (!q) return true;
    const chap = chapterMap.get(chapterId);
    const src = chap ? sourceMap.get(chap.sourceId) : undefined;
    const preview = blockIndex !== undefined ? blockPreviews[chapterId]?.[blockIndex] ?? '' : '';
    return [
      chap?.title ?? '',
      chap?.sanskritTitle ?? '',
      src?.name ?? '',
      preview,
      extraText ?? '',
    ].some((v) => v.toLowerCase().includes(q));
  };

  const filteredChapterBookmarks = useMemo(
    () => chapterBookmarks.filter((id) => matchesQuery(id)),
    [chapterBookmarks, q, chapterMap, sourceMap],
  );
  const filteredHighlights = useMemo(
    () => highlights.filter((h) => matchesQuery(h.chapterId, h.blockIndex)),
    [highlights, q, blockPreviews, chapterMap, sourceMap],
  );
  const filteredBookmarks = useMemo(
    () => bookmarks.filter((b) => matchesQuery(b.chapterId, b.blockIndex)),
    [bookmarks, q, blockPreviews, chapterMap, sourceMap],
  );
  const filteredNotes = useMemo(
    () => notes.filter((n) => matchesQuery(n.chapterId, n.blockIndex, n.text)),
    [notes, q, blockPreviews, chapterMap, sourceMap],
  );

  const hasItems = chapterBookmarks.length > 0 || bookmarks.length > 0 || highlights.length > 0 || notes.length > 0;
  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const handleCopyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1500);
    } catch {
      toast({ title: 'Copy failed', description: 'Clipboard access was blocked.', variant: 'destructive' });
    }
  };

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

  const handleExportMarkdown = () => {
    const lines: string[] = ['# Ayurveda Reader — Study Notes & Saved Passages', ''];
    if (chapterBookmarks.length > 0) {
      lines.push('## Bookmarked Chapters', '');
      chapterBookmarks.forEach((id) => {
        const chap = chapterMap.get(id);
        const src = chap ? sourceMap.get(chap.sourceId) : undefined;
        lines.push(`- **${src?.name ?? ''}** — ${chap?.sanskritTitle ?? chap?.title ?? id}`);
      });
      lines.push('');
    }
    if (highlights.length > 0) {
      lines.push('## Highlighted Lines', '');
      highlights.forEach((h) => {
        const chap = chapterMap.get(h.chapterId);
        const src = chap ? sourceMap.get(chap.sourceId) : undefined;
        const text = blockPreviews[h.chapterId]?.[h.blockIndex] ?? '';
        lines.push(`### ${src?.name ?? ''} · ${chap?.sanskritTitle ?? chap?.title ?? h.chapterId} (Section ${h.blockIndex + 1})`);
        if (text) lines.push('', text);
        lines.push('');
      });
    }
    if (bookmarks.length > 0) {
      lines.push('## Bookmarked Shlokas', '');
      bookmarks.forEach((b) => {
        const chap = chapterMap.get(b.chapterId);
        const src = chap ? sourceMap.get(chap.sourceId) : undefined;
        const text = blockPreviews[b.chapterId]?.[b.blockIndex] ?? '';
        lines.push(`### ${src?.name ?? ''} · ${chap?.sanskritTitle ?? chap?.title ?? b.chapterId} (Section ${b.blockIndex + 1})`);
        if (text) lines.push('', text);
        lines.push('');
      });
    }
    if (notes.length > 0) {
      lines.push('## Study Notes', '');
      notes.forEach((n) => {
        const chap = chapterMap.get(n.chapterId);
        const src = chap ? sourceMap.get(chap.sourceId) : undefined;
        const text = blockPreviews[n.chapterId]?.[n.blockIndex] ?? '';
        lines.push(`### ${src?.name ?? ''} · ${chap?.sanskritTitle ?? chap?.title ?? n.chapterId} (Section ${n.blockIndex + 1})`);
        if (text) lines.push('', `> ${text.replace(/\n/g, '\n> ')}`);
        lines.push('', n.text, '');
      });
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ayurveda-study-notes.md';
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: 'Study notes exported', description: 'Saved as ayurveda-study-notes.md' });
  };

  return (
    <div className="mx-auto max-w-[1140px] px-5 pb-24 pt-8 md:px-10 md:pt-12">
      <header className="mb-8 flex flex-col gap-6 border-b border-border pb-7">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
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
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportMarkdown}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-muted-foreground transition-colors hover:border-accent hover:text-primary"
                title="Export all saved passages and notes as Markdown"
                data-testid="button-export-markdown"
              >
                <Download size={13} /> Export (.md)
              </button>
              <label className="relative flex-1 sm:w-60 sm:flex-initial">
                <span className="sr-only">Search saved items</span>
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={14} />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search saved items…"
                  className="h-9 w-full rounded-lg border border-border bg-card pl-8 pr-8 text-xs outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-accent"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                    aria-label="Clear search"
                  >
                    <X size={13} />
                  </button>
                )}
              </label>
            </div>
          )}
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
          {(filter === 'all' || filter === 'chapters') && filteredChapterBookmarks.length > 0 && (
            <section>
              <h2 className="mb-4 flex items-center gap-2 font-display text-2xl text-primary">
                <BookOpen size={18} className="text-accent" />
                Bookmarked Chapters
              </h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {filteredChapterBookmarks.map((chapterId) => {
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

          {(filter === 'all' || filter === 'highlights') && filteredHighlights.length > 0 && (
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
                {filteredHighlights.map((h) => {
                  const chapter = chapterMap.get(h.chapterId);
                  if (!chapter) return null;
                  const source = sourceMap.get(chapter.sourceId);
                  const preview = blockPreviews[h.chapterId]?.[h.blockIndex];
                  const itemKey = `hl-${h.chapterId}-${h.blockIndex}`;
                  const isPlaying =
                    playingHighlightPos !== null &&
                    playableHighlights[playingHighlightPos]?.chapterId === h.chapterId &&
                    playableHighlights[playingHighlightPos]?.blockIndex === h.blockIndex;

                  return (
                    <div
                      key={itemKey}
                      className={`group flex flex-col justify-between gap-3 rounded-xl border bg-card p-4 transition-all hover:border-accent/70 hover:shadow-sm ${
                        isPlaying ? 'border-emerald-500 ring-1 ring-emerald-500/40' : 'border-border'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <Link href={`/chapter/${chapter.id}/${h.blockIndex}`} className="min-w-0 flex-1">
                          <p className="font-mono-custom text-[10px] uppercase tracking-[0.14em] text-accent">
                            {source?.name} · Section {h.blockIndex + 1}
                          </p>
                          <p className="mt-1 font-devanagari text-sm font-medium text-primary group-hover:text-accent">
                            {chapter.sanskritTitle ?? chapter.title}
                          </p>
                        </Link>
                        <div className="flex shrink-0 items-center gap-1">
                          {preview && (
                            <button
                              type="button"
                              onClick={() => handleCopyText(preview, itemKey)}
                              className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                              aria-label="Copy highlighted shloka"
                              title="Copy"
                            >
                              {copiedKey === itemKey ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                            </button>
                          )}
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
                      </div>
                      {preview && (
                        <Link
                          href={`/chapter/${chapter.id}/${h.blockIndex}`}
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

          {(filter === 'all' || filter === 'shlokas') && filteredBookmarks.length > 0 && (
            <section>
              <h2 className="mb-4 flex items-center gap-2 font-display text-2xl text-primary">
                <Bookmark size={18} className="text-accent" />
                Bookmarked Shlokas
              </h2>
              <div className="grid gap-3 md:grid-cols-2">
                {filteredBookmarks.map((b) => {
                  const chapter = chapterMap.get(b.chapterId);
                  if (!chapter) return null;
                  const source = sourceMap.get(chapter.sourceId);
                  const preview = blockPreviews[b.chapterId]?.[b.blockIndex];
                  const itemKey = `bm-${b.chapterId}-${b.blockIndex}`;

                  return (
                    <div
                      key={itemKey}
                      className="group flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-4 transition-all hover:border-accent/70 hover:shadow-sm"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <Link href={`/chapter/${chapter.id}/${b.blockIndex}`} className="min-w-0 flex-1">
                          <p className="font-mono-custom text-[10px] uppercase tracking-[0.14em] text-accent">
                            {source?.name} · Section {b.blockIndex + 1}
                          </p>
                          <p className="mt-1 font-devanagari text-sm font-medium text-primary group-hover:text-accent">
                            {chapter.sanskritTitle ?? chapter.title}
                          </p>
                        </Link>
                        <div className="flex shrink-0 items-center gap-1">
                          {preview && (
                            <button
                              type="button"
                              onClick={() => handleCopyText(preview, itemKey)}
                              className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                              aria-label="Copy bookmarked shloka"
                              title="Copy"
                            >
                              {copiedKey === itemKey ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                            </button>
                          )}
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
                      </div>
                      {preview && (
                        <Link
                          href={`/chapter/${chapter.id}/${b.blockIndex}`}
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

          {(filter === 'all' || filter === 'notes') && filteredNotes.length > 0 && (
            <section>
              <h2 className="mb-4 flex items-center gap-2 font-display text-2xl text-primary">
                <StickyNote size={18} className="text-accent" />
                Study Notes
              </h2>
              <div className="grid gap-3 md:grid-cols-2">
                {filteredNotes.map((n) => {
                  const chapter = chapterMap.get(n.chapterId);
                  if (!chapter) return null;
                  const source = sourceMap.get(chapter.sourceId);
                  const preview = blockPreviews[n.chapterId]?.[n.blockIndex];
                  const itemKey = `note-${n.chapterId}-${n.blockIndex}`;
                  const isEditing = editingNoteKey === itemKey;

                  return (
                    <div
                      key={itemKey}
                      className="group flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-4 transition-all hover:border-accent/70 hover:shadow-sm"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <Link href={`/chapter/${chapter.id}/${n.blockIndex}`} className="min-w-0 flex-1">
                          <p className="font-mono-custom text-[10px] uppercase tracking-[0.14em] text-accent">
                            {source?.name} · Section {n.blockIndex + 1}
                          </p>
                          <p className="mt-1 font-devanagari text-sm font-medium text-primary group-hover:text-accent">
                            {chapter.sanskritTitle ?? chapter.title}
                          </p>
                        </Link>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              if (isEditing) {
                                setEditingNoteKey(null);
                              } else {
                                setEditingNoteKey(itemKey);
                                setNoteDraft(n.text);
                              }
                            }}
                            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                            aria-label="Edit note"
                            title="Edit note"
                          >
                            <Pencil size={14} />
                          </button>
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
                      </div>
                      {preview && (
                        <Link
                          href={`/chapter/${chapter.id}/${n.blockIndex}`}
                          className="line-clamp-2 whitespace-pre-line rounded-lg bg-secondary/45 px-3 py-2 font-devanagari text-xs leading-relaxed text-muted-foreground"
                        >
                          {preview}
                        </Link>
                      )}
                      {isEditing ? (
                        <div className="space-y-2">
                          <textarea
                            value={noteDraft}
                            onChange={(e) => setNoteDraft(e.target.value)}
                            rows={3}
                            className="w-full resize-y rounded-md border border-border bg-background p-2 text-xs text-foreground outline-none focus:border-accent"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingNoteKey(null)}
                              className="rounded-md px-2.5 py-1 text-xs text-muted-foreground hover:bg-muted"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                upsertNote(n.chapterId, n.blockIndex, noteDraft);
                                setEditingNoteKey(null);
                                toast({ title: noteDraft.trim() ? 'Note updated' : 'Note removed' });
                              }}
                              className="rounded-md bg-primary px-3 py-1 text-xs font-medium text-primary-foreground hover:opacity-90"
                            >
                              Save
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="whitespace-pre-wrap rounded-lg border border-border/70 bg-background/80 px-3 py-2 text-sm leading-relaxed text-foreground">
                          {n.text}
                        </p>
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
