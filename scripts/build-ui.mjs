import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const root = process.cwd();

const SHARED_CSS = `
:root {
  --bg: #f7f8f9;
  --surface: #ffffff;
  --border: #dfe1e6;
  --ink: #172b4d;
  --muted: #5e6c84;
  --brand: #0c66e4;
  --brand-hover: #0055cc;
  --go-bg: #dcfff1;
  --go-ink: #1f845a;
  --warn-bg: #fff7d6;
  --warn-ink: #974f0c;
  --nogo-bg: #ffeceb;
  --nogo-ink: #ae2e24;
  --radius: 10px;
}
* { box-sizing: border-box; }
body {
  margin: 0;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  background: var(--bg);
  color: var(--ink);
  font-size: 14px;
  line-height: 1.5;
}
.wrap { max-width: 1180px; margin: 0 auto; padding: 20px 24px 40px; }
.compact { padding: 12px 14px 20px; background: var(--surface); }
.topbar {
  display: flex; justify-content: space-between; align-items: flex-start;
  gap: 16px; flex-wrap: wrap; margin-bottom: 18px;
}
.title-row { display: flex; align-items: center; gap: 10px; }
.brand-dot {
  width: 32px; height: 32px; border-radius: 8px; background: linear-gradient(135deg, #0c66e4, #1d7afc);
  color: #fff; font-weight: 800; display: grid; place-items: center; font-size: 14px;
}
h1 { margin: 0; font-size: 20px; letter-spacing: -0.01em; }
h2 { margin: 0 0 10px; font-size: 15px; font-weight: 700; }
.sub { color: var(--muted); font-size: 12.5px; margin-top: 2px; }
.controls { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
select, input[type="text"], input[type="number"] {
  border: 1px solid var(--border); border-radius: 6px; padding: 6px 10px;
  font: inherit; background: #fff; color: var(--ink);
}
button {
  font: inherit; font-weight: 600; border-radius: 6px; padding: 7px 12px;
  cursor: pointer; border: 1px solid transparent; transition: background 0.12s ease;
}
.btn-primary { background: var(--brand); color: #fff; }
.btn-primary:hover { background: var(--brand-hover); }
.btn-secondary { background: #fff; color: var(--ink); border-color: var(--border); }
.btn-secondary:hover { background: #f1f2f4; }
.btn-danger { background: #c9372c; color: #fff; }
button:disabled { opacity: 0.6; cursor: not-allowed; }
.grid-hero { display: grid; grid-template-columns: 280px 1fr; gap: 16px; margin-bottom: 16px; }
.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 16px; }
.card {
  background: var(--surface); border: 1px solid var(--border);
  border-radius: var(--radius); padding: 16px 18px;
}
.pill {
  display: inline-flex; align-items: center; gap: 4px; padding: 3px 9px;
  border-radius: 999px; font-size: 11.5px; font-weight: 700; letter-spacing: 0.02em;
}
.pill-go { background: var(--go-bg); color: var(--go-ink); }
.pill-warn { background: var(--warn-bg); color: var(--warn-ink); }
.pill-nogo { background: var(--nogo-bg); color: var(--nogo-ink); }
.pill-info { background: #e9f2ff; color: #0055cc; }
.gauge-box { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 8px; }
.kpi-strip { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 14px; }
.kpi {
  background: var(--bg); border: 1px solid var(--border); border-radius: 8px; padding: 10px 12px;
}
.kpi-label { font-size: 11.5px; color: var(--muted); }
.kpi-val { font-size: 20px; font-weight: 800; margin-top: 2px; }
.bar-row { margin-bottom: 9px; }
.bar-meta { display: flex; justify-content: space-between; font-size: 12.5px; margin-bottom: 4px; }
.bar-track { height: 8px; background: #ebecf0; border-radius: 999px; overflow: hidden; }
.bar-fill { height: 100%; border-radius: 999px; background: var(--brand); }
table { width: 100%; border-collapse: collapse; font-size: 13px; }
th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #ebecf0; vertical-align: top; }
th { font-size: 11.5px; text-transform: uppercase; letter-spacing: 0.03em; color: var(--muted); }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; }
.list { list-style: none; padding: 0; margin: 0; display: grid; gap: 8px; }
.list li { padding: 9px 11px; border-radius: 8px; border: 1px solid var(--border); background: var(--bg); }
.policy-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; margin-bottom: 12px; }
.field { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--muted); }
.check { display: flex; align-items: center; gap: 6px; font-size: 12.5px; color: var(--ink); }
.banner {
  padding: 10px 12px; border-radius: 8px; margin-bottom: 12px; font-size: 13px;
  border: 1px solid var(--border); background: #e9f2ff; color: #09326c;
}
.banner-err { background: var(--nogo-bg); color: var(--nogo-ink); border-color: #f87168; }
.banner-ok { background: var(--go-bg); color: var(--go-ink); border-color: #4bce97; }
@media (max-width: 860px) {
  .grid-hero, .grid-2 { grid-template-columns: 1fr; }
  .kpi-strip { grid-template-columns: repeat(2, 1fr); }
}
`;

const targets = [
  { name: 'dashboard', entry: 'ui-src/dashboard.js', title: 'ShipGate Release Audit' },
  { name: 'issue-panel', entry: 'ui-src/issue-panel.js', title: 'ShipGate Issue Readiness' },
  { name: 'confluence-byline', entry: 'ui-src/confluence-byline.js', title: 'ShipGate Jira Coverage' },
];

for (const t of targets) {
  const outDir = path.join(root, 'static', t.name);
  fs.mkdirSync(outDir, { recursive: true });

  await build({
    entryPoints: [path.join(root, t.entry)],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['es2020'],
    outfile: path.join(outDir, 'app.js'),
    minify: true,
  });

  fs.writeFileSync(path.join(outDir, 'styles.css'), SHARED_CSS, 'utf8');
  fs.writeFileSync(
    path.join(outDir, 'index.html'),
    `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${t.title}</title>
  <link rel="stylesheet" href="./styles.css" />
</head>
<body>
  <div id="root"></div>
  <script src="./app.js"></script>
</body>
</html>`,
    'utf8'
  );
  console.log(`Built static/${t.name}`);
}
