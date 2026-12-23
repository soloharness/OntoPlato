// Writes the report as one HTML file that needs no server and loads nothing from anywhere.
import { describe, labels, number } from './text.mjs';

const escape = value => String(value ?? '').replace(/[&<>"']/g, sign => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[sign]);
const icons = { problem: '✕', warning: '!', unchecked: '?', note: 'i', ok: '✓' };

const css = `
:root{color-scheme:light;--page:#f6f6f5;--card:#fff;--ink:#191919;--soft:#5c5c5c;--line:#e3e3e1;--bar:#257de0;--track:#dfeafa;--problem:#dc3c3d;--warning:#fbb315;--unchecked:#8a8a8a;--note:#b9b9b7;--ok:#0aac23;--on-warning:#191919}
@media(prefers-color-scheme:dark){:root{color-scheme:dark;--page:#121212;--card:#191919;--ink:#efefef;--soft:#a6a6a6;--line:#333;--bar:#338ced;--track:#20344c;--note:#6d6d6d}}
*{box-sizing:border-box}body{margin:0;background:var(--page);color:var(--ink);font:15px/1.5 system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif}
main{max-width:1120px;margin:0 auto;padding:32px 20px 64px}h1{font-size:26px;line-height:1.25;margin:0}h2{font-size:18px;margin:40px 0 12px}p{margin:4px 0}.soft{color:var(--soft)}
.tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-top:24px}.tile{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:14px 16px;text-align:left;font:inherit;color:inherit;cursor:pointer;display:flex;flex-direction:column}
.tile[aria-pressed=true]{outline:2px solid var(--bar);outline-offset:-1px}.tile b{display:block;font-size:32px;line-height:1.2;font-weight:600}.tile .head{display:flex;gap:8px;align-items:center}.tile .soft{font-size:13px}
.mark{display:inline-grid;place-items:center;flex:none;width:18px;height:18px;border-radius:50%;color:#fff;font:700 11px/1 system-ui,sans-serif}.problem .mark{background:var(--problem)}.warning .mark{background:var(--warning);color:var(--on-warning)}.unchecked .mark{background:var(--unchecked)}.note .mark{background:var(--note);color:var(--on-warning)}.ok .mark{background:var(--ok);color:var(--on-warning)}
.filters{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}.filters input[type=search]{flex:1 1 220px;min-width:0;padding:7px 10px;border:1px solid var(--line);border-radius:8px;background:var(--card);color:inherit;font:inherit}
.chip{padding:6px 12px;border:1px solid var(--line);border-radius:999px;background:var(--card);color:inherit;font:inherit;cursor:pointer}.chip[aria-pressed=true]{border-color:var(--bar);box-shadow:inset 0 0 0 1px var(--bar)}
:focus-visible{outline:2px solid var(--bar);outline-offset:2px}
ul{list-style:none;margin:0;padding:0}.list{background:var(--card);border:1px solid var(--line);border-radius:10px;overflow:hidden}.group{border-top:1px solid var(--line);padding:12px 16px}.group:first-child{border-top:0}summary{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;cursor:pointer;list-style:none}summary::-webkit-details-marker{display:none}
summary .title{font-weight:600}.count{margin-left:auto;font-variant-numeric:tabular-nums;color:var(--soft)}.count::after{content:"";display:inline-block;width:7px;height:7px;margin:0 2px 2px 10px;border:solid var(--soft);border-width:0 1.5px 1.5px 0;transform:rotate(45deg)}[open]>summary .count::after{transform:rotate(-135deg);margin-bottom:-2px}.advice{margin:2px 0 6px 28px}
.place{display:grid;grid-template-columns:minmax(0,280px) auto minmax(0,1fr);gap:2px 14px;margin-left:28px;padding:5px 0;border-top:1px solid var(--line)}.place span:last-child{grid-column:3}.place>*{overflow-wrap:anywhere}code{font:13px/1.6 ui-monospace,Consolas,monospace;overflow-wrap:anywhere}
.tag{display:inline-block;align-self:start;padding:0 7px;border:1px solid var(--line);border-radius:999px;font-size:12px;font-weight:400;color:var(--soft)}
.scroll{overflow-x:auto;background:var(--card);border:1px solid var(--line);border-radius:10px}table{width:100%;border-collapse:collapse}th,td{padding:9px 16px;text-align:left;border-top:1px solid var(--line);vertical-align:middle}thead th{border-top:0;font-size:13px;font-weight:500;color:var(--soft);white-space:nowrap}td.num,th.num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.meter{display:flex;align-items:center;gap:10px;min-width:180px}.meter i{flex:1;height:8px;border-radius:4px;background:var(--track);overflow:hidden}.meter i span{display:block;height:100%;background:var(--bar);border-radius:0 4px 4px 0}.meter span.value{flex:none;min-width:52px;text-align:right;font-variant-numeric:tabular-nums}
.state{display:inline-flex;gap:8px;align-items:center;white-space:nowrap}.empty{padding:20px 16px}[hidden]{display:none!important}
@media(max-width:760px){.place{grid-template-columns:minmax(0,1fr) auto;margin-left:0}.place span:last-child{grid-column:1/-1}.advice{margin-left:0}.tiles{grid-template-columns:repeat(2,1fr)}main{padding:20px 14px 48px}}@media print{body{background:#fff}.filters{display:none}.meter i span{print-color-adjust:exact}}
`;

const script = `
const rows=[...document.querySelectorAll('.place[data-level]')],empty=document.querySelector('#no-match'),search=document.querySelector('#search'),pick={level:'',area:'',fresh:false};
function show(){let shown=0;const words=search.value.trim().toLowerCase();for(const row of rows){const ok=(!pick.level||row.dataset.level===pick.level)&&(!pick.area||row.dataset.area===pick.area)&&(!pick.fresh||row.dataset.fresh==='1')&&(!words||row.textContent.toLowerCase().includes(words));row.hidden=!ok;if(ok)shown++}empty.hidden=shown>0;for(const group of document.querySelectorAll('#findings .group')){const left=group.querySelectorAll('.place:not([hidden])').length;group.hidden=!left;group.querySelector('.count').textContent=left}
for(const button of document.querySelectorAll('[data-pick]')){const [kind,value]=button.dataset.pick.split(':');button.setAttribute('aria-pressed',String(kind==='fresh'?pick.fresh:pick[kind]===value))}}
document.addEventListener('click',event=>{const button=event.target.closest('[data-pick]');if(!button)return;const [kind,value]=button.dataset.pick.split(':');if(kind==='fresh')pick.fresh=!pick.fresh;else pick[kind]=pick[kind]===value?'':value;show()});
search.addEventListener('input',show);show();
`;

const percent = value => { const shown = value * 100; return shown === 100 || shown === 0 ? `${shown}%` : shown > 99.9 ? '>99.9%' : shown < 0.1 ? '<0.1%' : `${shown.toFixed(1)}%`; };

export function page(report, lang = 'en') {
  const text = labels[lang];
  const mark = level => `<span class="mark" aria-hidden="true">${icons[level]}</span>`;
  const time = value => `${value.slice(0, 16).replace('T', ' ')} UTC`;
  const meter = (value, label) => (value === null ? `<span class="soft">${escape(text.unknownValue)}</span>`
    : `<div class="meter" title="${escape(label)}"><i><span style="width:${(value * 100).toFixed(2)}%"></span></i><span class="value">${escape(percent(value))}</span></div>`);
  // One block per kind of finding: what it means and what to do is said once, the places follow.
  const groups = (findings, live) => [...new Set(findings.map(finding => finding.code))].map(code => {
    const members = findings.filter(finding => finding.code === code);
    const { level, area } = members[0];
    const { title, advice } = describe(members[0], lang);
    const places = members.map(finding => `<li class="place"${live ? ` data-level="${finding.level}" data-area="${finding.area}" data-fresh="${finding.isNew ? 1 : 0}"` : ''}><code>${escape(finding.subject)}</code>${finding.isNew ? `<span class="tag">${escape(text.fresh)}</span>` : ''}<span>${escape(describe(finding, lang).detail)}</span></li>`).join('');
    return `<details class="group ${level}"${live && (['problem', 'warning'].includes(level) || members.length <= 5) ? ' open' : ''}><summary>${mark(level)}<span class="title">${escape(title)}</span><span class="tag">${escape(text.one[level])}</span><span class="tag">${escape(text[area])}</span><span class="count">${number(members.length, lang)}</span></summary><p class="soft advice">${escape(advice)}</p><ul>${places}</ul></details>`;
  }).join('');
  const tiles = ['problem', 'warning', 'unchecked', 'note'].map(level => `<button type="button" class="tile ${level}" data-pick="level:${level}" aria-pressed="false"><span class="head">${mark(level)}${escape(text[level])}</span><b>${number(report.summary[level], lang)}</b><span class="soft">${escape(text.hint[level])}</span></button>`).join('');
  const areas = [...new Set(report.findings.map(finding => finding.area))];
  const chips = areas.map(area => `<button type="button" class="chip" data-pick="area:${area}" aria-pressed="false">${escape(text[area])}</button>`).join('') + (report.comparedWith ? `<button type="button" class="chip" data-pick="fresh:1" aria-pressed="false">${escape(text.onlyNew)}</button>` : '');
  const rank = { problem: 0, warning: 1, unchecked: 2, note: 3, ok: 4 };
  const classes = [...report.classes].sort((a, b) => rank[a.state] - rank[b.state] || (b.rows ?? -1) - (a.rows ?? -1) || a.name.localeCompare(b.name, 'en'));
  const links = [...report.links].sort((a, b) => (a.references ? a.matched / a.references : 2) - (b.references ? b.matched / b.references : 2) || a.name.localeCompare(b.name, 'en'));
  const earlier = (heading, items) => (items?.length ? `<h2>${escape(heading)} (${items.length})</h2><div class="list">${groups(items, false)}</div>` : '');
  const compared = report.comparedWith;

  return `<!doctype html>
<html lang="${lang === 'zh' ? 'zh-CN' : 'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'"><title>${escape(text.title)} · ${escape(report.name)}</title><style>${css}</style></head>
<body><main>
<h1>${escape(text.title)} · ${escape(report.name)}</h1>
<p class="soft">${escape(text.taken)} ${time(report.takenAt)}${compared ? ` · ${escape(text.compared)} ${time(compared.takenAt)}` : ''}</p>
<p class="soft">${escape(text.totals(report.totals))}</p>
<div class="tiles">${tiles}</div>
<h2>${escape(text.findings)}</h2>
<div class="filters"><input type="search" id="search" placeholder="${escape(text.search)}" aria-label="${escape(text.search)}">${chips}</div>
<div class="list" id="findings">${groups(report.findings, true)}<p class="empty soft" id="no-match"${report.findings.length ? ' hidden' : ''}>${escape(report.findings.length ? text.noMatch : text.none)}</p></div>
${compared ? earlier(text.solved, compared.solved) + earlier(text.unknown, compared.unknown) : ''}
<h2>${escape(text.classes)}</h2>
<div class="scroll"><table><thead><tr><th scope="col">${escape(text.name)}</th><th scope="col">${escape(text.state)}</th><th scope="col" class="num">${escape(text.rows)}</th><th scope="col">${escape(text.filled)}</th><th scope="col" class="num">${escape(text.described)}</th></tr></thead><tbody>
${classes.map(row => `<tr><td>${escape(row.label || row.name)}<br><code class="soft">${escape(row.name)}</code></td><td><span class="state ${row.state}">${mark(row.state)}${escape(text.one[row.state])}</span></td><td class="num">${row.rows === null ? `<span class="soft">${escape(text.unknownValue)}</span>` : number(row.rows, lang)}</td><td>${meter(row.filled, text.filled)}</td><td class="num">${row.described} ${escape(text.of)} ${row.attributes}</td></tr>`).join('\n')}
</tbody></table></div>
${links.length ? `<h2>${escape(text.links)}</h2>
<div class="scroll"><table><thead><tr><th scope="col">${escape(text.name)}</th><th scope="col">${escape(text.holder)}</th><th scope="col">${escape(text.matched)}</th><th scope="col" class="num">${escape(text.rows)}</th></tr></thead><tbody>
${links.map(row => `<tr><td>${escape(row.from)} → ${escape(row.to)}<br><code class="soft">${escape(row.name)}</code></td><td>${row.holder ? `<code>${escape(row.holder)}</code>` : `<span class="soft">${escape(text.unknownValue)}</span>`}</td><td>${meter(row.references ? row.matched / row.references : null, text.matched)}</td><td class="num">${row.references === null ? '' : `${number(row.matched, lang)} ${escape(text.of)} ${number(row.references, lang)}`}</td></tr>`).join('\n')}
</tbody></table></div>` : ''}
<h2>${lang === 'zh' ? '检查范围' : 'Scope of this check'}</h2>
<p class="soft">${escape(report.scope.data ? text.rights : text.noData)}</p><p class="soft">${escape(report.scope.metricRuns === null ? text.noRuns : text.runs(report.scope.metricRuns))}</p>
</main><script>${script}</script></body></html>
`;
}
