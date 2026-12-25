import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Camera,
  ClipboardCheck,
  Command,
  CornerDownLeft,
  Eye,
  Globe,
  Home,
  ListChecks,
  MapPin,
  Mic,
  MicOff,
  Moon,
  ScanLine,
  Search,
  SlidersHorizontal,
  Sun,
  UserCircle2,
  X,
} from 'lucide-react';
import {
  CAMPUS_ZONES,
  type LanguageCode,
  type WasteReport,
} from '../types.ts';
import type { NavTab } from './OverviewView.tsx';
import type { AuthorityNavTab } from './AuthorityOversightView.tsx';

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  mode: 'student' | 'admin' | 'authority';
  theme: 'light' | 'dark';
  lang: LanguageCode;
  reports: WasteReport[];
  onToggleTheme: () => void;
  onChangeLang: (lang: LanguageCode) => void;
  onNavigate?: (tab: NavTab) => void;
  onNavigateAuthority?: (tab: AuthorityNavTab) => void;
  onOpenReport?: (zoneName?: string) => void;
  onOpenScanner?: () => void;
  onFocusReport?: (reportId: string) => void;
}

interface CommandItem {
  id: string;
  group: 'Actions' | 'Navigate' | 'Campus Zones' | 'Reports' | 'Preferences';
  label: string;
  subtitle?: string;
  keywords: string;
  icon: React.ComponentType<{ className?: string }>;
  shortcut?: string;
  run: () => void;
}

function getSpeechCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export const CommandPaletteModal: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  mode,
  theme,
  lang,
  reports,
  onToggleTheme,
  onChangeLang,
  onNavigate,
  onNavigateAuthority,
  onOpenReport,
  onOpenScanner,
  onFocusReport,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const hasSpeech = useMemo(() => Boolean(getSpeechCtor()), []);

  useEffect(() => {
    if (!isOpen) {
      recognitionRef.current?.stop();
      recognitionRef.current = null;
      setListening(false);
      setQuery('');
      setVoiceNote('');
      setActiveIndex(0);
      return;
    }
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  const items = useMemo<CommandItem[]>(() => {
    const list: CommandItem[] = [];

    if (mode !== 'authority') {
      list.push({
        id: 'act-report',
        group: 'Actions',
        label: 'File Geotagged Waste Report',
        subtitle: 'Open live camera with GPS check',
        keywords: 'report waste garbage camera photo gps complaint submit',
        icon: Camera,
        shortcut: 'R',
        run: () => onOpenReport?.(undefined),
      });
      list.push({
        id: 'act-scanner',
        group: 'Actions',
        label: 'Launch AI Waste Scanner',
        subtitle: 'Identify which colored bin to use (+2 pts)',
        keywords: 'scan ai bin scanner classifier camera wet dry sanitary hazardous',
        icon: ScanLine,
        shortcut: 'S',
        run: () => onOpenScanner?.(),
      });
    }

    if (mode === 'authority') {
      list.push(
        {
          id: 'nav-auth-process',
          group: 'Navigate',
          label: 'Oversight & Alerts',
          subtitle: 'Live escalations and campus workflow',
          keywords: 'oversight alerts home escalations authority',
          icon: Eye,
          run: () => onNavigateAuthority?.('process'),
        },
        {
          id: 'nav-auth-admin',
          group: 'Navigate',
          label: 'Admin Hub',
          subtitle: 'Read-only operations summary',
          keywords: 'admin hub operations compliance',
          icon: SlidersHorizontal,
          run: () => onNavigateAuthority?.('admin'),
        },
        {
          id: 'nav-auth-charts',
          group: 'Navigate',
          label: 'Charts & Trends',
          subtitle: 'Analytics and segregation rates',
          keywords: 'charts trends analytics graphs metrics',
          icon: BarChart3,
          run: () => onNavigateAuthority?.('charts'),
        },
        {
          id: 'nav-auth-reports',
          group: 'Navigate',
          label: 'Reports & Proof',
          subtitle: 'Review before and after cleanup photos',
          keywords: 'reports proof photos feed',
          icon: ListChecks,
          run: () => onNavigateAuthority?.('reports'),
        },
        {
          id: 'nav-auth-map',
          group: 'Navigate',
          label: 'Campus Map',
          subtitle: 'Bin stations and zone heatmap',
          keywords: 'map bins gps campus zones',
          icon: MapPin,
          run: () => onNavigateAuthority?.('map'),
        }
      );
    } else {
      list.push(
        {
          id: 'nav-home',
          group: 'Navigate',
          label: mode === 'admin' ? 'Admin Operations Hub' : 'Home Overview',
          subtitle: 'Live cleanliness score and actions',
          keywords: 'home overview dashboard admin hub start',
          icon: mode === 'admin' ? SlidersHorizontal : Home,
          run: () => onNavigate?.('home'),
        },
        {
          id: 'nav-map',
          group: 'Navigate',
          label: 'Campus Map & QR Zones',
          subtitle: 'Live bins, GPS zones, and routes',
          keywords: 'map bins qr route locations campus',
          icon: MapPin,
          run: () => onNavigate?.('map'),
        },
        {
          id: 'nav-charts',
          group: 'Navigate',
          label: 'Charts & Trends',
          subtitle: 'Daily segregation and response trends',
          keywords: 'charts trends analytics graphs stats',
          icon: BarChart3,
          run: () => onNavigate?.('charts'),
        },
        {
          id: 'nav-reports',
          group: 'Navigate',
          label: 'Reports & Proof',
          subtitle: 'Track cleanup status and verify photos',
          keywords: 'reports proof complaints status photos',
          icon: ListChecks,
          run: () => onNavigate?.('reports'),
        },
        {
          id: 'nav-account',
          group: 'Navigate',
          label: mode === 'admin' ? 'Daily Compliance Ledger' : 'Profile, Rewards & Leaderboard',
          subtitle: mode === 'admin' ? 'Log daily SWM waste weights' : 'Green Points, vouchers, and Google link',
          keywords: 'profile account rewards points badges vouchers google ledger',
          icon: mode === 'admin' ? ClipboardCheck : UserCircle2,
          run: () => onNavigate?.('account'),
        }
      );
    }

    if (mode !== 'authority') {
      for (const zone of CAMPUS_ZONES) {
        list.push({
          id: `zone-${zone.id}`,
          group: 'Campus Zones',
          label: `Report at ${zone.name}`,
          subtitle: 'Pre-select this SCITR zone with camera',
          keywords: `zone report block ${zone.name}`,
          icon: MapPin,
          run: () => onOpenReport?.(zone.name),
        });
      }
    }

    for (const r of reports.slice(0, 6)) {
      list.push({
        id: `rep-${r.id}`,
        group: 'Reports',
        label: r.title,
        subtitle: `${r.zone} · ${r.status}`,
        keywords: `report ${r.title} ${r.zone} ${r.status} ${r.wasteCategory} ${r.id}`,
        icon: ArrowRight,
        run: () => {
          onFocusReport?.(r.id);
          if (mode === 'authority') onNavigateAuthority?.('reports');
          else onNavigate?.('reports');
        },
      });
    }

    list.push(
      {
        id: 'pref-theme',
        group: 'Preferences',
        label: theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        subtitle: 'Toggle display contrast theme',
        keywords: 'theme dark light mode appearance',
        icon: theme === 'dark' ? Sun : Moon,
        run: onToggleTheme,
      },
      {
        id: 'pref-lang-en',
        group: 'Preferences',
        label: 'Language: English',
        subtitle: lang === 'en' ? 'Current language' : 'Switch interface to English',
        keywords: 'language english en',
        icon: Globe,
        run: () => onChangeLang('en'),
      },
      {
        id: 'pref-lang-te',
        group: 'Preferences',
        label: 'Language: తెలుగు (Telugu)',
        subtitle: lang === 'te' ? 'Current language' : 'Switch interface to Telugu',
        keywords: 'language telugu te',
        icon: Globe,
        run: () => onChangeLang('te'),
      },
      {
        id: 'pref-lang-hi',
        group: 'Preferences',
        label: 'Language: हिन्दी (Hindi)',
        subtitle: lang === 'hi' ? 'Current language' : 'Switch interface to Hindi',
        keywords: 'language hindi hi',
        icon: Globe,
        run: () => onChangeLang('hi'),
      }
    );

    return list;
  }, [
    mode,
    theme,
    lang,
    reports,
    onToggleTheme,
    onChangeLang,
    onNavigate,
    onNavigateAuthority,
    onOpenReport,
    onOpenScanner,
    onFocusReport,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      // Keep default list compact and scannable
      return items.filter(
        (item) => item.group !== 'Campus Zones' || item.id === `zone-${CAMPUS_ZONES[0]?.id}` || item.id === `zone-${CAMPUS_ZONES[1]?.id}`
      );
    }
    const terms = q.split(/\s+/).filter(Boolean);
    return items.filter((item) => {
      const hay = `${item.label} ${item.subtitle || ''} ${item.keywords} ${item.group}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
  }, [items, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  function toggleVoiceCommand() {
    const SpeechCtor = getSpeechCtor();
    if (!SpeechCtor) {
      setVoiceNote('Voice commands are not supported in this browser.');
      return;
    }
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    setVoiceNote('');
    const rec = new SpeechCtor();
    rec.lang = lang === 'te' ? 'te-IN' : lang === 'hi' ? 'hi-IN' : 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      const spoken = event.results?.[0]?.[0]?.transcript?.trim() || '';
      if (spoken) {
        setQuery(spoken);
        setVoiceNote(`Heard: "${spoken}"`);
      }
    };
    rec.onerror = () => {
      setListening(false);
      setVoiceNote('Could not capture voice. Try typing a command.');
    };
    rec.onend = () => {
      setListening(false);
    };
    recognitionRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
      setVoiceNote('Microphone access unavailable.');
    }
  }

  function runItem(item: CommandItem) {
    onClose();
    item.run();
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
      );
      return;
    }
    if (e.key === 'Enter' && filtered[activeIndex]) {
      e.preventDefault();
      runItem(filtered[activeIndex]);
    }
  }

  if (!isOpen) return null;

  const groups: CommandItem['group'][] = [
    'Actions',
    'Navigate',
    'Campus Zones',
    'Reports',
    'Preferences',
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-[#04110D]/60 backdrop-blur-sm flex items-start justify-center p-3 sm:p-6 pt-[8vh] sm:pt-[12vh]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Quick command palette"
    >
      <div
        className="swachh-palette-pop w-full max-w-xl bg-white/95 dark:bg-[#0A1512]/95 backdrop-blur-xl border border-slate-200/90 dark:border-emerald-800/60 rounded-2xl shadow-2xl shadow-black/25 overflow-hidden flex flex-col max-h-[76dvh]"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        {/* Search & Voice Input Row */}
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-slate-200/80 dark:border-emerald-950/90">
          <Search className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (voiceNote) setVoiceNote('');
            }}
            placeholder="Search actions, campus blocks, reports, or settings..."
            className="flex-1 min-w-0 bg-transparent text-[15px] text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none"
          />
          {hasSpeech && (
            <button
              type="button"
              onClick={toggleVoiceCommand}
              aria-label={listening ? 'Stop voice command' : 'Speak a command'}
              title={listening ? 'Listening...' : 'Voice command'}
              className={`min-h-[36px] min-w-[36px] rounded-lg inline-flex items-center justify-center transition-colors shrink-0 ${
                listening
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 hover:text-emerald-700 dark:hover:text-emerald-300'
              }`}
            >
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="min-h-[36px] min-w-[36px] rounded-lg inline-flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-white shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {(listening || voiceNote) && (
          <div className="px-4 py-2 text-xs bg-emerald-50/80 dark:bg-emerald-950/50 border-b border-emerald-200/70 dark:border-emerald-900/60 text-emerald-900 dark:text-emerald-200">
            {listening ? 'Listening for a command (e.g. "Scan waste", "Campus map", "Telugu")...' : voiceNote}
          </div>
        )}

        {/* Results */}
        <div className="flex-1 overflow-y-auto p-2 space-y-2">
          {filtered.length === 0 ? (
            <div className="py-10 text-center space-y-1">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No matching commands for &ldquo;{query}&rdquo;
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Try &ldquo;report&rdquo;, &ldquo;map&rdquo;, &ldquo;scanner&rdquo;, or a block name.
              </p>
            </div>
          ) : (
            groups.map((groupName) => {
              const groupItems = filtered.filter((i) => i.group === groupName);
              if (groupItems.length === 0) return null;
              return (
                <div key={groupName} className="space-y-0.5">
                  <div className="px-3 py-1 text-[11px] font-semibold text-slate-500 dark:text-emerald-300/70">
                    {groupName}
                  </div>
                  {groupItems.map((item) => {
                    const flatIdx = filtered.indexOf(item);
                    const isActive = flatIdx === activeIndex;
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setActiveIndex(flatIdx)}
                        onClick={() => runItem(item)}
                        className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition-colors ${
                          isActive
                            ? 'bg-emerald-700 text-white shadow-xs'
                            : 'text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/6'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Icon
                            className={`w-4 h-4 shrink-0 ${
                              isActive ? 'text-emerald-100' : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          />
                          <div className="min-w-0">
                            <div className="text-sm font-medium truncate">
                              {item.label}
                            </div>
                            {item.subtitle && (
                              <div
                                className={`text-xs truncate ${
                                  isActive
                                    ? 'text-emerald-100/85'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {item.subtitle}
                              </div>
                            )}
                          </div>
                        </div>
                        <span
                          className={`text-[11px] font-mono shrink-0 inline-flex items-center gap-1 ${
                            isActive ? 'text-emerald-100' : 'text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          {item.shortcut ? item.shortcut : isActive ? <CornerDownLeft className="w-3.5 h-3.5" /> : null}
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>

        {/* Minimal Footer Hints */}
        <div className="px-4 py-2.5 border-t border-slate-200/80 dark:border-emerald-950/90 bg-slate-50/80 dark:bg-[#07110E]/80 flex items-center justify-between gap-3 text-[11px] text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <Command className="w-3 h-3" aria-hidden="true" />K to toggle
            </span>
            <span>↑↓ Navigate</span>
            <span>↵ Select</span>
          </div>
          <span>Esc to close</span>
        </div>
      </div>
    </div>
  );
};
