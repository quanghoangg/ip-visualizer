import { AlertTriangle, SlidersHorizontal, Zap } from 'lucide-react';
import type { Locale } from '../../platform/i18n';
import {
  ADC_VREF,
  lsbStepMv,
  toHex16,
  type AdcAlign,
  type AdcResolution,
  type AdcSampleCycles,
} from './registers';
import type { AdcScenario, AdcSimConfig } from './simulator';

interface AdcConfigBarProps {
  config: AdcSimConfig;
  effectiveVin: number;
  expectedCode: number;
  expectedDr: number;
  awdRaisedVin: boolean;
  locale: Locale;
  onChange: (next: AdcSimConfig) => void;
}

const VIN_PRESETS = [0.85, 1.65, 2.15, 2.95];
const RES_OPTIONS: AdcResolution[] = [8, 10, 12];
const SMP_OPTIONS: AdcSampleCycles[] = [3, 5, 7];
const SCENARIO_OPTIONS: Array<{ id: AdcScenario; labelVi: string; labelEn: string }> = [
  { id: 'normal', labelVi: 'Chuẩn', labelEn: 'Normal' },
  { id: 'awd', labelVi: 'AWD > HTR', labelEn: 'AWD > HTR' },
  { id: 'ovr', labelVi: 'Tràn (OVR)', labelEn: 'Overrun' },
];

export function AdcConfigBar({
  config,
  effectiveVin,
  expectedCode,
  expectedDr,
  awdRaisedVin,
  locale,
  onChange,
}: AdcConfigBarProps) {
  const stepMv = lsbStepMv(config.resolution, ADC_VREF);

  return (
    <section className="rounded-xl border border-[#D2C8B8] bg-[#F3EFE8] px-3.5 py-2.5 shadow-xs flex flex-wrap items-center justify-between gap-2.5">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-1.5 text-[13px] font-bold text-orange-800 pr-2.5 border-r border-[#D2C8B8]">
          <SlidersHorizontal className="h-4 w-4" />
          <span>{locale === 'vi' ? 'Cấu hình' : 'Config'}</span>
        </div>

        {/* Analog Vin slider + presets */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-stone-600">Vin:</span>
          <input
            type="range"
            min={0}
            max={3.3}
            step={0.05}
            value={config.vin}
            onChange={(e) => onChange({ ...config, vin: Number(e.target.value) })}
            className="w-24 accent-orange-600 cursor-pointer"
            aria-label="Vin voltage"
          />
          <span className="w-12 text-right font-mono text-[13px] font-bold text-orange-800 tabular-nums">
            {config.vin.toFixed(2)}V
          </span>
          {VIN_PRESETS.map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => onChange({ ...config, vin: v })}
              className={`rounded px-2 py-0.5 text-xs font-mono border transition ${
                Math.abs(config.vin - v) < 0.01
                  ? 'border-orange-500 bg-[#FDEBD6] text-orange-800 font-bold'
                  : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:border-stone-400 hover:text-stone-950'
              }`}
            >
              {v.toFixed(2)}V
            </button>
          ))}
        </div>

        <span className="hidden lg:inline h-4 w-px bg-[#D2C8B8]" />

        {/* Resolution */}
        <div className="flex items-center gap-1">
          <span className="text-xs font-semibold text-stone-600 mr-0.5">RES:</span>
          {RES_OPTIONS.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => onChange({ ...config, resolution: r })}
              className={`rounded px-2 py-0.5 text-xs font-mono border transition ${
                config.resolution === r
                  ? 'border-orange-500 bg-[#FDEBD6] text-orange-800 font-bold'
                  : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:text-stone-950'
              }`}
            >
              {r}b
            </button>
          ))}
        </div>

        {/* Sample cycles */}
        <div className="flex items-center gap-1">
          <span className="text-xs font-semibold text-stone-600 mr-0.5">SMP:</span>
          {SMP_OPTIONS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => onChange({ ...config, sampleCycles: c })}
              className={`rounded px-2 py-0.5 text-xs font-mono border transition ${
                config.sampleCycles === c
                  ? 'border-cyan-600 bg-cyan-100/80 text-cyan-900 font-bold'
                  : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:text-stone-950'
              }`}
            >
              {c}ck
            </button>
          ))}
        </div>

        {/* Alignment */}
        <div className="flex items-center gap-1">
          {(['right', 'left'] as AdcAlign[]).map((a) => (
            <button
              key={a}
              type="button"
              onClick={() => onChange({ ...config, align: a })}
              className={`rounded px-2 py-0.5 text-xs font-mono border transition ${
                config.align === a
                  ? 'border-blue-500 bg-blue-100/80 text-blue-900 font-bold'
                  : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:text-stone-950'
              }`}
            >
              {a === 'right' ? 'R-Align' : 'L-Align'}
            </button>
          ))}
        </div>

        {/* Live quantized readout */}
        <div className="hidden xl:inline-flex items-center gap-2 rounded-md border border-blue-300 bg-blue-100/75 px-2.5 py-0.5 text-xs font-mono font-semibold text-blue-900">
          <Zap className="h-3.5 w-3.5" />
          <span>Vref=3.30V</span>
          <span className="text-blue-400">·</span>
          <span>1LSB={stepMv.toFixed(2)}mV</span>
          <span className="text-blue-400">·</span>
          <span>
            Code={expectedCode} ({toHex16(expectedDr)})
          </span>
        </div>
      </div>

      {/* Right: scenario selector */}
      <div className="flex flex-wrap items-center gap-1.5">
        <AlertTriangle
          className={`h-4 w-4 ${config.scenario !== 'normal' ? 'text-rose-700' : 'text-stone-500'}`}
        />
        {SCENARIO_OPTIONS.map((sc) => {
          const active = config.scenario === sc.id;
          return (
            <button
              key={sc.id}
              type="button"
              onClick={() => onChange({ ...config, scenario: sc.id })}
              className={`rounded px-2 py-0.5 text-xs font-semibold border transition ${
                active
                  ? sc.id === 'normal'
                    ? 'border-emerald-600 bg-emerald-100 text-emerald-800'
                    : 'border-rose-500 bg-rose-100 text-rose-800'
                  : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:text-stone-950'
              }`}
            >
              {locale === 'vi' ? sc.labelVi : sc.labelEn}
            </button>
          );
        })}

        {awdRaisedVin && (
          <span className="text-[11px] font-mono font-bold text-rose-800 bg-rose-100 border border-rose-300 rounded px-1.5 py-0.5">
            {locale === 'vi'
              ? `Auto Vin=${effectiveVin.toFixed(2)}V`
              : `Auto Vin=${effectiveVin.toFixed(2)}V`}
          </span>
        )}
      </div>
    </section>
  );
}
