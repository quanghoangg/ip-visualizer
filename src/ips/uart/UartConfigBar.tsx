import { AlertTriangle, Bell, SlidersHorizontal, Zap } from 'lucide-react';
import type { Locale } from '../../platform/i18n';
import { formatAscii, toHex16, toHex8, type BrrResult } from './registers';
import type { UartBaud, UartFault, UartParity, UartSimConfig } from './simulator';

interface UartConfigBarProps {
  config: UartSimConfig;
  effectiveParity: UartParity;
  brrInfo: BrrResult;
  locale: Locale;
  onChange: (next: UartSimConfig) => void;
}

const BYTE_PRESETS = [
  { label: "'A'", value: 0x41 },
  { label: "'U'", value: 0x55 },
  { label: '0xA5', value: 0xa5 },
  { label: '0x3C', value: 0x3c },
];

const FRAME_PRESETS: Array<{ label: string; dataBits: 7 | 8; parity: UartParity; stopBits: 1 | 2 }> = [
  { label: '8N1', dataBits: 8, parity: 'none', stopBits: 1 },
  { label: '8E1', dataBits: 8, parity: 'even', stopBits: 1 },
  { label: '8O1', dataBits: 8, parity: 'odd', stopBits: 1 },
  { label: '7E2', dataBits: 7, parity: 'even', stopBits: 2 },
];

const BAUD_OPTIONS: UartBaud[] = [9600, 19200, 38400, 57600, 115200];

const FAULT_OPTIONS: Array<{ id: UartFault; labelVi: string; labelEn: string }> = [
  { id: 'none', labelVi: 'Chuẩn', labelEn: 'Normal' },
  { id: 'parity_noise', labelVi: 'Nhiễu (PE)', labelEn: 'Noise (PE)' },
  { id: 'baud_mismatch', labelVi: 'Lệch (FE)', labelEn: 'Drift (FE)' },
  { id: 'overrun', labelVi: 'Tràn (ORE)', labelEn: 'ORE' },
];

