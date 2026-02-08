"use strict";
// AST node types matching emitter.lua
Object.defineProperty(exports, "__esModule", { value: true });
exports.PSTATE_BREAKPOINT = exports.PSTATE_SLEEPING = exports.PSTATE_RUNNING = exports.PSTATE_HALTED = exports.REG_CNM = exports.REG_BP = exports.REG_SP = exports.REG_CNL = exports.REG_CLK = exports.REG_CNG = exports.REG_CNR = exports.REG_IP = exports.MC_STACK_SIZE = exports.MC_MEMORY_CHANNELS = exports.MC_REGS_RO_MSLOT = exports.MC_REGS_RO_FIRST = exports.MC_REGS_EXT = exports.MC_REGS = exports.MC_OUTPUT = exports.MC_LINES = exports.NULL_SIGNAL = void 0;
exports.NULL_SIGNAL = { signal: null, count: 0 };
// Constants matching constants.lua
exports.MC_LINES = 256;
exports.MC_OUTPUT = 256;
exports.MC_REGS = 8;
exports.MC_REGS_EXT = 64;
exports.MC_REGS_RO_FIRST = 1000;
exports.MC_REGS_RO_MSLOT = 2000;
exports.MC_MEMORY_CHANNELS = 4;
exports.MC_STACK_SIZE = 4096;
exports.REG_IP = exports.MC_REGS_RO_FIRST + 0; // 1000
exports.REG_CNR = exports.MC_REGS_RO_FIRST + 1; // 1001
exports.REG_CNG = exports.MC_REGS_RO_FIRST + 2; // 1002
exports.REG_CLK = exports.MC_REGS_RO_FIRST + 3; // 1003
exports.REG_CNL = exports.MC_REGS_RO_FIRST + 4; // 1004
exports.REG_SP = exports.MC_REGS_RO_FIRST + 5; // 1005 (v0.4.65+)
exports.REG_BP = exports.MC_REGS_RO_FIRST + 6; // 1006 (v0.4.65+)
exports.REG_CNM = exports.MC_REGS_RO_MSLOT; // 2000
// Simulator state
exports.PSTATE_HALTED = 0;
exports.PSTATE_RUNNING = 1;
exports.PSTATE_SLEEPING = 2;
exports.PSTATE_BREAKPOINT = 3;
//# sourceMappingURL=types.js.map