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
    <div className="min-h-screen flex flex-col bg-[#FAF8F5] text-stone-900">
      <header className="sticky top-0 z-40 border-b border-stone-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto max-w-[1720px] px-4 py-2 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-orange-500 to-amber-500 flex items-center justify-center text-white shadow-sm shadow-orange-500/25">
              <Cpu className="h-4.5 w-4.5" />
            </div>
            <div className="leading-tight">
              <div className="flex items-center gap-2">
                <h1 className="text-sm sm:text-base font-bold tracking-tight text-stone-900">
                  {tr(PLATFORM_STRINGS.brandTitle, locale)}
                </h1>
                <span className="hidden sm:inline-flex items-center rounded-full border border-orange-200 bg-orange-50 px-2 py-0.5 text-[10px] font-mono font-semibold text-orange-700">
                  MULTI-IP
                </span>
              </div>
              <p className="text-[11px] text-stone-500">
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
                  className={`group flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition border whitespace-nowrap ${
                    isActive
                      ? 'border-orange-500 bg-orange-50 text-orange-700 font-semibold shadow-xs'
                      : isReady
                        ? 'border-stone-200 bg-white text-stone-700 hover:border-orange-300'
                        : 'border-stone-200/80 bg-stone-50 text-stone-500 hover:text-stone-700 hover:border-stone-300'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isReady ? 'bg-emerald-500' : 'bg-stone-300'
                    }`}
                  />
                  <span className="font-mono">{mod.shortName}</span>
                  {!isReady && (
                    <span className="text-[9px] uppercase tracking-wider px-1 rounded bg-stone-200/70 text-stone-500">
                      {locale === 'vi' ? 'Sắp có' : 'Soon'}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <div
              className="flex items-center rounded-lg border border-stone-200 bg-stone-100/80 p-0.5"
              role="group"
              aria-label="Language"
            >
              <Globe className="h-3.5 w-3.5 text-stone-500 mx-1.5" />
              <button
                type="button"
                onClick={() => onToggleLocale('vi')}
                className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${
                  locale === 'vi'
                    ? 'bg-white text-orange-700 shadow-xs border border-orange-200'
                    : 'text-stone-500 hover:text-stone-800 border border-transparent'
                }`}
              >
                VI
              </button>
              <button
                type="button"
                onClick={() => onToggleLocale('en')}
                className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${
                  locale === 'en'
                    ? 'bg-white text-orange-700 shadow-xs border border-orange-200'
                    : 'text-stone-500 hover:text-stone-800 border border-transparent'
                }`}
              >
                EN
              </button>
            </div>

            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-xs text-stone-700 hover:text-orange-700 hover:border-orange-300 transition"
              title="GitHub Repository"
            >
              <Github className="h-3.5 w-3.5" />
              <span className="hidden md:inline font-mono text-[11px]">GitHub</span>
            </a>
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-[1720px] px-4 py-3 space-y-3">
        {children}
      </main>

      <footer className="border-t border-stone-200 bg-white/80 py-2.5 px-4">
        <div className="mx-auto max-w-[1720px] flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-500">
          <span>{tr(PLATFORM_STRINGS.footerNote, locale)}</span>
          <span className="font-mono">{tr(PLATFORM_STRINGS.keyboardHint, locale)}</span>
        </div>
      </footer>

      {plannedModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/40 backdrop-blur-sm p-4"
          onClick={() => setPlannedModal(null)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-stone-200 bg-white p-5 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-lg bg-orange-50 border border-orange-200 flex items-center justify-center text-orange-600">
                  <Layers className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-stone-900">
                    {plannedModal.shortName} — {tr(PLATFORM_STRINGS.plannedModalTitle, locale)}
                  </h2>
                  <p className="text-[11px] text-stone-500">
                    {tr(plannedModal.category, locale)} · {plannedModal.bus} · {plannedModal.hdl}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPlannedModal(null)}
                className="rounded-md p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-stone-700 leading-relaxed">
              {tr(plannedModal.summary, locale)}
            </p>
            <div className="rounded-lg border border-stone-200 bg-[#FAF8F5] p-3 space-y-2">
              <p className="text-[11px] text-stone-500">
                {tr(PLATFORM_STRINGS.plannedModalBody, locale)}
              </p>
              <pre className="text-[11px] font-mono text-orange-700 overflow-x-auto">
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
                className="rounded-lg bg-orange-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-orange-700 transition"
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
