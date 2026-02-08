"use strict";
// FCPU Linter - Static analysis
// Validates opcode names, operand counts/types, labels, register ranges
Object.defineProperty(exports, "__esModule", { value: true });
exports.lint = lint;
const types_js_1 = require("./types.js");
// Operand count specifications: [min, max]
const OPCODE_COUNTS = {
    // 0 args
    nop: [0, 0],
    hlt: [0, 0],
    // 0+ args
    clr: [0, Infinity],
    // 1 arg
    inc: [1, 1],
    dec: [1, 1],
    fract: [1, 1],
    floor: [1, 1],
    round: [1, 1],
    ceil: [1, 1],
    slp: [1, 1],
    bkr: [1, 1],
    bkg: [1, 1],
    bkl: [1, 1],
    btr: [1, 1],
    btg: [1, 1],
    bti: [1, 1],
    btl: [1, 1],
    btrc: [1, 1],
    btgc: [1, 1],
    btic: [1, 1],
    btlc: [1, 1],
    nmd: [1, 1],
    // 1-2 args
    jmp: [1, 2],
    bnot: [1, 2],
    // 2 args
    cos: [2, 2],
    sin: [2, 2],
    tan: [2, 2],
    sqrt: [2, 2],
    exp: [2, 2],
    ln: [2, 2],
    subi: [2, 2],
    divi: [2, 2],
    modi: [2, 2],
    powi: [2, 2],
    dig: [2, 2],
    teq: [2, 2],
    tne: [2, 2],
    tgt: [2, 2],
    tlt: [2, 2],
    tge: [2, 2],
    tle: [2, 2],
    tas: [2, 2],
    tad: [2, 2],
    fir: [2, 2],
    fig: [2, 2],
    lea: [2, 2],
    swp: [2, 2],
    swpt: [2, 2],
    swpv: [2, 2],
    swpq: [2, 2],
    qn: [2, 2],
    uiss: [2, 2],
    // 2+ args
    mov: [2, Infinity],
    emit: [2, Infinity],
    ssv: [2, Infinity],
    sst: [2, Infinity],
    ssq: [2, Infinity],
    // 2-3 args
    add: [2, 3],
    sub: [2, 3],
    mul: [2, 3],
    div: [2, 3],
    mod: [2, 3],
    pow: [2, 3],
    band: [2, 3],
    bor: [2, 3],
    bxor: [2, 3],
    bsl: [2, 3],
    bsr: [2, 3],
    brl: [2, 3],
    brr: [2, 3],
    // 3 args
    atan2: [3, 3],
    rnd: [3, 3],
    dis: [3, 3],
    fid: [3, 3],
    idx: [3, 3],
    ugpf: [3, 3],
    // 3-4 args
    beq: [3, 4],
    bne: [3, 4],
    bgt: [3, 4],
    blt: [3, 4],
    bge: [3, 4],
    ble: [3, 4],
    bas: [3, 4],
    bad: [3, 4],
    // Stack ops (v0.4.65+)
    push: [1, Infinity],
    pop: [1, Infinity],
    call: [1, 2],
    ret: [0, 0],
    enter: [1, 1],
    leave: [0, 0],
};
// SIMD opcodes
const SIMD_OPCODES = new Set([
    'xwait', 'xmov', 'xuni', 'xflt',
    'xadd', 'xsub', 'xmul', 'xdiv', 'xmod', 'xpow',
    'xand', 'xor', 'xxor', 'xsl', 'xsr',
    'xclt', 'xcle', 'xcne', 'xceq', 'xcge', 'xcgt',
    'xmin', 'xmax', 'xavg', 'xmini', 'xmaxi',
]);
// SIMD operand counts
const SIMD_COUNTS = {
    xwait: [0, 0],
    xmov: [2, 2],
    xuni: [2, 3],
    xflt: [2, 3],
    xadd: [2, 3],
    xsub: [2, 3],
    xmul: [2, 3],
    xdiv: [2, 3],
    xmod: [2, 3],
    xpow: [2, 3],
    xand: [2, 3],
    xor: [2, 3],
    xxor: [2, 3],
    xsl: [2, 3],
    xsr: [2, 3],
    xclt: [2, 3],
    xcle: [2, 3],
    xcne: [2, 3],
    xceq: [2, 3],
    xcge: [2, 3],
    xcgt: [2, 3],
    xmin: [2, 2],
    xmax: [2, 2],
    xavg: [2, 2],
    xmini: [2, 2],
    xmaxi: [2, 2],
};
function isWritable(expr) {
    if (expr.type === 'register') {
        return !expr.special;
    }
    if (expr.type === 'wire' && expr.color === 'out') {
        return true;
    }
    if (expr.type === 'memory' && expr.addr !== null) {
        return true;
    }
    return false;
}
function isReadOnly(expr) {
    return expr.type === 'register' && expr.special === true;
}
function exprTypeStr(expr) {
    if (expr.type === 'wire') {
        return expr.color === 'out' ? 'output' : 'input';
    }
    return expr.type;
}
function lint(ast, lines) {
    const diagnostics = [];
    // Collect labels and their usage
    const definedLabels = new Map(); // label -> line number
    const usedLabels = new Set();
    // First pass: collect labels and parse errors
    for (let i = 0; i < ast.length; i++) {
        const node = ast[i];
        const lineNum = i + 1;
        if (node.type === 'error') {
            diagnostics.push({
                line: lineNum,
                severity: 'error',
                message: node.error,
                source: lines[i],
            });
            continue;
        }
        if (node.type === 'label') {
            if (definedLabels.has(node.label)) {
                diagnostics.push({
                    line: lineNum,
                    severity: 'error',
                    message: `Duplicate label '${node.label}'`,
                    source: lines[i],
                });
            }
            definedLabels.set(node.label, lineNum);
        }
    }
    // Second pass: validate opcodes and operands
    for (let i = 0; i < ast.length; i++) {
        const node = ast[i];
        const lineNum = i + 1;
        if (node.type === 'op' || node.type === 'ic') {
            const name = node.name;
            const expr = node.expr;
            // Check opcode name
            if (node.type === 'op') {
                if (!(name in OPCODE_COUNTS)) {
                    diagnostics.push({
                        line: lineNum,
                        severity: 'error',
                        message: `Unknown opcode '${name}'`,
                        source: lines[i],
                    });
                    continue;
                }
                // Check operand count
                const [min, max] = OPCODE_COUNTS[name];
                if (expr.length < min || expr.length > max) {
                    const expected = min === max
                        ? `${min}`
                        : max === Infinity ? `at least ${min}` : `${min}-${max}`;
                    diagnostics.push({
                        line: lineNum,
                        severity: 'error',
                        message: `'${name}' expects ${expected} operand(s), got ${expr.length}`,
                        source: lines[i],
                    });
                    continue;
                }
            }
            else {
                // SIMD
                if (!SIMD_OPCODES.has(name)) {
                    diagnostics.push({
                        line: lineNum,
                        severity: 'error',
                        message: `Unknown SIMD opcode '${name}'`,
                        source: lines[i],
                    });
                    continue;
                }
                // Check SIMD operand count
                if (name in SIMD_COUNTS) {
                    const [min, max] = SIMD_COUNTS[name];
                    if (expr.length < min || expr.length > max) {
                        const expected = min === max ? `${min}` : `${min}-${max}`;
                        diagnostics.push({
                            line: lineNum,
                            severity: 'error',
                            message: `'${name}' expects ${expected} operand(s), got ${expr.length}`,
                            source: lines[i],
                        });
                    }
                }
            }
            // Validate operand types for specific opcodes
            validateOperandTypes(name, expr, lineNum, lines[i], diagnostics);
            // Check for write-to-read-only
            if (isDestOpcode(name) && expr.length > 0) {
                const dst = expr[0];
                if (isReadOnly(dst)) {
                    diagnostics.push({
                        line: lineNum,
                        severity: 'error',
                        message: `Cannot write to read-only register`,
                        source: lines[i],
                    });
                }
            }
            // Collect label references
            for (const e of expr) {
                if (e.type === 'label') {
                    usedLabels.add(e.label);
                }
            }
            // Validate register ranges
            for (const e of expr) {
                if (e.type === 'register' && !e.special && e.addr !== null && !e.pointer) {
                    if (e.addr < 1 || e.addr > types_js_1.MC_REGS_EXT) {
                        diagnostics.push({
                            line: lineNum,
                            severity: 'error',
                            message: `Register index ${e.addr} out of range [1..${types_js_1.MC_REGS_EXT}]`,
                            source: lines[i],
                        });
                    }
                }
                if (e.type === 'wire' && e.color === 'out' && e.addr !== null && !e.pointer) {
                    if (e.addr < 1 || e.addr > types_js_1.MC_OUTPUT) {
                        diagnostics.push({
                            line: lineNum,
                            severity: 'error',
                            message: `Output index ${e.addr} out of range [1..${types_js_1.MC_OUTPUT}]`,
                            source: lines[i],
                        });
                    }
                }
                if (e.type === 'memory' && e.bank !== undefined) {
                    if (e.bank < 1 || e.bank > types_js_1.MC_MEMORY_CHANNELS) {
                        diagnostics.push({
                            line: lineNum,
                            severity: 'error',
                            message: `Memory bank ${e.bank} out of range [1..${types_js_1.MC_MEMORY_CHANNELS}]`,
                            source: lines[i],
                        });
                    }
                }
            }
            // Static division by zero detection
            if ((name === 'div' || name === 'divi') && expr.length >= 2) {
                const divisor = expr[expr.length - 1];
                if (divisor.type === 'value' && divisor.count === 0) {
                    diagnostics.push({
                        line: lineNum,
                        severity: 'warning',
                        message: `Division by zero`,
                        source: lines[i],
                    });
                }
            }
        }
    }
    // Check for undefined labels
    for (const label of usedLabels) {
        if (!definedLabels.has(label)) {
            // Find which lines reference this label
            for (let i = 0; i < ast.length; i++) {
                const node = ast[i];
                if ((node.type === 'op' || node.type === 'ic') &&
                    node.expr.some(e => e.type === 'label' && e.label === label)) {
                    diagnostics.push({
                        line: i + 1,
                        severity: 'error',
                        message: `Undefined label '${label}'`,
                        source: lines[i],
                    });
                }
            }
        }
    }
    // Check for unused labels (warning)
    for (const [label, lineNum] of definedLabels) {
        if (!usedLabels.has(label)) {
            diagnostics.push({
                line: lineNum,
                severity: 'warning',
                message: `Unused label '${label}'`,
                source: lines[lineNum - 1],
            });
        }
    }
    // Check for unreachable code (warning) - code after hlt with no label before it
    const TEST_OPS = new Set(['teq', 'tne', 'tgt', 'tlt', 'tge', 'tle', 'tas', 'tad']);
    for (let i = 0; i < ast.length - 1; i++) {
        const node = ast[i];
        if (node.type === 'op' && node.name === 'hlt') {
            // If preceded by a test instruction, this hlt is part of a test-skip pattern
            // so the line after it IS reachable (test false -> skip hlt -> next line)
            if (i > 0) {
                const prev = ast[i - 1];
                if (prev.type === 'op' && TEST_OPS.has(prev.name))
                    continue;
            }
            const next = ast[i + 1];
            if (next && next.type !== 'label' && next.type !== 'nop' && next.type !== 'error') {
                diagnostics.push({
                    line: i + 2,
                    severity: 'warning',
                    message: `Unreachable code after 'hlt'`,
                    source: lines[i + 1],
                });
            }
        }
    }
    // Sort by line number
    diagnostics.sort((a, b) => a.line - b.line);
    return diagnostics;
}
// Opcodes where the first operand is a destination (write target)
function isDestOpcode(name) {
    const destOpcodes = new Set([
        'mov', 'ssv', 'sst', 'ssq', 'add', 'sub', 'mul', 'div', 'mod', 'pow',
        'inc', 'dec', 'subi', 'divi', 'modi', 'powi',
        'fract', 'floor', 'round', 'ceil',
        'band', 'bor', 'bxor', 'bnot', 'bsl', 'bsr', 'brl', 'brr',
        'cos', 'sin', 'tan', 'atan2', 'sqrt', 'exp', 'ln',
        'rnd', 'dig', 'dis',
        'fir', 'fig', 'fid', 'idx',
        'swp', 'swpt', 'swpv', 'swpq',
        'qn', 'uiss', 'ugpf', 'lea',
        'pop',
    ]);
    return destOpcodes.has(name);
}
function validateOperandTypes(name, expr, lineNum, source, diagnostics) {
    // Validate first operand is writable for dest opcodes
    if (isDestOpcode(name) && expr.length > 0) {
        const dst = expr[0];
        const dstType = exprTypeStr(dst);
        // Most dest opcodes require register or output
        const regOnlyOps = new Set([
            'inc', 'dec', 'fract', 'floor', 'round', 'ceil',
            'subi', 'divi', 'modi', 'powi', 'dig', 'dis',
            'swp', 'swpt', 'swpv', 'swpq',
        ]);
        if (regOnlyOps.has(name)) {
            if (dst.type !== 'register' || dst.special) {
                diagnostics.push({
                    line: lineNum,
                    severity: 'error',
                    message: `'${name}' first operand must be a register`,
                    source,
                });
            }
        }
    }
    // Jump operands: jmp, call
    if (name === 'jmp' || name === 'call') {
        if (expr.length > 0) {
            const addr = expr[0];
            if (addr.type !== 'label' && addr.type !== 'value' && addr.type !== 'register') {
                diagnostics.push({
                    line: lineNum,
                    severity: 'error',
                    message: `'${name}' address must be a label, value, or register`,
                    source,
                });
            }
        }
    }
    // lea: second operand must be label
    if (name === 'lea' && expr.length >= 2) {
        if (expr[1].type !== 'label') {
            diagnostics.push({
                line: lineNum,
                severity: 'error',
                message: `'lea' second operand must be a label`,
                source,
            });
        }
    }
    // slp: operand must be value or register
    if (name === 'slp' && expr.length > 0) {
        const arg = expr[0];
        if (arg.type !== 'value' && arg.type !== 'register') {
            diagnostics.push({
                line: lineNum,
                severity: 'error',
                message: `'slp' operand must be a value or register`,
                source,
            });
        }
    }
    // emit: first operand must be a writable channel (memory bank)
    if (name === 'emit' && expr.length > 0) {
        const dst = expr[0];
        if (!(dst.type === 'memory' && dst.addr === null)) {
            diagnostics.push({
                line: lineNum,
                severity: 'error',
                message: `'emit' first operand must be a memory bank (e.g., mem1)`,
                source,
            });
        }
    }
}
//# sourceMappingURL=linter.js.map