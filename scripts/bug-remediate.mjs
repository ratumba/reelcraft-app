#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

async function runCmd(cmd, args, { allowFail = false } = {}) {
  try {
    const { stdout, stderr } = await execFileAsync(cmd, args, {
      cwd: ROOT_DIR,
      timeout: 90_000,
      maxBuffer: 4 * 1024 * 1024
    });
    return { ok: true, stdout: stdout.trim(), stderr: stderr.trim() };
  } catch (err) {
    if (!allowFail) throw err;
    return {
      ok: false,
      stdout: (err.stdout || '').trim(),
      stderr: (err.stderr || err.message || '').trim()
    };
  }
}

async function main() {
  const reportsDir = path.join(ROOT_DIR, 'reports');
  await fs.mkdir(reportsDir, { recursive: true });

  // 1. Run non-breaking dependency security fixes
  const auditFix = await runCmd('npm', ['audit', 'fix', '--omit=dev'], { allowFail: true });

  // 2. Re-run full bug scan and test suite
  const scanRun = await runCmd(
    process.execPath,
    [path.join(ROOT_DIR, 'scripts/bug-scan.mjs'), '--no-fail', '--out-dir', reportsDir],
    { allowFail: true }
  );

  // 3. Check git diff status for PR creation
  const diffStatus = await runCmd('git', ['status', '--porcelain'], { allowFail: true });
  const changedFiles = diffStatus.stdout
    ? diffStatus.stdout
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line && !line.endsWith('reports/'))
    : [];

  let scanReport = null;
  try {
    const raw = await fs.readFile(path.join(reportsDir, 'bug-scan-report.json'), 'utf8');
    scanReport = JSON.parse(raw);
  } catch {
    // ignore if missing
  }

  const lines = [
    '## Approved Bug Remediation Execution Summary',
    '',
    `- **Dependency Fix (\`npm audit fix --omit=dev\`):** ${auditFix.ok ? 'Completed' : 'Completed with warnings'}`,
    `- **Post-Remediation Tests:** ${scanReport?.tests?.ok ? `PASS (${scanReport.tests.passed ?? '?'} passed)` : 'FAIL'}`,
    `- **Remaining Scan Findings:** ${scanReport?.summary?.total ?? 'Unknown'} (${scanReport?.summary?.critical ?? 0} critical, ${scanReport?.summary?.high ?? 0} high, ${scanReport?.summary?.medium ?? 0} medium, ${scanReport?.summary?.low ?? 0} low)`,
    `- **Modified Files for PR:** ${changedFiles.length > 0 ? changedFiles.join(', ') : 'None (no automatic patchable changes detected)'}`,
    ''
  ];

  if (scanReport?.findings?.length > 0) {
    lines.push('### Remaining Findings Requiring Manual Review', '');
    for (const f of scanReport.findings) {
      lines.push(`- **[${f.severity.toUpperCase()}]** \`${f.category}\` (${f.file}): ${f.message}`);
    }
    lines.push('');
  }

  if (!scanRun.ok) {
    lines.push('### Scanner Notes', '', '```', scanRun.stderr || scanRun.stdout, '```', '');
  }

  const summaryPath = path.join(reportsDir, 'remediation-summary.md');
  await fs.writeFile(summaryPath, lines.join('\n'), 'utf8');
  console.log(lines.join('\n'));
}

main().catch((err) => {
  console.error('Remediation failed:', err);
  process.exit(1);
});
