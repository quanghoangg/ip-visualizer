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
  { id: 'none', labelVi: 'Bình thường', labelEn: 'Normal' },
  { id: 'parity_noise', labelVi: 'Nhiễu (PE)', labelEn: 'Noise (PE)' },
  { id: 'baud_mismatch', labelVi: 'Lệch Baud (FE)', labelEn: 'Baud Drift (FE)' },
  { id: 'overrun', labelVi: 'Tràn đệm (ORE)', labelEn: 'Overrun (ORE)' },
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
    <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-3 flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-cyan-300 pr-2 border-r border-slate-800">
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>{locale === 'vi' ? 'Cấu hình UART' : 'UART Config'}</span>
        </div>

        {/* TX Byte */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-slate-400">TX Byte:</span>
          <input
            type="text"
            defaultValue={toHex8(config.txByte)}
            key={config.txByte}
            onBlur={(e) => handleHexInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleHexInput(e.currentTarget.value);
            }}
            className="w-16 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs font-mono text-cyan-200 focus:border-cyan-400 focus:outline-none"
            title={locale === 'vi' ? 'Nhập mã hex (vd: 0x41) rồi nhấn Enter' : 'Enter hex byte (e.g., 0x41) and press Enter'}
          />
          <span className="text-[10px] font-mono text-slate-400 hidden sm:inline">
            ({formatAscii(config.txByte)})
          </span>
          <div className="flex items-center gap-1">
            {BYTE_PRESETS.map((p) => (
              <button
                key={p.value}
                type="button"
                onClick={() => onChange({ ...config, txByte: p.value })}
                className={`rounded px-1.5 py-0.5 text-[10px] font-mono border transition ${
                  config.txByte === p.value
                    ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
                    : 'border-slate-700 bg-slate-950/70 text-slate-400 hover:text-white'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Frame format */}
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-slate-400">{locale === 'vi' ? 'Khung:' : 'Frame:'}</span>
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
                  className={`rounded px-2 py-0.5 text-[11px] font-mono border transition ${
                    active
                      ? 'border-violet-400/60 bg-violet-500/20 text-violet-200'
                      : 'border-slate-700 bg-slate-950/70 text-slate-400 hover:text-white'
                  }`}
                >
                  {fp.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Baudrate + live BRR readout */}
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-slate-400">Baud:</span>
          <select
            value={config.baudRate}
            onChange={(e) => onChange({ ...config, baudRate: Number(e.target.value) as UartBaud })}
            className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs font-mono text-slate-200 focus:border-cyan-400 focus:outline-none"
          >
            {BAUD_OPTIONS.map((b) => (
              <option key={b} value={b}>
                {b} bps
              </option>
            ))}
          </select>
          <span className="hidden xl:inline-flex items-center gap-1 rounded-md border border-blue-500/30 bg-blue-500/10 px-2 py-0.5 text-[10px] font-mono text-blue-200">
            <Zap className="h-3 w-3" />
            PCLK 16MHz → BRR={toHex16(brrInfo.brr)}
          </span>
        </div>
      </div>

      {/* Right side: Fault injection & IRQ toggle */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5">
          <AlertTriangle className={`h-3.5 w-3.5 ${config.fault !== 'none' ? 'text-rose-400' : 'text-slate-500'}`} />
          <div className="flex items-center gap-1">
            {FAULT_OPTIONS.map((f) => {
              const active = config.fault === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => onChange({ ...config, fault: f.id })}
                  className={`rounded px-2 py-1 text-[11px] font-medium border transition ${
                    active
                      ? f.id === 'none'
                        ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                        : 'border-rose-400/70 bg-rose-500/20 text-rose-200'
                      : 'border-slate-700 bg-slate-950/70 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {locale === 'vi' ? f.labelVi : f.labelEn}
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onChange({ ...config, rxneInterruptEnable: !config.rxneInterruptEnable })}
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-mono transition ${
            config.rxneInterruptEnable
              ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
              : 'border-slate-700 bg-slate-950/70 text-slate-500 hover:text-slate-300'
          }`}
          title="CR1.RXNEIE"
        >
          <Bell className="h-3 w-3" />
          RXNEIE={config.rxneInterruptEnable ? '1' : '0'}
        </button>

        {config.fault === 'parity_noise' && config.parity === 'none' && effectiveParity === 'even' && (
          <span className="text-[10px] font-mono text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded px-1.5 py-0.5">
            {locale === 'vi' ? 'Tự bật Parity Even' : 'Auto Even Parity'}
          </span>
        )}
      </div>
    </section>
  );
}
