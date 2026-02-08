import { describe, it } from 'node:test';
import * as assert from 'node:assert';
import { compile } from '../src/parser.js';
import { simulate, createCPUState } from '../src/simulator.js';
import { PSTATE_HALTED, PSTATE_RUNNING } from '../src/types.js';

function run(source: string, maxTicks: number = 1000) {
  const { ast, lines } = compile(source);
  return simulate(ast, lines, { maxTicks });
}

describe('Simulator', () => {
  it('mov sets register value', () => {
    const { state } = run('mov r1 42\nhlt');
    assert.strictEqual(state.regs[1].count, 42);
  });

  it('add with 3 operands', () => {
    const { state } = run('add r1 10 20\nhlt');
    assert.strictEqual(state.regs[1].count, 30);
  });

  it('add with 2 operands (in-place)', () => {
    const { state } = run('mov r1 10\nadd r1 20\nhlt');
    assert.strictEqual(state.regs[1].count, 30);
  });

  it('sub', () => {
    const { state } = run('sub r1 50 20\nhlt');
    assert.strictEqual(state.regs[1].count, 30);
  });

  it('mul', () => {
    const { state } = run('mul r1 5 6\nhlt');
    assert.strictEqual(state.regs[1].count, 30);
  });

  it('div', () => {
    const { state } = run('div r1 10 3\nhlt');
    assert.ok(Math.abs(state.regs[1].count - 3.3333333333333335) < 0.0001);
  });

  it('mod', () => {
    const { state } = run('mod r1 10 3\nhlt');
    assert.strictEqual(state.regs[1].count, 1);
  });

  it('pow', () => {
    const { state } = run('pow r1 2 10\nhlt');
    assert.strictEqual(state.regs[1].count, 1024);
  });

  it('inc', () => {
    const { state } = run('mov r1 5\ninc r1\nhlt');
    assert.strictEqual(state.regs[1].count, 6);
  });

  it('dec', () => {
    const { state } = run('mov r1 5\ndec r1\nhlt');
    assert.strictEqual(state.regs[1].count, 4);
  });

  it('subi (reverse subtract)', () => {
    const { state } = run('mov r1 3\nsubi r1 10\nhlt');
    assert.strictEqual(state.regs[1].count, 7); // 10 - 3 = 7
  });

  it('floor', () => {
    const { state } = run('mov r1 3.7\nfloor r1\nhlt');
    assert.strictEqual(state.regs[1].count, 3);
  });

  it('ceil', () => {
    const { state } = run('mov r1 3.2\nceil r1\nhlt');
    assert.strictEqual(state.regs[1].count, 4);
  });

  it('round', () => {
    const { state } = run('mov r1 3.5\nround r1\nhlt');
    assert.strictEqual(state.regs[1].count, 4);
  });

  it('fract', () => {
    const { state } = run('mov r1 3.75\nfract r1\nhlt');
    assert.ok(Math.abs(state.regs[1].count - 0.75) < 0.0001);
  });

  it('cos', () => {
    const { state } = run('cos r1 r2 0\nhlt');
    assert.strictEqual(state.regs[1].count, 1);
  });

  it('sin', () => {
    const { state } = run('sin r1 r2 0\nhlt');
    assert.strictEqual(state.regs[1].count, 0);
  });

  it('band', () => {
    const { state } = run('band r1 255 15\nhlt');
    assert.strictEqual(state.regs[1].count, 15);
  });

  it('bor', () => {
    const { state } = run('bor r1 240 15\nhlt');
    assert.strictEqual(state.regs[1].count, 255);
  });

  it('bnot', () => {
    const { state } = run('mov r1 0\nbnot r1\nhlt');
    assert.strictEqual(state.regs[1].count, -1); // ~0 = -1 in two's complement
  });

  it('jmp to label', () => {
    const { state } = run('jmp :end\nmov r1 42\n:end\nhlt');
    assert.strictEqual(state.regs[1].count, 0); // r1 not set (skipped)
  });

  it('jmp to absolute address', () => {
    const { state } = run('jmp 3\nmov r1 42\nhlt');
    assert.strictEqual(state.regs[1].count, 0); // r1 not set (skipped)
  });

  it('hlt stops execution', () => {
    const { state } = run('hlt\nmov r1 42');
    assert.strictEqual(state.programState, PSTATE_HALTED);
    assert.strictEqual(state.regs[1].count, 0);
  });

  it('teq true executes next', () => {
    const { state } = run('mov r1 5\nteq r1 5\nmov r2 1\nhlt');
    assert.strictEqual(state.regs[2].count, 1);
  });

  it('teq false skips next', () => {
    const { state } = run('mov r1 5\nteq r1 6\nmov r2 1\nhlt');
    assert.strictEqual(state.regs[2].count, 0);
  });

  it('tne', () => {
    const { state } = run('mov r1 5\ntne r1 6\nmov r2 1\nhlt');
    assert.strictEqual(state.regs[2].count, 1);
  });

  it('tgt', () => {
    const { state } = run('mov r1 10\ntgt r1 5\nmov r2 1\nhlt');
    assert.strictEqual(state.regs[2].count, 1);
  });

  it('tlt', () => {
    const { state } = run('mov r1 3\ntlt r1 5\nmov r2 1\nhlt');
    assert.strictEqual(state.regs[2].count, 1);
  });

  it('beq jumps on equal', () => {
    const { state } = run('mov r1 5\nbeq r1 5 :yes\nmov r2 0\njmp :end\n:yes\nmov r2 1\n:end\nhlt');
    assert.strictEqual(state.regs[2].count, 1);
  });

  it('beq does not jump on not equal', () => {
    const { state } = run('mov r1 5\nbeq r1 6 :yes\nmov r2 0\njmp :end\n:yes\nmov r2 1\n:end\nhlt');
    assert.strictEqual(state.regs[2].count, 0);
  });

  it('mov with signal type', () => {
    const { state } = run('mov r1 42[item=iron-plate]\nhlt');
    assert.strictEqual(state.regs[1].count, 42);
    assert.strictEqual(state.regs[1].signal?.type, 'item');
    assert.strictEqual(state.regs[1].signal?.name, 'iron-plate');
  });

  it('ssv changes value preserves type', () => {
    const { state } = run('mov r1 42[item=iron-plate]\nssv r1 99\nhlt');
    assert.strictEqual(state.regs[1].count, 99);
    assert.strictEqual(state.regs[1].signal?.name, 'iron-plate');
  });

  it('sst changes type preserves value', () => {
    const { state } = run('mov r1 42[item=iron-plate]\nsst r1 [fluid=water]\nhlt');
    assert.strictEqual(state.regs[1].count, 42);
    assert.strictEqual(state.regs[1].signal?.type, 'fluid');
    assert.strictEqual(state.regs[1].signal?.name, 'water');
  });

  it('swp exchanges registers', () => {
    const { state } = run('mov r1 10\nmov r2 20\nswp r1 r2\nhlt');
    assert.strictEqual(state.regs[1].count, 20);
    assert.strictEqual(state.regs[2].count, 10);
  });

  it('clr resets all registers', () => {
    const { state } = run('mov r1 42\nmov r2 99\nclr\nhlt');
    assert.strictEqual(state.regs[1].count, 0);
    assert.strictEqual(state.regs[2].count, 0);
  });

  it('mov to output', () => {
    const { state } = run('mov r1 42[item=iron-plate]\nmov out1 r1\nhlt');
    assert.ok(state.output[1]);
    assert.strictEqual(state.output[1]!.count, 42);
    assert.strictEqual(state.output[1]!.signal?.name, 'iron-plate');
  });

  it('lea loads label address', () => {
    const { state } = run(':target\nlea r1 :target\nhlt');
    assert.strictEqual(state.regs[1].count, 2); // line after label
  });

  it('counter loop terminates', () => {
    const { state, ticks } = run('mov r1 0\n:loop\ninc r1\nteq r1 10\njmp :done\njmp :loop\n:done\nhlt');
    assert.strictEqual(state.regs[1].count, 10);
    assert.strictEqual(state.programState, PSTATE_HALTED);
  });

  it('fibonacci computes correctly', () => {
    const { state } = run(
      'mov r1 0\nmov r2 1\n:loop\nmov r3 r2\nadd r2 r1 r2\nmov r1 r3\ntgt r2 100\nhlt\njmp :loop'
    );
    assert.strictEqual(state.regs[2].count, 144);
    assert.strictEqual(state.regs[1].count, 89);
  });

  it('max ticks prevents infinite loops', () => {
    const { state, ticks, error } = run(':loop\njmp :loop', 100);
    assert.ok(error?.includes('Max ticks'));
    assert.strictEqual(ticks, 100);
  });

  it('division by zero error', () => {
    const { error } = run('div r1 10 0\nhlt');
    assert.ok(error?.includes('Division by zero'));
  });

  it('indirect register addressing', () => {
    const { state } = run('mov r1 2\nmov r2 42\nmov r3 r@1\nhlt');
    assert.strictEqual(state.regs[3].count, 42); // r@1 -> r[r1] -> r[2] -> 42
  });

  it('NOP and label lines skipped', () => {
    const { state, ticks } = run('; comment\n:label\nmov r1 42\nhlt');
    assert.strictEqual(state.regs[1].count, 42);
    // Should only take 2 ticks: mov + hlt (comment and label skipped)
    assert.strictEqual(ticks, 2);
  });

  it('dig extracts digits', () => {
    const { state } = run('mov r1 12345\ndig r1 0\nhlt');
    assert.strictEqual(state.regs[1].count, 5); // rightmost digit
  });

  it('memory operations', () => {
    const { state } = run('emit mem1 42[item=iron-plate]\nmov r1 mem1[1]\nhlt');
    assert.strictEqual(state.regs[1].count, 42);
    assert.strictEqual(state.regs[1].signal?.name, 'iron-plate');
  });

  it('slp pauses execution', () => {
    const { state, ticks } = run('slp 5\nhlt', 100);
    assert.strictEqual(state.programState, PSTATE_HALTED);
    // sleep 5 ticks + 1 for slp + 1 for hlt = ~7 ticks
    assert.ok(ticks > 5);
  });

  it('clk register increments', () => {
    const { state } = run('mov r1 clk\nnop\nmov r2 clk\nhlt');
    // r1 gets clock at tick 1, r2 gets clock at tick 3
    assert.ok(state.regs[2].count > state.regs[1].count);
  });
});
