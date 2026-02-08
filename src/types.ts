// AST node types matching emitter.lua

export interface SignalID {
  type: string | null;   // 'item' | 'fluid' | 'virtual' | 'recipe' | 'quality' | null
  name: string | null;
  quality?: string;
}

export interface NopNode {
  type: 'nop';
  name: 'comment';
}

export interface LabelNode {
  type: 'label';
  label: string;   // includes the leading ':'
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
  color: string;   // 'red' | 'green' | 'out'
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
  channel: string;  // 'lognet' | 'memory'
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

export type ASTExpr =
  | NopNode
  | LabelNode
  | ValueNode
  | StringNode
  | TypeNode
  | SignalNode
  | RegisterNode
  | MemoryNode
  | WireNode
  | LognetNode
  | ChannelNode;

export type ASTNode =
  | NopNode
  | LabelNode
  | OpNode
  | ICNode
  | ErrorNode;

export type ASTLine = ASTNode;

// Signal value stored in registers/memory
export interface Signal {
  signal: SignalID | null;
  count: number;
  str?: string;
}

export const NULL_SIGNAL: Signal = { signal: null, count: 0 };

// Constants matching constants.lua
export const MC_LINES = 256;
export const MC_OUTPUT = 256;
export const MC_REGS = 8;
export const MC_REGS_EXT = 64;
export const MC_REGS_RO_FIRST = 1000;
export const MC_REGS_RO_MSLOT = 2000;
export const MC_MEMORY_CHANNELS = 4;
export const MC_STACK_SIZE = 4096;

export const REG_IP = MC_REGS_RO_FIRST + 0;   // 1000
export const REG_CNR = MC_REGS_RO_FIRST + 1;   // 1001
export const REG_CNG = MC_REGS_RO_FIRST + 2;   // 1002
export const REG_CLK = MC_REGS_RO_FIRST + 3;   // 1003
export const REG_CNL = MC_REGS_RO_FIRST + 4;   // 1004
export const REG_SP = MC_REGS_RO_FIRST + 5;    // 1005 (v0.4.65+)
export const REG_BP = MC_REGS_RO_FIRST + 6;    // 1006 (v0.4.65+)
export const REG_CNM = MC_REGS_RO_MSLOT;        // 2000

// Lint diagnostic
export type DiagnosticSeverity = 'error' | 'warning' | 'info';

export interface Diagnostic {
  line: number;       // 1-based line number
  severity: DiagnosticSeverity;
  message: string;
  source?: string;    // source text of the line
}

// Simulator state
export const PSTATE_HALTED = 0;
export const PSTATE_RUNNING = 1;
export const PSTATE_SLEEPING = 2;
export const PSTATE_BREAKPOINT = 3;

export type ProgramState = number;

export interface CPUState {
  regs: Signal[];                    // 1-indexed, length MC_REGS_EXT
  clock: number;
  instructionPointer: number;        // 1-based
  programState: ProgramState;
  programAst: ASTLine[];
  programBegin: number;
  output: (Signal | null)[];         // 1-indexed, length MC_OUTPUT
  memory: Signal[][];                // memory[bank][index], banks 1-4
  sleepTime: number;
  sleepTick: number;
  // Stack (v0.4.65+)
  stack: Signal[];
  sp: number;
  bp: number;
  // Wire inputs (simulated)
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
  regChanges: Map<number, { from: Signal; to: Signal }>;
  outputChanges: Map<number, { from: Signal | null; to: Signal | null }>;
}
