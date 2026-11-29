import React, { useState } from 'react';
import { LogIn, LogOut, Menu, SlidersHorizontal, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { AppSettings, ServerConfigResponse, WorldId } from '../../types/game';

export type ActiveView = 'home' | 'forge' | WorldId | 'arena3d' | 'skills';

interface TopBarProps {
  activeView: ActiveView;
  onNavigate: (view: ActiveView) => void;
  settings: AppSettings;
  serverConfig: ServerConfigResponse;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onResetProgress: () => void;
  darkSurface?: boolean;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  onNavigate,
  settings,
  serverConfig,
  onUpdateSettings,
  onResetProgress,
  darkSurface = false,
}) => {
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const { user, loading: authLoading, signInWithGoogle, signOut } = useAuth();

  const navItems: Array<{ id: ActiveView; label: string }> = [
    { id: 'home', label: 'Missions' },
    { id: 'forge', label: 'Prompt Forge' },
    { id: 'builder', label: 'Builder Lab' },
    { id: 'creative', label: 'Creative Studio' },
    { id: 'fighter', label: 'Fighter Arena' },
    { id: 'data', label: 'Data Detective' },
    { id: 'research', label: 'Research Desk' },
    { id: 'arena3d', label: '3D Bastion' },
    { id: 'skills', label: 'Skills' },
  ];

  const headerBg = darkSurface
    ? 'bg-[#0E1525]/95 border-slate-800 text-slate-100'
    : 'bg-white/95 border-slate-200 text-slate-900';

  const linkClass = (isActive: boolean) => {
    if (darkSurface) {
      return isActive
        ? 'text-white font-semibold underline underline-offset-8 decoration-2 decoration-amber-400 whitespace-nowrap shrink-0'
        : 'text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0';
    }
    return isActive
      ? 'text-slate-950 font-semibold underline underline-offset-8 decoration-2 decoration-blue-600 whitespace-nowrap shrink-0'
      : 'text-slate-600 hover:text-slate-950 transition-colors whitespace-nowrap shrink-0';
  };

  return (
    <>
      <header
        className={`sticky top-0 z-30 border-b backdrop-blur-sm ${headerBg}`}
      >
        <div className="mx-auto flex h-14 max-w-[1380px] items-center justify-between gap-8 px-4 sm:px-6">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="font-display text-lg font-bold tracking-tight whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 rounded"
          >
            Prompt Arena
          </button>

          {/* Zone 2: Concise single-line navigation links */}
          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-3 lg:gap-5 text-xs lg:text-sm"
          >
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`${linkClass(activeView === item.id)} py-2 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 rounded`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Account Sign-In + Preferences (+ mobile menu trigger on small screens) */}
          <div className="flex items-center gap-2 shrink-0">
            {!authLoading &&
              (user ? (
                <button
                  type="button"
                  onClick={() => signOut().catch(() => {})}
                  title={`Signed in as ${user.displayName || user.email || 'Player'} — click to sign out`}
                  className={`hidden sm:inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                    darkSurface
                      ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <span className="max-w-[110px] truncate">
                    {user.displayName?.split(' ')[0] || user.email?.split('@')[0] || 'Account'}
                  </span>
                  <LogOut className="h-3.5 w-3.5 opacity-75" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => signInWithGoogle().catch(() => {})}
                  data-testid="topbar-signin-btn"
                  className={`hidden sm:inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                    darkSurface
                      ? 'border-slate-700 bg-slate-900 text-slate-100 hover:bg-slate-800'
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sign in</span>
                </button>
              ))}

            <button
              type="button"
              onClick={() => setPrefsOpen(true)}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                darkSurface
                  ? 'bg-slate-800 text-slate-100 hover:bg-slate-700 border border-slate-700'
                  : 'bg-slate-900 text-white hover:bg-slate-800'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Preferences</span>
            </button>

            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className={`md:hidden inline-flex h-10 w-10 items-center justify-center rounded-lg border cursor-pointer ${
                darkSurface
                  ? 'border-slate-700 text-slate-200 hover:bg-slate-800'
                  : 'border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mobile navigation drop-down */}
        {mobileMenuOpen && (
          <nav
            aria-label="Mobile navigation"
            className={`md:hidden border-t px-4 py-3 flex flex-wrap gap-3 ${
              darkSurface
                ? 'bg-[#0E1525] border-slate-800'
                : 'bg-white border-slate-200'
            }`}
          >
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onNavigate(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`min-h-[40px] px-3 py-2 text-sm rounded-md whitespace-nowrap ${
                  activeView === item.id
                    ? darkSurface
                      ? 'bg-slate-800 text-white font-semibold'
                      : 'bg-slate-100 text-slate-950 font-semibold'
                    : darkSurface
                      ? 'text-slate-300'
                      : 'text-slate-600'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>
        )}
      </header>

      {/* Preferences Modal */}
      {prefsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="prefs-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          onClick={() => {
            setPrefsOpen(false);
            setConfirmReset(false);
          }}
        >
          <div
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <h2 id="prefs-title" className="font-display text-lg font-bold text-slate-950">
                Workshop Preferences
              </h2>
              <button
                type="button"
                aria-label="Close preferences"
                onClick={() => {
                  setPrefsOpen(false);
                  setConfirmReset(false);
                }}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-5 text-sm">
              {/* Execution Mode */}
              <div>
                <p className="font-semibold text-slate-900">Generation mode</p>
                <p className="mt-1 text-xs text-slate-600">
                  Live AI uses the server-side Gemini models configured for this preview. Demo Mode runs locally with transparent supported rules.
                </p>
                {!serverConfig.hasApiKey && (
                  <p className="mt-1.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-950">
                    Live AI is not configured on this server, so new guests start in Demo Mode. You can switch to Live AI here or inside any mission once a server key is enabled.
                  </p>
                )}
                <div className="mt-2.5 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ preferredMode: 'live-ai' })}
                    className={`rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      settings.preferredMode === 'live-ai'
                        ? 'bg-white text-slate-950 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Live AI (Server)
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ preferredMode: 'demo' })}
                    className={`rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      settings.preferredMode === 'demo'
                        ? 'bg-white text-slate-950 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Demo Mode (Local)
                  </button>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
                  <strong className="font-semibold text-slate-700">Account sync:</strong>{' '}
                  Completed missions, demonstrated skills, prompt drafts, 3D scores, and saved web checks sync when signed in. Full attempt histories, battle replays, poster images, and preferences stay on this device only.
                </p>
              </div>

              {/* Configurable Text Model */}
              <div>
                <label
                  htmlFor="text-model-select"
                  className="block font-semibold text-slate-900"
                >
                  Text & vision review model
                </label>
                <select
                  id="text-model-select"
                  value={settings.textModel}
                  onChange={(e) => onUpdateSettings({ textModel: e.target.value })}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {serverConfig.allowedTextModels.map((model) => (
                    <option key={model} value={model}>
                      {model}
                    </option>
                  ))}
                </select>
              </div>

              {/* Configurable Image Model */}
              <div>
                <label
                  htmlFor="image-model-select"
                  className="block font-semibold text-slate-900"
                >
                  Poster image model
                </label>
                <select
                  id="image-model-select"
                  value={settings.imageModel}
                  onChange={(e) => onUpdateSettings({ imageModel: e.target.value })}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {serverConfig.allowedImageModels.map((model) => (
                    <option key={model} value={model}>
                      {model}
                    </option>
                  ))}
                </select>
              </div>

              {/* Reduced Motion */}
              <div className="flex items-center justify-between border-t border-slate-200 pt-4">
                <div>
                  <p className="font-semibold text-slate-900">Reduced motion</p>
                  <p className="text-xs text-slate-600">
                    Minimizes transitions and simplifies arena motion effects.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.reducedMotion}
                  onClick={() =>
                    onUpdateSettings({ reducedMotion: !settings.reducedMotion })
                  }
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    settings.reducedMotion ? 'bg-blue-600' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                      settings.reducedMotion ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {/* Reset Saved Progress */}
              <div className="border-t border-slate-200 pt-4">
                {!confirmReset ? (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="text-xs font-semibold text-rose-700 hover:text-rose-900 underline underline-offset-4 cursor-pointer"
                  >
                    Clear local progress and saved attempts
                  </button>
                ) : (
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 p-3">
                    <span className="text-xs text-rose-900">
                      Erase all saved attempts, skills, and replays?
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmReset(false)}
                        className="rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-white cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onResetProgress();
                          setConfirmReset(false);
                          setPrefsOpen(false);
                        }}
                        className="rounded-md bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800 cursor-pointer"
                      >
                        Confirm
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
