import { Bell, ShieldAlert, ShieldCheck, SlidersHorizontal, Zap } from 'lucide-react';
import type { Locale } from '../../platform/i18n';
import { toHex8 } from './registers';
import type { WdtInitialT, WdtMode, WdtPrescaler, WdtScenario, WdtSimConfig } from './simulator';

interface WdtConfigBarProps {
  config: WdtSimConfig;
  effectiveWindowW: number;
  locale: Locale;
  onChange: (next: WdtSimConfig) => void;
}

const MODE_OPTIONS: Array<{ id: WdtMode; labelVi: string; labelEn: string }> = [
  { id: 'window', labelVi: 'Window (WWDG)', labelEn: 'Window (WWDG)' },
  { id: 'free', labelVi: 'Free (W=0x7F)', labelEn: 'Free (W=0x7F)' },
];

const SCENARIO_OPTIONS: Array<{ id: WdtScenario; labelVi: string; labelEn: string }> = [
  { id: 'normal_feed', labelVi: 'Feed An Toàn', labelEn: 'Normal Feed' },
  { id: 'early_feed', labelVi: 'Feed Sớm', labelEn: 'Early Feed' },
  { id: 'timeout', labelVi: 'Timeout (0x3F)', labelEn: 'Timeout (0x3F)' },
];

const INITIAL_T_OPTIONS: WdtInitialT[] = [0x4a, 0x4e, 0x52];
const PRESCALER_OPTIONS: WdtPrescaler[] = [1, 2, 4];
const WINDOW_W_OPTIONS = Array.from({ length: 0x50 - 0x44 + 1 }, (_, i) => 0x44 + i);

export function WdtConfigBar({
  config,
  effectiveWindowW,
  locale,
  onChange,
}: WdtConfigBarProps) {
  const isFree = config.mode === 'free';
  const hasEarlyZone = effectiveWindowW < 0x7f;

  return (
    <section className="rounded-xl border border-[#D2C8B8] bg-[#F3EFE8] px-3.5 py-2.5 shadow-xs flex flex-wrap items-center justify-between gap-2.5">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-1.5 text-[13px] font-bold text-orange-800 pr-2.5 border-r border-[#D2C8B8]">
          <SlidersHorizontal className="h-4 w-4" />
          <span>{locale === 'vi' ? 'Cấu hình' : 'Config'}</span>
        </div>

        {/* Mode toggle */}
        <div className="flex items-center gap-1">
          {MODE_OPTIONS.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onChange({ ...config, mode: m.id })}
              className={`rounded px-2 py-0.5 text-xs font-mono border transition ${
                config.mode === m.id
                  ? 'border-orange-500 bg-[#FDEBD6] text-orange-800 font-bold'
                  : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:border-stone-400 hover:text-stone-950'
              }`}
            >
              {locale === 'vi' ? m.labelVi : m.labelEn}
            </button>
          ))}
        </div>

        <span className="hidden lg:inline h-4 w-px bg-[#D2C8B8]" />

        {/* Initial T */}
        <div className="flex items-center gap-1">
          <span className="text-xs font-semibold text-stone-600 mr-0.5">T₀:</span>
          {INITIAL_T_OPTIONS.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => onChange({ ...config, initialT: t })}
              className={`rounded px-2 py-0.5 text-xs font-mono border transition ${
                config.initialT === t
                  ? 'border-orange-500 bg-[#FDEBD6] text-orange-800 font-bold'
                  : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:border-stone-400 hover:text-stone-950'
              }`}
            >
              {toHex8(t)}
            </button>
          ))}
        </div>

        {/* Window W */}
        <div className="flex items-center gap-1">
          <span className="text-xs font-semibold text-stone-600">W:</span>
          <select
            value={isFree ? 0x7f : config.windowW}
            disabled={isFree}
            onChange={(e) => onChange({ ...config, windowW: Number(e.target.value) })}
            className={`rounded-md border border-[#C6BBA8] bg-[#EBE5DC] px-2 py-1 text-xs font-mono font-semibold text-stone-800 focus:border-orange-500 focus:outline-none ${
              isFree ? 'opacity-55 cursor-not-allowed' : ''
            }`}
          >
            {isFree ? (
              <option value={0x7f}>0x7F (Free)</option>
            ) : (
              WINDOW_W_OPTIONS.map((w) => (
                <option key={w} value={w}>
                  {toHex8(w)}
                </option>
              ))
            )}
          </select>
        </div>

        {/* Prescaler */}
        <div className="flex items-center gap-1">
          <Zap className="h-3.5 w-3.5 text-violet-700" />
          {PRESCALER_OPTIONS.map((div) => (
            <button
              key={div}
              type="button"
              onClick={() => onChange({ ...config, prescaler: div })}
              className={`rounded px-1.5 py-0.5 text-xs font-mono border transition ${
                config.prescaler === div
                  ? 'border-violet-500 bg-violet-100 text-violet-900 font-bold'
                  : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:border-stone-400 hover:text-stone-950'
              }`}
            >
              ÷{div}
            </button>
          ))}
        </div>
      </div>

      {/* Right: Scenarios + EWI + Live Window Badges */}
      <div className="flex flex-wrap items-center gap-1.5">
        {SCENARIO_OPTIONS.map((sc) => {
          const active = config.scenario === sc.id;
          return (
            <button
              key={sc.id}
              type="button"
              onClick={() => onChange({ ...config, scenario: sc.id })}
              className={`rounded px-2 py-0.5 text-xs font-semibold border transition ${
                active
                  ? sc.id === 'normal_feed'
                    ? 'border-emerald-600 bg-emerald-100 text-emerald-800'
                    : 'border-rose-500 bg-rose-100 text-rose-800'
                  : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:text-stone-950'
              }`}
            >
              {locale === 'vi' ? sc.labelVi : sc.labelEn}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => onChange({ ...config, ewiEnable: !config.ewiEnable })}
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-mono font-semibold transition ${
            config.ewiEnable
              ? 'border-amber-500 bg-amber-100 text-amber-900'
              : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-500 hover:text-stone-800'
          }`}
          title="CFR.EWI"
        >
          <Bell className="h-3.5 w-3.5" />
          EWI={config.ewiEnable ? '1' : '0'}
        </button>

        <span
          className="inline-flex items-center gap-1 rounded-md border border-emerald-400 bg-emerald-100/80 px-2 py-0.5 text-[11px] font-mono font-bold text-emerald-900"
          title={locale === 'vi' ? 'Cửa sổ nạp an toàn' : 'Safe feed window'}
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          [0x40..{toHex8(effectiveWindowW)}]
        </span>

        {hasEarlyZone && (
          <span
            className="inline-flex items-center gap-1 rounded-md border border-rose-400 bg-rose-100/80 px-2 py-0.5 text-[11px] font-mono font-bold text-rose-900"
            title={locale === 'vi' ? 'Vùng cấm feed sớm' : 'Forbidden early zone'}
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            &gt;{toHex8(effectiveWindowW)}
          </span>
        )}
      </div>
    </section>
  );
}
