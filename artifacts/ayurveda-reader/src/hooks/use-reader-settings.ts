import { useState, useEffect, useCallback } from 'react';

export type ReaderSettings = {
  textSize: number;
  spacing: number;
  hideShlokaControls: boolean;
  ttsRate: number;
  ttsVoiceURI?: string;
  ttsAutoScroll: boolean;
  fontStyle: 'serif' | 'sans';
  readingWidth: 'narrow' | 'comfortable' | 'wide';
  showVerseNumbers: boolean;
};

export type Bookmark = {
  chapterId: string;
  blockIndex: number;
};

export type Highlight = {
  chapterId: string;
  blockIndex: number;
};

export type ShlokaNote = {
  chapterId: string;
  blockIndex: number;
  text: string;
  updatedAt: string;
};

export type LastRead = {
  chapterId: string;
  updatedAt: string;
};

export type ReaderData = {
  settings: ReaderSettings;
  bookmarks: Bookmark[];
  highlights: Highlight[];
  chapterBookmarks: string[];
  notes: ShlokaNote[];
  readChapters: string[];
  recentChapters: string[];
  lastRead?: LastRead;
};

export const DEFAULT_READER_SETTINGS: ReaderSettings = {
  textSize: 1,
  spacing: 1.85,
  hideShlokaControls: false,
  ttsRate: 1,
  ttsAutoScroll: true,
  fontStyle: 'serif',
  readingWidth: 'comfortable',
  showVerseNumbers: true,
};

const STORAGE_KEY = 'ayurveda-reader-data';
const SYNC_EVENT = 'ayurveda-reader-data-sync';

function readStoredData(): ReaderData {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      return {
        settings: { ...DEFAULT_READER_SETTINGS, ...parsed.settings },
        bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks : [],
        highlights: Array.isArray(parsed.highlights) ? parsed.highlights : [],
        chapterBookmarks: Array.isArray(parsed.chapterBookmarks) ? parsed.chapterBookmarks : [],
        notes: Array.isArray(parsed.notes) ? parsed.notes : [],
        readChapters: Array.isArray(parsed.readChapters) ? parsed.readChapters : [],
        recentChapters: Array.isArray(parsed.recentChapters) ? parsed.recentChapters : [],
        lastRead: parsed.lastRead?.chapterId ? parsed.lastRead : undefined,
      };
    }
  } catch (e) {
    console.error('Failed to parse reader data from local storage', e);
  }
  return {
    settings: DEFAULT_READER_SETTINGS,
    bookmarks: [],
    highlights: [],
    chapterBookmarks: [],
    notes: [],
    readChapters: [],
    recentChapters: [],
  };
}

function persistAndSync(next: ReaderData) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: next }));
  } catch (e) {
    console.error('Failed to persist reader data', e);
  }
}

