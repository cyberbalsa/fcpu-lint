import { ASTLine, Signal, CPUState, ExecutionResult } from './types.js';
export declare function createCPUState(ast: ASTLine[]): CPUState;
export interface TickResult {
    line: number;
    source: string;
    result: ExecutionResult | null;
    error?: string;
}
export declare function tick(state: CPUState, lines: string[]): TickResult | null;
export declare function checkSleep(state: CPUState): boolean;
export interface SimulationOptions {
    maxTicks: number;
    redWire?: Signal[];
    greenWire?: Signal[];
    breakpoints?: Set<number>;
    onTick?: (result: TickResult, state: CPUState) => void;
}
export declare function simulate(ast: ASTLine[], lines: string[], options: SimulationOptions): {
    state: CPUState;
    ticks: number;
    error?: string;
};
