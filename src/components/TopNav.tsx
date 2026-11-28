import React from 'react';
import { History, Moon, Settings, Sun } from 'lucide-react';
import { useAppState } from '../context/AppStateContext';

export type ActiveRoute = 'home' | 'history' | 'settings';

interface TopNavProps {
  route: ActiveRoute;
  onNavigate: (route: ActiveRoute) => void;
}

export const TopNav: React.FC<TopNavProps> = ({ route, onNavigate }) => {
  const { resolvedIsDark, setThemeMode, history } = useAppState();

  const toggleTheme = () => {
    setThemeMode(resolvedIsDark ? 'light' : 'dark');
  };

  return (
    <header className="sticky top-0 z-40 px-3 sm:px-6 pt-3 sm:pt-4 pointer-events-none">
      <div className="max-w-5xl mx-auto pointer-events-auto">
        <nav
          aria-label="Primary navigation"
          className="flex items-center justify-between gap-6 rounded-full border border-[var(--synco-border)] px-4 sm:px-5 py-2 transition-colors duration-200"
          style={{
            background: 'var(--synco-glass)',
            backdropFilter: 'blur(20px) saturate(180%)',
            WebkitBackdropFilter: 'blur(20px) saturate(180%)',
            boxShadow: 'var(--synco-shadow-nav)',
          }}
        >
          {/* Brand Logo — returns to Downloader */}
          <button
            type="button"
            onClick={() => onNavigate('home')}
            title="Synco"
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--synco-accent)] rounded-lg"
          >
            <span className="w-7 h-7 rounded-lg bg-white p-1 shadow-sm flex items-center justify-center shrink-0">
              <img src="/app_icon.png" alt="Synco" className="w-full h-full object-contain" />
            </span>
            <span className="font-display text-[17px] font-bold tracking-[-0.03em] text-[var(--synco-text)]">
              Synco
            </span>
          </button>

          {/* Minimal 2D Icon Actions */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate(route === 'history' ? 'home' : 'history')}
              title={history.length > 0 ? `History (${history.length})` : 'History'}
              aria-label="History"
              className={`relative w-9 h-9 rounded-full flex items-center justify-center transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--synco-accent)] ${
                route === 'history'
                  ? 'bg-[var(--synco-surface-elevated)] text-[var(--synco-text)]'
                  : 'text-[var(--synco-text-muted)] hover:text-[var(--synco-text)] hover:bg-[var(--synco-surface-elevated)]'
              }`}
            >
              <History className="w-[18px] h-[18px]" strokeWidth={1.9} />
              {history.length > 0 && (
                <span
                  className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: 'var(--synco-accent)' }}
                />
              )}
            </button>

            <button
              type="button"
              onClick={() => onNavigate(route === 'settings' ? 'home' : 'settings')}
              title="Settings"
              aria-label="Settings"
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--synco-accent)] ${
                route === 'settings'
                  ? 'bg-[var(--synco-surface-elevated)] text-[var(--synco-text)]'
                  : 'text-[var(--synco-text-muted)] hover:text-[var(--synco-text)] hover:bg-[var(--synco-surface-elevated)]'
              }`}
            >
              <Settings className="w-[18px] h-[18px]" strokeWidth={1.9} />
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              title={resolvedIsDark ? 'Light theme' : 'Dark theme'}
              aria-label={resolvedIsDark ? 'Switch to light theme' : 'Switch to dark theme'}
              className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--synco-text-muted)] hover:text-[var(--synco-text)] hover:bg-[var(--synco-surface-elevated)] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--synco-accent)]"
            >
              {resolvedIsDark ? (
                <Sun className="w-[18px] h-[18px]" strokeWidth={1.9} />
              ) : (
                <Moon className="w-[18px] h-[18px]" strokeWidth={1.9} />
              )}
            </button>
          </div>
        </nav>
      </div>
    </header>
  );
};
