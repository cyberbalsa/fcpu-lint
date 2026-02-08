export interface SignalID {
    type: string | null;
    name: string | null;
    quality?: string;
}
export interface NopNode {
    type: 'nop';
    name: 'comment';
}
export interface LabelNode {
    type: 'label';
    label: string;
}
export interface ValueNode {
    type: 'value';
    count: number;
}
export interface StringNode {
    type: 'string';
    str: string;
}
export interface TypeNode {
    type: 'type';
    signal: SignalID;
}
export interface SignalNode {
    type: 'signal';
    signal: SignalID;
    count: number;
}
export interface RegisterNode {
    type: 'register';
    addr: number | null;
    pointer: boolean;
    special?: boolean;
}
export interface MemoryNode {
    type: 'memory';
    channel: string;
    bank: number;
    addr: number | null;
    pointer: boolean;
}
export interface WireNode {
    type: 'wire';
    color: string;
    addr: number | null;
    pointer: boolean;
}
export interface LognetNode {
    type: 'lognet';
    addr: number | null;
    pointer: boolean;
}
export interface ChannelNode {
    type: 'channel';
    channel: string;
}
export interface OpNode {
    type: 'op';
    name: string;
    expr: ASTExpr[];
}
export interface ICNode {
    type: 'ic';
    name: string;
    expr: ASTExpr[];
}
export interface ErrorNode {
    type: 'error';
    error: string;
}
export type ASTExpr = NopNode | LabelNode | ValueNode | StringNode | TypeNode | SignalNode | RegisterNode | MemoryNode | WireNode | LognetNode | ChannelNode;
export type ASTNode = NopNode | LabelNode | OpNode | ICNode | ErrorNode;
export type ASTLine = ASTNode;
export interface Signal {
    signal: SignalID | null;
    count: number;
    str?: string;
}
export declare const NULL_SIGNAL: Signal;
export declare const MC_LINES = 256;
export declare const MC_OUTPUT = 256;
export declare const MC_REGS = 8;
export declare const MC_REGS_EXT = 64;
export declare const MC_REGS_RO_FIRST = 1000;
export declare const MC_REGS_RO_MSLOT = 2000;
export declare const MC_MEMORY_CHANNELS = 4;
export declare const MC_STACK_SIZE = 4096;
export declare const REG_IP: number;
export declare const REG_CNR: number;
export declare const REG_CNG: number;
export declare const REG_CLK: number;
export declare const REG_CNL: number;
export declare const REG_SP: number;
export declare const REG_BP: number;
export declare const REG_CNM = 2000;
export type DiagnosticSeverity = 'error' | 'warning' | 'info';
export interface Diagnostic {
    line: number;
    severity: DiagnosticSeverity;
    message: string;
    source?: string;
}
export declare const PSTATE_HALTED = 0;
export declare const PSTATE_RUNNING = 1;
export declare const PSTATE_SLEEPING = 2;
export declare const PSTATE_BREAKPOINT = 3;
export type ProgramState = number;
export interface CPUState {
    regs: Signal[];
    clock: number;
    instructionPointer: number;
    programState: ProgramState;
    programAst: ASTLine[];
    programBegin: number;
    output: (Signal | null)[];
    memory: Signal[][];
    sleepTime: number;
    sleepTick: number;
    stack: Signal[];
    sp: number;
    bp: number;
    redWire: Signal[];
    greenWire: Signal[];
}
export interface ExecutionResult {
    type: 'advance' | 'halt' | 'sleep' | 'jump' | 'block' | 'skip' | 'next' | 'deffer' | 'xwait' | 'error';
    val?: number;
    label?: string;
}
export interface TraceEntry {
    tick: number;
    line: number;
    source: string;
    result: string;
    regChanges: Map<number, {
        from: Signal;
        to: Signal;
    }>;
    outputChanges: Map<number, {
        from: Signal | null;
        to: Signal | null;
    }>;
}
