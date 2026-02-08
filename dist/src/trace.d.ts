import { CPUState, Signal } from './types.js';
import { TickResult } from './simulator.js';
export interface TraceOptions {
    showRegs: boolean;
    showMem: boolean;
    showOutput: boolean;
    color: boolean;
}
export declare function snapshotRegs(state: CPUState): Map<number, Signal>;
export declare function snapshotOutput(state: CPUState): Map<number, Signal | null>;
export declare function formatTrace(tickNum: number, result: TickResult, regsBefore: Map<number, Signal>, regsAfter: Map<number, Signal>, outBefore: Map<number, Signal | null>, outAfter: Map<number, Signal | null>, opts: TraceOptions): string;
export declare function formatMemoryState(state: CPUState, opts: TraceOptions): string;
export declare function formatFinalState(state: CPUState, ticks: number, opts: TraceOptions): string;
