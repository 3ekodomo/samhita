import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookOpen,
  Check,
  CircleAlert,
  Copy,
  ExternalLink,
  Highlighter,
  ListOrdered,
  LoaderCircle,
  Play,
  Square,
} from 'lucide-react';
import { Link, useParams } from 'wouter';
import { getStaticChapterContent, staticLibrary, type LibraryChapter as Chapter, type LibraryChapterContent } from '@/lib/static-library';
import { useReaderSettings } from '@/hooks/use-reader-settings';

type BlockKind = 'colophon' | 'citation' | 'heading' | 'leadin' | 'verse';

function classifyBlock(block: string): BlockKind {
  const trimmed = block.trim();
  if (
    trimmed.startsWith('समाप्तेयं') ||
    (trimmed.startsWith('इति ') &&
      /(संहिता|अध्यायः|तन्त्रे|स्थाने|निदाने|समाप्त|सम्पूर्ण|सूनोर्वाग्भट|सूनुवाग्भट|धन्वन्तरि)/.test(trimmed))
  ) {
    return 'colophon';
  }
  if (/^\([^)]+\)\s*[।॥]?\s*$/.test(trimmed)) {
    return 'citation';
  }
  if (trimmed.length < 90 && /(चात्र|तद्यथा|श्लोकाः|श्लोकः|ऊचुः|उवाच|आह|समासेन|सङ्क्षेपात्|विशेषतः|यथा)\s*[-:]$/.test(trimmed)) {
    return 'leadin';
  }
  if (trimmed.length < 90 && !trimmed.includes('।') && !trimmed.includes('॥') && !trimmed.endsWith('-')) {
    return 'heading';
  }
  return 'verse';
}

function extractVerseNumber(block: string): string | null {
  const match = block.trim().match(/[।॥]\s*([०-९\d]+(?:\s*[०-९\d]+\s*\/\s*[०-९\d]+)?)\s*[।॥]\s*[\)\]]?\s*$/);
  return match ? match[1].replace(/\s+/g, '') : null;
}

