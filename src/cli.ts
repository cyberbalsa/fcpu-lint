#!/usr/bin/env node

// FCPU Lint & Simulator CLI

import * as fs from 'node:fs';
import * as path from 'node:path';
import { compile } from './parser.js';
import { lint } from './linter.js';
import { simulate, createCPUState, tick, checkSleep, TickResult } from './simulator.js';
import { Signal, PSTATE_RUNNING, PSTATE_HALTED, PSTATE_SLEEPING, Diagnostic } from './types.js';
import {
  TraceOptions, snapshotRegs, snapshotOutput,
  formatTrace, formatFinalState,
} from './trace.js';

const VERSION = '1.0.0';

interface CLIOptions {
  command: 'lint' | 'run' | 'trace';
  file: string;
  maxTicks: number;
  redSignals: Signal[];
  greenSignals: Signal[];
  breakpoints: Set<number>;
  quiet: boolean;
  color: boolean;
  showRegs: boolean;
  showMem: boolean;
  showOutput: boolean;
}

function printHelp(): void {
  console.log(`fcpu-lint v${VERSION} - FCPU Assembly Linter & Simulator

Usage: fcpu-lint <file.fcpu> [command] [options]

Commands:
  lint     Static analysis only (default)
  run      Simulate execution
  trace    Simulate with execution flow output

Options:
  --max-ticks <N>     Max simulation ticks (default: 1000)
  --red <signals>     Red wire input signals (format: 'type=name:value,...')
  --green <signals>   Green wire input signals
  --break <line>      Set breakpoint at line number
  --quiet             Only show errors
  --no-color          Disable colored output
  --regs              Show register changes in trace (default: on)
  --no-regs           Hide register changes in trace
  --mem               Show memory state in trace
  --output            Show output changes in trace (default: on)
  --no-output         Hide output changes in trace
  --help              Show this help
  --version           Show version

Signal format: 'item=iron-plate:100,virtual=signal-A:42'
  Each signal is: <type>=<name>:<value>
  Types: item, fluid, virtual, recipe, quality

Examples:
  fcpu-lint program.fcpu
  fcpu-lint program.fcpu lint
  fcpu-lint program.fcpu run --max-ticks 500
  fcpu-lint program.fcpu trace --red 'item=iron-plate:100'
  fcpu-lint program.fcpu trace --break 10`);
}

function parseSignals(str: string): Signal[] {
  if (!str) return [];
  const signals: Signal[] = [];

  for (const part of str.split(',')) {
    const match = part.trim().match(/^([a-z-]+)=([a-z0-9-_]+):(-?\d+(?:\.\d+)?)$/);
    if (match) {
      const [, type, name, value] = match;
      signals.push({
        signal: { type: type === 'virtual-signal' ? 'virtual' : type, name, quality: undefined },
        count: Number(value),
      });
    } else {
      console.error(`Warning: Could not parse signal '${part}'`);
    }
  }

  return signals;
}

function parseArgs(args: string[]): CLIOptions {
  const opts: CLIOptions = {
    command: 'lint',
    file: '',
    maxTicks: 1000,
    redSignals: [],
    greenSignals: [],
    breakpoints: new Set(),
    quiet: false,
    color: process.stdout.isTTY ?? false,
    showRegs: true,
    showMem: false,
    showOutput: true,
  };

  let i = 0;
  while (i < args.length) {
    const arg = args[i];

    if (arg === '--help' || arg === '-h') {
      printHelp();
      process.exit(0);
    } else if (arg === '--version' || arg === '-v') {
      console.log(`fcpu-lint v${VERSION}`);
      process.exit(0);
    } else if (arg === '--max-ticks') {
      opts.maxTicks = Number(args[++i]);
    } else if (arg === '--red') {
      opts.redSignals = parseSignals(args[++i]);
    } else if (arg === '--green') {
      opts.greenSignals = parseSignals(args[++i]);
    } else if (arg === '--break') {
      opts.breakpoints.add(Number(args[++i]));
    } else if (arg === '--quiet' || arg === '-q') {
      opts.quiet = true;
    } else if (arg === '--no-color') {
      opts.color = false;
    } else if (arg === '--regs') {
      opts.showRegs = true;
    } else if (arg === '--no-regs') {
      opts.showRegs = false;
    } else if (arg === '--mem') {
      opts.showMem = true;
    } else if (arg === '--output') {
      opts.showOutput = true;
    } else if (arg === '--no-output') {
      opts.showOutput = false;
    } else if (arg === 'lint' || arg === 'run' || arg === 'trace') {
      opts.command = arg;
    } else if (!arg.startsWith('-') && !opts.file) {
      opts.file = arg;
    } else {
      console.error(`Unknown option: ${arg}`);
      process.exit(2);
    }

    i++;
  }

  return opts;
}

