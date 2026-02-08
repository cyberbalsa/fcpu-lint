// Execution flow printer / debugger trace

import {
  CPUState, Signal, PSTATE_HALTED, PSTATE_RUNNING, PSTATE_SLEEPING,
  MC_REGS_EXT, MC_OUTPUT,
} from './types.js';
import { TickResult } from './simulator.js';

// ANSI color codes
const RESET = '\x1b[0m';
const DIM = '\x1b[2m';
const RED = '\x1b[31m';
const GREEN = '\x1b[32m';
const YELLOW = '\x1b[33m';
const BLUE = '\x1b[34m';
const CYAN = '\x1b[36m';
const BOLD = '\x1b[1m';

export interface TraceOptions {
  showRegs: boolean;
  showMem: boolean;
  showOutput: boolean;
  color: boolean;
}

function c(color: string, text: string, opts: TraceOptions): string {
  return opts.color ? `${color}${text}${RESET}` : text;
}

function padLine(n: number, width: number = 3): string {
  return String(n).padStart(width);
}

function padTick(n: number, width: number = 4): string {
  return String(n).padStart(width, '0');
}

function signalStr(sig: Signal | null): string {
  if (!sig) return 'nil';
  if (sig.signal) {
    const type = sig.signal.type === 'virtual' ? 'virtual-signal' : sig.signal.type;
    const q = sig.signal.quality && sig.signal.quality !== 'normal' ? `,quality=${sig.signal.quality}` : '';
    return `${sig.count}[${type}=${sig.signal.name}${q}]`;
  }
  if (sig.str) return `"${sig.str}"`;
  return String(sig.count);
}

function resultStr(result: TickResult, opts: TraceOptions): string {
  if (result.error) {
    return c(RED, `ERROR: ${result.error}`, opts);
  }
  if (!result.result) {
    return c(DIM, '-> advance', opts);
  }

  switch (result.result.type) {
    case 'halt': return c(RED, 'HALTED', opts);
    case 'sleep': return c(YELLOW, `sleep ${result.result.val} ticks`, opts);
    case 'jump': {
      const target = result.result.label ?? `L${result.result.val}`;
      return c(BLUE, `-> jump ${target}`, opts);
    }
    case 'block': return c(YELLOW, '(blocked)', opts);
    case 'skip': return c(DIM, '-> skip next', opts);
    case 'next': return c(GREEN, '-> next (same tick)', opts);
    case 'xwait': return c(DIM, '-> xwait', opts);
    case 'error': return c(RED, `ERROR: ${result.error}`, opts);
    default: return c(DIM, '-> advance', opts);
  }
}

// Snapshot registers for diffing
export function snapshotRegs(state: CPUState): Map<number, Signal> {
  const snap = new Map<number, Signal>();
  for (let i = 1; i <= MC_REGS_EXT; i++) {
    const reg = state.regs[i];
    if (reg && (reg.count !== 0 || reg.signal !== null)) {
      snap.set(i, { signal: reg.signal ? { ...reg.signal } : null, count: reg.count, str: reg.str });
    }
  }
  return snap;
}

export function snapshotOutput(state: CPUState): Map<number, Signal | null> {
  const snap = new Map<number, Signal | null>();
  for (let i = 1; i <= MC_OUTPUT; i++) {
    if (state.output[i]) {
      snap.set(i, state.output[i] ? { ...state.output[i]! } : null);
    }
  }
  return snap;
}

function diffRegs(before: Map<number, Signal>, after: Map<number, Signal>): string[] {
  const changes: string[] = [];
  const allKeys = new Set([...before.keys(), ...after.keys()]);

  for (const k of [...allKeys].sort((a, b) => a - b)) {
    const b = before.get(k);
    const a = after.get(k);
    const bVal = b ? signalStr(b) : '0';
    const aVal = a ? signalStr(a) : '0';
    if (bVal !== aVal) {
      changes.push(`r${k}: ${bVal} -> ${aVal}`);
    }
  }
  return changes;
}

