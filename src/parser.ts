// Parser matching compiler.lua:46-273
// Converts token arrays into AST nodes

import {
  ASTExpr, ASTLine, NopNode, LabelNode, ValueNode, StringNode,
  TypeNode, SignalNode, RegisterNode, MemoryNode, WireNode, LognetNode,
  ChannelNode, OpNode, ICNode, ErrorNode, SignalID,
  REG_IP, REG_CLK, REG_CNR, REG_CNG, REG_CNL, REG_CNM, REG_SP, REG_BP,
} from './types.js';
import { tokenize } from './tokenizer.js';

class ParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ParseError';
  }
}

// Check if value matches any pattern in the table
function hasPattern(value: string, patterns: RegExp[]): boolean {
  return patterns.some(p => p.test(value));
}

// Read-only register patterns
const RO_PATTERNS = [/ipt/, /cnr/, /cng/, /clk/, /cnl/, /cnm\d/];

function makeComment(): NopNode {
  return { type: 'nop', name: 'comment' };
}

function makeLabel(label: string): LabelNode {
  return { type: 'label', label };
}

function makeValue(numstr: string): ValueNode {
  const count = Number(numstr);
  if (isNaN(count)) {
    throw new ParseError(`Can't parse number '${numstr}'`);
  }
  return { type: 'value', count };
}

function makeString(str: string): StringNode {
  return { type: 'string', str };
}

function makeSignal(signalId: SignalID, countstr: string): TypeNode | SignalNode {
  if (countstr === '') {
    return { type: 'type', signal: signalId };
  }
  const count = Number(countstr);
  if (isNaN(count)) {
    throw new ParseError(`Can't parse count '${countstr ?? 'nil'}'`);
  }
  return { type: 'signal', signal: signalId, count };
}

function makeReference(addr: string, isPtr: boolean): { addr: number | null; pointer: boolean } {
  return { addr: addr ? Number(addr) : null, pointer: isPtr };
}

function makeRegister(ref: { addr: number | null; pointer: boolean }): RegisterNode {
  return { type: 'register', addr: ref.addr, pointer: ref.pointer };
}

function makeSpecialRegisterRO(addr: number): RegisterNode {
  return { type: 'register', special: true, addr, pointer: false };
}

function makeMemory(bank: number, ref: { addr: number | null; pointer: boolean }): MemoryNode {
  return { type: 'memory', channel: 'mem' + bank, bank, addr: ref.addr, pointer: ref.pointer };
}

function makeMemoryBank(bank: number): MemoryNode {
  return { type: 'memory', channel: 'mem' + bank, bank, addr: null, pointer: false };
}

function makeWire(color: string, ref: { addr: number | null; pointer: boolean }): WireNode {
  return { type: 'wire', color, addr: ref.addr, pointer: ref.pointer };
}

function makeLognet(addr: string, isPtr: boolean): LognetNode {
  return { type: 'lognet', addr: addr ? Number(addr) : null, pointer: isPtr };
}

function makeChannel(name: string): ChannelNode {
  return { type: 'channel', channel: name };
}

