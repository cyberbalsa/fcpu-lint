import { describe, it } from 'node:test';
import * as assert from 'node:assert';
import { compile } from '../src/parser.js';
import { lint } from '../src/linter.js';

function lintSource(source: string) {
  const { ast, lines } = compile(source);
  return lint(ast, lines);
}

describe('Linter', () => {
  it('clean program produces no errors', () => {
    const diags = lintSource('mov r1 42\nhlt');
    const errors = diags.filter(d => d.severity === 'error');
    assert.strictEqual(errors.length, 0);
  });

  it('detects unknown opcode', () => {
    const diags = lintSource('foo r1 42');
    assert.ok(diags.some(d => d.severity === 'error' && d.message.includes('Unknown opcode')));
  });

  it('detects wrong operand count', () => {
    const diags = lintSource('add r1');
    assert.ok(diags.some(d => d.severity === 'error' && d.message.includes('operand')));
  });

  it('detects write to read-only register', () => {
    const diags = lintSource('mov ipt 5');
    assert.ok(diags.some(d => d.severity === 'error' && d.message.includes('read-only')));
  });

  it('detects undefined label', () => {
    const diags = lintSource('jmp :nowhere');
    assert.ok(diags.some(d => d.severity === 'error' && d.message.includes('Undefined label')));
  });

  it('detects register out of range', () => {
    const diags = lintSource('mov r65 1');
    assert.ok(diags.some(d => d.severity === 'error' && d.message.includes('out of range')));
  });

  it('detects output out of range', () => {
    const diags = lintSource('mov out257 r1');
    assert.ok(diags.some(d => d.severity === 'error' && d.message.includes('out of range')));
  });

  it('detects memory bank out of range', () => {
    const diags = lintSource('mov r1 mem5[1]');
    assert.ok(diags.some(d => d.severity === 'error' && d.message.includes('out of range')));
  });

  it('warns on division by zero', () => {
    const diags = lintSource('div r1 0');
    assert.ok(diags.some(d => d.severity === 'warning' && d.message.includes('Division by zero')));
  });

  it('warns on unused labels', () => {
    const diags = lintSource(':unused\nhlt');
    assert.ok(diags.some(d => d.severity === 'warning' && d.message.includes('Unused label')));
  });

  it('warns on unreachable code after hlt', () => {
    const diags = lintSource('hlt\nmov r1 42');
    assert.ok(diags.some(d => d.severity === 'warning' && d.message.includes('Unreachable')));
  });

  it('does not warn on code after test+hlt pattern', () => {
    const diags = lintSource('teq r1 0\nhlt\njmp :somewhere\n:somewhere\nnop');
    assert.ok(!diags.some(d => d.severity === 'warning' && d.message.includes('Unreachable')));
  });

  it('detects duplicate labels', () => {
    const diags = lintSource(':dup\nnop\n:dup\nhlt');
    assert.ok(diags.some(d => d.severity === 'error' && d.message.includes('Duplicate label')));
  });

  it('valid jump target produces no error', () => {
    const diags = lintSource(':loop\njmp :loop');
    const errors = diags.filter(d => d.severity === 'error');
    assert.strictEqual(errors.length, 0);
  });

  it('accepts all valid opcodes', () => {
    const opcodes = [
      'nop', 'hlt',
      'mov r1 42', 'ssv r1 42', 'sst r1 [item=iron-plate]',
      'add r1 10', 'sub r1 10', 'mul r1 10', 'div r1 10', 'mod r1 10', 'pow r1 10',
      'add r1 r2 10', 'sub r1 r2 10',
      'inc r1', 'dec r1',
      'fract r1', 'floor r1', 'round r1', 'ceil r1',
      'cos r1 r2', 'sin r1 r2', 'tan r1 r2', 'sqrt r1 r2', 'exp r1 r2', 'ln r1 r2',
      'atan2 r1 r2 r3', 'rnd r1 r2 r3',
      'band r1 r2', 'bor r1 r2', 'bxor r1 r2', 'bnot r1', 'bsl r1 r2', 'bsr r1 r2',
      'teq r1 r2', 'tne r1 r2', 'tgt r1 r2', 'tlt r1 r2', 'tge r1 r2', 'tle r1 r2',
      'swp r1 r2', 'swpt r1 r2', 'swpv r1 r2',
      'jmp 1', 'slp 5',
    ];
    for (const op of opcodes) {
      const diags = lintSource(op);
      const errors = diags.filter(d => d.severity === 'error');
      assert.strictEqual(errors.length, 0, `Unexpected error for '${op}': ${errors.map(e => e.message).join(', ')}`);
    }
  });
});
