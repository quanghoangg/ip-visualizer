import { useState } from 'react';
import { ArrowUpRight, CircuitBoard, Cpu, Zap } from 'lucide-react';
import { tr, type Locale } from '../../platform/i18n';
import { UART_BLOCKS, type UartBlockId, type UartHdlModuleId } from './ports';
import { toHex16, toHex8, UART_SR_FE, UART_SR_ORE, UART_SR_PE } from './registers';
import type { UartSnapshot, UartWireId } from './simulator';

interface UartRtlDiagramProps {
  snapshot: UartSnapshot;
  dataBits: 7 | 8;
  locale: Locale;
  onJumpToHdl: (moduleId: UartHdlModuleId) => void;
}

const STATE_SHORT: Record<string, string> = {
  ST_IDLE: 'IDLE',
  ST_START: 'START',
  ST_DATA: 'DATA',
  ST_PARITY: 'PARITY',
  ST_STOP: 'STOP',
};

export function UartRtlDiagram({
  snapshot,
  dataBits,
  locale,
  onJumpToHdl,
}: UartRtlDiagramProps) {
  const [selectedBlock, setSelectedBlock] = useState<UartBlockId>('uart_tx');

  const isActive = (w: UartWireId) => snapshot.activeWires.includes(w);
  const blockDef = UART_BLOCKS[selectedBlock];

  const txShiftBits = Array.from({ length: dataBits }, (_, idx) => {
    const bitPos = dataBits - 1 - idx;
    return (snapshot.tx.shiftReg >>> bitPos) & 1;
  });

  const rxShiftBits = Array.from({ length: dataBits }, (_, idx) => {
    const bitPos = dataBits - 1 - idx;
    return (snapshot.rx.shiftReg >>> bitPos) & 1;
  });

  const hasFe = (snapshot.regs.SR & UART_SR_FE) !== 0;
  const hasPe = (snapshot.regs.SR & UART_SR_PE) !== 0;
  const hasOre = (snapshot.regs.SR & UART_SR_ORE) !== 0;

  const wireClass = (active: boolean, reverse = false) =>
    active ? (reverse ? 'wire-flow-reverse' : 'wire-flow') : '';

  const blockOutline = (id: UartBlockId, accent = '#22d3ee') =>
    selectedBlock === id ? accent : '#334155';

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/80 flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3.5 py-2.5 bg-slate-950/50">
        <div className="flex items-center gap-2">
          <CircuitBoard className="h-4 w-4 text-cyan-400" />
          <h2 className="text-xs sm:text-sm font-semibold text-white">
            {locale === 'vi'
              ? 'Sơ Đồ Kiến Trúc RTL & Chuyển Động Dữ Liệu (uart_top.sv)'
              : 'Internal RTL Block Diagram & Live Dataflow (uart_top.sv)'}
          </h2>
        </div>
        <span className="text-[10px] font-mono text-slate-400">
          {locale === 'vi'
            ? 'Nhấp vào từng khối để xem cổng I/O'
            : 'Click any block to inspect I/O ports'}
        </span>
      </div>

      {/* Interactive SVG Diagram */}
      <div className="p-2.5 bg-slate-950/40 overflow-x-auto">
        <svg
          viewBox="0 0 1120 530"
          className="w-full min-w-[760px] h-auto select-none"
          role="img"
          aria-label="UART Internal RTL Block Diagram"
        >
          <defs>
            <marker
              id="arrowCyan"
              markerWidth="8"
              markerHeight="8"
              refX="6"
              refY="3"
              orient="auto"
            >
              <path d="M0,0 L0,6 L6,3 z" fill="#22d3ee" />
            </marker>
            <marker
              id="arrowBlue"
              markerWidth="8"
              markerHeight="8"
              refX="6"
              refY="3"
              orient="auto"
            >
              <path d="M0,0 L0,6 L6,3 z" fill="#60a5fa" />
            </marker>
            <marker
              id="arrowEmerald"
              markerWidth="8"
              markerHeight="8"
              refX="6"
              refY="3"
              orient="auto"
            >
              <path d="M0,0 L0,6 L6,3 z" fill="#34d399" />
            </marker>
            <marker
              id="arrowAmber"
              markerWidth="8"
              markerHeight="8"
              refX="6"
              refY="3"
              orient="auto"
            >
              <path d="M0,0 L0,6 L6,3 z" fill="#fbbf24" />
            </marker>
            <marker
              id="arrowRose"
              markerWidth="8"
              markerHeight="8"
              refX="6"
              refY="3"
              orient="auto"
            >
              <path d="M0,0 L0,6 L6,3 z" fill="#fb7185" />
            </marker>
            <marker
              id="arrowSlate"
              markerWidth="7"
              markerHeight="7"
              refX="5"
              refY="3"
              orient="auto"
            >
              <path d="M0,0 L0,6 L5,3 z" fill="#475569" />
            </marker>
          </defs>

          {/* Outer module boundary: uart_top */}
          <rect
            x="195"
            y="20"
            width="750"
            height="490"
            rx="16"
            fill="#0b1120"
            fillOpacity="0.8"
            stroke="#334155"
            strokeWidth="1.5"
            strokeDasharray="8 6"
          />
          <text
            x="215"
            y="43"
            fill="#64748b"
            fontSize="12"
            fontFamily="JetBrains Mono, monospace"
            fontWeight="600"
          >
            module uart_top (pclk_i, presetn_i, APB, tx_o, rx_i, irq_o)
          </text>

          {/* ====== WIRES ====== */}

          {/* APB write bus: CPU -> uart_regs */}
          <path
            d="M 160 190 L 230 190"
            stroke={isActive('apb_bus') ? '#60a5fa' : '#334155'}
            strokeWidth={isActive('apb_bus') ? 3.5 : 2}
            className={wireClass(isActive('apb_bus'))}
            markerEnd={isActive('apb_bus') ? 'url(#arrowBlue)' : 'url(#arrowSlate)'}
          />
          <text x="195" y="180" textAnchor="middle" fill="#93c5fd" fontSize="9.5" fontFamily="JetBrains Mono">
            pwdata/addr
          </text>

          {/* APB read bus: uart_regs -> CPU */}
          <path
            d="M 230 230 L 160 230"
            stroke={isActive('apb_prdata') ? '#fbbf24' : '#334155'}
            strokeWidth={isActive('apb_prdata') ? 3.5 : 2}
            className={wireClass(isActive('apb_prdata'))}
            markerEnd={isActive('apb_prdata') ? 'url(#arrowAmber)' : 'url(#arrowSlate)'}
          />
          <text x="195" y="246" textAnchor="middle" fill="#fcd34d" fontSize="9.5" fontFamily="JetBrains Mono">
            prdata_o
          </text>

          {/* IRQ line: uart_regs -> CPU */}
          <path
            d="M 335 320 L 335 375 L 95 375 L 95 295"
            fill="none"
            stroke={isActive('irq_line') ? '#fbbf24' : '#334155'}
            strokeWidth={isActive('irq_line') ? 3 : 1.75}
            className={wireClass(isActive('irq_line'))}
            markerEnd={isActive('irq_line') ? 'url(#arrowAmber)' : 'url(#arrowSlate)'}
          />
          <rect x="135" y="363" width="84" height="20" rx="4" fill="#0f172a" stroke={isActive('irq_line') ? '#fbbf24' : '#334155'} />
          <text x="177" y="376" textAnchor="middle" fill={isActive('irq_line') ? '#fde68a' : '#64748b'} fontSize="10" fontFamily="JetBrains Mono">
            irq_o = {snapshot.irq}
          </text>

          {/* regs -> baud_gen (brr_o) */}
          <path
            d="M 335 130 L 335 100 L 505 100"
            fill="none"
            stroke={isActive('regs_to_baud') ? '#60a5fa' : '#334155'}
            strokeWidth={isActive('regs_to_baud') ? 3 : 1.75}
            className={wireClass(isActive('regs_to_baud'))}
            markerEnd={isActive('regs_to_baud') ? 'url(#arrowBlue)' : 'url(#arrowSlate)'}
          />
          <text x="415" y="92" textAnchor="middle" fill="#93c5fd" fontSize="9.5" fontFamily="JetBrains Mono">
            brr[15:0]={toHex16(snapshot.regs.BRR)}
          </text>

          {/* baud_gen -> uart_tx (tick_16x) */}
          <path
            d="M 695 95 L 775 95 L 775 130"
            fill="none"
            stroke={isActive('baud_tick') ? '#a78bfa' : '#334155'}
            strokeWidth={isActive('baud_tick') ? 2.8 : 1.5}
            className={wireClass(isActive('baud_tick'))}
            markerEnd={isActive('baud_tick') ? 'url(#arrowCyan)' : 'url(#arrowSlate)'}
          />
          <text x="772" y="88" textAnchor="middle" fill="#c4b5fd" fontSize="9.5" fontFamily="JetBrains Mono">
            tick_16x
          </text>

          {/* baud_gen -> uart_rx (tick_16x) */}
          <path
            d="M 600 120 L 600 325"
            fill="none"
            stroke={isActive('baud_tick') ? '#a78bfa' : '#334155'}
            strokeWidth={isActive('baud_tick') ? 2.5 : 1.5}
            strokeDasharray="4 4"
            className={wireClass(isActive('baud_tick'))}
            markerEnd={isActive('baud_tick') ? 'url(#arrowCyan)' : 'url(#arrowSlate)'}
          />

          {/* regs -> uart_tx (tx_data, tx_start) */}
          <path
            d="M 445 190 L 635 190"
            stroke={isActive('regs_to_tx_data') ? '#22d3ee' : '#334155'}
            strokeWidth={isActive('regs_to_tx_data') ? 3.5 : 2}
            className={wireClass(isActive('regs_to_tx_data'))}
            markerEnd={isActive('regs_to_tx_data') ? 'url(#arrowCyan)' : 'url(#arrowSlate)'}
          />
          <text x="540" y="180" textAnchor="middle" fill="#67e8f9" fontSize="9.5" fontFamily="JetBrains Mono">
            tx_data[7:0]={toHex8(snapshot.regs.TDR)}
          </text>

          <path
            d="M 445 215 L 635 215"
            stroke={isActive('regs_to_tx_start') ? '#38bdf8' : '#334155'}
            strokeWidth={isActive('regs_to_tx_start') ? 3 : 1.5}
            className={wireClass(isActive('regs_to_tx_start'))}
            markerEnd={isActive('regs_to_tx_start') ? 'url(#arrowCyan)' : 'url(#arrowSlate)'}
          />
          <text x="540" y="229" textAnchor="middle" fill="#7dd3fc" fontSize="9" fontFamily="JetBrains Mono">
            tx_start={snapshot.tx.txStart}
          </text>

          {/* uart_tx -> regs (tx_busy / tx_done) */}
          <path
            d="M 635 250 L 445 250"
            stroke={isActive('tx_to_regs_status') ? '#34d399' : '#334155'}
            strokeWidth={isActive('tx_to_regs_status') ? 3 : 1.5}
            className={wireClass(isActive('tx_to_regs_status'))}
            markerEnd={isActive('tx_to_regs_status') ? 'url(#arrowEmerald)' : 'url(#arrowSlate)'}
          />
          <text x="540" y="264" textAnchor="middle" fill="#6ee7b7" fontSize="9" fontFamily="JetBrains Mono">
            busy={snapshot.tx.busy} done={snapshot.tx.txDone}
          </text>

          {/* External Serial Loopback Wire: tx_o -> rx_i */}
          <path
            d="M 915 205 L 1035 205 L 1035 415 L 915 415"
            fill="none"
            stroke={
              snapshot.line.noiseInjected
                ? '#fb7185'
                : isActive('tx_line')
                  ? '#22d3ee'
                  : '#334155'
            }
            strokeWidth={isActive('tx_line') ? 4 : 2.5}
            className={wireClass(isActive('tx_line'))}
            markerEnd={
              snapshot.line.noiseInjected
                ? 'url(#arrowRose)'
                : isActive('tx_line')
                  ? 'url(#arrowCyan)'
                  : 'url(#arrowSlate)'
            }
          />
          <text x="975" y="196" textAnchor="middle" fill="#67e8f9" fontSize="10" fontFamily="JetBrains Mono" fontWeight="600">
            tx_o={snapshot.line.txLevel}
          </text>
          <text x="975" y="432" textAnchor="middle" fill={snapshot.line.noiseInjected ? '#fda4af' : '#6ee7b7'} fontSize="10" fontFamily="JetBrains Mono" fontWeight="600">
            rx_i={snapshot.line.rxLevel}
          </text>
          {/* Floating packet badge on serial wire */}
          <rect
            x="987"
            y="293"
            width="96"
            height="34"
            rx="8"
            fill={snapshot.line.noiseInjected ? '#4c0519' : '#082f49'}
            stroke={snapshot.line.noiseInjected ? '#fb7185' : '#22d3ee'}
            strokeWidth="1.5"
          />
          <text
            x="1035"
            y="309"
            textAnchor="middle"
            fill={snapshot.line.noiseInjected ? '#fecdd3' : '#cffafe'}
            fontSize="10.5"
            fontFamily="JetBrains Mono"
            fontWeight="700"
          >
            {snapshot.line.noiseInjected ? '⚡ ' : ''}
            {snapshot.line.bitLabel}
          </text>
          <text
            x="1035"
            y="321"
            textAnchor="middle"
            fill="#94a3b8"
            fontSize="8.5"
            fontFamily="JetBrains Mono"
          >
            Loopback Wire
          </text>

          {/* 2-FF Sync -> uart_rx */}
          <path
            d="M 760 415 L 700 415"
            stroke={isActive('rx_sync_to_rx') ? '#34d399' : '#334155'}
            strokeWidth={isActive('rx_sync_to_rx') ? 3 : 2}
            className={wireClass(isActive('rx_sync_to_rx'))}
            markerEnd={isActive('rx_sync_to_rx') ? 'url(#arrowEmerald)' : 'url(#arrowSlate)'}
          />
          <text x="730" y="405" textAnchor="middle" fill="#6ee7b7" fontSize="9" fontFamily="JetBrains Mono">
            {snapshot.rx.fallEdge ? 'FALL!' : `s=${snapshot.rx.syncFF2}`}
          </text>

          {/* uart_rx -> uart_regs (rx_data, rx_valid) */}
          <path
            d="M 480 390 L 405 390 L 405 320"
            fill="none"
            stroke={isActive('rx_to_regs_data') ? '#34d399' : '#334155'}
            strokeWidth={isActive('rx_to_regs_data') ? 3.5 : 2}
            className={wireClass(isActive('rx_to_regs_data'))}
            markerEnd={isActive('rx_to_regs_data') ? 'url(#arrowEmerald)' : 'url(#arrowSlate)'}
          />
          <text x="415" y="407" textAnchor="middle" fill="#6ee7b7" fontSize="9" fontFamily="JetBrains Mono">
            rx_data={toHex8(snapshot.rx.shiftReg)}
          </text>

          {/* uart_rx -> uart_regs (fe/pe error bus) */}
          <path
            d="M 480 440 L 380 440 L 380 320"
            fill="none"
            stroke={isActive('rx_to_regs_err') ? '#fb7185' : '#334155'}
            strokeWidth={isActive('rx_to_regs_err') ? 3 : 1.5}
            className={wireClass(isActive('rx_to_regs_err'))}
            markerEnd={isActive('rx_to_regs_err') ? 'url(#arrowRose)' : 'url(#arrowSlate)'}
          />
          <text x="415" y="456" textAnchor="middle" fill={isActive('rx_to_regs_err') ? '#fda4af' : '#64748b'} fontSize="8.5" fontFamily="JetBrains Mono">
            FE={snapshot.rx.rxFe} PE={snapshot.rx.rxPe}
          </text>

          {/* ====== BLOCKS ====== */}

          {/* 1. CPU / APB Master */}
          <g
            className="cursor-pointer"
            onClick={() => setSelectedBlock('cpu_apb')}
          >
            <rect
              x="25"
              y="145"
              width="135"
              height="150"
              rx="12"
              fill="#0f172a"
              stroke={blockOutline('cpu_apb', '#60a5fa')}
              strokeWidth={selectedBlock === 'cpu_apb' ? 2.5 : 1.5}
            />
            <text x="92" y="172" textAnchor="middle" fill="#f8fafc" fontSize="13" fontWeight="700">
              CPU / NVIC
            </text>
            <text x="92" y="188" textAnchor="middle" fill="#94a3b8" fontSize="9.5" fontFamily="JetBrains Mono">
              APB Master
            </text>
            <rect x="40" y="202" width="105" height="32" rx="6" fill="#020617" stroke="#1e293b" />
            <text x="92" y="216" textAnchor="middle" fill={snapshot.apb.active ? '#60a5fa' : '#475569'} fontSize="9.5" fontFamily="JetBrains Mono" fontWeight="600">
              {snapshot.apb.active
                ? snapshot.apb.pwrite
                  ? `WR 0x${snapshot.apb.paddr.toString(16).toUpperCase().padStart(2, '0')}`
                  : `RD 0x${snapshot.apb.paddr.toString(16).toUpperCase().padStart(2, '0')}`
                : 'APB IDLE'}
            </text>
            <text x="92" y="229" textAnchor="middle" fill="#94a3b8" fontSize="9" fontFamily="JetBrains Mono">
              {snapshot.apb.active
                ? snapshot.apb.pwrite
                  ? toHex8(snapshot.apb.pwdata)
                  : toHex8(snapshot.apb.prdata)
                : '—'}
            </text>
            <rect
              x="40"
              y="246"
              width="105"
              height="26"
              rx="6"
              fill={snapshot.irq ? '#451a03' : '#020617'}
              stroke={snapshot.irq ? '#fbbf24' : '#1e293b'}
            />
            <text x="92" y="263" textAnchor="middle" fill={snapshot.irq ? '#fde68a' : '#64748b'} fontSize="10" fontFamily="JetBrains Mono" fontWeight="600">
              IRQ: {snapshot.irq ? 'PENDING' : 'LOW'}
            </text>
          </g>

          {/* 2. baud_gen */}
          <g className="cursor-pointer" onClick={() => setSelectedBlock('baud_gen')}>
            <rect
              x="505"
              y="55"
              width="190"
              height="70"
              rx="10"
              fill="#0f172a"
              stroke={blockOutline('baud_gen', '#a78bfa')}
              strokeWidth={selectedBlock === 'baud_gen' ? 2.5 : 1.5}
            />
            <text x="600" y="77" textAnchor="middle" fill="#e9d5ff" fontSize="12" fontFamily="JetBrains Mono" fontWeight="700">
              baud_gen
            </text>
            <text x="600" y="93" textAnchor="middle" fill="#94a3b8" fontSize="9.5" fontFamily="JetBrains Mono">
              16× Fractional Divider
            </text>
            <rect x="525" y="101" width="150" height="16" rx="4" fill="#020617" stroke="#1e293b" />
            <text x="600" y="112" textAnchor="middle" fill={snapshot.baudGen.enabled ? '#c4b5fd' : '#475569'} fontSize="9" fontFamily="JetBrains Mono">
              {snapshot.baudGen.enabled ? `BRR=${toHex16(snapshot.baudGen.brr)} · ON` : 'DISABLED (UE=0)'}
            </text>
          </g>

          {/* 3. uart_regs */}
          <g className="cursor-pointer" onClick={() => setSelectedBlock('uart_regs')}>
            <rect
              x="230"
              y="130"
              width="215"
              height="190"
              rx="12"
              fill="#0f172a"
              stroke={blockOutline('uart_regs', '#38bdf8')}
              strokeWidth={selectedBlock === 'uart_regs' ? 2.5 : 1.5}
            />
            <text x="337" y="154" textAnchor="middle" fill="#e0f2fe" fontSize="13" fontFamily="JetBrains Mono" fontWeight="700">
              uart_regs
            </text>
            <text x="337" y="169" textAnchor="middle" fill="#94a3b8" fontSize="9.5" fontFamily="JetBrains Mono">
              Register Bank (0x00..0x10)
            </text>

            {/* Dual TDR/RDR inner boxes */}
            <rect x="246" y="182" width="88" height="44" rx="6" fill="#082f49" stroke="#0284c7" />
            <text x="290" y="198" textAnchor="middle" fill="#7dd3fc" fontSize="9.5" fontFamily="JetBrains Mono" fontWeight="600">
              TDR (WO)
            </text>
            <text x="290" y="216" textAnchor="middle" fill="#f8fafc" fontSize="12" fontFamily="JetBrains Mono" fontWeight="700">
              {toHex8(snapshot.regs.TDR)}
            </text>

            <rect x="342" y="182" width="88" height="44" rx="6" fill="#022c22" stroke="#059669" />
            <text x="386" y="198" textAnchor="middle" fill="#6ee7b7" fontSize="9.5" fontFamily="JetBrains Mono" fontWeight="600">
              RDR (RO)
            </text>
            <text x="386" y="216" textAnchor="middle" fill="#f8fafc" fontSize="12" fontFamily="JetBrains Mono" fontWeight="700">
              {toHex8(snapshot.regs.RDR)}
            </text>

            {/* Mini SR status row */}
            <rect x="246" y="238" width="184" height="32" rx="6" fill="#020617" stroke="#1e293b" />
            <text x="338" y="252" textAnchor="middle" fill="#94a3b8" fontSize="9" fontFamily="JetBrains Mono">
              SR={toHex8(snapshot.regs.SR)} | BRR={toHex16(snapshot.regs.BRR)}
            </text>
            <text x="338" y="264" textAnchor="middle" fill="#cbd5e1" fontSize="8.5" fontFamily="JetBrains Mono">
              TXE:{(snapshot.regs.SR >> 7) & 1} TC:{(snapshot.regs.SR >> 6) & 1} RXNE:{(snapshot.regs.SR >> 5) & 1}
            </text>

            {/* Error pill row */}
            <rect
              x="246"
              y="278"
              width="184"
              height="26"
              rx="6"
              fill={hasFe || hasPe || hasOre ? '#4c0519' : '#020617'}
              stroke={hasFe || hasPe || hasOre ? '#fb7185' : '#1e293b'}
            />
            <text
              x="338"
              y="295"
              textAnchor="middle"
              fill={hasFe || hasPe || hasOre ? '#fecdd3' : '#64748b'}
              fontSize="9.5"
              fontFamily="JetBrains Mono"
              fontWeight="600"
            >
              ORE:{hasOre ? 1 : 0} · FE:{hasFe ? 1 : 0} · PE:{hasPe ? 1 : 0}
            </text>
          </g>

          {/* 4. uart_tx */}
          <g className="cursor-pointer" onClick={() => setSelectedBlock('uart_tx')}>
            <rect
              x="635"
              y="130"
              width="280"
              height="160"
              rx="12"
              fill="#0f172a"
              stroke={blockOutline('uart_tx', '#22d3ee')}
              strokeWidth={selectedBlock === 'uart_tx' ? 2.5 : 1.5}
            />
            <text x="653" y="155" fill="#cffafe" fontSize="13" fontFamily="JetBrains Mono" fontWeight="700">
              uart_tx
            </text>
            <rect
              x="815"
              y="140"
              width="86"
              height="20"
              rx="5"
              fill={snapshot.tx.state === 'ST_IDLE' ? '#1e293b' : '#0e7490'}
            />
            <text x="858" y="154" textAnchor="middle" fill="#f8fafc" fontSize="9.5" fontFamily="JetBrains Mono" fontWeight="700">
              {STATE_SHORT[snapshot.tx.state]}
            </text>
            <text x="653" y="172" fill="#94a3b8" fontSize="9.5" fontFamily="JetBrains Mono">
              TX Shift Register (LSB → tx_o)
            </text>

            {/* Live Shift Register Cells */}
            {txShiftBits.map((bit, i) => {
              const cellX = 653 + i * 30;
              const isLsb = i === dataBits - 1;
              return (
                <g key={i}>
                  <rect
                    x={cellX}
                    y="186"
                    width="26"
                    height="36"
                    rx="5"
                    fill={isLsb && snapshot.tx.state === 'ST_DATA' ? '#0891b2' : '#020617'}
                    stroke={isLsb && snapshot.tx.state === 'ST_DATA' ? '#22d3ee' : '#334155'}
                  />
                  <text
                    x={cellX + 13}
                    y="198"
                    textAnchor="middle"
                    fill="#64748b"
                    fontSize="7.5"
                    fontFamily="JetBrains Mono"
                  >
                    b{dataBits - 1 - i}
                  </text>
                  <text
                    x={cellX + 13}
                    y="214"
                    textAnchor="middle"
                    fill={bit ? '#67e8f9' : '#94a3b8'}
                    fontSize="13"
                    fontFamily="JetBrains Mono"
                    fontWeight="700"
                  >
                    {bit}
                  </text>
                </g>
              );
            })}

            <rect x="653" y="236" width="248" height="38" rx="6" fill="#020617" stroke="#1e293b" />
            <text x="777" y="252" textAnchor="middle" fill="#cbd5e1" fontSize="10" fontFamily="JetBrains Mono">
              tx_o = {snapshot.tx.txPin} · bit: {snapshot.tx.activeBitLabel}
            </text>
            <text x="777" y="266" textAnchor="middle" fill="#64748b" fontSize="9" fontFamily="JetBrains Mono">
              os_cnt_q = {snapshot.tx.osCnt}/15 · parity = {snapshot.tx.parityBit}
            </text>
          </g>

          {/* 5. 2-FF Sync */}
          <g className="cursor-pointer" onClick={() => setSelectedBlock('rx_sync')}>
            <rect
              x="760"
              y="365"
              width="155"
              height="100"
              rx="10"
              fill="#0f172a"
              stroke={blockOutline('rx_sync', '#34d399')}
              strokeWidth={selectedBlock === 'rx_sync' ? 2.5 : 1.5}
            />
            <text x="837" y="388" textAnchor="middle" fill="#a7f3d0" fontSize="12" fontFamily="JetBrains Mono" fontWeight="700">
              2-FF Sync
            </text>
            <text x="837" y="402" textAnchor="middle" fill="#94a3b8" fontSize="9" fontFamily="JetBrains Mono">
              CDC + Edge Detect
            </text>

            {/* FF1 & FF2 boxes */}
            <rect x="780" y="413" width="46" height="36" rx="5" fill="#020617" stroke="#059669" />
            <text x="803" y="425" textAnchor="middle" fill="#6ee7b7" fontSize="8" fontFamily="JetBrains Mono">FF1</text>
            <text x="803" y="442" textAnchor="middle" fill="#f8fafc" fontSize="14" fontFamily="JetBrains Mono" fontWeight="700">
              {snapshot.rx.syncFF1}
            </text>

            <path d="M 826 431 L 848 431" stroke="#34d399" strokeWidth="2" />

            <rect x="848" y="413" width="46" height="36" rx="5" fill="#020617" stroke="#059669" />
            <text x="871" y="425" textAnchor="middle" fill="#6ee7b7" fontSize="8" fontFamily="JetBrains Mono">FF2</text>
            <text x="871" y="442" textAnchor="middle" fill="#f8fafc" fontSize="14" fontFamily="JetBrains Mono" fontWeight="700">
              {snapshot.rx.syncFF2}
            </text>
          </g>

          {/* 6. uart_rx */}
          <g className="cursor-pointer" onClick={() => setSelectedBlock('uart_rx')}>
            <rect
              x="480"
              y="325"
              width="220"
              height="165"
              rx="12"
              fill="#0f172a"
              stroke={blockOutline('uart_rx', '#34d399')}
              strokeWidth={selectedBlock === 'uart_rx' ? 2.5 : 1.5}
            />
            <text x="498" y="349" fill="#d1fae5" fontSize="13" fontFamily="JetBrains Mono" fontWeight="700">
              uart_rx
            </text>
            <rect
              x="612"
              y="335"
              width="74"
              height="20"
              rx="5"
              fill={snapshot.rx.state === 'ST_IDLE' ? '#1e293b' : '#047857'}
            />
            <text x="649" y="349" textAnchor="middle" fill="#f8fafc" fontSize="9.5" fontFamily="JetBrains Mono" fontWeight="700">
              {STATE_SHORT[snapshot.rx.state]}
            </text>

            {/* 16x Oversampling progress bar */}
            <text x="498" y="371" fill="#94a3b8" fontSize="9" fontFamily="JetBrains Mono">
              16× Oversample: os_cnt={snapshot.rx.osCnt}/15{' '}
              {snapshot.rx.isSampling ? '● SAMPLE!' : ''}
            </text>
            <rect x="498" y="378" width="184" height="10" rx="5" fill="#020617" stroke="#1e293b" />
            <rect
              x="498"
              y="378"
              width={Math.max(4, ((snapshot.rx.osCnt + 1) / 16) * 184)}
              height="10"
              rx="5"
              fill={snapshot.rx.isSampling ? '#fbbf24' : '#10b981'}
            />
            {/* Mid-bit marker */}
            <line x1={498 + (9 / 16) * 184} y1="375" x2={498 + (9 / 16) * 184} y2="391" stroke="#fde047" strokeWidth="1.5" />

            {/* RX Shift Register cells */}
            <text x="498" y="407" fill="#94a3b8" fontSize="9" fontFamily="JetBrains Mono">
              rx_shift_q ({snapshot.rx.sampledCount}/{dataBits} bits) = {toHex8(snapshot.rx.shiftReg)}
            </text>
            {rxShiftBits.map((bit, i) => {
              const cellX = 498 + i * 23;
              const bitPos = dataBits - 1 - i;
              const captured = bitPos < snapshot.rx.sampledCount;
              return (
                <g key={i}>
                  <rect
                    x={cellX}
                    y="414"
                    width="20"
                    height="30"
                    rx="4"
                    fill={captured ? '#064e3b' : '#020617'}
                    stroke={captured ? '#34d399' : '#334155'}
                  />
                  <text
                    x={cellX + 10}
                    y="433"
                    textAnchor="middle"
                    fill={captured ? '#a7f3d0' : '#475569'}
                    fontSize="11"
                    fontFamily="JetBrains Mono"
                    fontWeight="700"
                  >
                    {captured ? bit : '·'}
                  </text>
                </g>
              );
            })}

            <rect x="498" y="454" width="184" height="24" rx="5" fill="#020617" stroke="#1e293b" />
            <text x="590" y="470" textAnchor="middle" fill={snapshot.rx.rxValid ? '#6ee7b7' : '#64748b'} fontSize="9.5" fontFamily="JetBrains Mono" fontWeight="600">
              rx_valid={snapshot.rx.rxValid} · FE={snapshot.rx.rxFe} · PE={snapshot.rx.rxPe}
            </text>
          </g>
        </svg>
      </div>

      {/* Interactive Port & Block Inspector */}
      <div className="border-t border-slate-800 bg-slate-950/60 p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-cyan-500/30 bg-cyan-500/10 text-cyan-300">
              {selectedBlock === 'cpu_apb' ? (
                <Cpu className="h-3.5 w-3.5" />
              ) : (
                <Zap className="h-3.5 w-3.5" />
              )}
            </span>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-bold text-white">{blockDef.title}</span>
                <span className="text-[11px] text-slate-400">{tr(blockDef.subtitle, locale)}</span>
              </div>
              <p className="text-[11px] text-slate-400 leading-snug">
                {tr(blockDef.summary, locale)}
              </p>
            </div>
          </div>

          {blockDef.hdlModule && (
            <button
              type="button"
              onClick={() => onJumpToHdl(blockDef.hdlModule!)}
              className="inline-flex items-center gap-1 rounded-md border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-mono text-cyan-200 hover:bg-cyan-500/20 transition shrink-0"
            >
              {blockDef.hdlModule}.sv
              <ArrowUpRight className="h-3 w-3" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-1.5 max-h-36 overflow-y-auto pr-1">
          {blockDef.ports.map((port) => (
            <div
              key={port.name}
              className="rounded-md border border-slate-800 bg-slate-900/70 px-2.5 py-1.5 text-[10px]"
            >
              <div className="flex items-center justify-between gap-1.5 font-mono">
                <span className="font-semibold text-slate-100 truncate">{port.name}</span>
                <span
                  className={`shrink-0 rounded px-1 py-0.5 text-[9px] font-semibold ${
                    port.direction === 'input'
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                  }`}
                >
                  {port.direction === 'input' ? 'IN' : 'OUT'} {port.widthLabel}
                </span>
              </div>
              <p className="text-slate-400 leading-tight mt-0.5">
                {tr(port.description, locale)}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
