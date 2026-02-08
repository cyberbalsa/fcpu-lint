import { describe, it } from 'node:test';
import * as assert from 'node:assert';
import { tokenize } from '../src/tokenizer.js';
import { parse, compile } from '../src/parser.js';

describe('Tokenizer', () => {
  it('splits whitespace-separated tokens', () => {
    assert.deepStrictEqual(tokenize('mov r1 42'), ['mov', 'r1', '42']);
  });

  it('handles semicolon comments', () => {
    assert.deepStrictEqual(tokenize('mov r1 42 ; comment'), ['mov', 'r1', '42', '# comment']);
  });

  it('handles hash comments', () => {
    assert.deepStrictEqual(tokenize('mov r1 42 # comment'), ['mov', 'r1', '42', '# comment']);
  });

  it('handles empty lines', () => {
    assert.deepStrictEqual(tokenize(''), []);
    assert.deepStrictEqual(tokenize('   '), []);
  });

  it('handles comment-only lines', () => {
    assert.deepStrictEqual(tokenize('; just a comment'), ['# just a comment']);
  });
});

describe('Parser', () => {
  it('parses empty lines as nop', () => {
    const { ast } = compile('');
    assert.strictEqual(ast[0].type, 'nop');
  });

  it('parses comments as nop', () => {
    const { ast } = compile('# hello');
    assert.strictEqual(ast[0].type, 'nop');
  });

  it('parses labels', () => {
    const { ast } = compile(':start');
    assert.strictEqual(ast[0].type, 'label');
    if (ast[0].type === 'label') {
      assert.strictEqual(ast[0].label, ':start');
    }
  });

  it('parses simple opcodes', () => {
    const { ast } = compile('nop');
    assert.strictEqual(ast[0].type, 'op');
    if (ast[0].type === 'op') {
      assert.strictEqual(ast[0].name, 'nop');
      assert.strictEqual(ast[0].expr.length, 0);
    }
  });

  it('parses mov with register and value', () => {
    const { ast } = compile('mov r1 42');
    assert.strictEqual(ast[0].type, 'op');
    if (ast[0].type === 'op') {
      assert.strictEqual(ast[0].name, 'mov');
      assert.strictEqual(ast[0].expr.length, 2);
      assert.strictEqual(ast[0].expr[0].type, 'register');
      assert.strictEqual(ast[0].expr[1].type, 'value');
      if (ast[0].expr[1].type === 'value') {
        assert.strictEqual(ast[0].expr[1].count, 42);
      }
    }
  });

  it('parses register short aliases', () => {
    const { ast } = compile('mov r3 10');
    if (ast[0].type === 'op') {
      const reg = ast[0].expr[0];
      assert.strictEqual(reg.type, 'register');
      if (reg.type === 'register') {
        assert.strictEqual(reg.addr, 3);
        assert.strictEqual(reg.pointer, false);
      }
    }
  });

  it('parses indirect addressing', () => {
    const { ast } = compile('mov r@1 42');
    if (ast[0].type === 'op') {
      const reg = ast[0].expr[0];
      assert.strictEqual(reg.type, 'register');
      if (reg.type === 'register') {
        assert.strictEqual(reg.addr, 1);
        assert.strictEqual(reg.pointer, true);
      }
    }
  });

  it('parses signal literals', () => {
    const { ast } = compile('mov r1 42[item=iron-plate]');
    if (ast[0].type === 'op') {
      const sig = ast[0].expr[1];
      assert.strictEqual(sig.type, 'signal');
      if (sig.type === 'signal') {
        assert.strictEqual(sig.count, 42);
        assert.strictEqual(sig.signal.type, 'item');
        assert.strictEqual(sig.signal.name, 'iron-plate');
      }
    }
  });

  it('parses type-only signals', () => {
    const { ast } = compile('sst r1 [item=iron-plate]');
    if (ast[0].type === 'op') {
      const sig = ast[0].expr[1];
      assert.strictEqual(sig.type, 'type');
      if (sig.type === 'type') {
        assert.strictEqual(sig.signal.type, 'item');
        assert.strictEqual(sig.signal.name, 'iron-plate');
      }
    }
  });

  it('parses virtual-signal type', () => {
    const { ast } = compile('mov r1 1[virtual-signal=signal-A]');
    if (ast[0].type === 'op') {
      const sig = ast[0].expr[1];
      assert.strictEqual(sig.type, 'signal');
      if (sig.type === 'signal') {
        assert.strictEqual(sig.signal.type, 'virtual');
        assert.strictEqual(sig.signal.name, 'signal-A');
      }
    }
  });

  it('parses memory with bracket addressing', () => {
    const { ast } = compile('mov r1 mem1[3]');
    if (ast[0].type === 'op') {
      const mem = ast[0].expr[1];
      assert.strictEqual(mem.type, 'memory');
      if (mem.type === 'memory') {
        assert.strictEqual(mem.bank, 1);
        assert.strictEqual(mem.addr, 3);
        assert.strictEqual(mem.pointer, false);
      }
    }
  });

  it('parses memory with pointer addressing', () => {
    const { ast } = compile('mov r1 mem2@r1');
    if (ast[0].type === 'op') {
      const mem = ast[0].expr[1];
      assert.strictEqual(mem.type, 'memory');
      if (mem.type === 'memory') {
        assert.strictEqual(mem.bank, 2);
        // pointer should be true
        assert.strictEqual(mem.pointer, true);
      }
    }
  });

  it('parses memory short alias', () => {
    const { ast } = compile('mov r1 m1[5]');
    if (ast[0].type === 'op') {
      const mem = ast[0].expr[1];
      assert.strictEqual(mem.type, 'memory');
      if (mem.type === 'memory') {
        assert.strictEqual(mem.bank, 1);
        assert.strictEqual(mem.addr, 5);
      }
    }
  });

  it('parses output wire', () => {
    const { ast } = compile('mov out1 r1');
    if (ast[0].type === 'op') {
      const wire = ast[0].expr[0];
      assert.strictEqual(wire.type, 'wire');
      if (wire.type === 'wire') {
        assert.strictEqual(wire.color, 'out');
        assert.strictEqual(wire.addr, 1);
      }
    }
  });

  it('parses red/green wire', () => {
    const { ast } = compile('fir r1 [item=iron-plate]');
    if (ast[0].type === 'op') {
      assert.strictEqual(ast[0].name, 'fir');
    }
  });

  it('parses SIMD opcodes as ic type', () => {
    const { ast } = compile('xadd mem1 mem2 10');
    assert.strictEqual(ast[0].type, 'ic');
    if (ast[0].type === 'ic') {
      assert.strictEqual(ast[0].name, 'xadd');
    }
  });

  it('parses string literals', () => {
    const { ast } = compile("ugpf r1 [item=iron-plate] 'stack_size'");
    if (ast[0].type === 'op') {
      const str = ast[0].expr[2];
      assert.strictEqual(str.type, 'string');
      if (str.type === 'string') {
        assert.strictEqual(str.str, 'stack_size');
      }
    }
  });

  it('parses read-only registers', () => {
    const { ast } = compile('mov r1 ipt');
    if (ast[0].type === 'op') {
      const reg = ast[0].expr[1];
      assert.strictEqual(reg.type, 'register');
      if (reg.type === 'register') {
        assert.strictEqual(reg.special, true);
        assert.strictEqual(reg.addr, 1000); // REG_IP
      }
    }
  });

  it('parses clk register', () => {
    const { ast } = compile('mov r1 clk');
    if (ast[0].type === 'op') {
      const reg = ast[0].expr[1];
      assert.strictEqual(reg.type, 'register');
      if (reg.type === 'register') {
        assert.strictEqual(reg.special, true);
        assert.strictEqual(reg.addr, 1003); // REG_CLK
      }
    }
  });

  it('case insensitive opcodes', () => {
    const { ast } = compile('MOV R1 42');
    assert.strictEqual(ast[0].type, 'op');
    if (ast[0].type === 'op') {
      assert.strictEqual(ast[0].name, 'mov');
    }
  });

  it('reports parse errors', () => {
    const { ast } = compile('mov r1 [badtype=foo]');
    assert.strictEqual(ast[0].type, 'error');
  });

  it('parses negative numbers', () => {
    const { ast } = compile('mov r1 -42');
    if (ast[0].type === 'op') {
      const val = ast[0].expr[1];
      assert.strictEqual(val.type, 'value');
      if (val.type === 'value') {
        assert.strictEqual(val.count, -42);
      }
    }
  });

  it('parses floating point numbers', () => {
    const { ast } = compile('mov r1 3.14');
    if (ast[0].type === 'op') {
      const val = ast[0].expr[1];
      assert.strictEqual(val.type, 'value');
      if (val.type === 'value') {
        assert.strictEqual(val.count, 3.14);
      }
    }
  });

  it('parses multi-line programs', () => {
    const { ast } = compile('mov r1 0\ninc r1\nhlt');
    assert.strictEqual(ast.length, 3);
    assert.strictEqual(ast[0].type, 'op');
    assert.strictEqual(ast[1].type, 'op');
    assert.strictEqual(ast[2].type, 'op');
  });

  it('parses lognet expressions', () => {
    const { ast } = compile('mov r1 lgn[1]');
    if (ast[0].type === 'op') {
      const lgn = ast[0].expr[1];
      assert.strictEqual(lgn.type, 'lognet');
      if (lgn.type === 'lognet') {
        assert.strictEqual(lgn.addr, 1);
        assert.strictEqual(lgn.pointer, false);
      }
    }
  });
});
