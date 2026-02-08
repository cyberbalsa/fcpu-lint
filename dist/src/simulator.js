"use strict";
// FCPU Simulator - Tick-by-tick execution engine
// Matches controller.lua execution model
Object.defineProperty(exports, "__esModule", { value: true });
exports.createCPUState = createCPUState;
exports.tick = tick;
exports.checkSleep = checkSleep;
exports.simulate = simulate;
const types_js_1 = require("./types.js");
function cloneSignal(s) {
    return {
        signal: s.signal ? { ...s.signal } : null,
        count: s.count,
        str: s.str,
    };
}
function nullSignal() {
    return { signal: null, count: 0 };
}
function createCPUState(ast) {
    const regs = [];
    for (let i = 0; i <= types_js_1.MC_REGS_EXT; i++) {
        regs.push(nullSignal());
    }
    const output = [];
    for (let i = 0; i <= types_js_1.MC_OUTPUT; i++) {
        output.push(null);
    }
    const memory = [];
    for (let i = 0; i <= types_js_1.MC_MEMORY_CHANNELS; i++) {
        memory.push([]);
    }
    const begin = skipNOPs(ast, 1) || 1;
    const state = {
        regs,
        clock: 0,
        instructionPointer: typeof begin === 'number' ? begin : 1,
        programState: types_js_1.PSTATE_HALTED,
        programAst: ast,
        programBegin: typeof begin === 'number' ? begin : 1,
        output,
        memory,
        sleepTime: 0,
        sleepTick: 0,
        stack: [],
        sp: 0,
        bp: 0,
        redWire: [],
        greenWire: [],
    };
    return state;
}
// Skip NOP and label lines, matching controller.lua:79-92
function skipNOPs(ast, i, limit) {
    const length = ast.length;
    let hops = limit ?? length;
    let node = ast[i - 1]; // Convert to 0-indexed
    while (node && (node.type === 'nop' || node.type === 'label')) {
        i = (i % length) + 1;
        hops--;
        if (hops < 1)
            return false;
        node = ast[i - 1];
    }
    return i;
}
function setProgramCounter(state, value) {
    const length = state.programAst.length;
    if (length === 0 || value > length || value < 1) {
        state.instructionPointer = state.programBegin || 1;
        state.programState = types_js_1.PSTATE_HALTED;
    }
    else {
        const i = skipNOPs(state.programAst, value, length - value + 1);
        if (i === false) {
            state.instructionPointer = state.programBegin || 1;
            state.programState = types_js_1.PSTATE_HALTED;
        }
        else {
            state.instructionPointer = i;
        }
    }
}
function advance(state, inc = 1) {
    setProgramCounter(state, state.instructionPointer + inc);
}
// Read a value from an expression operand
function getValue(state, expr) {
    if (expr.type === 'value')
        return expr.count;
    if (expr.type === 'string')
        return 0; // strings don't have numeric value in most contexts
    if (expr.type === 'register') {
        const sig = getRegister(state, expr);
        return sig.count;
    }
    if (expr.type === 'signal')
        return expr.count;
    if (expr.type === 'wire') {
        const sig = getWireSignal(state, expr);
        return sig?.count ?? 0;
    }
    if (expr.type === 'lognet')
        return 0; // stub
    if (expr.type === 'memory') {
        if (expr.addr !== null) {
            const sig = getMemory(state, expr);
            return sig?.count ?? 0;
        }
        return 0;
    }
    return 0;
}
// Get string value from expression
function getStringValue(state, expr) {
    if (expr.type === 'string')
        return expr.str;
    return getValue(state, expr);
}
// Get signal type from an expression
function getType(state, expr) {
    if (expr.type === 'type')
        return expr.signal;
    if (expr.type === 'signal')
        return expr.signal;
    if (expr.type === 'register') {
        const sig = getRegister(state, expr);
        return sig.signal;
    }
    if (expr.type === 'wire') {
        const sig = getWireSignal(state, expr);
        return sig?.signal ?? null;
    }
    return null;
}
// Get the full signal from an expression
function getSignal(state, expr) {
    if (expr.type === 'value')
        return { signal: null, count: expr.count };
    if (expr.type === 'type')
        return { signal: expr.signal, count: 0 };
    if (expr.type === 'signal')
        return { signal: expr.signal, count: expr.count };
    if (expr.type === 'register')
        return getRegister(state, expr);
    if (expr.type === 'wire')
        return getWireSignal(state, expr) ?? nullSignal();
    if (expr.type === 'memory' && expr.addr !== null)
        return getMemory(state, expr) ?? nullSignal();
    return nullSignal();
}
// Resolve register address (handle pointer dereference)
function resolveAddr(state, addr, pointer) {
    if (addr === null)
        throw new SimError('No address specified');
    if (pointer) {
        if (addr < 1 || addr > types_js_1.MC_REGS_EXT)
            throw new SimError(`Register index ${addr} out of range`);
        return state.regs[addr].count;
    }
    return addr;
}
// Get register value
function getRegister(state, expr) {
    const addr = resolveAddr(state, expr.addr, expr.pointer);
    // Read-only registers
    if (addr >= 1000) {
        return getReadOnlyRegister(state, addr);
    }
    if (addr < 1 || addr > types_js_1.MC_REGS_EXT)
        throw new SimError(`Register index ${addr} out of range [1..${types_js_1.MC_REGS_EXT}]`);
    return cloneSignal(state.regs[addr]);
}
function getReadOnlyRegister(state, addr) {
    if (addr === types_js_1.REG_IP)
        return { signal: null, count: state.instructionPointer };
    if (addr === types_js_1.REG_CLK)
        return { signal: null, count: state.clock };
    if (addr === types_js_1.REG_CNR)
        return { signal: null, count: state.redWire.length };
    if (addr === types_js_1.REG_CNG)
        return { signal: null, count: state.greenWire.length };
    if (addr === types_js_1.REG_CNL)
        return { signal: null, count: 0 }; // lognet stub
    if (addr >= types_js_1.REG_CNM) {
        const bank = addr - types_js_1.REG_CNM + 1;
        if (bank >= 1 && bank <= types_js_1.MC_MEMORY_CHANNELS) {
            return { signal: null, count: state.memory[bank]?.length ?? 0 };
        }
    }
    throw new SimError(`Unknown read-only register ${addr}`);
}
// Set register value
function setRegister(state, expr, value) {
    if (expr.special)
        throw new SimError('Cannot write to read-only register');
    const addr = resolveAddr(state, expr.addr, expr.pointer);
    if (addr < 1 || addr > types_js_1.MC_REGS_EXT)
        throw new SimError(`Register index ${addr} out of range [1..${types_js_1.MC_REGS_EXT}]`);
    // Check for infinity (division by zero)
    if (Math.abs(value.count) === Infinity)
        throw new SimError('Division by zero');
    state.regs[addr] = cloneSignal(value);
}
// Set register count only, preserving type
function setRegisterCount(state, expr, count) {
    const current = getRegister(state, expr);
    if (count !== count)
        throw new SimError('Division by zero'); // NaN check
    if (Math.abs(count) === Infinity)
        throw new SimError('Division by zero');
    current.count = count;
    setRegister(state, expr, current);
}
// Get wire signal
function getWireSignal(state, expr) {
    const wire = expr.color === 'red' ? state.redWire
        : expr.color === 'green' ? state.greenWire
            : expr.color === 'out' ? getOutputAsSignals(state)
                : [];
    const addr = expr.addr !== null ? (expr.pointer ? state.regs[expr.addr]?.count ?? 0 : expr.addr) : null;
    if (addr === null || addr < 1)
        return nullSignal();
    if (addr > wire.length)
        return nullSignal();
    return wire[addr - 1] ?? nullSignal();
}
function getOutputAsSignals(state) {
    return state.output.filter((s) => s !== null);
}
// Set wire (output) signal
function setWireSignal(state, expr, value) {
    if (expr.color !== 'out')
        throw new SimError('Cannot write to input wire');
    const addr = expr.addr !== null ? (expr.pointer ? state.regs[expr.addr]?.count ?? 0 : expr.addr) : null;
    if (addr === null)
        throw new SimError('No output address specified');
    if (addr < 1 || addr > types_js_1.MC_OUTPUT)
        throw new SimError(`Output index ${addr} out of range [1..${types_js_1.MC_OUTPUT}]`);
    state.output[addr] = value ? cloneSignal(value) : null;
}
// Set signal on any writable target
function setSignal(state, expr, value) {
    if (expr.type === 'register') {
        setRegister(state, expr, value);
    }
    else if (expr.type === 'wire' && expr.color === 'out') {
        setWireSignal(state, expr, value);
    }
    else if (expr.type === 'memory' && expr.addr !== null) {
        setMemory(state, expr, value);
    }
    else {
        throw new SimError(`Cannot write to ${expr.type}`);
    }
}
// Get memory cell
function getMemory(state, expr) {
    if (expr.bank < 1 || expr.bank > types_js_1.MC_MEMORY_CHANNELS)
        throw new SimError(`Memory bank ${expr.bank} out of range`);
    const addr = expr.addr !== null ? (expr.pointer ? state.regs[expr.addr]?.count ?? 0 : expr.addr) : null;
    if (addr === null)
        return null;
    return state.memory[expr.bank][addr - 1] ?? null;
}
// Set memory cell
function setMemory(state, expr, value) {
    if (expr.bank < 1 || expr.bank > types_js_1.MC_MEMORY_CHANNELS)
        throw new SimError(`Memory bank ${expr.bank} out of range`);
    const addr = expr.addr !== null ? (expr.pointer ? state.regs[expr.addr]?.count ?? 0 : expr.addr) : null;
    if (addr === null)
        throw new SimError('No memory address specified');
    // Ensure array is large enough
    while (state.memory[expr.bank].length < addr) {
        state.memory[expr.bank].push(nullSignal());
    }
    state.memory[expr.bank][addr - 1] = cloneSignal(value);
}
// Clear memory bank
function clearMemoryBank(state, bank) {
    if (bank >= 1 && bank <= types_js_1.MC_MEMORY_CHANNELS) {
        state.memory[bank] = [];
    }
}
class SimError extends Error {
    constructor(message) {
        super(message);
        this.name = 'SimError';
    }
}
// Evaluate a single instruction - returns execution result
function evaluate(state, node) {
    if (node.type === 'nop' || node.type === 'label')
        return null;
    if (node.type === 'error')
        throw new SimError(node.error);
    if (node.type === 'op')
        return executeOp(state, node);
    if (node.type === 'ic')
        return executeIC(state, node);
    return null;
}
function signalsTypeSame(a, b) {
    if (!a && !b)
        return true;
    if (!a || !b)
        return false;
    return a.type === b.type && a.name === b.name;
}
function executeOp(state, node) {
    const _ = node.expr;
    const name = node.name;
    switch (name) {
        case 'nop': return null;
        case 'clr': {
            if (_.length === 0) {
                // Clear everything
                for (let i = 1; i <= types_js_1.MC_REGS_EXT; i++)
                    state.regs[i] = nullSignal();
                for (let i = 1; i <= types_js_1.MC_OUTPUT; i++)
                    state.output[i] = null;
                for (let i = 1; i <= types_js_1.MC_MEMORY_CHANNELS; i++)
                    state.memory[i] = [];
            }
            else {
                for (const addr of _) {
                    if (addr.type === 'register') {
                        if (addr.addr !== null) {
                            setRegister(state, addr, nullSignal());
                        }
                        else {
                            for (let i = 1; i <= types_js_1.MC_REGS_EXT; i++)
                                state.regs[i] = nullSignal();
                        }
                    }
                    else if (addr.type === 'wire' && addr.color === 'out') {
                        if (addr.addr !== null) {
                            setWireSignal(state, addr, null);
                        }
                        else {
                            for (let i = 1; i <= types_js_1.MC_OUTPUT; i++)
                                state.output[i] = null;
                        }
                    }
                    else if (addr.type === 'memory') {
                        clearMemoryBank(state, addr.bank);
                    }
                }
            }
            return null;
        }
        case 'mov': {
            // mov dst...[R/O] src[last]
            const src = getSignal(state, _[_.length - 1]);
            for (let i = 0; i < _.length - 1; i++) {
                setSignal(state, _[i], src);
            }
            return null;
        }
        case 'emit': {
            // emit dst[M] vals...
            const dst = _[0];
            let nextIdx = (state.memory[dst.bank]?.length ?? 0) + 1;
            for (let i = 1; i < _.length; i++) {
                const sig = getSignal(state, _[i]);
                const target = { ...dst, addr: nextIdx, pointer: false };
                setMemory(state, target, sig);
                nextIdx++;
            }
            return null;
        }
        case 'ssv': {
            // ssv dst...[R] val[last]
            const val = getValue(state, _[_.length - 1]);
            for (let i = 0; i < _.length - 1; i++) {
                const current = getSignal(state, _[i]);
                current.count = val;
                current.str = undefined;
                setSignal(state, _[i], current);
            }
            return null;
        }
        case 'sst': {
            // sst dst...[R] type[last]
            const sigtype = getType(state, _[_.length - 1]);
            for (let i = 0; i < _.length - 1; i++) {
                const current = getSignal(state, _[i]);
                current.signal = sigtype ? { ...sigtype } : null;
                setSignal(state, _[i], current);
            }
            return null;
        }
        case 'ssq': {
            // ssq dst...[R] quality[last]
            const sigtype = getType(state, _[_.length - 1]);
            const quality = sigtype?.quality ?? 'normal';
            for (let i = 0; i < _.length - 1; i++) {
                const current = getSignal(state, _[i]);
                if (!current.signal)
                    current.signal = { type: null, name: null };
                current.signal.quality = quality;
                setSignal(state, _[i], current);
            }
            return null;
        }
        case 'fir':
        case 'fig': {
            // fir/fig dst[R/O] type[T/R/I]
            const wire = name === 'fir' ? state.redWire : state.greenWire;
            const searchType = getType(state, _[1]);
            let found = null;
            if (searchType) {
                for (const sig of wire) {
                    if (signalsTypeSame(sig.signal, searchType) && sig.count !== 0) {
                        found = sig;
                        break;
                    }
                }
            }
            setSignal(state, _[0], found ?? nullSignal());
            return null;
        }
        case 'fid': {
            // fid dst[R/O] src[I/M] type[T/R]
            const searchType = getType(state, _[2]);
            // For now, simplified: search memory bank
            let found = null;
            if (_[1].type === 'memory' && _[1].addr === null && searchType) {
                const bank = _[1].bank;
                if (bank >= 1 && bank <= types_js_1.MC_MEMORY_CHANNELS) {
                    for (const sig of state.memory[bank]) {
                        if (signalsTypeSame(sig.signal, searchType) && sig.count !== 0) {
                            found = sig;
                            break;
                        }
                    }
                }
            }
            setSignal(state, _[0], found ?? nullSignal());
            return null;
        }
        case 'idx': {
            // idx dst[R/O] src[I/M] type[T/R]
            const searchType = getType(state, _[2]);
            let foundIdx = 0;
            if (_[1].type === 'memory' && _[1].addr === null && searchType) {
                const bank = _[1].bank;
                if (bank >= 1 && bank <= types_js_1.MC_MEMORY_CHANNELS) {
                    for (let j = 0; j < state.memory[bank].length; j++) {
                        const sig = state.memory[bank][j];
                        if (signalsTypeSame(sig.signal, searchType)) {
                            foundIdx = j + 1;
                            break;
                        }
                    }
                }
            }
            if (foundIdx > 0 && searchType) {
                setSignal(state, _[0], { signal: searchType, count: foundIdx });
            }
            else {
                setSignal(state, _[0], nullSignal());
            }
            return null;
        }
        case 'swp': {
            const a = getSignal(state, _[0]);
            const b = getSignal(state, _[1]);
            setSignal(state, _[0], b);
            setSignal(state, _[1], a);
            return null;
        }
        case 'swpt': {
            const at = getType(state, _[0]);
            const bt = getType(state, _[1]);
            const aSig = getSignal(state, _[0]);
            const bSig = getSignal(state, _[1]);
            aSig.signal = bt ? { ...bt } : null;
            bSig.signal = at ? { ...at } : null;
            setSignal(state, _[0], aSig);
            setSignal(state, _[1], bSig);
            return null;
        }
        case 'swpv': {
            const av = getValue(state, _[0]);
            const bv = getValue(state, _[1]);
            const aSig = getSignal(state, _[0]);
            const bSig = getSignal(state, _[1]);
            aSig.count = bv;
            bSig.count = av;
            setSignal(state, _[0], aSig);
            setSignal(state, _[1], bSig);
            return null;
        }
        case 'swpq': {
            const aSig = getSignal(state, _[0]);
            const bSig = getSignal(state, _[1]);
            const aq = aSig.signal?.quality;
            const bq = bSig.signal?.quality;
            if (aSig.signal)
                aSig.signal.quality = bq;
            if (bSig.signal)
                bSig.signal.quality = aq;
            setSignal(state, _[0], aSig);
            setSignal(state, _[1], bSig);
            return null;
        }
        // Arithmetic (2-3 operand forms)
        case 'add':
        case 'sub':
        case 'mul':
        case 'div':
        case 'mod':
        case 'pow': {
            const three = _.length === 3;
            const dst = _[0];
            const a = getValue(state, three ? _[1] : _[0]);
            const b = getValue(state, three ? _[2] : _[1]);
            let result;
            switch (name) {
                case 'add':
                    result = a + b;
                    break;
                case 'sub':
                    result = a - b;
                    break;
                case 'mul':
                    result = a * b;
                    break;
                case 'div':
                    result = a / b;
                    break;
                case 'mod':
                    result = a % b;
                    break;
                case 'pow':
                    result = Math.pow(a, b);
                    break;
                default: result = 0;
            }
            setRegisterCount(state, dst, result);
            return null;
        }
        case 'inc': {
            const dst = _[0];
            setRegisterCount(state, dst, getValue(state, dst) + 1);
            return null;
        }
        case 'dec': {
            const dst = _[0];
            setRegisterCount(state, dst, getValue(state, dst) - 1);
            return null;
        }
        case 'subi':
        case 'divi':
        case 'modi':
        case 'powi': {
            const dst = _[0];
            const src = getValue(state, _[1]);
            const dstVal = getValue(state, dst);
            let result;
            switch (name) {
                case 'subi':
                    result = src - dstVal;
                    break;
                case 'divi':
                    result = src / dstVal;
                    break;
                case 'modi':
                    result = src % dstVal;
                    break;
                case 'powi':
                    result = Math.pow(src, dstVal);
                    break;
                default: result = 0;
            }
            setRegisterCount(state, dst, result);
            return null;
        }
        case 'fract': {
            const r = getValue(state, _[0]);
            setRegisterCount(state, _[0], r - Math.floor(r));
            return null;
        }
        case 'floor': {
            setRegisterCount(state, _[0], Math.floor(getValue(state, _[0])));
            return null;
        }
        case 'round': {
            const r = getValue(state, _[0]);
            setRegisterCount(state, _[0], Math.floor(r + 0.5));
            return null;
        }
        case 'ceil': {
            setRegisterCount(state, _[0], Math.ceil(getValue(state, _[0])));
            return null;
        }
        case 'rnd': {
            const min = getValue(state, _[1]);
            const range = getValue(state, _[2]) - min + 1;
            if (range < 0)
                throw new SimError('Minimum limit should be less or equal than the maximum limit');
            const r = min + Math.random() * range;
            setRegisterCount(state, _[0], r);
            return null;
        }
        case 'dig': {
            let d = getValue(state, _[0]);
            let n = Math.max(0, getValue(state, _[1]));
            const s = Math.floor(Math.abs(d)).toString().split('').reverse().join('');
            const digit = n < s.length ? Number(s[n]) : 0;
            setRegisterCount(state, _[0], digit);
            return null;
        }
        case 'dis': {
            let d = getValue(state, _[0]);
            let n = Math.max(0, getValue(state, _[1]));
            let v = getValue(state, _[2]);
            let s = Math.floor(Math.abs(d)).toString().split('').reverse().join('');
            const r = Math.min(Math.floor(Math.abs(v)), 9).toString();
            // Pad if needed
            while (s.length <= n)
                s += '0';
            s = s.substring(0, n) + r + s.substring(n + 1);
            let result = Number(s.split('').reverse().join(''));
            if (d * v < 0)
                result = -result;
            setRegisterCount(state, _[0], result);
            return null;
        }
        // Trig / Math
        case 'cos': {
            setRegisterCount(state, _[0], Math.cos(getValue(state, _[1])));
            return null;
        }
        case 'sin': {
            setRegisterCount(state, _[0], Math.sin(getValue(state, _[1])));
            return null;
        }
        case 'tan': {
            setRegisterCount(state, _[0], Math.tan(getValue(state, _[1])));
            return null;
        }
        case 'atan2': {
            setRegisterCount(state, _[0], Math.atan2(getValue(state, _[1]), getValue(state, _[2])));
            return null;
        }
        case 'sqrt': {
            setRegisterCount(state, _[0], Math.sqrt(getValue(state, _[1])));
            return null;
        }
        case 'exp': {
            setRegisterCount(state, _[0], Math.exp(getValue(state, _[1])));
            return null;
        }
        case 'ln': {
            setRegisterCount(state, _[0], Math.log(getValue(state, _[1])));
            return null;
        }
        // Bitwise (2-3 operand forms)
        case 'band':
        case 'bor':
        case 'bxor':
        case 'bsl':
        case 'bsr':
        case 'brl':
        case 'brr': {
            const three = _.length === 3;
            const dst = _[0];
            const a = getValue(state, three ? _[1] : _[0]);
            const b = getValue(state, three ? _[2] : _[1]);
            let result;
            switch (name) {
                case 'band':
                    result = a & b;
                    break;
                case 'bor':
                    result = a | b;
                    break;
                case 'bxor':
                    result = a ^ b;
                    break;
                case 'bsl':
                    result = a << b;
                    break;
                case 'bsr':
                    result = a >>> b;
                    break;
                case 'brl':
                    result = (a << b) | (a >>> (32 - b));
                    break;
                case 'brr':
                    result = (a >>> b) | (a << (32 - b));
                    break;
                default: result = 0;
            }
            setRegisterCount(state, dst, result);
            return null;
        }
        case 'bnot': {
            const dst = _[0];
            const src = _.length === 2 ? _[1] : _[0];
            setRegisterCount(state, dst, ~getValue(state, src));
            return null;
        }
        // Test instructions (conditional skip)
        case 'teq':
        case 'tne':
        case 'tgt':
        case 'tlt':
        case 'tge':
        case 'tle': {
            const a = getValue(state, _[0]);
            const b = getValue(state, _[1]);
            let cond;
            switch (name) {
                case 'teq':
                    cond = a === b;
                    break;
                case 'tne':
                    cond = a !== b;
                    break;
                case 'tgt':
                    cond = a > b;
                    break;
                case 'tlt':
                    cond = a < b;
                    break;
                case 'tge':
                    cond = a >= b;
                    break;
                case 'tle':
                    cond = a <= b;
                    break;
                default: cond = false;
            }
            return cond ? null : { type: 'skip' };
        }
        case 'tas': {
            const at = getType(state, _[0]);
            const bt = getType(state, _[1]);
            if (signalsTypeSame(at, bt))
                return null;
            return { type: 'skip' };
        }
        case 'tad': {
            const at = getType(state, _[0]);
            const bt = getType(state, _[1]);
            if (!signalsTypeSame(at, bt))
                return null;
            return { type: 'skip' };
        }
        // Branch instructions (conditional jump)
        case 'beq':
        case 'bne':
        case 'bgt':
        case 'blt':
        case 'bge':
        case 'ble': {
            const a = getValue(state, _[0]);
            const b = getValue(state, _[1]);
            let cond;
            switch (name) {
                case 'beq':
                    cond = a === b;
                    break;
                case 'bne':
                    cond = a !== b;
                    break;
                case 'bgt':
                    cond = a > b;
                    break;
                case 'blt':
                    cond = a < b;
                    break;
                case 'bge':
                    cond = a >= b;
                    break;
                case 'ble':
                    cond = a <= b;
                    break;
                default: cond = false;
            }
            if (cond)
                return jumpOp(state, _[2], _[3]);
            return null;
        }
        case 'bas': {
            const at = getType(state, _[0]);
            const bt = getType(state, _[1]);
            if (signalsTypeSame(at, bt))
                return jumpOp(state, _[2], _[3]);
            return null;
        }
        case 'bad': {
            const at = getType(state, _[0]);
            const bt = getType(state, _[1]);
            if (!signalsTypeSame(at, bt))
                return jumpOp(state, _[2], _[3]);
            return null;
        }
        // Flow control
        case 'jmp': return jumpOp(state, _[0], _[1]);
        case 'hlt': return { type: 'halt' };
        case 'slp': return { type: 'sleep', val: getValue(state, _[0]) };
        case 'lea': {
            const label = _[1];
            if (label.type !== 'label')
                throw new SimError('lea requires a label');
            const addr = findLabel(state, label.label);
            if (addr === null)
                throw new SimError(`Undefined label '${label.label}'`);
            setRegisterCount(state, _[0], addr + 1);
            return null;
        }
        // Block instructions
        case 'bkr':
        case 'bkg': {
            const count = getValue(state, _[0]);
            const wire = name === 'bkr' ? state.redWire : state.greenWire;
            if (wire.length < count)
                return { type: 'block' };
            return { type: 'next' };
        }
        case 'bkl': {
            // Lognet stub - always blocks
            return { type: 'block' };
        }
        case 'btr':
        case 'btg':
        case 'bti': {
            const searchType = getType(state, _[0]);
            if (!searchType)
                return { type: 'block' };
            const wire = name === 'btr' ? state.redWire : name === 'btg' ? state.greenWire : [...state.redWire, ...state.greenWire];
            for (const sig of wire) {
                if (signalsTypeSame(sig.signal, searchType) && sig.count !== 0) {
                    return { type: 'next' };
                }
            }
            return { type: 'block' };
        }
        case 'btl': {
            // Lognet stub - always blocks
            return { type: 'block' };
        }
        case 'btrc':
        case 'btgc':
        case 'btic': {
            const oldSig = getRegister(state, _[0]);
            const searchType = oldSig.signal;
            if (!searchType)
                throw new SimError('Type should be specified for reference signal');
            const wire = name === 'btrc' ? state.redWire : name === 'btgc' ? state.greenWire : [...state.redWire, ...state.greenWire];
            let newCount = 0;
            for (const sig of wire) {
                if (signalsTypeSame(sig.signal, searchType)) {
                    newCount = sig.count;
                    break;
                }
            }
            if (newCount === oldSig.count)
                return { type: 'block' };
            setRegister(state, _[0], { signal: oldSig.signal, count: newCount });
            return { type: 'next' };
        }
        case 'btlc': {
            return { type: 'block' };
        }
        // Quality
        case 'qn': {
            const sigType = getType(state, _[1]);
            const q2i = {
                normal: 1, uncommon: 2, rare: 3, epic: 4, legendary: 5,
            };
            const qval = sigType ? (q2i[sigType.quality ?? 'normal'] ?? 1) : 0;
            setSignal(state, _[0], { signal: sigType, count: qval });
            return null;
        }
        // Utility
        case 'uiss': {
            // Stub - we don't have prototype data
            setSignal(state, _[0], { signal: getType(state, _[1]), count: 100 });
            return null;
        }
        case 'ugpf': {
            // Stub - we don't have prototype data
            setSignal(state, _[0], { signal: getType(state, _[1]), count: 0 });
            return null;
        }
        case 'nmd': {
            // Easter egg - just halt
            return { type: 'halt' };
        }
        // Stack ops (v0.4.65+)
        case 'push': {
            for (const expr of _) {
                const sig = getSignal(state, expr);
                state.stack.push(cloneSignal(sig));
                state.sp++;
            }
            return null;
        }
        case 'pop': {
            for (const expr of _) {
                if (state.stack.length === 0)
                    throw new SimError('Stack underflow');
                const sig = state.stack.pop();
                state.sp--;
                setSignal(state, expr, sig);
            }
            return null;
        }
        case 'call': {
            // Push return address
            state.stack.push({ signal: null, count: state.instructionPointer });
            state.sp++;
            return jumpOp(state, _[0], _[1]);
        }
        case 'ret': {
            if (state.stack.length === 0)
                throw new SimError('Stack underflow');
            const addr = state.stack.pop();
            state.sp--;
            return { type: 'jump', val: addr.count + 1 };
        }
        case 'enter': {
            const count = getValue(state, _[0]);
            state.stack.push({ signal: null, count: state.bp });
            state.bp = state.sp;
            state.sp += count;
            // Reserve local variable space
            for (let i = 0; i < count; i++) {
                state.stack.push(nullSignal());
            }
            return null;
        }
        case 'leave': {
            state.sp = state.bp;
            state.bp = state.stack[state.bp]?.count ?? 0;
            // Trim stack
            state.stack.length = state.sp;
            return null;
        }
        default:
            throw new SimError(`Unknown opcode: ${name}`);
    }
}
function jumpOp(state, addr, offset) {
    const off = offset ? getValue(state, offset) : 0;
    if (addr.type === 'label') {
        return { type: 'jump', label: addr.label, val: off };
    }
    return { type: 'jump', val: getValue(state, addr) + off };
}
function findLabel(state, label) {
    for (let i = 0; i < state.programAst.length; i++) {
        const node = state.programAst[i];
        if (node.type === 'label' && node.label === label) {
            return i + 1; // 1-based
        }
    }
    return null;
}
function resolveJump(state, result) {
    if (result.label) {
        const labelLine = findLabel(state, result.label);
        if (labelLine === null)
            throw new SimError(`Undefined label '${result.label}'`);
        return labelLine + 1 + (result.val ?? 0); // Line AFTER the label
    }
    return result.val ?? 1;
}
// SIMD stubs
function executeIC(state, node) {
    const _ = node.expr;
    switch (node.name) {
        case 'xwait': return { type: 'xwait' };
        case 'xmin':
        case 'xmax':
        case 'xavg':
        case 'xmini':
        case 'xmaxi': {
            // These are implemented in Lua, we can simulate them
            if (_.length < 2)
                return null;
            const src = _[1];
            let signals = [];
            if (src.type === 'memory' && src.addr === null) {
                const bank = src.bank;
                if (bank >= 1 && bank <= types_js_1.MC_MEMORY_CHANNELS) {
                    signals = state.memory[bank].filter(s => s.signal?.name);
                }
            }
            else if (src.type === 'wire') {
                signals = (src.color === 'red' ? state.redWire : state.greenWire).filter(s => s.signal?.name);
            }
            if (signals.length === 0) {
                setSignal(state, _[0], nullSignal());
                return null;
            }
            if (node.name === 'xmin') {
                const min = signals.reduce((a, b) => a.count <= b.count ? a : b);
                setSignal(state, _[0], min);
            }
            else if (node.name === 'xmax') {
                const max = signals.reduce((a, b) => a.count >= b.count ? a : b);
                setSignal(state, _[0], max);
            }
            else if (node.name === 'xavg') {
                const sum = signals.reduce((s, v) => s + v.count, 0);
                const current = getSignal(state, _[0]);
                current.count = sum / signals.length;
                setSignal(state, _[0], current);
            }
            else if (node.name === 'xmini') {
                let minIdx = 0;
                for (let i = 1; i < signals.length; i++) {
                    if (signals[i].count < signals[minIdx].count)
                        minIdx = i;
                }
                const current = getSignal(state, _[0]);
                current.count = minIdx + 1;
                setSignal(state, _[0], current);
            }
            else if (node.name === 'xmaxi') {
                let maxIdx = 0;
                for (let i = 1; i < signals.length; i++) {
                    if (signals[i].count > signals[maxIdx].count)
                        maxIdx = i;
                }
                const current = getSignal(state, _[0]);
                current.count = maxIdx + 1;
                setSignal(state, _[0], current);
            }
            return null;
        }
        // All other SIMD: stub (depend on combinator hardware)
        default:
            // Don't error - just return null (no-op with warning at lint time)
            return null;
    }
}
function tick(state, lines) {
    if (state.programState !== types_js_1.PSTATE_RUNNING)
        return null;
    // Increment clock
    state.clock++;
    return evaluateCurrent(state, lines);
}
function evaluateCurrent(state, lines) {
    const ip = state.instructionPointer;
    const ast = state.programAst[ip - 1]; // 0-indexed
    const source = lines[ip - 1] ?? '';
    let result = null;
    let error;
    try {
        result = evaluate(state, ast);
    }
    catch (e) {
        error = e instanceof Error ? e.message : String(e);
        state.programState = types_js_1.PSTATE_HALTED;
        return { line: ip, source, result: { type: 'error' }, error };
    }
    // Route result (matching controller.lua:332-377)
    if (result) {
        switch (result.type) {
            case 'halt':
                state.programState = types_js_1.PSTATE_HALTED;
                advance(state);
                break;
            case 'sleep': {
                const sleepTicks = Math.floor(result.val ?? 0);
                if (sleepTicks > 0) {
                    state.sleepTime = sleepTicks;
                    state.sleepTick = state.clock;
                    state.programState = types_js_1.PSTATE_SLEEPING;
                }
                else {
                    advance(state);
                }
                break;
            }
            case 'jump': {
                const target = resolveJump(state, result);
                setProgramCounter(state, target);
                break;
            }
            case 'block':
                // Do nothing - keep same IP
                break;
            case 'skip':
                advance(state, 2);
                break;
            case 'next': {
                advance(state);
                if (state.programState !== types_js_1.PSTATE_HALTED) {
                    // Execute next instruction in same tick
                    const nextResult = evaluateCurrent(state, lines);
                    return { line: ip, source, result, error };
                }
                break;
            }
            case 'xwait':
                // In simulation, SIMD is instant
                advance(state);
                break;
            case 'deffer':
                advance(state);
                break;
        }
    }
    else {
        // null result = advance normally
        advance(state);
    }
    return { line: ip, source, result, error };
}
// Handle sleep wake-up
function checkSleep(state) {
    if (state.programState === types_js_1.PSTATE_SLEEPING) {
        if (state.clock - state.sleepTick >= state.sleepTime) {
            state.clock = state.sleepTick + state.sleepTime;
            state.sleepTime = 0;
            state.programState = types_js_1.PSTATE_RUNNING;
            advance(state);
            return true;
        }
        state.clock++;
        return false;
    }
    return false;
}
function simulate(ast, lines, options) {
    const state = createCPUState(ast);
    state.programState = types_js_1.PSTATE_RUNNING;
    state.redWire = options.redWire ?? [];
    state.greenWire = options.greenWire ?? [];
    let tickCount = 0;
    while (tickCount < options.maxTicks) {
        if (state.programState === types_js_1.PSTATE_HALTED)
            break;
        // Check breakpoints
        if (options.breakpoints?.has(state.instructionPointer)) {
            state.programState = types_js_1.PSTATE_HALTED;
            break;
        }
        // Handle sleeping
        if (state.programState === types_js_1.PSTATE_SLEEPING) {
            checkSleep(state);
            tickCount++;
            continue;
        }
        const result = tick(state, lines);
        tickCount++;
        if (result) {
            options.onTick?.(result, state);
            if (result.error) {
                return { state, ticks: tickCount, error: result.error };
            }
        }
    }
    if (tickCount >= options.maxTicks && state.programState === types_js_1.PSTATE_RUNNING) {
        return { state, ticks: tickCount, error: `Max ticks (${options.maxTicks}) exceeded` };
    }
    return { state, ticks: tickCount };
}
//# sourceMappingURL=simulator.js.map