export function UartConfigBar({
  config,
  effectiveParity,
  brrInfo,
  locale,
  onChange,
}: UartConfigBarProps) {
  const handleHexInput = (raw: string) => {
    const cleaned = raw.trim().replace(/^0x/i, '');
    if (cleaned.length === 0) return;
    if (cleaned.length === 1 && !/[0-9a-fA-F]/.test(cleaned)) {
      onChange({ ...config, txByte: cleaned.charCodeAt(0) & 0xff });
      return;
    }
    const parsed = parseInt(cleaned, 16);
    if (!Number.isNaN(parsed)) {
      onChange({ ...config, txByte: parsed & 0xff });
    }
  };

  return (
    <section className="rounded-xl border border-[#D2C8B8] bg-[#F3EFE8] px-3.5 py-2.5 shadow-xs flex flex-wrap items-center justify-between gap-2.5">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-1.5 text-[13px] font-bold text-orange-800 pr-2.5 border-r border-[#D2C8B8]">
          <SlidersHorizontal className="h-4 w-4" />
          <span>{locale === 'vi' ? 'Cấu hình' : 'Config'}</span>
        </div>

        {/* TX Byte */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-stone-600">TX:</span>
          <input
            type="text"
            defaultValue={toHex8(config.txByte)}
            key={config.txByte}
            onBlur={(e) => handleHexInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleHexInput(e.currentTarget.value);
            }}
            className="w-16 rounded-md border border-[#C6BBA8] bg-[#EBE5DC] px-2 py-1 text-[13px] font-mono font-bold text-orange-800 focus:border-orange-500 focus:outline-none"
            title={locale === 'vi' ? 'Nhập mã hex (vd: 0x41) rồi nhấn Enter' : 'Enter hex byte (e.g., 0x41) and press Enter'}
          />
          <span className="text-xs font-mono text-stone-600 hidden sm:inline mr-0.5">
            {formatAscii(config.txByte)}
          </span>
          {BYTE_PRESETS.map((p) => (
            <button
              key={p.value}
              type="button"
              onClick={() => onChange({ ...config, txByte: p.value })}
              className={`rounded px-2 py-0.5 text-xs font-mono border transition ${
                config.txByte === p.value
                  ? 'border-orange-500 bg-[#FDEBD6] text-orange-800 font-bold'
                  : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:border-stone-400 hover:text-stone-950'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <span className="hidden lg:inline h-4 w-px bg-[#D2C8B8]" />

        {/* Frame format */}
        <div className="flex items-center gap-1">
          {FRAME_PRESETS.map((fp) => {
            const active =
              config.dataBits === fp.dataBits &&
              config.parity === fp.parity &&
              config.stopBits === fp.stopBits;
            return (
              <button
                key={fp.label}
                type="button"
                onClick={() =>
                  onChange({
                    ...config,
                    dataBits: fp.dataBits,
                    parity: fp.parity,
                    stopBits: fp.stopBits,
                  })
                }
                className={`rounded px-2 py-0.5 text-xs font-mono border transition ${
                  active
                    ? 'border-orange-500 bg-[#FDEBD6] text-orange-800 font-bold'
                    : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:border-stone-400 hover:text-stone-950'
                }`}
              >
                {fp.label}
              </button>
            );
          })}
        </div>

        <span className="hidden lg:inline h-4 w-px bg-[#D2C8B8]" />

        {/* Baudrate + BRR readout */}
        <div className="flex items-center gap-1.5">
          <select
            value={config.baudRate}
            onChange={(e) => onChange({ ...config, baudRate: Number(e.target.value) as UartBaud })}
            className="rounded-md border border-[#C6BBA8] bg-[#EBE5DC] px-2 py-1 text-xs font-mono font-semibold text-stone-800 focus:border-orange-500 focus:outline-none"
          >
            {BAUD_OPTIONS.map((b) => (
              <option key={b} value={b}>
                {b} bps
              </option>
            ))}
          </select>
          <span className="hidden 2xl:inline-flex items-center gap-1 rounded-md border border-blue-300 bg-blue-100/75 px-2 py-0.5 text-xs font-mono font-semibold text-blue-800">
            <Zap className="h-3.5 w-3.5" />
            BRR={toHex16(brrInfo.brr)}
          </span>
        </div>
      </div>

      {/* Right: Fault injection & IRQ toggle */}
      <div className="flex flex-wrap items-center gap-1.5">
        <AlertTriangle
          className={`h-4 w-4 ${config.fault !== 'none' ? 'text-rose-700' : 'text-stone-500'}`}
        />
        {FAULT_OPTIONS.map((f) => {
          const active = config.fault === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => onChange({ ...config, fault: f.id })}
              className={`rounded px-2 py-0.5 text-xs font-semibold border transition ${
                active
                  ? f.id === 'none'
                    ? 'border-emerald-600 bg-emerald-100 text-emerald-800'
                    : 'border-rose-500 bg-rose-100 text-rose-800'
                  : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:text-stone-950'
              }`}
            >
              {locale === 'vi' ? f.labelVi : f.labelEn}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => onChange({ ...config, rxneInterruptEnable: !config.rxneInterruptEnable })}
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-mono font-semibold transition ${
            config.rxneInterruptEnable
              ? 'border-amber-500 bg-amber-100 text-amber-900'
              : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-500 hover:text-stone-800'
          }`}
          title="CR1.RXNEIE"
        >
          <Bell className="h-3.5 w-3.5" />
          IE={config.rxneInterruptEnable ? '1' : '0'}
        </button>

        {config.fault === 'parity_noise' && config.parity === 'none' && effectiveParity === 'even' && (
          <span className="text-[11px] font-mono font-bold text-rose-800 bg-rose-100 border border-rose-300 rounded px-1.5 py-0.5">
            {locale === 'vi' ? 'Auto Even' : 'Auto Even'}
          </span>
        )}
      </div>
    </section>
  );
}
