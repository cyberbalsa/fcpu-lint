# fcpu-lint

Offline linter and simulator for [fCPU](https://mods.factorio.com/mod/fcpu) assembly. Catches errors before you paste code into the game and lets you trace execution tick-by-tick without launching Factorio.

Built against the fCPU v0.4.39 instruction set. Parsing and execution semantics are taken directly from the mod's Lua source (`compiler.lua`, `opcodes.lua`, `controller.lua`).


## Install

Requires Node.js 18+.

Quick use (no install):
```
npx github:cyberbalsa/fcpu-lint program.asm
```

Or install globally:
```
npm install -g github:cyberbalsa/fcpu-lint
fcpu-lint program.asm
```

`npm test` builds and runs the full 92-test suite.


## Usage

There are three commands. If you omit the command, it defaults to `lint`.

```
fcpu-lint <file> [lint|run|trace] [options]
```

`lint` checks for static errors. `run` simulates and prints the final state. `trace` shows every tick.

Options: `--max-ticks N` (default 1000), `--red 'type=name:value,...'`, `--green '...'`, `--break N`, `--no-color`, `--no-regs`, `--no-output`, `--mem`.


## Linting

Given `errors.fcpu`:

```
; Test error detection
foo r1 r2         ; unknown opcode
add r1            ; wrong operand count
mov ipt 5         ; write to read-only
jmp :nowhere      ; undefined label
mov r65 1         ; register out of range
div r1 0          ; division by zero
:unused_label     ; unused label
```

```
$ fcpu-lint errors.fcpu
  L2: error: Unknown opcode 'foo'
  L3: error: 'add' expects 2-3 operand(s), got 1
  L4: error: Cannot write to read-only register
  L5: error: Undefined label ':nowhere'
  L6: error: Register index 65 out of range [1..64]
  L7: warning: Division by zero
  L8: warning: Unused label ':unused_label'

5 error(s), 2 warning(s)
```

The linter catches unknown opcodes, wrong operand counts, type mismatches, undefined/duplicate/unused labels, writes to read-only registers (ipt, clk, cnr, cng, cnl), out-of-range register/output/memory indices, static division by zero, and unreachable code after `hlt`.

A clean file just prints:

```
$ fcpu-lint counter.fcpu
No issues found (9 lines)
```


## Tracing execution

Given `counter.fcpu`:

```
; Simple counter - increments r1 each tick
mov r1 0
:loop
inc r1
teq r1 10
jmp :done
jmp :loop
:done
hlt
```

```
$ fcpu-lint counter.fcpu trace --no-color
[tick 0001] L  2: mov r1 0                       | -> advance
[tick 0002] L  4: inc r1                         | -> advance
         r1: 0 -> 1
[tick 0003] L  5: teq r1 10                      | -> skip next
[tick 0004] L  7: jmp :loop                      | -> jump :loop
[tick 0005] L  4: inc r1                         | -> advance
         r1: 1 -> 2
...
[tick 0029] L  4: inc r1                         | -> advance
         r1: 9 -> 10
[tick 0030] L  5: teq r1 10                      | -> advance
[tick 0031] L  6: jmp :done                      | -> jump :done
[tick 0032] L  9: hlt                            | HALTED

=== Final State ===
  Ticks: 32
  State: HALTED
  IP: 2
  Clock: 32
  Registers: r1=10
```

Each line shows the tick number, the source line being executed, and the result (advance, jump, skip, block, halt, sleep). Register changes are printed as diffs below the instruction that caused them.


## Fibonacci

```
; Fibonacci sequence in registers r1, r2
; Stops when r2 exceeds 100
mov r1 0
mov r2 1
:loop
mov r3 r2
add r2 r1 r2
mov r1 r3
tgt r2 100
hlt           ; halt if r2 > 100 (test true = execute next)
jmp :loop     ; otherwise loop
```

```
$ fcpu-lint fibonacci.fcpu trace --no-color
[tick 0001] L  3: mov r1 0                       | -> advance
[tick 0002] L  4: mov r2 1                       | -> advance
         r2: 0 -> 1
[tick 0003] L  6: mov r3 r2                      | -> advance
         r3: 0 -> 1
[tick 0004] L  7: add r2 r1 r2                   | -> advance
[tick 0005] L  8: mov r1 r3                      | -> advance
         r1: 0 -> 1
[tick 0006] L  9: tgt r2 100                     | -> skip next
[tick 0007] L 11: jmp :loop                      | -> jump :loop
...
[tick 0054] L  7: add r2 r1 r2                   | -> advance
         r2: 89 -> 144
[tick 0055] L  8: mov r1 r3                      | -> advance
         r1: 55 -> 89
[tick 0056] L  9: tgt r2 100                     | -> advance
[tick 0057] L 10: hlt                            | HALTED

=== Final State ===
  Ticks: 57
  State: HALTED
  IP: 11
  Clock: 57
  Registers: r1=89, r2=144, r3=89
```

The sequence 0, 1, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144 is computed in r2. It halts the first time r2 exceeds 100.


## Signal types

fCPU signals carry both a value and a type. The simulator tracks these through register operations:

```
; Signal manipulation example
mov r1 42[item=iron-plate]
mov r2 100[item=copper-plate]
mov out1 r1
mov out2 r2
ssv r1 99           ; change value, keep type
sst r2 [fluid=water] ; change type, keep value
hlt
```

```
$ fcpu-lint signals.fcpu trace --no-color
[tick 0001] L  2: mov r1 42[item=iron-plate]     | -> advance
         r1: 0 -> 42[item=iron-plate]
[tick 0002] L  3: mov r2 100[item=copper-plate]  | -> advance
         r2: 0 -> 100[item=copper-plate]
[tick 0003] L  4: mov out1 r1                    | -> advance
         out1: nil -> 42[item=iron-plate]
[tick 0004] L  5: mov out2 r2                    | -> advance
         out2: nil -> 100[item=copper-plate]
[tick 0005] L  6: ssv r1 99                      | -> advance
         r1: 42[item=iron-plate] -> 99[item=iron-plate]
[tick 0006] L  7: sst r2 [fluid=water]           | -> advance
         r2: 100[item=copper-plate] -> 100[fluid=water]
[tick 0007] L  8: hlt                            | HALTED

=== Final State ===
  Ticks: 7
  State: HALTED
  IP: 2
  Clock: 7
  Registers: r1=99[item=iron-plate], r2=100[fluid=water]
  Outputs: out1=42[item=iron-plate], out2=100[item=copper-plate]
```


## Running without trace

`run` skips the per-tick output and just prints the final state. Useful for verifying end results.

```
$ fcpu-lint arithmetic.fcpu run --no-color

=== Final State ===
  Ticks: 9
  State: HALTED
  IP: 2
  Clock: 9
  Registers: r1=10, r2=3, r3=13, r4=7, r5=30, r6=3.3333333333333335, r7=1, r8=27
```


## Wire inputs

You can provide simulated input signals on the red and green wires:

```
fcpu-lint program.fcpu trace --red 'item=iron-plate:100,virtual=signal-A:42'
```

The format is `type=name:value` separated by commas. Supported types: `item`, `fluid`, `virtual`.


## What it covers

The tokenizer and parser replicate the behavior of `compiler.lua` from fCPU v0.4.39. All scalar opcodes are implemented (arithmetic, bitwise, trig, flow control, test/branch, blocking, signal manipulation, memory, output). SIMD instructions (`x*` prefix) are recognized by the linter and partially simulated (`xmin`, `xmax`, `xavg`, `xmini`, `xmaxi` work; the rest are stubs since they depend on in-game combinator hardware). Stack operations from v0.4.65 (`push`, `pop`, `call`, `ret`, `enter`, `leave`) are implemented but the local mod doesn't use them.

The `uiss` and `ugpf` opcodes return stub values since they query Factorio's prototype database which doesn't exist outside the game.