// Color helpers
const RED_C = '\x1b[31m';
const YELLOW_C = '\x1b[33m';
const GREEN_C = '\x1b[32m';
const DIM_C = '\x1b[2m';
const BOLD_C = '\x1b[1m';
const RESET = '\x1b[0m';

function fmtDiag(d: Diagnostic, color: boolean): string {
  const sev = d.severity;
  let prefix: string;
  if (color) {
    if (sev === 'error') prefix = `${RED_C}error${RESET}`;
    else if (sev === 'warning') prefix = `${YELLOW_C}warning${RESET}`;
    else prefix = `${DIM_C}info${RESET}`;
  } else {
    prefix = sev;
  }
  return `  L${d.line}: ${prefix}: ${d.message}`;
}

function main(): void {
  const args = process.argv.slice(2);
  const opts = parseArgs(args);

  if (!opts.file) {
    console.error('Error: No input file specified');
    console.error('Usage: fcpu-lint <file.fcpu> [lint|run|trace] [options]');
    process.exit(2);
  }

  // Read file
  let source: string;
  try {
    source = fs.readFileSync(opts.file, 'utf-8');
  } catch (e) {
    console.error(`Error: Cannot read file '${opts.file}'`);
    process.exit(2);
  }

  // Parse
  const { ast, lines } = compile(source);

  // Always lint first
  const diagnostics = lint(ast, lines);
  const errors = diagnostics.filter(d => d.severity === 'error');
  const warnings = diagnostics.filter(d => d.severity === 'warning');

  if (opts.command === 'lint') {
    // Lint only
    if (diagnostics.length === 0) {
      if (!opts.quiet) {
        console.log(`${opts.color ? GREEN_C : ''}No issues found${opts.color ? RESET : ''} (${lines.length} lines)`);
      }
      process.exit(0);
    }

    for (const d of diagnostics) {
      console.log(fmtDiag(d, opts.color));
    }

    console.log('');
    if (errors.length > 0) {
      console.log(`${errors.length} error(s), ${warnings.length} warning(s)`);
      process.exit(1);
    } else {
      console.log(`${warnings.length} warning(s)`);
      process.exit(0);
    }
  }

  // For run/trace: show errors but continue if only warnings
  if (errors.length > 0) {
    console.error('Lint errors found:');
    for (const d of errors) {
      console.error(fmtDiag(d, opts.color));
    }
    process.exit(1);
  }

  if (warnings.length > 0 && !opts.quiet) {
    for (const d of warnings) {
      console.error(fmtDiag(d, opts.color));
    }
    console.error('');
  }

  // Simulate
  const traceOpts: TraceOptions = {
    showRegs: opts.showRegs,
    showMem: opts.showMem,
    showOutput: opts.showOutput,
    color: opts.color,
  };

  if (opts.command === 'trace') {
    // Trace mode: show tick-by-tick execution
    const state = createCPUState(ast);
    state.programState = PSTATE_RUNNING;
    state.redWire = opts.redSignals;
    state.greenWire = opts.greenSignals;

    let tickNum = 0;

    while (tickNum < opts.maxTicks) {
      if (state.programState === PSTATE_HALTED) break;

      if (opts.breakpoints.has(state.instructionPointer)) {
        console.log(`\n${opts.color ? BOLD_C : ''}BREAKPOINT${opts.color ? RESET : ''} at line ${state.instructionPointer}`);
        break;
      }

      if (state.programState === PSTATE_SLEEPING) {
        checkSleep(state);
        tickNum++;
        continue;
      }

      const regsBefore = snapshotRegs(state);
      const outBefore = snapshotOutput(state);

      const result = tick(state, lines);
      tickNum++;

      if (result) {
        const regsAfter = snapshotRegs(state);
        const outAfter = snapshotOutput(state);

        console.log(formatTrace(tickNum, result, regsBefore, regsAfter, outBefore, outAfter, traceOpts));

        if (result.error) {
          console.error(`\n${opts.color ? RED_C : ''}Runtime error at line ${result.line}: ${result.error}${opts.color ? RESET : ''}`);
          process.exit(1);
        }
      }
    }

    if (tickNum >= opts.maxTicks && state.programState === PSTATE_RUNNING) {
      console.log(`\n${opts.color ? YELLOW_C : ''}Max ticks (${opts.maxTicks}) reached${opts.color ? RESET : ''}`);
    }

    console.log(formatFinalState(state, tickNum, traceOpts));

  } else {
    // Run mode: simulate quietly, show final state
    const { state, ticks, error } = simulate(ast, lines, {
      maxTicks: opts.maxTicks,
      redWire: opts.redSignals,
      greenWire: opts.greenSignals,
      breakpoints: opts.breakpoints,
    });

    if (error) {
      console.error(`${opts.color ? RED_C : ''}Error: ${error}${opts.color ? RESET : ''}`);
    }

    console.log(formatFinalState(state, ticks, traceOpts));

    if (error) process.exit(1);
  }
}

main();