export function useReaderSettings() {
  const [data, setData] = useState<ReaderData>(readStoredData);

  useEffect(() => {
    const onSync = (event: Event) => {
      const custom = event as CustomEvent<ReaderData>;
      if (custom.detail) {
        setData(custom.detail);
      }
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) {
        setData(readStoredData());
      }
    };
    window.addEventListener(SYNC_EVENT, onSync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(SYNC_EVENT, onSync);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const commit = useCallback((updater: (prev: ReaderData) => ReaderData) => {
    setData((prev) => {
      const next = updater(prev);
      persistAndSync(next);
      return next;
    });
  }, []);

  const updateSettings = useCallback(
    (settings: Partial<ReaderSettings>) => {
      commit((prev) => ({
        ...prev,
        settings: { ...prev.settings, ...settings },
      }));
    },
    [commit],
  );

  const resetSettings = useCallback(() => {
    commit((prev) => ({
      ...prev,
      settings: DEFAULT_READER_SETTINGS,
    }));
  }, [commit]);

  const setLastRead = useCallback(
    (chapterId: string) => {
      commit((prev) => {
        if (prev.lastRead?.chapterId === chapterId && prev.recentChapters[0] === chapterId) {
          return prev;
        }
        const nextRecent = [chapterId, ...prev.recentChapters.filter((id) => id !== chapterId)].slice(0, 6);
        return {
          ...prev,
          recentChapters: nextRecent,
          lastRead: { chapterId, updatedAt: new Date().toISOString() },
        };
      });
    },
    [commit],
  );

  const toggleBookmark = useCallback(
    (chapterId: string, blockIndex: number) => {
      commit((prev) => {
        const exists = prev.bookmarks.some((b) => b.chapterId === chapterId && b.blockIndex === blockIndex);
        return {
          ...prev,
          bookmarks: exists
            ? prev.bookmarks.filter((b) => !(b.chapterId === chapterId && b.blockIndex === blockIndex))
            : [...prev.bookmarks, { chapterId, blockIndex }],
        };
      });
    },
    [commit],
  );

  const isBookmarked = useCallback(
    (chapterId: string, blockIndex: number) =>
      data.bookmarks.some((b) => b.chapterId === chapterId && b.blockIndex === blockIndex),
    [data.bookmarks],
  );

  const toggleChapterBookmark = useCallback(
    (chapterId: string) => {
      commit((prev) => {
        const exists = prev.chapterBookmarks.includes(chapterId);
        return {
          ...prev,
          chapterBookmarks: exists
            ? prev.chapterBookmarks.filter((id) => id !== chapterId)
            : [...prev.chapterBookmarks, chapterId],
        };
      });
    },
    [commit],
  );

  const isChapterBookmarked = useCallback(
    (chapterId: string) => data.chapterBookmarks.includes(chapterId),
    [data.chapterBookmarks],
  );

  const toggleHighlight = useCallback(
    (chapterId: string, blockIndex: number) => {
      commit((prev) => {
        const exists = prev.highlights.some((h) => h.chapterId === chapterId && h.blockIndex === blockIndex);
        return {
          ...prev,
          highlights: exists
            ? prev.highlights.filter((h) => !(h.chapterId === chapterId && h.blockIndex === blockIndex))
            : [...prev.highlights, { chapterId, blockIndex }],
        };
      });
    },
    [commit],
  );

  const isHighlighted = useCallback(
    (chapterId: string, blockIndex: number) =>
      data.highlights.some((h) => h.chapterId === chapterId && h.blockIndex === blockIndex),
    [data.highlights],
  );

  const upsertNote = useCallback(
    (chapterId: string, blockIndex: number, text: string) => {
      const trimmed = text.trim();
      commit((prev) => {
        const remaining = prev.notes.filter(
          (n) => !(n.chapterId === chapterId && n.blockIndex === blockIndex),
        );
        if (!trimmed) {
          return { ...prev, notes: remaining };
        }
        return {
          ...prev,
          notes: [
            ...remaining,
            { chapterId, blockIndex, text: trimmed, updatedAt: new Date().toISOString() },
          ],
        };
      });
    },
    [commit],
  );

  const deleteNote = useCallback(
    (chapterId: string, blockIndex: number) => {
      commit((prev) => ({
        ...prev,
        notes: prev.notes.filter((n) => !(n.chapterId === chapterId && n.blockIndex === blockIndex)),
      }));
    },
    [commit],
  );

  const getNote = useCallback(
    (chapterId: string, blockIndex: number) =>
      data.notes.find((n) => n.chapterId === chapterId && n.blockIndex === blockIndex)?.text ?? '',
    [data.notes],
  );

  const toggleChapterRead = useCallback(
    (chapterId: string) => {
      commit((prev) => {
        const exists = prev.readChapters.includes(chapterId);
        return {
          ...prev,
          readChapters: exists
            ? prev.readChapters.filter((id) => id !== chapterId)
            : [...prev.readChapters, chapterId],
        };
      });
    },
    [commit],
  );

  const isChapterRead = useCallback(
    (chapterId: string) => data.readChapters.includes(chapterId),
    [data.readChapters],
  );

  const exportData = useCallback(() => JSON.stringify(data, null, 2), [data]);

  const importData = useCallback(
    (jsonString: string) => {
      try {
        const parsed = JSON.parse(jsonString) as Partial<ReaderData>;
        if (parsed && parsed.settings && Array.isArray(parsed.bookmarks) && Array.isArray(parsed.highlights)) {
          const sanitized: ReaderData = {
            settings: { ...DEFAULT_READER_SETTINGS, ...parsed.settings },
            bookmarks: parsed.bookmarks,
            highlights: parsed.highlights,
            chapterBookmarks: Array.isArray(parsed.chapterBookmarks) ? parsed.chapterBookmarks : [],
            notes: Array.isArray(parsed.notes) ? parsed.notes : [],
            readChapters: Array.isArray(parsed.readChapters) ? parsed.readChapters : [],
            recentChapters: Array.isArray(parsed.recentChapters) ? parsed.recentChapters : [],
            lastRead: parsed.lastRead?.chapterId ? parsed.lastRead : undefined,
          };
          setData(sanitized);
          persistAndSync(sanitized);
          return true;
        }
      } catch (e) {
        console.error('Invalid JSON for reader data', e);
      }
      return false;
    },
    [],
  );

  return {
    settings: data.settings,
    bookmarks: data.bookmarks,
    highlights: data.highlights,
    chapterBookmarks: data.chapterBookmarks,
    notes: data.notes,
    readChapters: data.readChapters,
    recentChapters: data.recentChapters,
    lastRead: data.lastRead,
    updateSettings,
    resetSettings,
    setLastRead,
    toggleBookmark,
    isBookmarked,
    toggleChapterBookmark,
    isChapterBookmarked,
    toggleHighlight,
    isHighlighted,
    upsertNote,
    deleteNote,
    getNote,
    toggleChapterRead,
    isChapterRead,
    exportData,
    importData,
  };
}