function ReadableContent({ content, chapterId }: { content: string; chapterId: string }) {
  const blocks = useMemo(
    () => content.split(/\n{2,}/).map((block) => block.trim()).filter(Boolean),
    [content],
  );
  const {
    settings,
    toggleBookmark,
    isBookmarked,
    toggleHighlight,
    isHighlighted,
    toggleChapterBookmark,
    isChapterBookmarked,
  } = useReaderSettings();
  const [playingIndex, setPlayingIndex] = useState<number | null>(null);
  const [playingChapter, setPlayingChapter] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  const playableIndices = useMemo(
    () =>
      blocks
        .map((b, i) => ({ kind: classifyBlock(b), i }))
        .filter((item) => item.kind !== 'citation')
        .map((item) => item.i),
    [blocks],
  );

  useEffect(() => {
    setPlayingIndex(null);
    setPlayingChapter(false);
    return () => {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [chapterId]);

  const handlePlayChapter = () => {
    if (playingChapter) {
      setPlayingChapter(false);
      setPlayingIndex(null);
      return;
    }
    if (playableIndices.length === 0) return;
    setPlayingChapter(true);
    setPlayingIndex(playableIndices[0]);
  };

  const handlePlay = (index: number) => {
    if (playingIndex === index && !playingChapter) {
      setPlayingIndex(null);
      return;
    }
    setPlayingChapter(false);
    setPlayingIndex(index);
  };

  const handleCopy = async (text: string, index: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIndex(index);
      window.setTimeout(() => {
        setCopiedIndex((cur) => (cur === index ? null : cur));
      }, 1500);
    } catch {
      // ignore clipboard error
    }
  };

  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();

    if (playingIndex === null) return;

    const block = blocks[playingIndex];
    if (!block) {
      setPlayingChapter(false);
      setPlayingIndex(null);
      return;
    }

    const spokenText = block.replace(/[।॥]+/g, '। ');
    const utterance = new SpeechSynthesisUtterance(spokenText);
    utterance.lang = 'hi-IN';

    utterance.onend = () => {
      if (playingChapter) {
        const pos = playableIndices.indexOf(playingIndex);
        if (pos >= 0 && pos < playableIndices.length - 1) {
          setPlayingIndex(playableIndices[pos + 1]);
        } else {
          setPlayingChapter(false);
          setPlayingIndex(null);
        }
      } else {
        setPlayingIndex(null);
      }
    };

    utterance.onerror = () => {
      setPlayingChapter(false);
      setPlayingIndex(null);
    };

    window.speechSynthesis.speak(utterance);

    return () => {
      utterance.onend = null;
      utterance.onerror = null;
      window.speechSynthesis.cancel();
    };
  }, [playingIndex, playingChapter, blocks, playableIndices]);

  const isChapBookmarked = isChapterBookmarked(chapterId);
  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  return (
    <div>
      <div className="mb-8 flex flex-wrap items-center gap-3 border-b border-border/70 pb-5">
        <button
          type="button"
          onClick={() => toggleChapterBookmark(chapterId)}
          className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
            isChapBookmarked
              ? 'border-accent bg-accent text-accent-foreground'
              : 'border-border bg-card text-muted-foreground hover:border-accent hover:text-primary'
          }`}
        >
          <Bookmark size={14} className={isChapBookmarked ? 'fill-current' : ''} />
          {isChapBookmarked ? 'Chapter Bookmarked' : 'Bookmark Chapter'}
        </button>

        {ttsSupported && (
          <button
            type="button"
            onClick={handlePlayChapter}
            className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
              playingChapter
                ? 'border-emerald-600 bg-emerald-600 text-white'
                : 'border-border bg-card text-muted-foreground hover:border-accent hover:text-primary'
            }`}
          >
            {playingChapter ? <Square size={13} className="fill-current" /> : <Play size={13} className="fill-current" />}
            {playingChapter ? 'Stop Recitation' : 'Play Chapter'}
          </button>
        )}

        <span className="ml-auto font-mono-custom text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
          {blocks.length} sections
        </span>
      </div>

      <div
        className="font-devanagari text-foreground/95 flex flex-col"
        style={{
          fontSize: `clamp(${17 * settings.textSize}px, ${2.2 * settings.textSize}vw, ${22 * settings.textSize}px)`,
          lineHeight: settings.spacing,
          gap: `${0.9 * settings.spacing}rem`,
        }}
      >
        {blocks.map((block, index) => {
          const kind = classifyBlock(block);
          const bookmarked = isBookmarked(chapterId, index);
          const highlighted = isHighlighted(chapterId, index);
          const verseNum = kind === 'verse' ? extractVerseNumber(block) : null;
          const isSpeaking = playingIndex === index;

          if (kind === 'heading') {
            return (
              <h2
                key={index}
                className="mt-4 border-l-2 border-accent pl-3 font-devanagari text-[0.92em] font-semibold tracking-wide text-primary"
              >
                {block}
              </h2>
            );
          }

          if (kind === 'leadin') {
            return (
              <p key={index} className="mt-2 font-devanagari text-[0.9em] italic text-accent">
                {block}
              </p>
            );
          }

          if (kind === 'citation') {
            return (
              <p
                key={index}
                className="-mt-2 font-mono-custom text-xs tracking-wide text-muted-foreground"
              >
                {block}
              </p>
            );
          }

          if (kind === 'colophon') {
            return (
              <div
                key={index}
                className="mt-4 rounded-xl border border-border/80 bg-secondary/45 px-5 py-4 text-center font-devanagari text-[0.9em] leading-relaxed text-primary"
              >
                {block}
              </div>
            );
          }

          return (
            <div
              key={index}
              className={`group relative rounded-xl border px-4 py-3.5 transition-colors sm:px-5 ${
                isSpeaking
                  ? 'border-emerald-500/60 bg-emerald-500/5'
                  : highlighted
                    ? 'border-amber-400/50 bg-amber-400/15'
                    : bookmarked
                      ? 'border-accent/50 bg-accent/5'
                      : 'border-transparent hover:border-border/70 hover:bg-card/60'
              }`}
            >
              <div className="flex items-start gap-3 sm:gap-4">
                {verseNum && (
                  <span className="mt-1 hidden w-9 shrink-0 select-none text-right font-devanagari text-xs font-medium text-muted-foreground/70 sm:block">
                    {verseNum}
                  </span>
                )}
                <p className="min-w-0 flex-1 whitespace-pre-line break-words text-[inherit] leading-[inherit]">
                  {block}
                </p>
              </div>

              {!settings.hideShlokaControls && (
                <div className="mt-2.5 flex items-center justify-end gap-1.5 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100">
                  <button
                    type="button"
                    onClick={() => toggleBookmark(chapterId, index)}
                    className={`rounded-md p-1.5 transition-colors ${
                      bookmarked
                        ? 'bg-primary text-primary-foreground'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                    }`}
                    aria-label="Toggle Bookmark"
                    title={bookmarked ? 'Remove bookmark' : 'Bookmark shloka'}
                  >
                    <Bookmark size={14} className={bookmarked ? 'fill-current' : ''} />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleHighlight(chapterId, index)}
                    className={`rounded-md p-1.5 transition-colors ${
                      highlighted
                        ? 'bg-amber-400 text-amber-950'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                    }`}
                    aria-label="Toggle Highlight"
                    title={highlighted ? 'Remove highlight' : 'Highlight shloka'}
                  >
                    <Highlighter size={14} />
                  </button>
                  {ttsSupported && (
                    <button
                      type="button"
                      onClick={() => handlePlay(index)}
                      className={`rounded-md p-1.5 transition-colors ${
                        isSpeaking
                          ? 'bg-emerald-600 text-white'
                          : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                      }`}
                      aria-label={isSpeaking ? 'Stop reading' : 'Read aloud'}
                      title={isSpeaking ? 'Stop' : 'Read shloka'}
                    >
                      {isSpeaking ? <Square size={14} className="fill-current" /> : <Play size={14} className="fill-current" />}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleCopy(block, index)}
                    className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    aria-label="Copy shloka"
                    title="Copy text"
                  >
                    {copiedIndex === index ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function ChapterPage() {
  const params = useParams<{ chapterId?: string }>();
  const chapterId = params.chapterId ?? '';
  const library = staticLibrary;
  const chapter = library.chapters.find((item) => item.id === chapterId);
  const [content, setContent] = useState<LibraryChapterContent | undefined>();
  const [loading, setLoading] = useState(Boolean(chapterId));
  const { setLastRead } = useReaderSettings();

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [chapterId]);

  useEffect(() => {
    let cancelled = false;
    setContent(undefined);
    setLoading(Boolean(chapterId));
    if (!chapterId) return;
    getStaticChapterContent(chapterId)
      .then((result) => {
        if (!cancelled) {
          setContent(result);
          setLoading(false);
          if (result) {
            setLastRead(chapterId);
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          setContent(undefined);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [chapterId, setLastRead]);

  const sourceChapters = useMemo(
    () => (chapter ? library.chapters.filter((item) => item.sourceId === chapter.sourceId) : []),
    [library.chapters, chapter],
  );
  const sectionChapters = useMemo(
    () => (chapter ? library.chapters.filter((item) => item.sectionId === chapter.sectionId) : []),
    [library.chapters, chapter],
  );

  const currentIndex = chapter ? sourceChapters.findIndex((item) => item.id === chapter.id) : -1;
  const previous = currentIndex > 0 ? sourceChapters[currentIndex - 1] : undefined;
  const next = currentIndex >= 0 && currentIndex < sourceChapters.length - 1 ? sourceChapters[currentIndex + 1] : undefined;
  const source = library.sources.find((item) => item.id === chapter?.sourceId);
  const section = library.sections.find((item) => item.id === chapter?.sectionId);

  const returnToSectionInLibrary = () => {
    if (!chapter) return;
    try {
      sessionStorage.setItem(
        'ayurveda-library-filter',
        JSON.stringify({ sourceFilter: chapter.sourceId, sectionFilter: chapter.sectionId }),
      );
    } catch {
      // ignore storage errors
    }
  };

  if (loading) {
    return (
      <div className="mx-auto flex min-h-[70dvh] max-w-xl flex-col items-center justify-center px-5 text-center" data-testid="status-chapter-loading">
        <LoaderCircle className="animate-spin text-accent" size={28} strokeWidth={1.4} />
        <h1 className="mt-4 font-display text-3xl text-primary">Loading chapter…</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">Preparing the Sanskrit text for reading.</p>
      </div>
    );
  }

  if (!content || !chapter || !chapterId) {
    return (
      <div className="mx-auto flex min-h-[70dvh] max-w-xl flex-col items-center justify-center px-5 text-center" data-testid="status-chapter-error">
        <CircleAlert className="text-destructive" size={28} strokeWidth={1.4} />
        <h1 className="mt-4 font-display text-4xl text-primary">This chapter is out of reach.</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          The requested chapter could not be found in the local archive.
        </p>
        <Link
          href="/"
          className="mt-7 inline-flex items-center gap-2 rounded-md bg-primary px-4 py-3 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
          data-testid="link-return-library-error"
        >
          <ArrowLeft size={15} /> Return to library
        </Link>
      </div>
    );
  }

  return (
    <article className="mx-auto max-w-[1140px] px-5 pb-24 pt-8 md:px-10 md:pt-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/"
          onClick={returnToSectionInLibrary}
          className="inline-flex items-center gap-2 text-xs font-semibold text-muted-foreground transition-colors hover:text-accent"
          data-testid="link-back-library"
        >
          <ArrowLeft size={15} /> Back to {section && section.name !== 'Chapters' ? section.name : source?.name ?? 'library'}
        </Link>
        <span className="font-mono-custom text-[11px] uppercase tracking-[0.17em] text-muted-foreground" data-testid="text-fetched-at">
          <BookOpen size={12} className="mr-1.5 inline" />
          {source?.name ?? content.sourceTitle}
        </span>
      </div>

      <header className="mt-10 max-w-4xl border-b border-border pb-8 md:mt-14 md:pb-10">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="font-devanagari text-sm font-medium text-accent" data-testid="text-chapter-source">
            {source?.shortName ?? content.sourceTitle}
          </span>
          {section && section.name !== 'Chapters' && (
            <>
              <span className="h-1 w-1 rounded-full bg-border" />
              <span className="font-devanagari text-sm text-muted-foreground">{section.name}</span>
            </>
          )}
          <span className="ml-auto rounded bg-secondary px-2.5 py-1 font-mono-custom text-[11px] uppercase tracking-[0.16em] text-primary">
            Chapter {chapter.chapterNumber}
          </span>
        </div>

        <h1
          className="mt-4 max-w-4xl font-devanagari text-3xl font-semibold leading-snug tracking-tight text-primary md:text-5xl"
          data-testid="text-chapter-title"
        >
          {chapter.sanskritTitle ?? chapter.title}
        </h1>
        {chapter.sanskritTitle && (
          <p className="mt-2 font-display text-xl italic text-muted-foreground md:text-2xl">{chapter.title}</p>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-4">
          <span className="font-mono-custom text-[11px] uppercase tracking-[0.16em] text-muted-foreground" data-testid="text-chapter-language">
            {chapter.language}
          </span>
          <span className="h-4 w-px bg-border" />
          <a
            href={chapter.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent transition-colors hover:text-primary"
            data-testid="link-original-source"
          >
            Original source <ExternalLink size={13} />
          </a>
        </div>
      </header>

      <div className="grid gap-10 pt-10 lg:grid-cols-[minmax(0,1fr)_270px] lg:gap-14 lg:pt-12">
        <div data-testid="content-chapter">
          {content.content ? (
            <ReadableContent content={content.content} chapterId={chapter.id} />
          ) : (
            <div className="rounded-lg border border-dashed border-border p-8 text-center" data-testid="status-chapter-empty">
              <BookOpen className="mx-auto text-muted-foreground" size={24} strokeWidth={1.4} />
              <p className="mt-3 font-display text-xl text-primary">The text is not available yet.</p>
            </div>
          )}
        </div>

        <aside className="hidden lg:block">
          <div className="sticky top-24 space-y-6">
            <div className="rounded-xl border border-border/80 bg-card p-5">
              <p className="font-mono-custom text-[10px] uppercase tracking-[0.2em] text-accent">Collection</p>
              <p className="mt-2 font-display text-xl leading-tight text-primary">{content.sourceTitle}</p>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">
                {source?.description ?? 'A classical text in the Ayurveda Reader archive.'}
              </p>
              {source?.url && (
                <a
                  href={source.url}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:text-primary"
                  data-testid="link-source-home"
                >
                  {source.name} home <ExternalLink size={12} />
                </a>
              )}
            </div>

            {sectionChapters.length > 1 && (
              <div className="rounded-xl border border-border/80 bg-card p-4">
                <div className="mb-3 flex items-center gap-2 px-1">
                  <ListOrdered size={14} className="text-accent" />
                  <span className="font-mono-custom text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                    {section && section.name !== 'Chapters' ? section.name : 'Chapters'} ({sectionChapters.length})
                  </span>
                </div>
                <div className="max-h-[420px] space-y-1 overflow-y-auto pr-1">
                  {sectionChapters.map((item) => {
                    const isActive = item.id === chapter.id;
                    return (
                      <Link
                        key={item.id}
                        href={`/chapter/${item.id}`}
                        className={`block rounded-md px-2.5 py-1.5 font-devanagari text-xs leading-snug transition-colors ${
                          isActive
                            ? 'bg-accent/15 font-semibold text-primary'
                            : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                        }`}
                      >
                        {item.sanskritTitle ?? item.title}
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>

      <nav className="mt-16 grid gap-3 border-t border-border pt-7 sm:grid-cols-2" aria-label="Adjacent chapters">
        {previous ? <AdjacentChapter chapter={previous} direction="previous" /> : <span />}
        {next ? <AdjacentChapter chapter={next} direction="next" /> : <span className="hidden sm:block" />}
      </nav>
    </article>
  );
}

function AdjacentChapter({ chapter, direction }: { chapter: Chapter; direction: 'previous' | 'next' }) {
  const isNext = direction === 'next';
  const section = staticLibrary.sections.find((s) => s.id === chapter.sectionId);
  return (
    <Link
      href={`/chapter/${chapter.id}`}
      className={`group rounded-xl border border-border bg-card p-5 transition-all duration-200 hover:border-accent hover:shadow-sm ${
        isNext ? 'text-right' : ''
      }`}
      data-testid={`link-${direction}-chapter`}
    >
      <span className="flex items-center justify-between gap-3 font-mono-custom text-[11px] uppercase tracking-[0.17em] text-muted-foreground">
        {!isNext && <ArrowLeft size={14} className="transition-transform group-hover:-translate-x-1" />}
        <span>
          {direction} chapter
          {section && section.name !== 'Chapters' ? ` · ${section.name}` : ''}
        </span>
        {isNext && <ArrowRight size={14} className="transition-transform group-hover:translate-x-1" />}
      </span>
      <span className="mt-2.5 block font-devanagari text-lg font-medium leading-snug text-primary transition-colors group-hover:text-accent">
        {chapter.sanskritTitle ?? chapter.title}
      </span>
    </Link>
  );
}
