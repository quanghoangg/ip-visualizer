import { useState, type ReactNode } from 'react';
import { Columns2, Cpu, Github, Globe, Layers, LayoutPanelTop, X } from 'lucide-react';
import { PLATFORM_STRINGS, tr, type Locale } from '../i18n';
import type { IpModuleMeta, LayoutMode } from '../types';

interface PlatformShellProps {
  modules: IpModuleMeta[];
  activeModuleId: string;
  onSelectModule: (id: string) => void;
  locale: Locale;
  onToggleLocale: (locale: Locale) => void;
  layoutMode: LayoutMode;
  onChangeLayoutMode: (mode: LayoutMode) => void;
  children: ReactNode;
}

const REPO_URL = 'https://github.com/quanghoangg/ip-visualizer';

export function PlatformShell({
  modules,
  activeModuleId,
  onSelectModule,
  locale,
  onToggleLocale,
  layoutMode,
  onChangeLayoutMode,
  children,
}: PlatformShellProps) {
  const [plannedModal, setPlannedModal] = useState<IpModuleMeta | null>(null);

  return (
    <div className="min-h-screen flex flex-col bg-[#EAE4DA] text-stone-900">
      <header className="sticky top-0 z-40 border-b border-[#D2C8B8] bg-[#F3EFE8]/95 backdrop-blur-md">
        <div className="mx-auto w-full max-w-[1920px] px-4 py-2.5 flex flex-wrap lg:flex-nowrap items-center justify-between gap-3">
          <div className="flex shrink-0 items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-gradient-to-br from-orange-500 to-amber-600 flex items-center justify-center text-white shadow-sm shadow-orange-600/25">
              <Cpu className="h-5 w-5" />
            </div>
            <div className="leading-tight">
              <div className="flex shrink-0 items-center gap-2">
                <h1 className="text-base sm:text-lg font-bold tracking-tight text-stone-900">
                  {tr(PLATFORM_STRINGS.brandTitle, locale)}
                </h1>
                <span className="hidden sm:inline-flex items-center rounded-full border border-orange-300 bg-[#FDEBD6] px-2 py-0.5 text-[11px] font-mono font-semibold text-orange-800">
                  MULTI-IP
                </span>
              </div>
              <p className="text-xs text-stone-600">
                {tr(PLATFORM_STRINGS.brandSubtitle, locale)}
              </p>
            </div>
          </div>

          <nav className="flex flex-1 min-w-0 items-center justify-start xl:justify-center gap-1 overflow-x-auto py-0.5">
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
                  className={`group flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-[12.5px] font-medium transition border whitespace-nowrap ${
                    isActive
                      ? 'border-orange-500 bg-[#FDEBD6] text-orange-800 font-semibold shadow-xs'
                      : isReady
                        ? 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-800 hover:border-orange-400'
                        : 'border-[#D2C8B8] bg-[#E5DFD4]/80 text-stone-600 hover:text-stone-900 hover:border-[#BDB2A2]'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      isReady ? 'bg-emerald-600' : 'bg-stone-400'
                    }`}
                  />
                  <span className="font-mono">{mod.shortName}</span>
                  {!isReady && (
                    <span className="text-[10px] uppercase tracking-wider px-1 rounded bg-[#D2C8B8]/70 text-stone-700">
                      {locale === 'vi' ? 'Sắp có' : 'Soon'}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            {/* Layout switcher: Single column (default) vs Split 50/50 */}
            <div
              className="flex items-center rounded-lg border border-[#D2C8B8] bg-[#E5DFD4] p-0.5"
              role="group"
              aria-label="Layout mode"
            >
              <button
                type="button"
                onClick={() => onChangeLayoutMode('single')}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold transition ${
                  layoutMode === 'single'
                    ? 'bg-[#F3EFE8] text-orange-800 shadow-xs border border-orange-300'
                    : 'text-stone-600 hover:text-stone-900 border border-transparent'
                }`}
                title={locale === 'vi' ? '1 cột dọc full màn hình (RTL → Sóng → Thanh ghi/Code)' : 'Single column (RTL → Waveform → Registers/Code)'}
              >
                <LayoutPanelTop className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{locale === 'vi' ? '1 cột' : 'Single'}</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeLayoutMode('split')}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold transition ${
                  layoutMode === 'split'
                    ? 'bg-[#F3EFE8] text-orange-800 shadow-xs border border-orange-300'
                    : 'text-stone-600 hover:text-stone-900 border border-transparent'
                }`}
                title={locale === 'vi' ? 'Chia đôi 50/50 (Trái / Phải)' : '50/50 Split (Left / Right)'}
              >
                <Columns2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{locale === 'vi' ? 'Chia đôi' : 'Split'}</span>
              </button>
            </div>

            <div
              className="flex items-center rounded-lg border border-[#D2C8B8] bg-[#E5DFD4] p-0.5"
              role="group"
              aria-label="Language"
            >
              <Globe className="h-4 w-4 text-stone-600 mx-1.5" />
              <button
                type="button"
                onClick={() => onToggleLocale('vi')}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                  locale === 'vi'
                    ? 'bg-[#F3EFE8] text-orange-800 shadow-xs border border-orange-300'
                    : 'text-stone-600 hover:text-stone-900 border border-transparent'
                }`}
              >
                VI
              </button>
              <button
                type="button"
                onClick={() => onToggleLocale('en')}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                  locale === 'en'
                    ? 'bg-[#F3EFE8] text-orange-800 shadow-xs border border-orange-300'
                    : 'text-stone-600 hover:text-stone-900 border border-transparent'
                }`}
              >
                EN
              </button>
            </div>

            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D2C8B8] bg-[#EBE5DC] px-3 py-1.5 text-[13px] font-medium text-stone-800 hover:text-orange-800 hover:border-orange-400 transition"
              title="GitHub Repository"
            >
              <Github className="h-4 w-4" />
              <span className="hidden md:inline font-mono text-xs">GitHub</span>
            </a>
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-[1920px] px-4 py-3.5 space-y-3.5">
        {children}
      </main>

      <footer className="border-t border-[#D2C8B8] bg-[#F3EFE8]/90 py-3 px-4">
        <div className="mx-auto w-full max-w-[1920px] flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600">
          <span>{tr(PLATFORM_STRINGS.footerNote, locale)}</span>
          <span className="font-mono">{tr(PLATFORM_STRINGS.keyboardHint, locale)}</span>
        </div>
      </footer>

      {plannedModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/45 backdrop-blur-sm p-4"
          onClick={() => setPlannedModal(null)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-[#D2C8B8] bg-[#F3EFE8] p-5 shadow-2xl space-y-3.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="h-10 w-10 rounded-lg bg-[#FDEBD6] border border-orange-300 flex items-center justify-center text-orange-700">
                  <Layers className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-stone-900">
                    {plannedModal.shortName} — {tr(PLATFORM_STRINGS.plannedModalTitle, locale)}
                  </h2>
                  <p className="text-xs text-stone-600">
                    {tr(plannedModal.category, locale)} · {plannedModal.bus} · {plannedModal.hdl}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPlannedModal(null)}
                className="rounded-md p-1 text-stone-500 hover:bg-[#E5DFD4] hover:text-stone-900"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            </div>
            <p className="text-[13.5px] text-stone-800 leading-relaxed">
              {tr(plannedModal.summary, locale)}
            </p>
            <div className="rounded-lg border border-[#D2C8B8] bg-[#EBE5DC] p-3 space-y-2">
              <p className="text-xs text-stone-600">
                {tr(PLATFORM_STRINGS.plannedModalBody, locale)}
              </p>
              <pre className="text-xs font-mono text-orange-800 overflow-x-auto">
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
                className="rounded-lg bg-orange-600 px-4 py-1.5 text-[13px] font-semibold text-white hover:bg-orange-700 transition"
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
