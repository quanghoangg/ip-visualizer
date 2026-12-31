import { useState } from 'react';
import { Code2, Cpu, Eye, FileCode2, ListOrdered, Lock } from 'lucide-react';
import { tr, type Locale } from '../../platform/i18n';
import type { SimEvent } from '../../platform/types';
import { C_DRIVER_CODE, FLASH_HDL_MODULES } from './hdl';
import type { FlashHdlModuleId } from './ports';
import type { FlashSnapshot } from './simulator';

export type CodeTabId = 'sv' | 'c' | 'events';

interface FlashCodePanelProps {
  snapshot: FlashSnapshot;
  events: SimEvent[];
  locale: Locale;
  activeTab: CodeTabId;
  activeSvModule: FlashHdlModuleId;
  autoFollowSv: boolean;
  embedded?: boolean;
  eventsOnly?: boolean;
  onChangeTab: (tab: CodeTabId) => void;
  onChangeSvModule: (mod: FlashHdlModuleId) => void;
  onToggleAutoFollowSv: () => void;
  onSeek: (tick: number) => void;
}

const SV_ORDER: FlashHdlModuleId[] = [
  'flash_top',
  'flash_regs',
  'flash_unlock_fsm',
  'flash_prog_fsm',
  'flash_array_model',
];

