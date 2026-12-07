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

function parseArgs(argv) {
  const args = {
    outDir: path.join(ROOT_DIR, 'reports'),
    noFail: false,
    skipLive: false,
    healthUrl: process.env.HEALTHCHECK_URL || 'https://reelcraft-app.fly.dev/health'
  };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--no-fail') args.noFail = true;
    else if (token === '--skip-live') args.skipLive = true;
    else if (token === '--out-dir' && argv[i + 1]) {
      args.outDir = path.resolve(ROOT_DIR, argv[++i]);
    } else if (token === '--health-url' && argv[i + 1]) {
      args.healthUrl = argv[++i];
    }
  }
  return args;
}

function formatWibTimestamp(date = new Date()) {
  const wibMs = date.getTime() + 7 * 60 * 60 * 1000;
  const d = new Date(wibMs);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min} WIB`;
}

async function listJsFiles(dir) {
  const results = [];
  let entries = [];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return results;
  }
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'reports') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await listJsFiles(full)));
    } else if (entry.name.endsWith('.js') || entry.name.endsWith('.mjs')) {
      results.push(full);
    }
  }
  return results;
}

async function runTests() {
  try {
    const { stdout, stderr } = await execFileAsync('npm', ['test'], {
      cwd: ROOT_DIR,
      timeout: 60_000,
      maxBuffer: 4 * 1024 * 1024
    });
    const combined = `${stdout}\n${stderr}`;
    const passMatch = combined.match(/# pass (\d+)/);
    const failMatch = combined.match(/# fail (\d+)/);
    return {
      ok: true,
      passed: passMatch ? Number(passMatch[1]) : null,
      failed: failMatch ? Number(failMatch[1]) : 0,
      output: combined.trim().slice(-2000)
    };
  } catch (err) {
    const combined = `${err.stdout || ''}\n${err.stderr || ''}`.trim();
    return {
      ok: false,
      passed: null,
      failed: null,
      output: combined.slice(-2000) || err.message
    };
  }
}

async function checkSyntax(files) {
  const issues = [];
  for (const file of files) {
    try {
      await execFileAsync(process.execPath, ['--check', file], { cwd: ROOT_DIR, timeout: 15_000 });
    } catch (err) {
      issues.push({
        severity: 'critical',
        category: 'syntax',
        file: path.relative(ROOT_DIR, file),
        message: (err.stderr || err.message || 'Syntax error').trim().slice(0, 400),
        autoFixable: false
      });
    }
  }
  return issues;
}

async function checkDomIds() {
  const issues = [];
  const htmlPath = path.join(ROOT_DIR, 'public/index.html');
  const studioPath = path.join(ROOT_DIR, 'public/js/studio.js');
  try {
    const [html, js] = await Promise.all([
      fs.readFile(htmlPath, 'utf8'),
      fs.readFile(studioPath, 'utf8')
    ]);
    const htmlIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
    const jsIds = [...new Set([...js.matchAll(/\$\('([^']+)'\)/g)].map((m) => m[1]))];
    for (const id of jsIds) {
      if (!htmlIds.has(id)) {
        issues.push({
          severity: 'high',
          category: 'dom-integrity',
          file: 'public/js/studio.js',
          message: `DOM element ID "#${id}" referenced via $('${id}') is missing from public/index.html.`,
          autoFixable: false
        });
      }
    }
  } catch (err) {
    issues.push({
      severity: 'medium',
      category: 'dom-integrity',
      file: 'public/index.html',
      message: `Unable to verify DOM IDs: ${err.message}`,
      autoFixable: false
    });
  }
  return issues;
}

const STATIC_RULES = [
  {
    id: 'unsafe-innerhtml-interpolation',
    severity: 'high',
    category: 'security',
    regex: /\.innerHTML\s*=\s*`[^`]*\$\{/g,
    message: 'Dynamic template interpolation assigned to innerHTML (potential XSS vector).'
  },
  {
    id: 'unsafe-eval',
    severity: 'high',
    category: 'security',
    regex: /\b(?:eval|new\s+Function)\s*\(/g,
    message: 'Dynamic code execution via eval() or new Function().'
  },
  {
    id: 'nan-nullish-coalescing',
    severity: 'medium',
    category: 'bug-pattern',
    regex: /Number\([^)]+\)\s*\?\?/g,
    message: 'Number(x) ?? fallback does not catch NaN; check Number.isFinite() instead.'
  },
  {
    id: 'document-write',
    severity: 'medium',
    category: 'security',
    regex: /\bdocument\.write\s*\(/g,
    message: 'Avoid document.write() in browser scripts.'
  }
];

async function runStaticScan(files) {
  const issues = [];
  const targetFiles = files.filter((f) => {
    const rel = path.relative(ROOT_DIR, f);
    return rel.startsWith('server/') || rel.startsWith('public/js/');
  });

  for (const file of targetFiles) {
    const content = await fs.readFile(file, 'utf8');
    const rel = path.relative(ROOT_DIR, file);
    for (const rule of STATIC_RULES) {
      rule.regex.lastIndex = 0;
      let match;
      while ((match = rule.regex.exec(content)) !== null) {
        const line = content.slice(0, match.index).split('\n').length;
        issues.push({
          severity: rule.severity,
          category: rule.category,
          file: `${rel}:${line}`,
          message: `[${rule.id}] ${rule.message}`,
          autoFixable: false
        });
      }
    }
  }
  return issues;
}

async function runNpmAudit() {
  const issues = [];
  try {
    const { stdout } = await execFileAsync('npm', ['audit', '--omit=dev', '--json'], {
      cwd: ROOT_DIR,
      timeout: 45_000,
      maxBuffer: 4 * 1024 * 1024
    });
    return { ok: true, issues, raw: JSON.parse(stdout || '{}') };
  } catch (err) {
    const rawText = err.stdout || '';
    try {
      const parsed = JSON.parse(rawText);
      const vulns = parsed.vulnerabilities || {};
      for (const [pkg, info] of Object.entries(vulns)) {
        const sev = ['critical', 'high', 'moderate', 'low'].includes(info.severity)
          ? info.severity === 'moderate'
            ? 'medium'
            : info.severity
          : 'low';
        issues.push({
          severity: sev,
          category: 'dependency-audit',
          file: 'package-lock.json',
          message: `Package "${pkg}" has ${info.severity} vulnerability (${info.via?.map?.((v) => (typeof v === 'string' ? v : v.title)).filter(Boolean).slice(0, 2).join('; ') || 'see npm audit'}).`,
          autoFixable: Boolean(info.fixAvailable)
        });
      }
      return { ok: issues.length === 0, issues, raw: parsed };
    } catch {
      return {
        ok: false,
        issues: [
          {
            severity: 'low',
            category: 'dependency-audit',
            file: 'package.json',
            message: `npm audit could not complete: ${(err.stderr || err.message || 'network unavailable').trim().slice(0, 200)}`,
            autoFixable: false
          }
        ],
        raw: null
      };
    }
  }
}

async function checkLiveHealth(url) {
  const start = Date.now();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    const latencyMs = Date.now() - start;
    const body = await res.json().catch(() => null);
    const issues = [];

    if (res.status !== 200 || body?.status !== 'ok') {
      issues.push({
        severity: 'high',
        category: 'live-health',
        file: url,
        message: `Live health check failed (HTTP ${res.status}, body.status=${body?.status ?? 'missing'}).`,
        autoFixable: false
      });
    }
    if (res.headers.get('x-content-type-options') !== 'nosniff') {
      issues.push({
        severity: 'low',
        category: 'live-health',
        file: url,
        message: 'Live deployment is missing X-Content-Type-Options: nosniff header (redeploy latest main to apply).',
        autoFixable: false
      });
    }
    return {
      checked: true,
      url,
      status: res.status,
      latencyMs,
      region: body?.region || null,
      stats: body?.stats || null,
      issues
    };
  } catch (err) {
    return {
      checked: true,
      url,
      status: null,
      latencyMs: Date.now() - start,
      error: err.message,
      issues: [
        {
          severity: 'high',
          category: 'live-health',
          file: url,
          message: `Live endpoint unreachable: ${err.message}`,
          autoFixable: false
        }
      ]
    };
  }
}

function buildMarkdownReport(report) {
  const { summary, findings, tests, liveHealth } = report;
  const statusBadge =
    summary.total === 0
      ? 'ALL CLEAR (0 bugs found)'
      : `${summary.total} issue(s) found (${summary.critical} critical, ${summary.high} high, ${summary.medium} medium, ${summary.low} low)`;

  const lines = [
    `# ReelCraft Scheduled Bug Scan Report`,
    '',
    `- **Scan Completed:** ${report.scannedAtWib} (\`${report.scannedAtUtc}\`)`,
    `- **Commit:** \`${report.commitSha || 'local'}\``,
    `- **Overall Status:** **${statusBadge}**`,
    `- **Automated Tests:** ${tests.ok ? `PASS (${tests.passed ?? '?'} passed, ${tests.failed ?? 0} failed)` : 'FAIL'}`,
    `- **Live Health (${liveHealth.url}):** ${
      !liveHealth.checked
        ? 'Skipped'
        : liveHealth.status === 200
          ? `HTTP 200 (${liveHealth.latencyMs}ms, region: ${liveHealth.region || 'unknown'})`
          : `FAILED (${liveHealth.status ?? liveHealth.error})`
    }`,
    ''
  ];

  if (findings.length === 0) {
    lines.push('## Findings', '', 'No bugs, static security issues, failing tests, or dependency vulnerabilities were detected in this scan.', '');
  } else {
    lines.push(
      '## Findings',
      '',
      '| Severity | Category | Location | Details | Auto-Fixable |',
      '| --- | --- | --- | --- | --- |'
    );
    for (const f of findings) {
      const safeMsg = String(f.message).replace(/\|/g, '\\|').replace(/\n/g, ' ');
      const safeFile = String(f.file || '-').replace(/\|/g, '\\|');
      lines.push(
        `| **${f.severity.toUpperCase()}** | \`${f.category}\` | \`${safeFile}\` | ${safeMsg} | ${f.autoFixable ? 'Yes' : 'Manual'} |`
      );
    }
    lines.push('');
  }

  if (!tests.ok && tests.output) {
    lines.push('## Test Failure Output', '', '```', tests.output, '```', '');
  }

  lines.push(
    '---',
    '## Approval & Execution',
    '',
    '- Comment **`/approve`** on this issue to authorize automated remediation checks (dependency fixes, full test verification, and opening a Pull Request for review — never pushes directly to `main`).',
    '- Comment **`/reject`** to dismiss and close this report.'
  );

  return lines.join('\n');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const now = new Date();
  const jsFiles = await listJsFiles(ROOT_DIR);

  const [tests, syntaxIssues, domIssues, staticIssues, auditResult, liveHealth] = await Promise.all([
    runTests(),
    checkSyntax(jsFiles),
    checkDomIds(),
    runStaticScan(jsFiles),
    runNpmAudit(),
    args.skipLive
      ? Promise.resolve({ checked: false, url: args.healthUrl, issues: [] })
      : checkLiveHealth(args.healthUrl)
  ]);

  const findings = [];
  if (!tests.ok) {
    findings.push({
      severity: 'critical',
      category: 'tests',
      file: 'test/api.test.js',
      message: 'Automated test suite failed. See test failure output below.',
      autoFixable: false
    });
  }
  findings.push(...syntaxIssues, ...domIssues, ...staticIssues, ...auditResult.issues, ...liveHealth.issues);

  const severityOrder = { critical: 0, high: 1, medium: 2, low: 3 };
  findings.sort((a, b) => (severityOrder[a.severity] ?? 9) - (severityOrder[b.severity] ?? 9));

  const summary = {
    total: findings.length,
    critical: findings.filter((f) => f.severity === 'critical').length,
    high: findings.filter((f) => f.severity === 'high').length,
    medium: findings.filter((f) => f.severity === 'medium').length,
    low: findings.filter((f) => f.severity === 'low').length,
    autoFixableCount: findings.filter((f) => f.autoFixable).length
  };

  const report = {
    scannedAtUtc: now.toISOString(),
    scannedAtWib: formatWibTimestamp(now),
    commitSha: process.env.GITHUB_SHA || null,
    workflowRunId: process.env.GITHUB_RUN_ID || null,
    summary,
    tests,
    liveHealth: {
      checked: liveHealth.checked,
      url: liveHealth.url,
      status: liveHealth.status ?? null,
      latencyMs: liveHealth.latencyMs ?? null,
      region: liveHealth.region ?? null,
      error: liveHealth.error ?? null
    },
    findings
  };

  await fs.mkdir(args.outDir, { recursive: true });
  const jsonPath = path.join(args.outDir, 'bug-scan-report.json');
  const mdPath = path.join(args.outDir, 'bug-scan-report.md');
  const markdown = buildMarkdownReport(report);

  await Promise.all([
    fs.writeFile(jsonPath, JSON.stringify(report, null, 2), 'utf8'),
    fs.writeFile(mdPath, markdown, 'utf8')
  ]);

  console.log(`Bug scan finished at ${report.scannedAtWib}: ${summary.total} issue(s) found.`);
  console.log(`Reports written to ${path.relative(ROOT_DIR, jsonPath)} and ${path.relative(ROOT_DIR, mdPath)}`);

  if (!args.noFail && (summary.critical > 0 || summary.high > 0)) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('Bug scan failed unexpectedly:', err);
  process.exit(1);
});
