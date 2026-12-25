import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import {
  Activity,
  BookOpen,
  Bookmark,
  Circle,
  Download,
  Library,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Search,
  Settings2,
  Shuffle,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import { Link, useLocation } from 'wouter';
import { staticLibrary } from '@/lib/static-library';
import { useReaderSettings } from '@/hooks/use-reader-settings';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';

type ReaderShellProps = {
  children: ReactNode;
};

type ThemeMode = 'light' | 'dark' | 'amoled';

const THEME_ORDER: ThemeMode[] = ['light', 'dark', 'amoled'];

export function ReaderShell({ children }: ReaderShellProps) {
  const [location, navigate] = useLocation();
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const stored = localStorage.getItem('ayurveda-theme');
    return stored === 'dark' || stored === 'amoled' ? stored : 'light';
  });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState<boolean>(() => {
    return localStorage.getItem('ayurveda-sidebar-open') !== 'false';
  });
  const [quickJumpOpen, setQuickJumpOpen] = useState(false);
  const [quickQuery, setQuickQuery] = useState('');
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const {
    settings,
    bookmarks,
    highlights,
    chapterBookmarks,
    notes,
    readChapters,
    lastRead,
    updateSettings,
    resetSettings,
    exportData,
    importData,
  } = useReaderSettings();
  const [importText, setImportText] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const quickInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices();
      if (list.length) {
        const sorted = [...list].sort((a, b) => {
          const aPri = /^(hi|sa)/i.test(a.lang) ? 0 : /in$/i.test(a.lang) ? 1 : 2;
          const bPri = /^(hi|sa)/i.test(b.lang) ? 0 : /in$/i.test(b.lang) ? 1 : 2;
          if (aPri !== bPri) return aPri - bPri;
          return a.name.localeCompare(b.name);
        });
        setVoices(sorted);
      }
    };
    loadVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices);
    };
  }, []);

  const savedCount = chapterBookmarks.length + bookmarks.length + highlights.length + notes.length;
  const lastReadChapter = lastRead
    ? staticLibrary.chapters.find((c) => c.id === lastRead.chapterId)
    : undefined;

  const sourceMap = useMemo(() => new Map(staticLibrary.sources.map((s) => [s.id, s])), []);
  const sectionMap = useMemo(() => new Map(staticLibrary.sections.map((s) => [s.id, s])), []);

  const quickResults = useMemo(() => {
    const q = quickQuery.trim().toLowerCase();
    if (!q) {
      return staticLibrary.chapters.slice(0, 24);
    }
    return staticLibrary.chapters
      .filter((ch) => {
        const src = sourceMap.get(ch.sourceId);
        const sec = sectionMap.get(ch.sectionId);
        return (
          ch.title.toLowerCase().includes(q) ||
          (ch.sanskritTitle?.toLowerCase().includes(q) ?? false) ||
          (src?.name.toLowerCase().includes(q) ?? false) ||
          (src?.shortName.toLowerCase().includes(q) ?? false) ||
          (sec?.name.toLowerCase().includes(q) ?? false)
        );
      })
      .slice(0, 40);
  }, [quickQuery, sourceMap, sectionMap]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickJumpOpen((open) => !open);
        return;
      }
      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
        e.preventDefault();
        setQuickJumpOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (quickJumpOpen) {
      window.setTimeout(() => quickInputRef.current?.focus(), 40);
    } else {
      setQuickQuery('');
    }
  }, [quickJumpOpen]);

  const handleExport = () => {
    const dataStr = exportData();
    const blob = new Blob([dataStr], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const linkElement = document.createElement('a');
    linkElement.setAttribute('href', url);
    linkElement.setAttribute('download', 'ayurveda-reader-data.json');
    linkElement.click();
    URL.revokeObjectURL(url);
    toast({ title: 'Export successful', description: 'Your bookmarks, notes, and settings have been saved.' });
  };

  const handleImport = () => {
    if (importData(importText)) {
      toast({ title: 'Import successful', description: 'Your settings, notes, and bookmarks have been updated.' });
      setImportText('');
    } else {
      toast({ title: 'Import failed', description: 'Invalid JSON data.', variant: 'destructive' });
    }
  };

  const handleFileImport = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      if (importData(content)) {
        toast({ title: 'Import successful', description: `Loaded data from ${file.name}.` });
      } else {
        toast({ title: 'Import failed', description: 'Selected file does not contain valid reader data.', variant: 'destructive' });
      }
      event.target.value = '';
    };
    reader.readAsText(file);
  };

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme !== 'light');
    document.documentElement.classList.toggle('amoled', theme === 'amoled');
    localStorage.setItem('ayurveda-theme', theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('ayurveda-sidebar-open', String(desktopSidebarOpen));
  }, [desktopSidebarOpen]);

  const openRandomChapter = () => {
    if (staticLibrary.chapters.length === 0) return;
    const random = staticLibrary.chapters[Math.floor(Math.random() * staticLibrary.chapters.length)];
    setSidebarOpen(false);
    navigate(`/chapter/${random.id}`);
  };

  const isChapter = location.startsWith('/chapter/');
  const isBookmarks = location === '/bookmarks';
  const themeLabel = theme === 'light' ? 'Day reading' : theme === 'dark' ? 'Night reading' : 'AMOLED black';
  const nextTheme = THEME_ORDER[(THEME_ORDER.indexOf(theme) + 1) % THEME_ORDER.length];
  const nextThemeLabel = nextTheme === 'light' ? 'day theme' : nextTheme === 'dark' ? 'night theme' : 'AMOLED theme';
  const archiveReady = staticLibrary.sources.length > 0 && staticLibrary.chapters.length > 0;

  return (
    <div
      className="paper-grain min-h-[100dvh] bg-background text-foreground"
      style={{ '--reader-sidebar-offset': desktopSidebarOpen ? '252px' : '0px' } as React.CSSProperties}
    >
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[252px] flex-col border-r border-sidebar-border bg-sidebar/95 text-sidebar-foreground backdrop-blur-md transition-transform duration-300 ${
          sidebarOpen ? 'translate-x-0 shadow-lg' : '-translate-x-full'
        } ${desktopSidebarOpen ? 'md:translate-x-0 md:shadow-none' : 'md:-translate-x-full'}`}
        aria-label="Reader navigation"
      >
        <div className="flex items-center justify-between px-6 pb-5 pt-6">
          <Link href="/" className="group flex items-center gap-3" data-testid="link-brand">
            <span className="grid h-9 w-9 place-items-center rounded-full border border-sidebar-primary/40 bg-sidebar-primary/10 text-sidebar-primary transition-transform duration-300 group-hover:rotate-6">
              <BookOpen size={17} strokeWidth={1.7} />
            </span>
            <span>
              <span className="block font-display text-[23px] leading-none tracking-tight text-sidebar-foreground">Ayurveda</span>
              <span className="mt-1 block font-mono-custom text-[9px] uppercase tracking-[0.26em] text-sidebar-primary">Reader</span>
            </span>
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded-md p-2 text-sidebar-foreground/60 transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground md:hidden"
            aria-label="Close navigation"
            data-testid="button-close-navigation"
          >
            <PanelLeftClose size={18} />
          </button>
        </div>

        <div className="mx-6 border-t border-sidebar-border" />
        <nav className="mt-6 px-3.5" aria-label="Primary">
          <p className="px-3 pb-2.5 font-mono-custom text-[10px] uppercase tracking-[0.24em] text-sidebar-foreground/50">Reading room</p>
          <Link
            href="/"
            onClick={() => setSidebarOpen(false)}
            className={`group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${!isChapter && !isBookmarks ? 'bg-sidebar-accent text-sidebar-primary' : 'text-sidebar-foreground/75 hover:bg-sidebar-accent/70 hover:text-sidebar-foreground'}`}
            data-testid="link-library"
          >
            <Library size={16} strokeWidth={1.8} />
            <span>Library</span>
            {!isChapter && !isBookmarks && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-sidebar-primary" />}
          </Link>
          <Link
            href="/bookmarks"
            onClick={() => setSidebarOpen(false)}
            className={`mt-1 group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${isBookmarks ? 'bg-sidebar-accent text-sidebar-primary' : 'text-sidebar-foreground/75 hover:bg-sidebar-accent/70 hover:text-sidebar-foreground'}`}
            data-testid="link-bookmarks"
          >
            <Bookmark size={16} strokeWidth={1.8} />
            <span>Saved & Notes</span>
            {savedCount > 0 && (
              <span className="ml-auto rounded-full bg-sidebar-primary/15 px-2 py-0.5 font-mono-custom text-[10px] font-medium text-sidebar-primary">
                {savedCount}
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={openRandomChapter}
            className="mt-1 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-sidebar-foreground/75 transition-colors hover:bg-sidebar-accent/70 hover:text-sidebar-foreground"
            data-testid="button-random-chapter"
            title="Open a random chapter for study"
          >
            <Shuffle size={16} strokeWidth={1.8} />
            <span>Random Chapter</span>
          </button>
          {isChapter && (
            <div className="mt-1 flex items-center gap-3 rounded-lg bg-sidebar-accent px-3 py-2.5 text-sm font-medium text-sidebar-primary" data-testid="status-current-reading">
              <BookOpen size={16} strokeWidth={1.8} />
              <span>Current reading</span>
              <span className="ml-auto h-1.5 w-1.5 rounded-full bg-sidebar-primary" />
            </div>
          )}
          {!isChapter && lastReadChapter && (
            <Link
              href={`/chapter/${lastReadChapter.id}`}
              onClick={() => setSidebarOpen(false)}
              className="mt-3 flex flex-col gap-1 rounded-lg border border-sidebar-border bg-card/80 px-3 py-2.5 text-left transition-colors hover:border-accent/60 hover:bg-card"
            >
              <span className="font-mono-custom text-[9px] uppercase tracking-[0.2em] text-sidebar-primary">Resume reading</span>
              <span className="truncate font-devanagari text-xs font-medium text-sidebar-foreground">{lastReadChapter.sanskritTitle ?? lastReadChapter.title}</span>
            </Link>
          )}
        </nav>

        <div className="mt-auto px-6 pb-6">
          <div className="mb-5 rounded-lg border border-sidebar-border bg-card/70 p-3.5">
            <div className="flex items-center gap-2">
              <Activity size={13} className={archiveReady ? 'text-sidebar-primary' : 'text-destructive'} />
              <span className="font-mono-custom text-[10px] uppercase tracking-[0.2em] text-sidebar-foreground/55">Archive index</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-sidebar-foreground/80">
              {archiveReady
                ? `${staticLibrary.availableSources} Samhitas · ${staticLibrary.totalChapters} chapters`
                : 'The local index is unavailable.'}
            </p>
            {archiveReady && readChapters.length > 0 && (
              <p className="mt-1 font-mono-custom text-[10px] uppercase tracking-[0.14em] text-sidebar-primary">
                {readChapters.length} / {staticLibrary.totalChapters} read
              </p>
            )}
          </div>
          <p className="font-display text-[15px] italic leading-snug text-sidebar-foreground/70">“Knowledge is the healing.”</p>
          <p className="mt-1.5 font-mono-custom text-[10px] uppercase tracking-[0.18em] text-sidebar-foreground/45">A personal index for study</p>
        </div>
      </aside>

      {sidebarOpen && (
        <button
          type="button"
          className="fixed inset-0 z-30 bg-foreground/20 backdrop-blur-xs md:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close navigation overlay"
          data-testid="button-navigation-overlay"
        />
      )}

      <div className={`min-h-[100dvh] transition-[padding] duration-300 ${desktopSidebarOpen ? 'md:pl-[252px]' : 'md:pl-0'}`}>
        <header className="sticky top-0 z-20 flex h-[60px] items-center justify-between border-b border-border/60 bg-background/85 px-4 backdrop-blur-md md:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:hidden"
              aria-label="Open navigation"
              data-testid="button-open-navigation"
            >
              <PanelLeftOpen size={19} />
            </button>
            <button
              type="button"
              onClick={() => setDesktopSidebarOpen((prev) => !prev)}
              className="hidden rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:inline-flex"
              aria-label={desktopSidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
              title={desktopSidebarOpen ? 'Collapse sidebar for wider reading' : 'Show sidebar'}
              data-testid="button-toggle-desktop-sidebar"
            >
              {desktopSidebarOpen ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}
            </button>
            <div className="hidden font-mono-custom text-[11px] uppercase tracking-[0.22em] text-muted-foreground md:block">
              Classical texts · careful reading
            </div>
          </div>
          <div className="ml-auto flex items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setQuickJumpOpen(true)}
              className="inline-flex h-9 items-center gap-2 rounded-full border border-border px-3 text-xs text-muted-foreground transition-colors hover:border-accent hover:text-foreground"
              aria-label="Quick jump to chapter"
              title="Quick jump to any chapter (Ctrl+K or /)"
              data-testid="button-quick-jump"
            >
              <Search size={14} />
              <span className="hidden sm:inline">Jump to chapter…</span>
              <kbd className="hidden rounded border border-border bg-muted px-1.5 py-0.5 font-mono-custom text-[10px] text-muted-foreground lg:inline">
                ⌘K
              </kbd>
            </button>
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className="grid h-9 w-9 place-items-center rounded-full border border-border text-muted-foreground transition-all duration-300 hover:border-accent hover:text-accent"
                  aria-label="Reader settings"
                  title="Reader settings"
                >
                  <Settings2 size={16} />
                </button>
              </PopoverTrigger>
              <PopoverContent className="max-h-[82dvh] w-80 overflow-y-auto p-4" align="end">
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="font-mono-custom text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Reading & Recitation</span>
                    <button
                      type="button"
                      onClick={resetSettings}
                      className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-accent"
                      title="Reset to defaults"
                    >
                      <RotateCcw size={12} /> Reset
                    </button>
                  </div>
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <h4 className="text-sm font-medium">Text Size</h4>
                      <span className="font-mono-custom text-xs text-muted-foreground">{settings.textSize.toFixed(1)}×</span>
                    </div>
                    <Slider
                      min={0.8}
                      max={2.2}
                      step={0.1}
                      value={[settings.textSize]}
                      onValueChange={(val) => updateSettings({ textSize: val[0] })}
                    />
                  </div>
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <h4 className="text-sm font-medium">Line Spacing</h4>
                      <span className="font-mono-custom text-xs text-muted-foreground">{settings.spacing.toFixed(2)}</span>
                    </div>
                    <Slider
                      min={1.3}
                      max={2.8}
                      step={0.05}
                      value={[settings.spacing]}
                      onValueChange={(val) => updateSettings({ spacing: val[0] })}
                    />
                  </div>
                  <div>
                    <h4 className="mb-2 text-sm font-medium">Devanagari Script Style</h4>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { id: 'serif', label: 'Serif' },
                          { id: 'sans', label: 'Sans' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateSettings({ fontStyle: opt.id })}
                          className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                            settings.fontStyle === opt.id
                              ? 'border-accent bg-accent text-accent-foreground'
                              : 'border-border bg-background text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <h4 className="mb-2 text-sm font-medium">Reading Column Width</h4>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'narrow', label: 'Narrow' },
                          { id: 'comfortable', label: 'Medium' },
                          { id: 'wide', label: 'Wide' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateSettings({ readingWidth: opt.id })}
                          className={`rounded-md border px-2 py-1.5 text-xs font-medium transition-colors ${
                            settings.readingWidth === opt.id
                              ? 'border-accent bg-accent text-accent-foreground'
                              : 'border-border bg-background text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-medium">Show Verse Numbers</h4>
                    <Switch
                      checked={settings.showVerseNumbers}
                      onCheckedChange={(checked) => updateSettings({ showVerseNumbers: checked })}
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-medium">Hide Shloka Controls</h4>
                    <Switch
                      checked={settings.hideShlokaControls}
                      onCheckedChange={(checked) => updateSettings({ hideShlokaControls: checked })}
                    />
                  </div>
                  <div className="border-t border-border pt-3">
                    <div className="mb-2 flex items-center justify-between">
                      <h4 className="text-sm font-medium">Recitation Speed (TTS)</h4>
                      <span className="font-mono-custom text-xs text-muted-foreground">{settings.ttsRate.toFixed(2)}×</span>
                    </div>
                    <Slider
                      min={0.6}
                      max={1.6}
                      step={0.05}
                      value={[settings.ttsRate]}
                      onValueChange={(val) => updateSettings({ ttsRate: val[0] })}
                    />
                  </div>
                  {voices.length > 0 && (
                    <div>
                      <label className="block text-sm font-medium">
                        Recitation Voice
                        <select
                          value={settings.ttsVoiceURI ?? ''}
                          onChange={(e) => updateSettings({ ttsVoiceURI: e.target.value || undefined })}
                          className="mt-1.5 h-9 w-full rounded-md border border-border bg-background px-2.5 text-xs text-foreground outline-none focus:border-accent"
                        >
                          <option value="">Auto (Hindi / Sanskrit default)</option>
                          {voices.map((v) => (
                            <option key={v.voiceURI} value={v.voiceURI}>
                              {v.name} ({v.lang})
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-medium">Follow Spoken Shloka</h4>
                    <Switch
                      checked={settings.ttsAutoScroll}
                      onCheckedChange={(checked) => updateSettings({ ttsAutoScroll: checked })}
                    />
                  </div>
                  <div className="border-t border-border pt-3">
                    <h4 className="mb-2.5 text-sm font-medium">Backup & Restore</h4>
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm" onClick={handleExport} className="flex-1">
                        <Download size={14} className="mr-1.5" />
                        Export
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => fileInputRef.current?.click()}
                        className="flex-1"
                      >
                        <Upload size={14} className="mr-1.5" />
                        Load File
                      </Button>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="application/json,.json"
                        className="hidden"
                        onChange={handleFileImport}
                      />
                    </div>
                    <div className="mt-2.5 space-y-2">
                      <Textarea
                        placeholder="Or paste exported JSON here..."
                        className="h-14 text-xs"
                        value={importText}
                        onChange={(e) => setImportText(e.target.value)}
                      />
                      <Button variant="outline" size="sm" onClick={handleImport} className="w-full" disabled={!importText.trim()}>
                        <Upload size={14} className="mr-2" />
                        Import Pasted JSON
                      </Button>
                    </div>
                  </div>
                </div>
              </PopoverContent>
            </Popover>
            <span className="hidden text-xs text-muted-foreground sm:inline" data-testid="text-theme-label">{themeLabel}</span>
            <button
              type="button"
              onClick={() => setTheme(nextTheme)}
              className="grid h-9 w-9 place-items-center rounded-full border border-border text-muted-foreground transition-all duration-300 hover:border-accent hover:text-accent"
              aria-label={`Current theme: ${themeLabel}. Switch to ${nextThemeLabel}`}
              title={`Switch to ${nextThemeLabel}`}
              data-testid="button-toggle-theme"
            >
              {theme === 'light' ? <Moon size={16} /> : theme === 'dark' ? <Sun size={16} /> : <Circle size={15} />}
            </button>
          </div>
        </header>
        <main>{children}</main>
      </div>

      <Dialog open={quickJumpOpen} onOpenChange={setQuickJumpOpen}>
        <DialogContent className="max-w-lg gap-0 overflow-hidden p-0">
          <DialogHeader className="sr-only">
            <DialogTitle>Quick jump to chapter</DialogTitle>
          </DialogHeader>
          <div className="flex items-center border-b border-border px-3.5">
            <Search size={16} className="mr-2.5 shrink-0 text-muted-foreground" />
            <input
              ref={quickInputRef}
              type="text"
              value={quickQuery}
              onChange={(e) => setQuickQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && quickResults.length > 0) {
                  e.preventDefault();
                  setQuickJumpOpen(false);
                  navigate(`/chapter/${quickResults[0].id}`);
                }
              }}
              placeholder="Search chapter, Samhita, or Sthana (e.g. ज्वर, Charaka)…"
              className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground/70"
              data-testid="input-quick-jump"
            />
            {quickQuery && (
              <button
                type="button"
                onClick={() => setQuickQuery('')}
                className="rounded p-1 text-muted-foreground hover:text-foreground"
                aria-label="Clear quick jump search"
              >
                <X size={14} />
              </button>
            )}
          </div>
          <div className="max-h-[60dvh] overflow-y-auto p-2">
            {quickResults.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">No matching chapters found.</p>
            ) : (
              <div className="space-y-1">
                {quickResults.map((ch) => {
                  const src = sourceMap.get(ch.sourceId);
                  const sec = sectionMap.get(ch.sectionId);
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => {
                        setQuickJumpOpen(false);
                        navigate(`/chapter/${ch.id}`);
                      }}
                      className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-muted"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-devanagari text-sm font-medium text-primary">
                          {ch.sanskritTitle ?? ch.title}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {src?.name}
                          {sec && sec.name !== 'Chapters' ? ` · ${sec.name}` : ''}
                          {ch.sanskritTitle ? ` · ${ch.title}` : ''}
                        </p>
                      </div>
                      <span className="shrink-0 rounded bg-secondary px-2 py-0.5 font-mono-custom text-[10px] text-primary">
                        Ch. {ch.chapterNumber}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
