import { AlertTriangle, Bell, SlidersHorizontal, Zap } from 'lucide-react';
import type { Locale } from '../../platform/i18n';
import { toHex16, toHex7, toHex8, type CcrResult } from './registers';
import type { I2cDirection, I2cScenario, I2cSimConfig } from './simulator';

interface I2cConfigBarProps {
  config: I2cSimConfig;
  ccrInfo: CcrResult;
  locale: Locale;
  onChange: (next: I2cSimConfig) => void;
}

const ADDR_PRESETS = [
  { label: '0x50 EEPROM', value: 0x50 },
  { label: '0x68 MPU/RTC', value: 0x68 },
];

const DATA_PRESETS = [0xa5, 0x3c, 0x55];

const SCENARIO_OPTIONS: Array<{ id: I2cScenario; labelVi: string; labelEn: string }> = [
  { id: 'normal', labelVi: 'Chuẩn', labelEn: 'Normal' },
  { id: 'nack', labelVi: 'NACK (AF)', labelEn: 'NACK (AF)' },
  { id: 'arlo', labelVi: 'Mất chủ (ARLO)', labelEn: 'ARLO' },
  { id: 'stretch', labelVi: 'Stretch SCL', labelEn: 'Stretch' },
];

export function I2cConfigBar({ config, ccrInfo, locale, onChange }: I2cConfigBarProps) {
  const handleAddrInput = (raw: string) => {
    const cleaned = raw.trim().replace(/^0x/i, '');
    if (!cleaned) return;
    const parsed = parseInt(cleaned, 16);
    if (!Number.isNaN(parsed)) {
      onChange({ ...config, slaveAddr: Math.max(0x01, Math.min(0x77, parsed & 0x7f)) });
    }
  };

  const handleDataInput = (raw: string) => {
    const cleaned = raw.trim().replace(/^0x/i, '');
    if (!cleaned) return;
    const parsed = parseInt(cleaned, 16);
    if (!Number.isNaN(parsed)) {
      onChange({ ...config, dataByte: parsed & 0xff });
    }
  };

  return (
    <section className="rounded-xl border border-[#D2C8B8] bg-[#F3EFE8] px-3.5 py-2.5 shadow-xs flex flex-wrap items-center justify-between gap-2.5">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-1.5 text-[13px] font-bold text-orange-800 pr-2.5 border-r border-[#D2C8B8]">
          <SlidersHorizontal className="h-4 w-4" />
          <span>{locale === 'vi' ? 'Cấu hình' : 'Config'}</span>
        </div>

        {/* Direction Write / Read */}
        <div className="flex items-center gap-1">
          {(['write', 'read'] as I2cDirection[]).map((dir) => (
            <button
              key={dir}
              type="button"
              onClick={() => onChange({ ...config, direction: dir })}
              className={`rounded px-2 py-0.5 text-xs font-mono border transition ${
                config.direction === dir
                  ? 'border-orange-500 bg-[#FDEBD6] text-orange-800 font-bold'
                  : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:border-stone-400 hover:text-stone-950'
              }`}
            >
              {dir === 'write' ? 'WR (0)' : 'RD (1)'}
            </button>
          ))}
        </div>

        <span className="hidden lg:inline h-4 w-px bg-[#D2C8B8]" />

        {/* 7-bit Slave Address */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-stone-600">Addr:</span>
          <input
            type="text"
            defaultValue={toHex7(config.slaveAddr)}
            key={`addr-${config.slaveAddr}`}
            onBlur={(e) => handleAddrInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleAddrInput(e.currentTarget.value);
            }}
            className="w-15 rounded-md border border-[#C6BBA8] bg-[#EBE5DC] px-2 py-1 text-xs font-mono font-bold text-orange-800 focus:border-orange-500 focus:outline-none"
            title={locale === 'vi' ? 'Địa chỉ 7-bit (0x08..0x77)' : '7-bit slave address (0x08..0x77)'}
          />
          {ADDR_PRESETS.map((p) => (
            <button
              key={p.value}
              type="button"
              onClick={() => onChange({ ...config, slaveAddr: p.value })}
              className={`rounded px-2 py-0.5 text-xs font-mono border transition ${
                config.slaveAddr === p.value
                  ? 'border-orange-500 bg-[#FDEBD6] text-orange-800 font-bold'
                  : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:border-stone-400 hover:text-stone-950'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <span className="hidden lg:inline h-4 w-px bg-[#D2C8B8]" />

        {/* Data byte */}
        <div className="flex items-center gap-1">
          <span className="text-xs font-semibold text-stone-600">Data:</span>
          <input
            type="text"
            defaultValue={toHex8(config.dataByte)}
            key={`data-${config.dataByte}`}
            onBlur={(e) => handleDataInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleDataInput(e.currentTarget.value);
            }}
            className="w-15 rounded-md border border-[#C6BBA8] bg-[#EBE5DC] px-2 py-1 text-xs font-mono font-bold text-orange-800 focus:border-orange-500 focus:outline-none"
          />
          {DATA_PRESETS.map((b) => (
            <button
              key={b}
              type="button"
              onClick={() => onChange({ ...config, dataByte: b })}
              className={`hidden sm:inline-block rounded px-1.5 py-0.5 text-xs font-mono border transition ${
                config.dataByte === b
                  ? 'border-orange-500 bg-[#FDEBD6] text-orange-800 font-bold'
                  : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:border-stone-400'
              }`}
            >
              {toHex8(b)}
            </button>
          ))}
        </div>

        <span className="hidden xl:inline h-4 w-px bg-[#D2C8B8]" />

        {/* Speed mode Sm / Fm + CCR readout */}
        <div className="flex items-center gap-1">
          {(['sm', 'fm'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => onChange({ ...config, speedMode: m })}
              className={`rounded px-2 py-0.5 text-xs font-mono border transition ${
                config.speedMode === m
                  ? 'border-blue-500 bg-blue-100/80 text-blue-900 font-bold'
                  : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:border-stone-400'
              }`}
            >
              {m === 'sm' ? 'Sm 100k' : 'Fm 400k'}
            </button>
          ))}
          <span className="hidden 2xl:inline-flex items-center gap-1 rounded-md border border-blue-300 bg-blue-100/75 px-2 py-0.5 text-xs font-mono font-semibold text-blue-800">
            <Zap className="h-3.5 w-3.5" />
            CCR={toHex16(ccrInfo.ccrReg)}
          </span>
        </div>
      </div>

      {/* Right: Scenario selector & IRQ enable */}
      <div className="flex flex-wrap items-center gap-1.5">
        <AlertTriangle
          className={`h-4 w-4 ${
            config.scenario === 'nack' || config.scenario === 'arlo'
              ? 'text-rose-700'
              : config.scenario === 'stretch'
                ? 'text-violet-700'
                : 'text-stone-500'
          }`}
        />
        {SCENARIO_OPTIONS.map((opt) => {
          const active = config.scenario === opt.id;
          let activeClass = 'border-rose-500 bg-rose-100 text-rose-800';
          if (opt.id === 'normal') activeClass = 'border-emerald-600 bg-emerald-100 text-emerald-800';
          if (opt.id === 'stretch') activeClass = 'border-violet-500 bg-violet-100 text-violet-900';

          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChange({ ...config, scenario: opt.id })}
              className={`rounded px-2 py-0.5 text-xs font-semibold border transition ${
                active
                  ? activeClass
                  : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:text-stone-950'
              }`}
            >
              {locale === 'vi' ? opt.labelVi : opt.labelEn}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => onChange({ ...config, eventIrqEnable: !config.eventIrqEnable })}
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-mono font-semibold transition ${
            config.eventIrqEnable
              ? 'border-amber-500 bg-amber-100 text-amber-900'
              : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-500 hover:text-stone-800'
          }`}
          title="CR2.ITEVTEN / ITERREN / ITBUFEN"
        >
          <Bell className="h-3.5 w-3.5" />
          IE={config.eventIrqEnable ? '1' : '0'}
        </button>
      </div>
    </section>
  );
}