export function FlashCodePanel({
  snapshot,
  events,
  locale,
  activeTab,
  activeSvModule,
  autoFollowSv,
  embedded = false,
  eventsOnly = false,
  onChangeTab,
  onChangeSvModule,
  onToggleAutoFollowSv,
  onSeek,
}: FlashCodePanelProps) {
  const [autoFollowC, setAutoFollowC] = useState(true);

  const effectiveTab: CodeTabId = eventsOnly ? 'events' : activeTab;
  const displayedSvId = autoFollowSv ? snapshot.hdlFocus.moduleId : activeSvModule;
  const svModule = FLASH_HDL_MODULES[displayedSvId];
  const svLines = svModule.code.split('\n');
  const svHighlight =
    snapshot.hdlFocus.moduleId === displayedSvId ? snapshot.hdlFocus.range : null;

  const cLines = C_DRIVER_CODE.split('\n');
  const cHighlight = autoFollowC ? snapshot.cDriverRange : null;

  const wrapperClass = embedded
    ? 'flex flex-col bg-[#F3EFE8]'
    : 'rounded-xl border border-[#D2C8B8] bg-[#F3EFE8] shadow-xs overflow-hidden';

  return (
    <section className={wrapperClass}>
      {/* Sub-header toolbar */}
      {!eventsOnly && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D2C8B8] px-3.5 py-2 bg-[#EBE5DC]">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onChangeTab('sv')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[13px] font-medium border transition ${
                effectiveTab === 'sv'
                  ? 'border-orange-400 bg-[#FDEBD6] text-orange-900 font-semibold'
                  : 'border-transparent text-stone-700 hover:text-stone-950 hover:bg-[#E5DFD4]'
              }`}
            >
              <FileCode2 className="h-4 w-4" />
              SystemVerilog (.sv)
            </button>

            <button
              type="button"
              onClick={() => onChangeTab('c')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[13px] font-medium border transition ${
                effectiveTab === 'c'
                  ? 'border-blue-400 bg-blue-100/80 text-blue-900 font-semibold'
                  : 'border-transparent text-stone-700 hover:text-stone-950 hover:bg-[#E5DFD4]'
              }`}
            >
              <Code2 className="h-4 w-4" />
              C Driver
            </button>

            {!embedded && (
              <button
                type="button"
                onClick={() => onChangeTab('events')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[13px] font-medium border transition ${
                  effectiveTab === 'events'
                    ? 'border-emerald-500 bg-emerald-100/80 text-emerald-900 font-semibold'
                    : 'border-transparent text-stone-700 hover:text-stone-950 hover:bg-[#E5DFD4]'
                }`}
              >
                <ListOrdered className="h-4 w-4" />
                {locale === 'vi'
                  ? `Nhật ký (${events.length})`
                  : `Events (${events.length})`}
              </button>
            )}
          </div>

          {effectiveTab === 'sv' && (
            <button
              type="button"
              onClick={onToggleAutoFollowSv}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-mono font-semibold transition ${
                autoFollowSv
                  ? 'border-orange-400 bg-[#FDEBD6] text-orange-800'
                  : 'border-[#C9BFAE] bg-[#F3EFE8] text-stone-600 hover:text-stone-900'
              }`}
            >
              {autoFollowSv ? <Eye className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
              {autoFollowSv
                ? locale === 'vi'
                  ? 'Tự bám'
                  : 'Auto'
                : locale === 'vi'
                  ? 'Giữ file'
                  : 'Pinned'}
            </button>
          )}

          {effectiveTab === 'c' && (
            <button
              type="button"
              onClick={() => setAutoFollowC((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-mono font-semibold transition ${
                autoFollowC
                  ? 'border-blue-400 bg-blue-100/80 text-blue-800'
                  : 'border-[#C9BFAE] bg-[#F3EFE8] text-stone-600 hover:text-stone-900'
              }`}
            >
              {autoFollowC ? <Eye className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
              {autoFollowC
                ? locale === 'vi'
                  ? 'Tự highlight'
                  : 'Auto'
                : locale === 'vi'
                  ? 'Tĩnh'
                  : 'Static'}
            </button>
          )}
        </div>
      )}

      {/* SV Sub-tabs */}
      {effectiveTab === 'sv' && (
        <div className="flex items-center gap-1.5 px-3 py-2 border-b border-[#D2C8B8] bg-[#F3EFE8] overflow-x-auto">
          {SV_ORDER.map((modId) => {
            const mod = FLASH_HDL_MODULES[modId];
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
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-mono whitespace-nowrap transition ${
                  isActive
                    ? 'border-orange-500 bg-[#FDEBD6] text-orange-900 font-bold'
                    : 'border-[#D2C8B8] bg-[#EBE5DC] text-stone-700 hover:text-stone-950'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    isSimHere ? 'bg-orange-600 active-pulse' : 'bg-stone-400'
                  }`}
                />
                {mod.fileName}
              </button>
            );
          })}
        </div>
      )}

      {/* Code / Event Body */}
      <div
        className={`${
          embedded ? 'max-h-[610px]' : 'max-h-[420px]'
        } overflow-auto bg-[#EBE5DC] font-mono text-[13.5px] leading-[1.65]`}
      >
        {effectiveTab === 'sv' && (
          <table className="w-full border-collapse">
            <tbody>
              {svLines.map((line, i) => {
                const lineNum = i + 1;
                const isHl =
                  svHighlight && lineNum >= svHighlight.start && lineNum <= svHighlight.end;
                return (
                  <tr
                    key={lineNum}
                    className={
                      isHl
                        ? 'bg-[#FDEBD6] border-l-[3px] border-l-orange-600'
                        : 'hover:bg-[#E2DBD0] border-l-[3px] border-l-transparent'
                    }
                  >
                    <td className="select-none text-right px-3 py-0 text-stone-500 w-10 align-top">
                      {lineNum}
                    </td>
                    <td
                      className={`pr-4 whitespace-pre ${
                        isHl ? 'text-stone-950 font-semibold' : 'text-stone-900'
                      }`}
                    >
                      {line || ' '}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {effectiveTab === 'c' && (
          <table className="w-full border-collapse">
            <tbody>
              {cLines.map((line, i) => {
                const lineNum = i + 1;
                const isHl =
                  cHighlight && lineNum >= cHighlight.start && lineNum <= cHighlight.end;
                return (
                  <tr
                    key={lineNum}
                    className={
                      isHl
                        ? 'bg-blue-200/70 border-l-[3px] border-l-blue-600'
                        : 'hover:bg-[#E2DBD0] border-l-[3px] border-l-transparent'
                    }
                  >
                    <td className="select-none text-right px-3 py-0 text-stone-500 w-10 align-top">
                      {lineNum}
                    </td>
                    <td
                      className={`pr-4 whitespace-pre ${
                        isHl ? 'text-stone-950 font-semibold' : 'text-stone-900'
                      }`}
                    >
                      {line || ' '}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {effectiveTab === 'events' && (
          <div className="divide-y divide-[#D2C8B8] font-sans bg-[#F3EFE8]">
            {events.map((ev) => {
              const isCurrent = Math.abs(snapshot.tick - ev.tick) <= 1;
              return (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => onSeek(ev.tick)}
                  className={`w-full text-left px-4 py-3 flex items-start justify-between gap-2.5 transition ${
                    isCurrent
                      ? 'bg-[#FDEBD6] border-l-[3px] border-l-orange-600'
                      : 'hover:bg-[#EBE5DC] border-l-[3px] border-l-transparent'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="font-mono text-xs font-bold rounded border border-orange-300 bg-[#FDEBD6] px-2 py-0.5 text-orange-800 shrink-0">
                      T={ev.tick}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[13px] font-bold text-stone-900">
                          {tr(ev.shortLabel, locale)}
                        </span>
                        {ev.register && (
                          <span className="font-mono text-[11px] rounded bg-[#E5DFD4] border border-[#C9BFAE] px-1.5 py-0.5 text-stone-800 flex items-center gap-1">
                            <Cpu className="h-3 w-3" />
                            {ev.register}
                          </span>
                        )}
                        {ev.delta && (
                          <span className="font-mono text-[11px] font-bold text-emerald-800">
                            {ev.delta}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-stone-700 mt-0.5 leading-snug">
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
