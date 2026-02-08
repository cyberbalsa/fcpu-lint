"use strict";
// Parser matching compiler.lua:46-273
// Converts token arrays into AST nodes
Object.defineProperty(exports, "__esModule", { value: true });
exports.ParseError = void 0;
exports.compile = compile;
exports.parse = parse;
const types_js_1 = require("./types.js");
const tokenizer_js_1 = require("./tokenizer.js");
class ParseError extends Error {
    constructor(message) {
        super(message);
        this.name = 'ParseError';
    }
}
exports.ParseError = ParseError;
// Check if value matches any pattern in the table
function hasPattern(value, patterns) {
    return patterns.some(p => p.test(value));
}
// Read-only register patterns
const RO_PATTERNS = [/ipt/, /cnr/, /cng/, /clk/, /cnl/, /cnm\d/];
function makeComment() {
    return { type: 'nop', name: 'comment' };
}
function makeLabel(label) {
    return { type: 'label', label };
}
function makeValue(numstr) {
    const count = Number(numstr);
    if (isNaN(count)) {
        throw new ParseError(`Can't parse number '${numstr}'`);
    }
    return { type: 'value', count };
}
function makeString(str) {
    return { type: 'string', str };
}
function makeSignal(signalId, countstr) {
    if (countstr === '') {
        return { type: 'type', signal: signalId };
    }
    const count = Number(countstr);
    if (isNaN(count)) {
        throw new ParseError(`Can't parse count '${countstr ?? 'nil'}'`);
    }
    return { type: 'signal', signal: signalId, count };
}
function makeReference(addr, isPtr) {
    return { addr: addr ? Number(addr) : null, pointer: isPtr };
}
function makeRegister(ref) {
    return { type: 'register', addr: ref.addr, pointer: ref.pointer };
}
function makeSpecialRegisterRO(addr) {
    return { type: 'register', special: true, addr, pointer: false };
}
function makeMemory(bank, ref) {
    return { type: 'memory', channel: 'mem' + bank, bank, addr: ref.addr, pointer: ref.pointer };
}
function makeMemoryBank(bank) {
    return { type: 'memory', channel: 'mem' + bank, bank, addr: null, pointer: false };
}
function makeWire(color, ref) {
    return { type: 'wire', color, addr: ref.addr, pointer: ref.pointer };
}
function makeLognet(addr, isPtr) {
    return { type: 'lognet', addr: addr ? Number(addr) : null, pointer: isPtr };
}
function makeChannel(name) {
    return { type: 'channel', channel: name };
}
// Parse tokens into an AST node
function parse(tokens) {
    if (tokens.length === 0) {
        return makeComment();
    }
    let parseCnt = 0;
    function peek() {
        return tokens[parseCnt];
    }
    function consume() {
        const result = tokens[parseCnt];
        parseCnt++;
        return result;
    }
    function rewriteLowerAndPeek() {
        tokens[parseCnt] = tokens[parseCnt].toLowerCase();
        return peek();
    }
    function parseAddress(name) {
        const token = consume();
        const match = token.match(new RegExp(name + '(@?)(\\d+)'));
        const b = match?.[1] ?? '';
        const d = match?.[2] ?? '';
        return makeReference(d, b === '@');
    }
    function parseSignalExpr() {
        const token = consume();
        // Pattern with quality: (-?[\d.]*)\[([a-z-]+)[=-]([a-z0-9-_:]+),quality=([a-z]+)\]
        const patQuality = /^(-?[\d.]*)\[([a-zA-Z-]+)[=-]([a-zA-Z0-9\-_:]+),quality=([a-zA-Z]+)\]$/;
        // Pattern without quality: (-?[\d.]*)\[([a-z-]+)[=-]([a-z0-9-_:,]+)\]
        const patNoQual = /^(-?[\d.]*)\[([a-zA-Z-]+)[=-]([a-zA-Z0-9\-_:,]+)\]$/;
        let matchQ = token.match(patQuality);
        let c, t, n, q;
        if (matchQ) {
            [, c, t, n, q] = matchQ;
        }
        else {
            const matchN = token.match(patNoQual);
            if (matchN) {
                [, c, t, n] = matchN;
            }
            else {
                throw new ParseError(`Unable to parse signal '${token}'`);
            }
        }
        // Validate signal type (v0.4.39: item, fluid, virtual-signal only)
        if (t && !(t === 'item' || t === 'fluid' || t === 'virtual-signal')) {
            throw new ParseError(`Signal with type '${t}' is not supported`);
        }
        // Normalize virtual-signal -> virtual (matching Lua)
        if (t === 'virtual-signal') {
            t = 'virtual';
        }
        const signalId = { type: t || null, name: n || null, quality: q };
        return makeSignal(signalId, c);
    }
    function parseStringExpr() {
        let str = '';
        let quoteCount = 0;
        while (quoteCount === 0 || quoteCount % 2 !== 0) {
            const s = consume();
            if (s === undefined) {
                throw new ParseError('String is not terminated');
            }
            for (const ch of s) {
                if (ch === "'") {
                    quoteCount++;
                }
                else {
                    str += ch;
                }
            }
            if (quoteCount % 2 === 1) {
                str += ' ';
            }
        }
        return makeString(str);
    }
    function parseRegisterExpr(alias) {
        const address = parseAddress(alias || 'reg');
        return makeRegister(address);
    }
    function parseReadOnlyRegister(name) {
        if (name.includes('ipt')) {
            return makeSpecialRegisterRO(types_js_1.REG_IP);
        }
        else if (name.includes('clk')) {
            return makeSpecialRegisterRO(types_js_1.REG_CLK);
        }
        else if (name.includes('sp') && name === 'sp') {
            return makeSpecialRegisterRO(types_js_1.REG_SP);
        }
        else if (name.includes('bp') && name === 'bp') {
            return makeSpecialRegisterRO(types_js_1.REG_BP);
        }
        else {
            // cnr, cng, cnl, cnm1-cnm4
            const match = name.match(/cn([rglm])(\d*)/);
            if (match) {
                const [, w, i] = match;
                if (w === 'm' && i) {
                    return makeSpecialRegisterRO(types_js_1.REG_CNM + Number(i) - 1);
                }
                else if (w === 'r') {
                    return makeSpecialRegisterRO(types_js_1.REG_CNR);
                }
                else if (w === 'g') {
                    return makeSpecialRegisterRO(types_js_1.REG_CNG);
                }
                else if (w === 'l') {
                    return makeSpecialRegisterRO(types_js_1.REG_CNL);
                }
            }
            throw new ParseError(`Unknown register '${name}'`);
        }
    }
    function parseMemoryExpr(alias) {
        const token = consume();
        const pattern = new RegExp((alias || 'mem') + '(\\d+)([@\\[]?)(\\d*)(\\]?)');
        const match = token.match(pattern);
        if (!match) {
            // Bare 'mem' -> abstract memory
            return makeChannel('memory');
        }
        const [, bankStr, sep, addrStr, closeBracket] = match;
        const bank = Number(bankStr);
        if (sep === '@' || (sep === '[' && closeBracket === ']')) {
            const ref = makeReference(addrStr, sep === '@');
            return makeMemory(bank, ref);
        }
        else {
            // Just mem1 with no address -> memory bank reference
            return bankStr ? makeMemoryBank(bank) : makeChannel('memory');
        }
    }
    function parseLogNetExpr(alias) {
        const token = consume();
        const pattern = new RegExp((alias || 'lgn') + '([@\\[]?)(\\d*)(\\]?)');
        const match = token.match(pattern);
        if (!match) {
            return makeChannel('lognet');
        }
        const [, sep, addrStr, closeBracket] = match;
        if (sep === '@' || (sep === '[' && closeBracket === ']')) {
            return makeLognet(addrStr, sep === '@');
        }
        return makeChannel('lognet');
    }
    function parseInputExpr(color) {
        const address = parseAddress(color);
        return makeWire(color, address);
    }
    function parseOutputExpr() {
        if (peek() === 'out') {
            consume();
            // Deprecated bare 'out' (v0.2.0+)
            return makeWire('out', { addr: null, pointer: false });
        }
        const address = parseAddress('out');
        return makeWire('out', address);
    }
    // Main expression parser
    function parseExpr() {
        const current = peek();
        if (!current)
            return null;
        const fc = current[0];
        if (fc === '#') {
            return makeComment();
        }
        else if (fc === ':') {
            return makeLabel(consume());
        }
        else if (/^-?[\d.]*\[/.test(current)) {
            return parseSignalExpr();
        }
        else if (/^-?\d/.test(current)) {
            return makeValue(consume());
        }
        else if (fc === "'") {
            return parseStringExpr();
        }
        else {
            const token = rewriteLowerAndPeek();
            if (token.startsWith('red')) {
                return parseInputExpr('red');
            }
            else if (token.startsWith('green')) {
                return parseInputExpr('green');
            }
            else if (token.startsWith('out')) {
                return parseOutputExpr();
            }
            else if (token.startsWith('mem')) {
                return parseMemoryExpr();
            }
            else if (/^m\d[@\[]?\d?/.test(token)) {
                return parseMemoryExpr('m');
            }
            else if (token.startsWith('lgn')) {
                return parseLogNetExpr();
            }
            else if (token.startsWith('logi')) {
                return parseLogNetExpr('logi');
            }
            else if (token.startsWith('reg')) {
                return parseRegisterExpr();
            }
            else if (/^r@?\d/.test(token)) {
                return parseRegisterExpr('r');
            }
            else if (token.startsWith('var') || /^v@?\d/.test(token)) {
                // Stack variable (v0.4.65+) - parse as register-like for now
                return parseRegisterExpr(token.startsWith('var') ? 'var' : 'v');
            }
            else if (hasPattern(token, RO_PATTERNS)) {
                return parseReadOnlyRegister(consume());
            }
            else if (token === 'sp') {
                consume();
                return makeSpecialRegisterRO(types_js_1.REG_SP);
            }
            else if (token === 'bp') {
                consume();
                return makeSpecialRegisterRO(types_js_1.REG_BP);
            }
            else {
                // Must be an opcode - return null to let parseOp handle it
                return null;
            }
        }
    }
    // Parse top-level: first expression is either a label, comment, or opcode
    function parseTop() {
        const current = peek();
        if (!current)
            return makeComment();
        const fc = current[0];
        // Comments
        if (fc === '#') {
            return makeComment();
        }
        // Labels
        if (fc === ':') {
            return makeLabel(consume());
        }
        // Signal literal on its own line -> error
        if (/^-?[\d.]*\[/.test(current)) {
            const sig = parseSignalExpr();
            throw new ParseError(`Expected an opcode but instead read a signal`);
        }
        // Bare number on its own line -> error
        if (/^-?\d/.test(current)) {
            const val = makeValue(consume());
            throw new ParseError(`Expected an opcode but instead read an integer`);
        }
        // String literal on its own -> allowed (evaluator returns it)
        if (fc === "'") {
            // Actually the evaluator checks for this and throws
            const str = parseStringExpr();
            throw new ParseError(`Expected an opcode but instead read a string`);
        }
        // Opcode
        tokens[parseCnt] = tokens[parseCnt].toLowerCase();
        const name = consume();
        // Determine if this is a SIMD instruction (x prefix)
        const isSIMD = name[0] === 'x';
        const node = isSIMD
            ? { type: 'ic', name, expr: [] }
            : { type: 'op', name, expr: [] };
        // Parse remaining tokens as operand expressions
        while (peek() !== undefined) {
            const expr = parseExpr();
            if (expr) {
                if (expr.type === 'nop') {
                    break; // Hit a comment, stop
                }
                node.expr.push(expr);
            }
            else {
                // parseExpr returned null -> unrecognized token
                // This could be a second opcode on the line (error) or unknown token
                // Just consume and try to make a value
                const unk = consume();
                throw new ParseError(`Unable to parse '${unk}'`);
            }
        }
        return node;
    }
    return parseTop();
}
// Compile an entire program text
function compile(text) {
    const lines = text.endsWith('\n') ? text.slice(0, -1).split('\n') : text.split('\n');
    const ast = [];
    for (let i = 0; i < lines.length; i++) {
        try {
            const tokens = (0, tokenizer_js_1.tokenize)(lines[i]);
            ast.push(parse(tokens));
        }
        catch (e) {
            const msg = e instanceof Error ? e.message : String(e);
            ast.push({ type: 'error', error: msg });
        }
    }
    return { ast, lines };
}
//# sourceMappingURL=parser.js.map