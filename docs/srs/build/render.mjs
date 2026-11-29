// Renders the SRS / user-story Markdown files to styled HTML, then to PDF with headless Chrome.
// Usage: node render.mjs   (from any folder)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const docs = ['SRS-EN', 'SRS-AR', 'UserStories-EN', 'UserStories-AR'];
const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = s => esc(s)
  .replace(/`([^`]+)`/g, '<code>$1</code>')
  .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  .replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
const slug = (s, i) => 'h' + i;

function convert(md) {
  const fm = {};
  md = md.replace(/^---\n([\s\S]*?)\n---\n/, (_, b) => {
    for (const l of b.split('\n')) { const m = l.match(/^(\w+):\s*(.*)$/); if (m) fm[m[1]] = m[2]; }
    return '';
  });
  const lines = md.split('\n');
  const out = []; const toc = []; let i = 0; let h = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (l.startsWith('```')) {
      const buf = []; i++;
      while (i < lines.length && !lines[i].startsWith('```')) buf.push(lines[i++]);
      i++; out.push(`<pre dir="ltr">${esc(buf.join('\n'))}</pre>`); continue;
    }
    const hm = l.match(/^(#{1,3}) (.*)$/);
    if (hm) {
      const lvl = hm[1].length; const id = slug(hm[2], h++);
      if (lvl === 1) toc.push({ id, text: hm[2] });
      if (lvl === 2) toc.push({ id, text: hm[2], sub: true });
      out.push(`<h${lvl} id="${id}">${inline(hm[2])}</h${lvl}>`); i++; continue;
    }
    if (l.startsWith('|')) {
      const rows = [];
      while (i < lines.length && lines[i].startsWith('|')) rows.push(lines[i++]);
      const cells = r => r.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => inline(c.trim().replace(/\\\|/g, '|')));
      const head = cells(rows[0]);
      const body = rows.slice(2).map(cells);
      out.push(`<table><thead><tr>${head.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${
        body.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
      continue;
    }
    if (/^(\d+\.|-) /.test(l)) {
      const ordered = /^\d+\./.test(l); const items = [];
      while (i < lines.length && /^(\d+\.|-) /.test(lines[i])) items.push(lines[i++].replace(/^(\d+\.|-) /, ''));
      const tag = ordered ? 'ol' : 'ul';
      out.push(`<${tag}>${items.map(x => `<li>${inline(x)}</li>`).join('')}</${tag}>`); continue;
    }
    if (!l.trim()) { i++; continue; }
    const buf = [];
    while (i < lines.length && lines[i].trim() && !/^(#|\||```|-( |$)|\d+\. )/.test(lines[i])) buf.push(lines[i++]);
    const p = inline(buf.join(' '));
    // A paragraph that starts with a bold story id is a story card header.
    out.push(/^<strong>US-/.test(p) ? `<p class="story">${p}</p>` : `<p>${p}</p>`);
  }
  return { fm, body: out.join('\n'), toc };
}

