import React from 'react';
import { Moon, Sun } from 'lucide-react';
import type { ThemeMode } from '../hooks/useTheme.ts';

interface ThemeToggleProps {
  theme: ThemeMode;
  onToggle: () => void;
  variant?: 'icon' | 'sidebar' | 'pill';
}

export const ThemeToggle: React.FC<ThemeToggleProps> = ({
  theme,
  onToggle,
  variant = 'icon',
}) => {
  const isDark = theme === 'dark';
  const label = isDark ? 'Light Mode' : 'Dark Mode';

  if (variant === 'sidebar') {
    return (
      <button
        type="button"
        onClick={onToggle}
        aria-label={`Switch to ${label}`}
        className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 hover:text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors whitespace-nowrap"
      >
        {isDark ? (
          <Sun className="w-4 h-4 text-amber-300 shrink-0" />
        ) : (
          <Moon className="w-4 h-4 text-sky-300 shrink-0" />
        )}
        <span>{label}</span>
      </button>
    );
  }

  if (variant === 'pill') {
    return (
      <button
        type="button"
        onClick={onToggle}
        aria-label={`Switch to ${label}`}
        className="min-h-[44px] sm:min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
      >
        {isDark ? (
          <Sun className="w-4 h-4 text-amber-400 shrink-0" />
        ) : (
          <Moon className="w-4 h-4 text-slate-600 shrink-0" />
        )}
        <span>{isDark ? 'Light' : 'Dark'}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={`Switch to ${label}`}
      title={`Switch to ${label}`}
      className="min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] inline-flex items-center justify-center text-slate-600 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200/80 dark:border-slate-700 rounded-lg transition-colors shrink-0"
    >
      {isDark ? (
        <Sun className="w-4 h-4 text-amber-400" />
      ) : (
        <Moon className="w-4 h-4 text-slate-700" />
      )}
    </button>
  );
};
