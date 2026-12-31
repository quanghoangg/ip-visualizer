import { useState } from 'react';
import { Code2, Cpu, Eye, FileCode2, ListOrdered, Lock } from 'lucide-react';
import { tr, type Locale } from '../../platform/i18n';
import type { SimEvent } from '../../platform/types';
import { C_DRIVER_CODE, UART_HDL_MODULES } from './hdl';
import type { UartHdlModuleId } from './ports';
import type { UartSnapshot } from './simulator';

export type CodeTabId = 'sv' | 'c' | 'events';

interface UartCodePanelProps {
  snapshot: UartSnapshot;
  events: SimEvent[];
  locale: Locale;
  activeTab: CodeTabId;
  activeSvModule: UartHdlModuleId;
  autoFollowSv: boolean;
  onChangeTab: (tab: CodeTabId) => void;
  onChangeSvModule: (mod: UartHdlModuleId) => void;
  onToggleAutoFollowSv: () => void;
  onSeek: (tick: number) => void;
}

const SV_ORDER: UartHdlModuleId[] = [
  'uart_top',
  'uart_regs',
  'baud_gen',
  'uart_tx',
  'uart_rx',
];

export function UartCodePanel({
  snapshot,
  events,
  locale,
  activeTab,
  activeSvModule,
  autoFollowSv,
  onChangeTab,
  onChangeSvModule,
  onToggleAutoFollowSv,
  onSeek,
}: UartCodePanelProps) {
  const [autoFollowC, setAutoFollowC] = useState(true);

  const displayedSvId = autoFollowSv ? snapshot.hdlFocus.moduleId : activeSvModule;
  const svModule = UART_HDL_MODULES[displayedSvId];
  const svLines = svModule.code.split('\n');
  const svHighlight =
    snapshot.hdlFocus.moduleId === displayedSvId ? snapshot.hdlFocus.range : null;

  const cLines = C_DRIVER_CODE.split('\n');
  const cHighlight = autoFollowC ? snapshot.cDriverRange : null;

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/80 overflow-hidden">
      {/* Top tab bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3 py-2 bg-slate-950/60">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onChangeTab('sv')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium border transition ${
              activeTab === 'sv'
                ? 'border-cyan-400/60 bg-cyan-500/15 text-cyan-200'
                : 'border-transparent text-slate-400 hover:text-white hover:bg-slate-800/70'
            }`}
          >
            <FileCode2 className="h-3.5 w-3.5" />
            SystemVerilog (.sv)
          </button>

          <button
            type="button"
            onClick={() => onChangeTab('c')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium border transition ${
              activeTab === 'c'
                ? 'border-blue-400/60 bg-blue-500/15 text-blue-200'
                : 'border-transparent text-slate-400 hover:text-white hover:bg-slate-800/70'
            }`}
          >
            <Code2 className="h-3.5 w-3.5" />
            {locale === 'vi' ? 'C Driver & Struct' : 'C Driver & Struct'}
          </button>

          <button
            type="button"
            onClick={() => onChangeTab('events')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium border transition ${
              activeTab === 'events'
                ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200'
                : 'border-transparent text-slate-400 hover:text-white hover:bg-slate-800/70'
            }`}
          >
            <ListOrdered className="h-3.5 w-3.5" />
            {locale === 'vi' ? `Nhật ký sự kiện (${events.length})` : `Event Trace (${events.length})`}
          </button>
        </div>

        {activeTab === 'sv' && (
          <button
            type="button"
            onClick={onToggleAutoFollowSv}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-mono transition ${
              autoFollowSv
                ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200'
                : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
            }`}
          >
            {autoFollowSv ? <Eye className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
            {autoFollowSv
              ? locale === 'vi'
                ? 'Tự chuyển module'
                : 'Auto-follow module'
              : locale === 'vi'
                ? 'Giữ module'
                : 'Pinned module'}
          </button>
        )}

        {activeTab === 'c' && (
          <button
            type="button"
            onClick={() => setAutoFollowC((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-mono transition ${
              autoFollowC
                ? 'border-blue-400/50 bg-blue-500/15 text-blue-200'
                : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
            }`}
          >
            {autoFollowC ? <Eye className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
            {autoFollowC
              ? locale === 'vi'
                ? 'Tự highlight'
                : 'Auto-highlight'
              : locale === 'vi'
                ? 'Tắt highlight'
                : 'Static'}
          </button>
        )}
      </div>

      {/* SV Sub-tabs */}
      {activeTab === 'sv' && (
        <div className="flex items-center gap-1.5 px-3 py-2 border-b border-slate-800/80 bg-slate-950/30 overflow-x-auto">
          {SV_ORDER.map((modId) => {
            const mod = UART_HDL_MODULES[modId];
            const isActive = displayedSvId === modId;
            const isSimHere = snapshot.hdlFocus.moduleId === modId;
            return (
              <button
                key={modId}
                type="button"
                onClick={() => {
                  if (autoFollowSv) onToggleAutoFollowSv();
                  onChangeSvModule(modId);
                }}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-mono whitespace-nowrap transition ${
                  isActive
                    ? 'border-cyan-400/60 bg-cyan-500/15 text-cyan-200'
                    : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isSimHere ? 'bg-cyan-400 active-pulse' : 'bg-slate-700'
                  }`}
                />
                {mod.fileName}
              </button>
            );
          })}
        </div>
      )}

      {/* Body */}
      <div className="max-h-[380px] overflow-auto bg-slate-950 font-mono text-[11.5px] leading-5">
        {activeTab === 'sv' && (
          <table className="w-full border-collapse">
            <tbody>
              {svLines.map((line, i) => {
                const lineNum = i + 1;
                const isHl = svHighlight && lineNum >= svHighlight.start && lineNum <= svHighlight.end;
                return (
                  <tr
                    key={lineNum}
                    className={
                      isHl
                        ? 'bg-cyan-500/15 border-l-2 border-l-cyan-400'
                        : 'hover:bg-slate-900/60 border-l-2 border-l-transparent'
                    }
                  >
                    <td className="select-none text-right px-3 py-0 text-slate-600 w-10 align-top">
                      {lineNum}
                    </td>
                    <td className={`pr-4 whitespace-pre ${isHl ? 'text-cyan-100' : 'text-slate-300'}`}>
                      {line || ' '}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {activeTab === 'c' && (
          <table className="w-full border-collapse">
            <tbody>
              {cLines.map((line, i) => {
                const lineNum = i + 1;
                const isHl = cHighlight && lineNum >= cHighlight.start && lineNum <= cHighlight.end;
                return (
                  <tr
                    key={lineNum}
                    className={
                      isHl
                        ? 'bg-blue-500/18 border-l-2 border-l-blue-400'
                        : 'hover:bg-slate-900/60 border-l-2 border-l-transparent'
                    }
                  >
                    <td className="select-none text-right px-3 py-0 text-slate-600 w-10 align-top">
                      {lineNum}
                    </td>
                    <td className={`pr-4 whitespace-pre ${isHl ? 'text-blue-100' : 'text-slate-300'}`}>
                      {line || ' '}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {activeTab === 'events' && (
          <div className="divide-y divide-slate-800/80 font-sans">
            {events.map((ev) => {
              const isCurrent = Math.abs(snapshot.tick - ev.tick) <= 2;
              return (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => onSeek(ev.tick)}
                  className={`w-full text-left px-4 py-2.5 flex items-start justify-between gap-3 transition ${
                    isCurrent ? 'bg-cyan-500/12' : 'hover:bg-slate-900/80'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="font-mono text-[11px] rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-cyan-300 shrink-0">
                      T={ev.tick}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-white">
                          {tr(ev.shortLabel, locale)}
                        </span>
                        {ev.register && (
                          <span className="font-mono text-[10px] rounded bg-slate-800 px-1.5 py-0.5 text-slate-300 flex items-center gap-1">
                            <Cpu className="h-2.5 w-2.5" />
                            {ev.register}
                          </span>
                        )}
                        {ev.delta && (
                          <span className="font-mono text-[10px] text-emerald-300">
                            {ev.delta}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5 leading-snug">
                        {tr(ev.description, locale)}
                      </p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