// Parse tokens into an AST node
function parse(tokens: string[]): ASTLine {
  if (tokens.length === 0) {
    return makeComment();
  }

  let parseCnt = 0;

  function peek(): string | undefined {
    return tokens[parseCnt];
  }

  function consume(): string {
    const result = tokens[parseCnt];
    parseCnt++;
    return result;
  }

  function rewriteLowerAndPeek(): string {
    tokens[parseCnt] = tokens[parseCnt].toLowerCase();
    return peek()!;
  }

  function parseAddress(name: string): { addr: number | null; pointer: boolean } {
    const token = consume();
    const match = token.match(new RegExp(name + '(@?)(\\d+)'));
    const b = match?.[1] ?? '';
    const d = match?.[2] ?? '';
    return makeReference(d, b === '@');
  }

  function parseSignalExpr(): ASTExpr {
    const token = consume();
    // Pattern with quality: (-?[\d.]*)\[([a-z-]+)[=-]([a-z0-9-_:]+),quality=([a-z]+)\]
    const patQuality = /^(-?[\d.]*)\[([a-zA-Z-]+)[=-]([a-zA-Z0-9\-_:]+),quality=([a-zA-Z]+)\]$/;
    // Pattern without quality: (-?[\d.]*)\[([a-z-]+)[=-]([a-z0-9-_:,]+)\]
    const patNoQual = /^(-?[\d.]*)\[([a-zA-Z-]+)[=-]([a-zA-Z0-9\-_:,]+)\]$/;

    let matchQ = token.match(patQuality);
    let c: string, t: string, n: string, q: string | undefined;

    if (matchQ) {
      [, c, t, n, q] = matchQ;
    } else {
      const matchN = token.match(patNoQual);
      if (matchN) {
        [, c, t, n] = matchN;
      } else {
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

    const signalId: SignalID = { type: t || null, name: n! || null, quality: q };
    return makeSignal(signalId, c!);
  }

  function parseStringExpr(): ASTExpr {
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
        } else {
          str += ch;
        }
      }
      if (quoteCount % 2 === 1) {
        str += ' ';
      }
    }

    return makeString(str);
  }

  function parseRegisterExpr(alias?: string): ASTExpr {
    const address = parseAddress(alias || 'reg');
    return makeRegister(address);
  }

  function parseReadOnlyRegister(name: string): ASTExpr {
    if (name.includes('ipt')) {
      return makeSpecialRegisterRO(REG_IP);
    } else if (name.includes('clk')) {
      return makeSpecialRegisterRO(REG_CLK);
    } else if (name.includes('sp') && name === 'sp') {
      return makeSpecialRegisterRO(REG_SP);
    } else if (name.includes('bp') && name === 'bp') {
      return makeSpecialRegisterRO(REG_BP);
    } else {
      // cnr, cng, cnl, cnm1-cnm4
      const match = name.match(/cn([rglm])(\d*)/);
      if (match) {
        const [, w, i] = match;
        if (w === 'm' && i) {
          return makeSpecialRegisterRO(REG_CNM + Number(i) - 1);
        } else if (w === 'r') {
          return makeSpecialRegisterRO(REG_CNR);
        } else if (w === 'g') {
          return makeSpecialRegisterRO(REG_CNG);
        } else if (w === 'l') {
          return makeSpecialRegisterRO(REG_CNL);
        }
      }
      throw new ParseError(`Unknown register '${name}'`);
    }
  }

  function parseMemoryExpr(alias?: string): ASTExpr {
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
    } else {
      // Just mem1 with no address -> memory bank reference
      return bankStr ? makeMemoryBank(bank) : makeChannel('memory');
    }
  }

  function parseLogNetExpr(alias?: string): ASTExpr {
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

  function parseInputExpr(color: string): ASTExpr {
    const address = parseAddress(color);
    return makeWire(color, address);
  }

  function parseOutputExpr(): ASTExpr {
    if (peek() === 'out') {
      consume();
      // Deprecated bare 'out' (v0.2.0+)
      return makeWire('out', { addr: null, pointer: false });
    }
    const address = parseAddress('out');
    return makeWire('out', address);
  }

  // Main expression parser
  function parseExpr(): ASTExpr | null {
    const current = peek();
    if (!current) return null;

    const fc = current[0];

    if (fc === '#') {
      return makeComment();
    } else if (fc === ':') {
      return makeLabel(consume());
    } else if (/^-?[\d.]*\[/.test(current)) {
      return parseSignalExpr();
    } else if (/^-?\d/.test(current)) {
      return makeValue(consume());
    } else if (fc === "'") {
      return parseStringExpr();
    } else {
      const token = rewriteLowerAndPeek();

      if (token.startsWith('red')) {
        return parseInputExpr('red');
      } else if (token.startsWith('green')) {
        return parseInputExpr('green');
      } else if (token.startsWith('out')) {
        return parseOutputExpr();
      } else if (token.startsWith('mem')) {
        return parseMemoryExpr();
      } else if (/^m\d[@\[]?\d?/.test(token)) {
        return parseMemoryExpr('m');
      } else if (token.startsWith('lgn')) {
        return parseLogNetExpr();
      } else if (token.startsWith('logi')) {
        return parseLogNetExpr('logi');
      } else if (token.startsWith('reg')) {
        return parseRegisterExpr();
      } else if (/^r@?\d/.test(token)) {
        return parseRegisterExpr('r');
      } else if (token.startsWith('var') || /^v@?\d/.test(token)) {
        // Stack variable (v0.4.65+) - parse as register-like for now
        return parseRegisterExpr(token.startsWith('var') ? 'var' : 'v');
      } else if (hasPattern(token, RO_PATTERNS)) {
        return parseReadOnlyRegister(consume());
      } else if (token === 'sp') {
        consume();
        return makeSpecialRegisterRO(REG_SP);
      } else if (token === 'bp') {
        consume();
        return makeSpecialRegisterRO(REG_BP);
      } else {
        // Must be an opcode - return null to let parseOp handle it
        return null;
      }
    }
  }

  // Parse top-level: first expression is either a label, comment, or opcode
  function parseTop(): ASTLine {
    const current = peek();
    if (!current) return makeComment();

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
    const node: OpNode | ICNode = isSIMD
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
      } else {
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
export function compile(text: string): { ast: ASTLine[]; lines: string[] } {
  const lines = text.endsWith('\n') ? text.slice(0, -1).split('\n') : text.split('\n');
  const ast: ASTLine[] = [];

  for (let i = 0; i < lines.length; i++) {
    try {
      const tokens = tokenize(lines[i]);
      ast.push(parse(tokens));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      ast.push({ type: 'error', error: msg } as ErrorNode);
    }
  }

  return { ast, lines };
}

export { parse, ParseError };
