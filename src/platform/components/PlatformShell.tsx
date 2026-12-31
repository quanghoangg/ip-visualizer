import { useState, type ReactNode } from 'react';
import { Cpu, Github, Globe, Layers, X } from 'lucide-react';
import { PLATFORM_STRINGS, tr, type Locale } from '../i18n';
import type { IpModuleMeta } from '../types';

interface PlatformShellProps {
  modules: IpModuleMeta[];
  activeModuleId: string;
  onSelectModule: (id: string) => void;
  locale: Locale;
  onToggleLocale: (locale: Locale) => void;
  children: ReactNode;
}

const REPO_URL = 'https://github.com/quanghoangg/ip-visualizer';

export function PlatformShell({
  modules,
  activeModuleId,
  onSelectModule,
  locale,
  onToggleLocale,
  children,
}: PlatformShellProps) {
  const [plannedModal, setPlannedModal] = useState<IpModuleMeta | null>(null);

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-40 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur-md">
        <div className="mx-auto max-w-[1680px] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-gradient-to-br from-cyan-500/20 to-blue-600/20 border border-cyan-500/40 flex items-center justify-center text-cyan-300 shadow-[0_0_20px_rgba(34,211,238,0.15)]">
              <Cpu className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm sm:text-base font-semibold tracking-tight text-white">
                  {tr(PLATFORM_STRINGS.brandTitle, locale)}
                </h1>
                <span className="hidden sm:inline-flex items-center rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-mono font-medium text-cyan-300">
                  MULTI-IP
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                {tr(PLATFORM_STRINGS.brandSubtitle, locale)}
              </p>
            </div>
          </div>

          <nav className="flex items-center gap-1.5 overflow-x-auto py-0.5">
            {modules.map((mod) => {
              const isActive = mod.id === activeModuleId;
              const isReady = mod.status === 'ready';
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => {
                    if (isReady) {
                      onSelectModule(mod.id);
                    } else {
                      setPlannedModal(mod);
                    }
                  }}
                  className={`group flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition border whitespace-nowrap ${
                    isActive
                      ? 'border-cyan-400/60 bg-cyan-500/15 text-cyan-200 shadow-[0_0_12px_rgba(34,211,238,0.18)]'
                      : isReady
                        ? 'border-slate-700 bg-slate-900 text-slate-200 hover:border-cyan-500/50'
                        : 'border-slate-800/80 bg-slate-900/50 text-slate-500 hover:text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isReady ? 'bg-emerald-400' : 'bg-slate-600'
                    }`}
                  />
                  <span className="font-mono">{mod.shortName}</span>
                  {!isReady && (
                    <span className="text-[9px] uppercase tracking-wider px-1 rounded bg-slate-800 text-slate-400">
                      {locale === 'vi' ? 'Sắp có' : 'Soon'}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <div
              className="flex items-center rounded-lg border border-slate-700/80 bg-slate-900 p-0.5"
              role="group"
              aria-label="Language"
            >
              <Globe className="h-3.5 w-3.5 text-slate-400 mx-1.5" />
              <button
                type="button"
                onClick={() => onToggleLocale('vi')}
                className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                  locale === 'vi'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                VI
              </button>
              <button
                type="button"
                onClick={() => onToggleLocale('en')}
                className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                  locale === 'en'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                EN
              </button>
            </div>

            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-300 hover:text-white hover:border-slate-500 transition"
              title="GitHub Repository"
            >
              <Github className="h-3.5 w-3.5" />
              <span className="hidden md:inline font-mono text-[11px]">GitHub</span>
            </a>
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-[1680px] px-4 py-4 space-y-4">
        {children}
      </main>

      <footer className="border-t border-slate-800/80 bg-slate-950/80 py-3 px-4">
        <div className="mx-auto max-w-[1680px] flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>{tr(PLATFORM_STRINGS.footerNote, locale)}</span>
          <span className="font-mono">{tr(PLATFORM_STRINGS.keyboardHint, locale)}</span>
        </div>
      </footer>

      {plannedModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => setPlannedModal(null)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 p-5 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center text-cyan-300">
                  <Layers className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    {plannedModal.shortName} — {tr(PLATFORM_STRINGS.plannedModalTitle, locale)}
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    {tr(plannedModal.category, locale)} · {plannedModal.bus} · {plannedModal.hdl}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPlannedModal(null)}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              {tr(plannedModal.summary, locale)}
            </p>
            <div className="rounded-lg border border-slate-800 bg-slate-950 p-3 space-y-2">
              <p className="text-[11px] text-slate-400">
                {tr(PLATFORM_STRINGS.plannedModalBody, locale)}
              </p>
              <pre className="text-[11px] font-mono text-cyan-300 overflow-x-auto">
{`src/ips/${plannedModal.id}/
  ├── registers.ts   // C struct + bitfields
  ├── ports.ts       // Block ports & metadata
  ├── hdl.ts         // SystemVerilog (.sv)
  ├── simulator.ts   // Tick-accurate engine
  └── ${plannedModal.shortName.replace(/[^A-Za-z0-9]/g, '')}Visualizer.tsx`}
              </pre>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setPlannedModal(null)}
                className="rounded-lg bg-cyan-500/20 border border-cyan-400/40 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/30 transition"
              >
                {tr(PLATFORM_STRINGS.close, locale)}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
