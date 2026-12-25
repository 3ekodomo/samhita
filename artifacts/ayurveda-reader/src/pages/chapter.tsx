import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bookmark,
  BookOpen,
  Check,
  CheckCircle2,
  CircleAlert,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Hash,
  Highlighter,
  ListOrdered,
  LoaderCircle,
  Pause,
  Play,
  Search,
  SkipBack,
  SkipForward,
  Square,
  StickyNote,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { Link, useLocation, useParams } from 'wouter';
import { getStaticChapterContent, staticLibrary, type LibraryChapter as Chapter, type LibraryChapterContent } from '@/lib/static-library';
import { useReaderSettings } from '@/hooks/use-reader-settings';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { useToast } from '@/hooks/use-toast';

type BlockKind = 'colophon' | 'citation' | 'heading' | 'leadin' | 'verse';
type TtsMode = 'chapter' | 'highlights' | 'bookmarks' | 'single';
type StudyFilter = 'all' | 'highlights' | 'bookmarks' | 'notes';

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

function toAsciiDigits(value: string): string {
  return value.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966));
}

async function copyTextWithFallback(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to legacy fallback
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

function highlightMatch(text: string, query: string): ReactNode {
  const trimmed = query.trim();
  if (!trimmed) return text;
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'gi');
  const parts = text.split(regex);
  if (parts.length === 1) return text;
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <mark key={i} className="rounded bg-accent/35 px-0.5 text-inherit">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

function ReadableContent({
  content,
  chapterId,
  chapterTitle,
  targetBlockIndex,
  jumpRequest,
}: {
  content: string;
  chapterId: string;
  chapterTitle: string;
  targetBlockIndex?: number;
  jumpRequest?: { index: number; nonce: number } | null;
}) {
  const blocks = useMemo(
    () => content.split(/\n{2,}/).map((block) => block.trim()).filter(Boolean),
    [content],
  );
  const {
    settings,
    bookmarks,
    highlights,
    notes,
    updateSettings,
    toggleBookmark,
    isBookmarked,
    toggleHighlight,
    isHighlighted,
    toggleChapterBookmark,
    isChapterBookmarked,
    toggleChapterRead,
    isChapterRead,
    upsertNote,
    deleteNote,
    getNote,
  } = useReaderSettings();
  const { toast } = useToast();

  const [ttsQueue, setTtsQueue] = useState<number[]>([]);
  const [ttsPos, setTtsPos] = useState<number | null>(null);
  const [ttsMode, setTtsMode] = useState<TtsMode>('chapter');
  const [ttsPaused, setTtsPaused] = useState(false);

  const [studyFilter, setStudyFilter] = useState<StudyFilter>('all');
  const [inChapterQuery, setInChapterQuery] = useState('');
  const [verseJump, setVerseJump] = useState('');
  const [targetHighlightIndex, setTargetHighlightIndex] = useState<number | null>(null);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [editingNoteIndex, setEditingNoteIndex] = useState<number | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  const blockRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const chapterPlayableIndices = useMemo(
    () =>
      blocks
        .map((b, i) => ({ kind: classifyBlock(b), i }))
        .filter((item) => item.kind !== 'citation')
        .map((item) => item.i),
    [blocks],
  );

  const highlightedIndices = useMemo(
    () =>
      highlights
        .filter((h) => h.chapterId === chapterId && h.blockIndex >= 0 && h.blockIndex < blocks.length)
        .map((h) => h.blockIndex)
        .sort((a, b) => a - b),
    [highlights, chapterId, blocks.length],
  );

  const bookmarkedIndices = useMemo(
    () =>
      bookmarks
        .filter((b) => b.chapterId === chapterId && b.blockIndex >= 0 && b.blockIndex < blocks.length)
        .map((b) => b.blockIndex)
        .sort((a, b) => a - b),
    [bookmarks, chapterId, blocks.length],
  );

  const noteIndices = useMemo(
    () =>
      notes
        .filter((n) => n.chapterId === chapterId && n.blockIndex >= 0 && n.blockIndex < blocks.length)
        .map((n) => n.blockIndex)
        .sort((a, b) => a - b),
    [notes, chapterId, blocks.length],
  );

  const highlightedSet = useMemo(() => new Set(highlightedIndices), [highlightedIndices]);
  const bookmarkedSet = useMemo(() => new Set(bookmarkedIndices), [bookmarkedIndices]);
  const noteSet = useMemo(() => new Set(noteIndices), [noteIndices]);

  const activeBlockIndex = ttsPos !== null && ttsQueue[ttsPos] !== undefined ? ttsQueue[ttsPos] : null;

  const stopTts = useCallback(() => {
    setTtsPos(null);
    setTtsQueue([]);
    setTtsPaused(false);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  const scrollToAndFlash = useCallback((index: number) => {
    setStudyFilter('all');
    setInChapterQuery('');
    window.requestAnimationFrame(() => {
      const el = blockRefs.current[index];
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setTargetHighlightIndex(index);
        window.setTimeout(() => {
          setTargetHighlightIndex((cur) => (cur === index ? null : cur));
        }, 2500);
      }
    });
  }, []);

  useEffect(() => {
    stopTts();
    setStudyFilter('all');
    setInChapterQuery('');
    setVerseJump('');
    setTargetHighlightIndex(null);
    setEditingNoteIndex(null);
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [chapterId, stopTts]);

  useEffect(() => {
    if (targetBlockIndex !== undefined && targetBlockIndex >= 0 && targetBlockIndex < blocks.length) {
      const timer = window.setTimeout(() => scrollToAndFlash(targetBlockIndex), 80);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [targetBlockIndex, blocks.length, scrollToAndFlash]);

  useEffect(() => {
    if (jumpRequest && jumpRequest.index >= 0 && jumpRequest.index < blocks.length) {
      scrollToAndFlash(jumpRequest.index);
    }
  }, [jumpRequest, blocks.length, scrollToAndFlash]);

  // Escape key stops TTS
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && activeBlockIndex !== null) {
        stopTts();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeBlockIndex, stopTts]);

  const startQueue = (mode: TtsMode, queue: number[], startPos = 0) => {
    if (queue.length === 0) return;
    setTtsPaused(false);
    setTtsMode(mode);
    setTtsQueue(queue);
    setTtsPos(startPos);
  };

  const handlePlayChapter = () => {
    if (activeBlockIndex !== null && ttsMode === 'chapter') {
      stopTts();
      return;
    }
    startQueue('chapter', chapterPlayableIndices);
  };

  const handlePlayHighlights = () => {
    if (activeBlockIndex !== null && ttsMode === 'highlights') {
      stopTts();
      return;
    }
    if (highlightedIndices.length === 0) {
      toast({
        title: 'No highlighted lines yet',
        description: 'Highlight one or more shlokas in this chapter first, then press Play Highlights.',
      });
      return;
    }
    startQueue('highlights', highlightedIndices);
  };

  const handlePlayBookmarks = () => {
    if (activeBlockIndex !== null && ttsMode === 'bookmarks') {
      stopTts();
      return;
    }
    if (bookmarkedIndices.length === 0) return;
    startQueue('bookmarks', bookmarkedIndices);
  };

  const handlePlaySingle = (index: number) => {
    if (activeBlockIndex === index && ttsMode === 'single') {
      stopTts();
      return;
    }
    startQueue('single', [index]);
  };

  const handleTogglePause = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || activeBlockIndex === null) return;
    if (ttsPaused) {
      window.speechSynthesis.resume();
      setTtsPaused(false);
    } else {
      window.speechSynthesis.pause();
      setTtsPaused(true);
    }
  };

  const handleStepTts = (delta: number) => {
    if (ttsPos === null) return;
    const nextPos = ttsPos + delta;
    if (nextPos >= 0 && nextPos < ttsQueue.length) {
      setTtsPaused(false);
      setTtsPos(nextPos);
    }
  };

  // Speak active block
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();

    if (ttsPos === null) return;
    const blockIdx = ttsQueue[ttsPos];
    if (blockIdx === undefined) {
      setTtsPos(null);
      setTtsQueue([]);
      return;
    }

    const block = blocks[blockIdx];
    if (!block) {
      setTtsPos(null);
      setTtsQueue([]);
      return;
    }

    if (settings.ttsAutoScroll) {
      blockRefs.current[blockIdx]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    const spokenText = block.replace(/[।॥]+/g, '। ');
    const utterance = new SpeechSynthesisUtterance(spokenText);
    utterance.lang = 'hi-IN';
    utterance.rate = settings.ttsRate;

    if (settings.ttsVoiceURI) {
      const voice = window.speechSynthesis.getVoices().find((v) => v.voiceURI === settings.ttsVoiceURI);
      if (voice) utterance.voice = voice;
    }

    utterance.onend = () => {
      setTtsPaused(false);
      setTtsPos((cur) => {
        if (cur === null) return null;
        if (cur + 1 < ttsQueue.length) return cur + 1;
        setTtsQueue([]);
        return null;
      });
    };

    utterance.onerror = () => {
      setTtsPaused(false);
      setTtsPos(null);
      setTtsQueue([]);
    };

    window.speechSynthesis.speak(utterance);

    return () => {
      utterance.onend = null;
      utterance.onerror = null;
      window.speechSynthesis.cancel();
    };
  }, [ttsPos, ttsQueue, blocks, settings.ttsRate, settings.ttsVoiceURI, settings.ttsAutoScroll]);

  const handleCopy = async (text: string, index: number) => {
    const ok = await copyTextWithFallback(text);
    if (ok) {
      setCopiedIndex(index);
      window.setTimeout(() => {
        setCopiedIndex((cur) => (cur === index ? null : cur));
      }, 1500);
    } else {
      toast({ title: 'Copy failed', description: 'Clipboard access was blocked.', variant: 'destructive' });
    }
  };

  const handleCopyAllHighlights = async () => {
    if (highlightedIndices.length === 0) return;
    const compiled = [
      chapterTitle,
      '',
      ...highlightedIndices.map((idx) => blocks[idx]),
    ].join('\n\n');
    const ok = await copyTextWithFallback(compiled);
    if (ok) {
      toast({
        title: 'Highlights copied',
        description: `Copied ${highlightedIndices.length} highlighted ${highlightedIndices.length === 1 ? 'section' : 'sections'}.`,
      });
    } else {
      toast({ title: 'Copy failed', description: 'Clipboard access was blocked.', variant: 'destructive' });
    }
  };

  const handleCopyChapter = async () => {
    const compiled = [chapterTitle, '', ...blocks].join('\n\n');
    const ok = await copyTextWithFallback(compiled);
    if (ok) {
      toast({ title: 'Chapter copied', description: 'Full chapter text copied to clipboard.' });
    } else {
      toast({ title: 'Copy failed', description: 'Clipboard access was blocked.', variant: 'destructive' });
    }
  };

  const handleVerseJump = (e: React.FormEvent) => {
    e.preventDefault();
    const target = toAsciiDigits(verseJump.trim());
    if (!target) return;
    const foundIndex = blocks.findIndex((b) => {
      const vn = extractVerseNumber(b);
      if (!vn) return false;
      const asciiVn = toAsciiDigits(vn);
      return asciiVn === target || asciiVn.startsWith(`${target}/`);
    });
    if (foundIndex >= 0) {
      scrollToAndFlash(foundIndex);
      setVerseJump('');
    } else {
      toast({
        title: `Shloka ${verseJump.trim()} not found`,
        description: 'Try another verse number in this chapter.',
      });
    }
  };

  const openNoteEditor = (index: number) => {
    if (editingNoteIndex === index) {
      setEditingNoteIndex(null);
      return;
    }
    setEditingNoteIndex(index);
    setNoteDraft(getNote(chapterId, index));
  };

  const saveNote = (index: number) => {
    upsertNote(chapterId, index, noteDraft);
    setEditingNoteIndex(null);
    toast({ title: noteDraft.trim() ? 'Note saved' : 'Note removed' });
  };

  const visibleBlocks = useMemo(() => {
    const q = inChapterQuery.trim().toLowerCase();
    return blocks
      .map((block, index) => ({ block, index }))
      .filter(({ block, index }) => {
        if (studyFilter === 'highlights' && !highlightedSet.has(index)) return false;
        if (studyFilter === 'bookmarks' && !bookmarkedSet.has(index)) return false;
        if (studyFilter === 'notes' && !noteSet.has(index)) return false;
        if (q && !block.toLowerCase().includes(q)) return false;
        return true;
      });
  }, [blocks, studyFilter, inChapterQuery, highlightedSet, bookmarkedSet, noteSet]);

  const isChapBookmarked = isChapterBookmarked(chapterId);
  const isChapRead = isChapterRead(chapterId);
  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const ttsModeLabel =
    ttsMode === 'highlights'
      ? 'Highlighted lines'
      : ttsMode === 'bookmarks'
        ? 'Bookmarked shlokas'
        : ttsMode === 'chapter'
          ? 'Chapter recitation'
          : 'Single shloka';

  return (
    <div>
      {/* Primary Action Toolbar */}
      <div className="mb-5 flex flex-wrap items-center gap-2 border-b border-border/70 pb-5">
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
          {isChapBookmarked ? 'Bookmarked' : 'Bookmark'}
        </button>

        <button
          type="button"
          onClick={() => toggleChapterRead(chapterId)}
          className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
            isChapRead
              ? 'border-emerald-600/70 bg-emerald-600/15 text-emerald-700 dark:text-emerald-300'
              : 'border-border bg-card text-muted-foreground hover:border-accent hover:text-primary'
          }`}
          data-testid="button-toggle-chapter-read"
          title={isChapRead ? 'Marked as read (click to unmark)' : 'Mark this chapter as read'}
        >
          <CheckCircle2 size={14} />
          {isChapRead ? 'Read' : 'Mark Read'}
        </button>

        <button
          type="button"
          onClick={() => updateSettings({ hideShlokaControls: !settings.hideShlokaControls })}
          className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
            settings.hideShlokaControls
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-border bg-card text-muted-foreground hover:border-accent hover:text-primary'
          }`}
          data-testid="button-toggle-shloka-options"
          title={
            settings.hideShlokaControls
              ? 'Show the action buttons below each shloka'
              : 'Hide the action buttons below each shloka for easier text selection and copying'
          }
        >
          {settings.hideShlokaControls ? <Eye size={14} /> : <EyeOff size={14} />}
          {settings.hideShlokaControls ? 'Show Options' : 'Hide Options'}
        </button>

        {ttsSupported && (
          <>
            <button
              type="button"
              onClick={handlePlayChapter}
              className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
                activeBlockIndex !== null && ttsMode === 'chapter'
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : 'border-border bg-card text-muted-foreground hover:border-accent hover:text-primary'
              }`}
              data-testid="button-play-chapter"
            >
              {activeBlockIndex !== null && ttsMode === 'chapter' ? (
                <Square size={13} className="fill-current" />
              ) : (
                <Play size={13} className="fill-current" />
              )}
              {activeBlockIndex !== null && ttsMode === 'chapter' ? 'Stop Chapter' : 'Play Chapter'}
            </button>

            <button
              type="button"
              onClick={handlePlayHighlights}
              className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
                activeBlockIndex !== null && ttsMode === 'highlights'
                  ? 'border-amber-500 bg-amber-500 text-amber-950'
                  : highlightedIndices.length > 0
                    ? 'border-amber-500/50 bg-amber-500/10 text-primary hover:bg-amber-500/20'
                    : 'border-border bg-card text-muted-foreground/70 hover:border-accent hover:text-primary'
              }`}
              data-testid="button-play-highlights"
              title={
                highlightedIndices.length > 0
                  ? `Read ${highlightedIndices.length} highlighted shlokas aloud`
                  : 'Highlight shlokas below to read only highlighted lines aloud'
              }
            >
              {activeBlockIndex !== null && ttsMode === 'highlights' ? (
                <Square size={13} className="fill-current" />
              ) : (
                <Volume2 size={14} />
              )}
              {activeBlockIndex !== null && ttsMode === 'highlights'
                ? 'Stop Highlights'
                : `Play Highlights (${highlightedIndices.length})`}
            </button>

            {bookmarkedIndices.length > 0 && (
              <button
                type="button"
                onClick={handlePlayBookmarks}
                className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
                  activeBlockIndex !== null && ttsMode === 'bookmarks'
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-card text-muted-foreground hover:border-accent hover:text-primary'
                }`}
                data-testid="button-play-bookmarks"
              >
                {activeBlockIndex !== null && ttsMode === 'bookmarks' ? (
                  <Square size={13} className="fill-current" />
                ) : (
                  <Play size={13} className="fill-current" />
                )}
                Play Bookmarks ({bookmarkedIndices.length})
              </button>
            )}
          </>
        )}

        {highlightedIndices.length > 0 && (
          <button
            type="button"
            onClick={handleCopyAllHighlights}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:border-accent hover:text-primary"
            title="Copy all highlighted shlokas in this chapter"
          >
            <Copy size={13} /> Copy Highlights
          </button>
        )}

        <button
          type="button"
          onClick={handleCopyChapter}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:border-accent hover:text-primary"
          title="Copy the entire chapter text"
          data-testid="button-copy-chapter"
        >
          <Copy size={13} /> Copy Chapter
        </button>
      </div>

      {/* Study Filter, Verse Jump & In-Chapter Search Bar */}
      <div className="mb-8 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: 'All', count: blocks.length },
              { id: 'highlights', label: 'Highlighted', count: highlightedIndices.length },
              { id: 'bookmarks', label: 'Bookmarked', count: bookmarkedIndices.length },
              { id: 'notes', label: 'Notes', count: noteIndices.length },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStudyFilter(tab.id)}
              disabled={tab.id !== 'all' && tab.count === 0}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                studyFilter === tab.id
                  ? 'border-accent bg-accent text-accent-foreground'
                  : 'border-border bg-card text-muted-foreground hover:border-accent/60 hover:text-foreground'
              }`}
            >
              {tab.label} ({tab.count})
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <form onSubmit={handleVerseJump} className="relative w-28 shrink-0">
            <Hash className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" size={13} />
            <input
              type="text"
              value={verseJump}
              onChange={(e) => setVerseJump(e.target.value)}
              placeholder="Shloka #"
              aria-label="Jump to shloka number"
              className="h-9 w-full rounded-lg border border-border bg-card pl-7 pr-2 text-xs outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-accent"
              data-testid="input-verse-jump"
            />
          </form>

          <label className="relative flex-1 sm:w-56 sm:flex-initial">
            <span className="sr-only">Find in chapter</span>
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={14} />
            <input
              type="search"
              value={inChapterQuery}
              onChange={(e) => setInChapterQuery(e.target.value)}
              placeholder="Find in chapter…"
              className="h-9 w-full rounded-lg border border-border bg-card pl-8 pr-8 text-xs outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-accent"
            />
            {inChapterQuery && (
              <button
                type="button"
                onClick={() => setInChapterQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                aria-label="Clear find"
              >
                <X size={13} />
              </button>
            )}
          </label>
        </div>
      </div>

      {/* Shlokas / Content */}
      {visibleBlocks.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border py-14 text-center">
          <p className="font-display text-xl text-primary">No matching passages in this view.</p>
          <button
            type="button"
            onClick={() => {
              setStudyFilter('all');
              setInChapterQuery('');
            }}
            className="mt-3 text-xs font-semibold text-accent hover:underline"
          >
            Show full chapter
          </button>
        </div>
      ) : (
        <div
          className={`${settings.fontStyle === 'sans' ? 'font-devanagari-sans' : 'font-devanagari'} ${
            settings.readingWidth === 'narrow' ? 'max-w-2xl' : ''
          } flex flex-col text-foreground/95`}
          style={{
            fontSize: `clamp(${17 * settings.textSize}px, ${2.2 * settings.textSize}vw, ${22 * settings.textSize}px)`,
            lineHeight: settings.spacing,
            gap: `${0.9 * settings.spacing}rem`,
          }}
        >
          {visibleBlocks.map(({ block, index }) => {
            const kind = classifyBlock(block);
            const bookmarked = isBookmarked(chapterId, index);
            const highlighted = isHighlighted(chapterId, index);
            const savedNote = getNote(chapterId, index);
            const isEditingNote = editingNoteIndex === index;
            const verseNum = kind === 'verse' && settings.showVerseNumbers ? extractVerseNumber(block) : null;
            const isSpeaking = activeBlockIndex === index;
            const isJumpTarget = targetHighlightIndex === index;

            if (kind === 'heading') {
              return (
                <h2
                  key={index}
                  ref={(el) => {
                    blockRefs.current[index] = el;
                  }}
                  className={`mt-4 border-l-2 border-accent pl-3 text-[0.92em] font-semibold tracking-wide text-primary ${
                    isSpeaking ? 'rounded bg-emerald-500/10 py-1 pr-2' : isJumpTarget ? 'rounded bg-accent/15 py-1 pr-2 ring-2 ring-accent/60' : ''
                  }`}
                >
                  {highlightMatch(block, inChapterQuery)}
                </h2>
              );
            }

            if (kind === 'leadin') {
              return (
                <p
                  key={index}
                  ref={(el) => {
                    blockRefs.current[index] = el;
                  }}
                  className={`mt-2 text-[0.9em] italic text-accent ${
                    isSpeaking ? 'rounded bg-emerald-500/10 px-2 py-1' : isJumpTarget ? 'rounded bg-accent/15 px-2 py-1 ring-2 ring-accent/60' : ''
                  }`}
                >
                  {highlightMatch(block, inChapterQuery)}
                </p>
              );
            }

            if (kind === 'citation') {
              return (
                <p key={index} className="-mt-2 font-mono-custom text-xs tracking-wide text-muted-foreground">
                  {highlightMatch(block, inChapterQuery)}
                </p>
              );
            }

            if (kind === 'colophon') {
              return (
                <div
                  key={index}
                  ref={(el) => {
                    blockRefs.current[index] = el;
                  }}
                  className={`mt-4 rounded-xl border px-5 py-4 text-center text-[0.9em] leading-relaxed text-primary ${
                    isSpeaking
                      ? 'border-emerald-500 bg-emerald-500/10'
                      : isJumpTarget
                        ? 'border-accent bg-accent/10 ring-2 ring-accent/60'
                        : 'border-border/80 bg-secondary/45'
                  }`}
                >
                  {highlightMatch(block, inChapterQuery)}
                </div>
              );
            }

            return (
              <div
                key={index}
                ref={(el) => {
                  blockRefs.current[index] = el;
                }}
                className={`group relative rounded-xl border px-4 py-3.5 transition-colors sm:px-5 ${
                  isSpeaking
                    ? 'border-emerald-500/70 bg-emerald-500/10 shadow-sm'
                    : isJumpTarget
                      ? 'border-accent bg-accent/10 ring-2 ring-accent/60'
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
                    {highlightMatch(block, inChapterQuery)}
                  </p>
                </div>

                {/* Saved Note Display */}
                {savedNote && !isEditingNote && (
                  <div className="mt-3 flex select-none items-start justify-between gap-2 rounded-lg border border-border/70 bg-background/80 px-3 py-2 text-xs text-foreground/85 sm:ml-13">
                    <div className="flex items-start gap-2">
                      <StickyNote size={13} className="mt-0.5 shrink-0 text-accent" />
                      <p className="select-text whitespace-pre-wrap font-sans leading-relaxed">{savedNote}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openNoteEditor(index)}
                      className="shrink-0 font-sans text-[11px] font-medium text-accent hover:underline"
                    >
                      Edit
                    </button>
                  </div>
                )}

                {/* Inline Note Editor */}
                {isEditingNote && (
                  <div className="mt-3 space-y-2 rounded-lg border border-border bg-background p-3 font-sans text-xs sm:ml-13">
                    <textarea
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      placeholder="Write a personal note or translation…"
                      rows={3}
                      className="w-full resize-y rounded-md border border-border bg-card p-2 text-xs text-foreground outline-none focus:border-accent"
                    />
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {savedNote && (
                        <button
                          type="button"
                          onClick={() => {
                            deleteNote(chapterId, index);
                            setEditingNoteIndex(null);
                          }}
                          className="mr-auto inline-flex items-center gap-1 text-destructive hover:underline"
                        >
                          <Trash2 size={12} /> Delete
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setEditingNoteIndex(null)}
                        className="rounded-md px-2.5 py-1 text-muted-foreground hover:bg-muted"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => saveNote(index)}
                        className="rounded-md bg-primary px-3 py-1 font-medium text-primary-foreground hover:opacity-90"
                      >
                        Save Note
                      </button>
                    </div>
                  </div>
                )}

                {!settings.hideShlokaControls && (
                  <div
                    className="mt-2.5 flex select-none items-center justify-end gap-1.5 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100"
                    data-testid={`shloka-controls-${index}`}
                  >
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
                    <button
                      type="button"
                      onClick={() => openNoteEditor(index)}
                      className={`rounded-md p-1.5 transition-colors ${
                        savedNote || isEditingNote
                          ? 'bg-accent/20 text-primary'
                          : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                      }`}
                      aria-label="Add or edit note"
                      title="Study note"
                    >
                      <StickyNote size={14} />
                    </button>
                    {ttsSupported && (
                      <button
                        type="button"
                        onClick={() => handlePlaySingle(index)}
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
      )}

      {/* Sticky Mini TTS Player Bar */}
      {activeBlockIndex !== null && ttsPos !== null && (
        <div
          className="fixed bottom-4 left-1/2 z-40 flex w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 items-center justify-between gap-3 rounded-2xl border border-border bg-card/95 px-4 py-3 shadow-xl backdrop-blur-md md:left-[calc(50%+139px)]"
          data-testid="tts-player-bar"
        >
          <div className="min-w-0">
            <p className="font-mono-custom text-[10px] uppercase tracking-[0.16em] text-accent">{ttsModeLabel}</p>
            <p className="truncate text-xs font-medium text-primary">
              Passage {ttsPos + 1} of {ttsQueue.length}
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => updateSettings({ ttsRate: settings.ttsRate >= 1.4 ? 0.75 : Number((settings.ttsRate + 0.25).toFixed(2)) })}
              className="rounded-md border border-border px-2 py-1 font-mono-custom text-[11px] text-muted-foreground hover:border-accent hover:text-primary"
              title="Cycle speed"
            >
              {settings.ttsRate.toFixed(2).replace(/\.00$/, '')}×
            </button>
            <button
              type="button"
              onClick={() => handleStepTts(-1)}
              disabled={ttsPos <= 0}
              className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-35"
              aria-label="Previous passage"
              title="Previous"
            >
              <SkipBack size={16} />
            </button>
            <button
              type="button"
              onClick={handleTogglePause}
              className="grid h-8 w-8 place-items-center rounded-full bg-primary text-primary-foreground hover:opacity-90"
              aria-label={ttsPaused ? 'Resume' : 'Pause'}
              title={ttsPaused ? 'Resume' : 'Pause'}
            >
              {ttsPaused ? <Play size={14} className="fill-current" /> : <Pause size={14} />}
            </button>
            <button
              type="button"
              onClick={() => handleStepTts(1)}
              disabled={ttsPos >= ttsQueue.length - 1}
              className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-35"
              aria-label="Next passage"
              title="Next"
            >
              <SkipForward size={16} />
            </button>
            <button
              type="button"
              onClick={stopTts}
              className="rounded-lg p-1.5 text-destructive hover:bg-destructive/10"
              aria-label="Stop recitation"
              title="Stop (Esc)"
            >
              <Square size={15} className="fill-current" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ChapterPage() {
  const params = useParams<{ chapterId?: string; blockIndex?: string }>();
  const [, navigate] = useLocation();
  const chapterId = params.chapterId ?? '';
  const parsedBlockIndex = params.blockIndex !== undefined ? Number(params.blockIndex) : NaN;
  const targetBlockIndex = Number.isInteger(parsedBlockIndex) && parsedBlockIndex >= 0 ? parsedBlockIndex : undefined;
  const library = staticLibrary;
  const chapter = library.chapters.find((item) => item.id === chapterId);
  const [content, setContent] = useState<LibraryChapterContent | undefined>();
  const [loading, setLoading] = useState(Boolean(chapterId));
  const [scrollProgress, setScrollProgress] = useState(0);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [jumpRequest, setJumpRequest] = useState<{ index: number; nonce: number } | null>(null);
  const { settings, setLastRead } = useReaderSettings();

  useEffect(() => {
    if (targetBlockIndex === undefined) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [chapterId, targetBlockIndex]);

  useEffect(() => {
    const onScroll = () => {
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      if (docHeight <= 0) {
        setScrollProgress(0);
        return;
      }
      setScrollProgress(Math.min(100, Math.max(0, (window.scrollY / docHeight) * 100)));
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [chapterId, loading]);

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

  const chapterHeadings = useMemo(() => {
    if (!content?.content) return [];
    return content.content
      .split(/\n{2,}/)
      .map((b) => b.trim())
      .filter(Boolean)
      .map((block, index) => ({ block, index, kind: classifyBlock(block) }))
      .filter((item) => item.kind === 'heading');
  }, [content?.content]);

  const chapterStats = useMemo(() => {
    if (!content?.content) return { verses: 0, minutes: 0 };
    const blocks = content.content.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
    const verses = blocks.filter((b) => classifyBlock(b) === 'verse').length;
    const words = content.content.trim().split(/\s+/).length;
    const minutes = Math.max(1, Math.round(words / 110));
    return { verses, minutes };
  }, [content?.content]);

  // Keyboard arrow navigation between chapters
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key === 'ArrowLeft' && previous) {
        navigate(`/chapter/${previous.id}`);
      } else if (e.key === 'ArrowRight' && next) {
        navigate(`/chapter/${next.id}`);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previous, next, navigate]);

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
    <>
      {/* Thin Top Reading Progress Bar */}
      <div
        className="fixed left-0 right-0 top-[60px] z-20 h-[2px] bg-transparent transition-[left] duration-300 md:left-[var(--reader-sidebar-offset,0px)]"
        aria-hidden="true"
      >
        <div
          className="h-full bg-accent transition-[width] duration-150"
          style={{ width: `${scrollProgress}%` }}
        />
      </div>

      <article className={`mx-auto px-5 pb-28 pt-6 md:px-10 md:pt-9 ${settings.readingWidth === 'wide' ? 'max-w-[1320px]' : 'max-w-[1140px]'}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            onClick={returnToSectionInLibrary}
            className="inline-flex items-center gap-2 text-xs font-semibold text-muted-foreground transition-colors hover:text-accent"
            data-testid="link-back-library"
          >
            <ArrowLeft size={15} /> Back to {section && section.name !== 'Chapters' ? section.name : source?.name ?? 'library'}
          </Link>

          <div className="flex items-center gap-3">
            {sectionChapters.length > 1 && (
              <Sheet open={mobileSheetOpen} onOpenChange={setMobileSheetOpen}>
                <SheetTrigger asChild>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-primary hover:border-accent lg:hidden"
                  >
                    <ListOrdered size={13} /> Chapters ({sectionChapters.length})
                  </button>
                </SheetTrigger>
                <SheetContent side="right" className="w-[300px] overflow-y-auto">
                  <SheetHeader className="mb-4 text-left">
                    <SheetTitle className="font-devanagari text-lg text-primary">
                      {section && section.name !== 'Chapters' ? section.name : source?.name}
                    </SheetTitle>
                  </SheetHeader>
                  <div className="space-y-1">
                    {sectionChapters.map((item) => (
                      <Link
                        key={item.id}
                        href={`/chapter/${item.id}`}
                        onClick={() => setMobileSheetOpen(false)}
                        className={`block rounded-md px-3 py-2 font-devanagari text-sm transition-colors ${
                          item.id === chapter.id
                            ? 'bg-accent/15 font-semibold text-primary'
                            : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                        }`}
                      >
                        {item.sanskritTitle ?? item.title}
                      </Link>
                    ))}
                  </div>
                </SheetContent>
              </Sheet>
            )}
            <span className="font-mono-custom text-[11px] uppercase tracking-[0.17em] text-muted-foreground" data-testid="text-fetched-at">
              <BookOpen size={12} className="mr-1.5 inline" />
              {source?.name ?? content.sourceTitle}
            </span>
          </div>
        </div>

        <header className="mt-8 max-w-4xl border-b border-border/70 pb-7 md:mt-10 md:pb-8">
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
            <span className="ml-auto rounded-full bg-secondary px-3 py-1 font-mono-custom text-[11px] uppercase tracking-[0.16em] text-primary">
              Chapter {chapter.chapterNumber}
            </span>
          </div>

          <h1
            className="mt-3.5 max-w-4xl font-devanagari text-3xl font-semibold leading-snug tracking-tight text-primary md:text-5xl"
            data-testid="text-chapter-title"
          >
            {chapter.sanskritTitle ?? chapter.title}
          </h1>
          {chapter.sanskritTitle && (
            <p className="mt-2 font-display text-xl italic text-muted-foreground md:text-2xl">{chapter.title}</p>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="font-mono-custom text-[11px] uppercase tracking-[0.16em] text-muted-foreground" data-testid="text-chapter-language">
              {chapter.language}
            </span>
            {chapterStats.verses > 0 && (
              <>
                <span className="h-3.5 w-px bg-border" />
                <span className="font-mono-custom text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                  {chapterStats.verses} {chapterStats.verses === 1 ? 'passage' : 'passages'} · ~{chapterStats.minutes} min read
                </span>
              </>
            )}
            <span className="h-3.5 w-px bg-border" />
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

        <div className="grid gap-10 pt-8 lg:grid-cols-[minmax(0,1fr)_270px] lg:gap-14 lg:pt-10">
          <div data-testid="content-chapter">
            {content.content ? (
              <ReadableContent
                content={content.content}
                chapterId={chapter.id}
                chapterTitle={chapter.sanskritTitle ?? chapter.title}
                targetBlockIndex={targetBlockIndex}
                jumpRequest={jumpRequest}
              />
            ) : (
              <div className="rounded-lg border border-dashed border-border p-8 text-center" data-testid="status-chapter-empty">
                <BookOpen className="mx-auto text-muted-foreground" size={24} strokeWidth={1.4} />
                <p className="mt-3 font-display text-xl text-primary">The text is not available yet.</p>
              </div>
            )}
          </div>

          <aside className="hidden lg:block">
            <div className="sticky top-24 space-y-6">
              {chapterHeadings.length > 0 && (
                <div className="rounded-xl border border-border/80 bg-card p-4">
                  <div className="mb-3 flex items-center gap-2 px-1">
                    <BookOpen size={14} className="text-accent" />
                    <span className="font-mono-custom text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                      In this chapter ({chapterHeadings.length})
                    </span>
                  </div>
                  <div className="max-h-[260px] space-y-1 overflow-y-auto pr-1">
                    {chapterHeadings.map((h) => (
                      <button
                        key={h.index}
                        type="button"
                        onClick={() => setJumpRequest({ index: h.index, nonce: Date.now() })}
                        className="block w-full rounded-md px-2.5 py-1.5 text-left font-devanagari text-xs leading-snug text-muted-foreground transition-colors hover:bg-muted hover:text-primary"
                      >
                        {h.block}
                      </button>
                    ))}
                  </div>
                </div>
              )}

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

        {scrollProgress > 25 && (
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="fixed bottom-20 right-5 z-30 grid h-10 w-10 place-items-center rounded-full border border-border bg-card/90 text-muted-foreground shadow-md backdrop-blur-sm transition-colors hover:border-accent hover:text-accent"
            aria-label="Back to top"
            title="Back to top"
          >
            <ArrowUp size={16} />
          </button>
        )}
      </article>
    </>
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