const css = `
@page { size: A4; margin: 18mm 16mm 20mm;
  @bottom-center { content: counter(page) " / " counter(pages); font: 9pt var(--font); color: #8a8f8b; } }
@page :first { margin: 0; @bottom-center { content: none; } }
:root { --forest-950:#002623; --forest-900:#033530; --forest-800:#054239; --forest-600:#2c6a5f; --forest-100:#e1edea; --forest-50:#f0f6f4;
  --wheat-700:#988561; --wheat-500:#b9a779; --wheat-100:#edebe0; --wheat-50:#f7f6f1;
  --border:#e4e0d3; --text:#1c1f1e; --muted:#5f6662;
  --font: "IBM Plex Sans Arabic", "IBM Plex Sans", "Segoe UI", Tahoma, sans-serif; }
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; font-family: var(--font); color: var(--text); font-size: 10pt; line-height: 1.6; }
.cover { height: 297mm; width: 210mm; background: var(--forest-950); color: #fff; position: relative; overflow: hidden;
  padding: 38mm 22mm; page-break-after: always; display: flex; flex-direction: column; }
.cover::before { content:""; position:absolute; inset:0; opacity:.07;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 80 80' fill='none' stroke='white' stroke-width='1.2'%3E%3Cpath d='M40 4 L52 28 L76 40 L52 52 L40 76 L28 52 L4 40 L28 28 Z'/%3E%3Crect x='22' y='22' width='36' height='36' transform='rotate(45 40 40)'/%3E%3Ccircle cx='40' cy='40' r='6'/%3E%3C/svg%3E");
  background-size: 64px; }
.cover > * { position: relative; }
.cover .brand { font-size: 13pt; letter-spacing: .08em; color: var(--wheat-500); font-weight: 600; }
.cover .bar { width: 64px; height: 4px; background: var(--wheat-500); margin: 16mm 0 8mm; border-radius: 2px; }
.cover h1.t { font-size: 27pt; line-height: 1.3; margin: 0 0 6mm; font-weight: 700; border: 0; padding: 0; color:#fff; }
.cover .sub { font-size: 13pt; color: #c9d8d4; max-width: 150mm; }
.cover .meta { margin-top: auto; display: flex; gap: 14mm; font-size: 10pt; color: #c9d8d4; }
.cover .meta b { display:block; color: var(--wheat-500); font-weight: 600; font-size: 8.5pt; letter-spacing:.05em; text-transform: uppercase; }
.toc { page-break-after: always; }
.toc h2 { margin-top: 0; }
.toc ol { list-style: none; padding: 0; margin: 0; columns: 1; }
.toc li { padding: 1.6mm 0; border-bottom: 1px dotted var(--border); font-weight: 600; color: var(--forest-800); }
.toc li.sub { font-weight: 400; color: var(--muted); padding-inline-start: 7mm; font-size: 9pt; padding-block: .8mm; border: 0; }
.toc a { color: inherit; text-decoration: none; }
h1 { font-size: 17pt; color: var(--forest-800); margin: 0 0 4mm; padding-bottom: 2.5mm; border-bottom: 2px solid var(--wheat-500);
  page-break-before: always; break-after: avoid; }
main > h1:first-child { page-break-before: auto; }
h2 { font-size: 12.5pt; color: var(--forest-900); margin: 7mm 0 2.5mm; break-after: avoid; }
h3 { font-size: 11pt; color: var(--forest-600); margin: 5mm 0 2mm; break-after: avoid; }
p { margin: 0 0 2.5mm; }
strong { color: var(--forest-900); }
table { width: 100%; border-collapse: collapse; margin: 2mm 0 5mm; font-size: 8.6pt; line-height: 1.45; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
th { background: var(--forest-800); color: #fff; font-weight: 600; text-align: start; padding: 2mm 2.4mm; }
td { padding: 1.7mm 2.4mm; border-bottom: 1px solid var(--border); vertical-align: top; }
tbody tr:nth-child(even) td { background: var(--wheat-50); }
code { font-family: "IBM Plex Mono", Consolas, monospace; font-size: .86em; background: var(--forest-50); color: var(--forest-800);
  padding: .2mm 1.2mm; border-radius: 3px; direction: ltr; unicode-bidi: isolate; white-space: nowrap; }
td code { white-space: normal; }
pre { font-family: "IBM Plex Mono", Consolas, monospace; font-size: 8.4pt; background: var(--forest-950); color: #d8ccab;
  padding: 4mm; border-radius: 6px; direction: ltr; text-align: left; white-space: pre; overflow: hidden; break-inside: avoid; }
ul, ol { margin: 0 0 3mm; padding-inline-start: 6mm; }
li { margin: .8mm 0; }
p.story { margin: 5mm 0 1.5mm; padding: 2.5mm 3.5mm; background: var(--forest-50); border-inline-start: 3px solid var(--wheat-500);
  border-radius: 4px; break-after: avoid; break-inside: avoid; }
p.story + p { break-before: avoid; }
p.story em { color: var(--wheat-700); font-style: normal; font-size: 8.8pt; }
[dir=rtl] em { font-style: normal; color: var(--forest-600); }
`;

for (const name of docs) {
  const { fm, body, toc } = convert(readFileSync(join(root, name + '.md'), 'utf8').replace(/\r\n/g, '\n'));
  const rtl = fm.lang === 'ar';
  const L = rtl ? { doc: 'الوثيقة', ver: 'الإصدار', date: 'التاريخ', owner: 'المنتج', toc: 'المحتويات', brand: 'إتقان · ITQAN' }
                : { doc: 'Document', ver: 'Version', date: 'Date', owner: 'Product', toc: 'Contents', brand: 'ITQAN · إتقان' };
  const [ver, date] = fm.version.split('·').map(s => s.trim());
  const html = `<!doctype html><html lang="${fm.lang}" dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${esc(fm.title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=IBM+Plex+Sans:wght@400;600;700&display=block" rel="stylesheet">
<style>${css}</style></head><body>
<section class="cover"><div class="brand">${L.brand}</div><div class="bar"></div>
<h1 class="t">${esc(fm.title)}</h1><div class="sub">${esc(fm.subtitle)}</div>
<div class="meta"><div><b>${L.ver}</b>${esc(ver)}</div><div><b>${L.date}</b>${esc(date)}</div><div><b>${L.owner}</b>Itqan Backend · .NET 10</div></div></section>
<nav class="toc"><h2>${L.toc}</h2><ol>${toc.map(t => `<li class="${t.sub ? 'sub' : ''}"><a href="#${t.id}">${inline(t.text)}</a></li>`).join('')}</ol></nav>
<main>${body}</main></body></html>`;
  const htmlPath = join(here, name + '.html');
  writeFileSync(htmlPath, html);
  const pdf = join(root, name + '.pdf');
  execFileSync(chrome, ['--headless=new', '--disable-gpu', '--no-pdf-header-footer', '--virtual-time-budget=15000',
    `--print-to-pdf=${pdf}`, pathToFileURL(htmlPath).href], { stdio: 'ignore' });
  console.log('wrote', pdf);
}
