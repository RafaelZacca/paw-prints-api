'use strict';

// Compares the line, statement, branch and function coverage of two jest json-summary files.
// Usage: node coverage-compare.js <pr-summary.json> [base-summary.json]
// With one file, it prints the coverage and exits 0. With two, it fails (exit 1) when any
// metric is more than MAX_DROP percentage points lower in the PR than in the base.

const fs = require('node:fs');

const MAX_DROP = 0.1;
// Absorbs floating-point error so that a drop of exactly MAX_DROP passes.
const EPSILON = 1e-9;

const METRICS = ['lines', 'statements', 'branches', 'functions'];

function fail(message) {
  console.log(`::error::${message}`);
  process.exit(1);
}

function readCoverage(file, label) {
  let summary;
  try {
    summary = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    fail(`No ${label} coverage: cannot read or parse ${file}`);
  }
  const total = summary && summary.total;
  if (!total || !total.lines || !total.lines.total) fail(`No ${label} coverage: ${file} has no totals`);
  const percents = {};
  for (const name of METRICS) {
    const metric = total[name];
    if (!metric) fail(`No ${label} coverage: ${file} has no ${name} total`);
    // Computed from the counts, not the rounded pct field. A metric with nothing to cover counts as 100%.
    percents[name] = metric.total ? (100 * metric.covered) / metric.total : 100;
    // Number.isFinite rejects strings, so a malformed count can never turn into a NaN that reads as no drop.
    if (!Number.isFinite(metric.total) || !Number.isFinite(metric.covered) || !Number.isFinite(percents[name])) {
      fail(`No ${label} coverage: ${file} has no valid ${name} counts`);
    }
  }
  return percents;
}

function pad(value, width) {
  return String(value).padStart(width);
}

const [prFile, baseFile] = process.argv.slice(2);
if (!prFile) fail('Usage: node coverage-compare.js <pr-summary.json> [base-summary.json]');

const pr = readCoverage(prFile, 'PR');

if (!baseFile) {
  console.log('Coverage (%), no base to compare with');
  console.log(`${'metric'.padEnd(12)}${pad('value', 8)}`);
  for (const name of METRICS) console.log(`${name.padEnd(12)}${pad(pr[name].toFixed(2), 8)}`);
  process.exit(0);
}

const base = readCoverage(baseFile, 'base');
const drops = [];
console.log(`Coverage (%), PR vs base; fails when a metric drops by more than ${MAX_DROP} points`);
console.log(`${'metric'.padEnd(12)}${pad('base', 8)}${pad('PR', 8)}${pad('diff', 8)}  result`);
for (const name of METRICS) {
  const diff = pr[name] - base[name];
  const dropped = -diff - MAX_DROP > EPSILON;
  if (dropped) drops.push({ name, diff });
  const sign = diff >= 0 ? '+' : '-';
  console.log(
    `${name.padEnd(12)}${pad(base[name].toFixed(2), 8)}${pad(pr[name].toFixed(2), 8)}` +
      `${pad(sign + Math.abs(diff).toFixed(2), 8)}  ${dropped ? 'DROP' : 'ok'}`,
  );
}

for (const { name, diff } of drops) {
  console.log(
    `::error::${name} coverage dropped from ${base[name].toFixed(2)}% to ${pr[name].toFixed(2)}% ` +
      `(${diff.toFixed(2)} points, more than ${MAX_DROP} allowed)`,
  );
}
process.exit(drops.length ? 1 : 0);