function diffOutput(before: Map<number, Signal | null>, after: Map<number, Signal | null>): string[] {
  const changes: string[] = [];
  const allKeys = new Set([...before.keys(), ...after.keys()]);

  for (const k of [...allKeys].sort((a, b) => a - b)) {
    const b = before.get(k);
    const a = after.get(k);
    const bVal = b ? signalStr(b) : 'nil';
    const aVal = a ? signalStr(a) : 'nil';
    if (bVal !== aVal) {
      changes.push(`out${k}: ${bVal} -> ${aVal}`);
    }
  }
  return changes;
}

export function formatTrace(
  tickNum: number,
  result: TickResult,
  regsBefore: Map<number, Signal>,
  regsAfter: Map<number, Signal>,
  outBefore: Map<number, Signal | null>,
  outAfter: Map<number, Signal | null>,
  opts: TraceOptions,
): string {
  const parts: string[] = [];

  // Main trace line
  const tickStr = c(DIM, `[tick ${padTick(tickNum)}]`, opts);
  const lineStr = c(CYAN, `L${padLine(result.line)}`, opts);
  const srcStr = result.source.trim();
  const resStr = resultStr(result, opts);

  parts.push(`${tickStr} ${lineStr}: ${srcStr.padEnd(30)} | ${resStr}`);

  // Register changes
  if (opts.showRegs) {
    const regChanges = diffRegs(regsBefore, regsAfter);
    if (regChanges.length > 0) {
      for (const change of regChanges) {
        parts.push(`         ${c(GREEN, change, opts)}`);
      }
    }
  }

  // Output changes
  if (opts.showOutput) {
    const outChanges = diffOutput(outBefore, outAfter);
    if (outChanges.length > 0) {
      for (const change of outChanges) {
        parts.push(`         ${c(YELLOW, change, opts)}`);
      }
    }
  }

  return parts.join('\n');
}

// Print memory state
export function formatMemoryState(state: CPUState, opts: TraceOptions): string {
  const parts: string[] = [];
  for (let bank = 1; bank <= 4; bank++) {
    if (state.memory[bank].length > 0) {
      parts.push(c(BOLD, `  mem${bank}:`, opts));
      for (let i = 0; i < state.memory[bank].length; i++) {
        const sig = state.memory[bank][i];
        if (sig.count !== 0 || sig.signal) {
          parts.push(`    [${i + 1}] = ${signalStr(sig)}`);
        }
      }
    }
  }
  return parts.join('\n');
}

// Print final state summary
export function formatFinalState(state: CPUState, ticks: number, opts: TraceOptions): string {
  const parts: string[] = [];
  parts.push('');
  parts.push(c(BOLD, '=== Final State ===', opts));
  parts.push(`  Ticks: ${ticks}`);
  parts.push(`  State: ${state.programState === PSTATE_HALTED ? 'HALTED' : state.programState === PSTATE_RUNNING ? 'RUNNING' : 'SLEEPING'}`);
  parts.push(`  IP: ${state.instructionPointer}`);
  parts.push(`  Clock: ${state.clock}`);

  // Non-zero registers
  const regs: string[] = [];
  for (let i = 1; i <= MC_REGS_EXT; i++) {
    const reg = state.regs[i];
    if (reg && (reg.count !== 0 || reg.signal !== null)) {
      regs.push(`r${i}=${signalStr(reg)}`);
    }
  }
  if (regs.length > 0) {
    parts.push(`  Registers: ${regs.join(', ')}`);
  }

  // Non-null outputs
  const outs: string[] = [];
  for (let i = 1; i <= MC_OUTPUT; i++) {
    if (state.output[i]) {
      outs.push(`out${i}=${signalStr(state.output[i])}`);
    }
  }
  if (outs.length > 0) {
    parts.push(`  Outputs: ${outs.join(', ')}`);
  }

  // Memory
  const memStr = formatMemoryState(state, opts);
  if (memStr) {
    parts.push(`  Memory:`);
    parts.push(memStr);
  }

  return parts.join('\n');
}
