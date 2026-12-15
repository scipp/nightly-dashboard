(function () {
    const DATA = JSON.parse(document.getElementById('dashboard-data').textContent);
    const { runs, tests, groups, instruments } = DATA;
    const STATE_LABEL = {
        pass: 'Passed', fail: 'Failing', newfail: 'Newly failing',
        fixed: 'Recently fixed', skip: 'Skipped', missing: 'Not run',
    };
    const byId = Object.fromEntries(tests.map(t => [t.id, t]));
    const filter = { state: null, q: '', instr: null };
    const $ = id => document.getElementById(id);
    const el = (tag, cls, text) => {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text !== undefined) e.textContent = text;
        return e;
    };
    const isFail = s => s === 'fail' || s === 'newfail';
    // Status of one run, in the same vocabulary as the current state.
    const CODE_STATE = { p: 'pass', f: 'fail', s: 'skip', '-': 'missing' };

    // ---------- Summary ----------
    function counts(list) {
        const c = { pass: 0, fail: 0, newfail: 0, fixed: 0, skip: 0, missing: 0 };
        list.forEach(t => c[t.state]++);
        return c;
    }
    const rate = c => {
        const ran = c.pass + c.fixed + c.fail + c.newfail;
        return ran ? 100 * (c.pass + c.fixed) / ran : null;
    };

    function renderSummary() {
        const c = counts(tests);
        const prev = previousCounts();
        const root = $('summary');
        root.replaceChildren();
        const failing = c.fail + c.newfail;
        const cards = [
            ['rate', 'Success rate', rate(c) === null ? '–' : rate(c).toFixed(1) + '%', 'var(--accent)',
                prev ? deltaText(rate(c) - prev.rate, '%') : ''],
            ['pass', 'Passed', c.pass + c.fixed, 'var(--pass)', prev ? deltaText(c.pass + c.fixed - prev.passed) : ''],
            ['failing', 'Failed', failing, 'var(--fail)', prev ? deltaText(failing - prev.failed) : ''],
            ['newfail', 'Newly failing', c.newfail, 'var(--newfail)', 'failed after passing in last ' + DATA.recentRuns + ' runs'],
            ['fixed', 'Recently fixed', c.fixed, 'var(--fixed)', 'passing after failing in last ' + DATA.recentRuns + ' runs'],
            ['skip', 'Skipped', c.skip, 'var(--skip)', prev ? deltaText(c.skip - prev.skipped) : ''],
        ];
        cards.forEach(([key, label, value, color, note]) => {
            const b = el('button', 'card');
            b.dataset.key = key;
            b.style.setProperty('--c', color);
            b.append(el('div', 'lbl', label), el('div', 'num', String(value)), el('div', 'delta', note));
            if (key !== 'rate') {
                b.title = 'Click to filter the table';
                b.onclick = () => {
                    filter.state = filter.state === key ? null : key;
                    applyFilter();
                };
            }
            root.append(b);
        });
    }

    // Counts for the previous run, to show a day-over-day change.
    function previousCounts() {
        if (runs.length < 2) return null;
        let passed = 0, failed = 0, skipped = 0;
        tests.forEach(t => {
            const ch = t.history[1];
            if (ch === 'p') passed++; else if (ch === 'f') failed++; else if (ch === 's') skipped++;
        });
        return { passed, failed, skipped, rate: passed + failed ? 100 * passed / (passed + failed) : 0 };
    }
    function deltaText(d, unit = '') {
        if (!d) return 'no change vs previous run';
        const s = (d > 0 ? '+' : '') + (unit ? d.toFixed(1) : d) + unit;
        return s + ' vs previous run';
    }

    function renderHeader() {
        const r = runs[0];
        const info = $('run-info');
        info.append('Latest run ');
        const a = el('a', '', '#' + r.id);
        a.href = r.url + '/builds';
        info.append(a, ` · ${r.date} · ${runs.length} runs of history · page generated ${DATA.lastUpdated}`);
        $('history-title').textContent = `History · last ${runs.length} runs`;
    }

    // ---------- Legend ----------
    function renderLegend() {
        const l = $('legend');
        ['pass', 'fail', 'newfail', 'fixed', 'skip', 'missing'].forEach(s => {
            const sp = el('span');
            sp.append(el('i', 'sw st-' + s), STATE_LABEL[s]);
            l.append(sp);
        });
    }

    // ---------- Grid ----------
    function boxFor(t, labelled) {
        const b = el('button', 'box st-' + t.state + (labelled ? ' labelled' : ''));
        b.dataset.id = t.id;
        const label = [t.sub || t.name, t.instrument !== 'none' ? t.instrument : null].filter(Boolean).join(' · ');
        b.title = `${label}: ${STATE_LABEL[t.state]}`;
        b.setAttribute('aria-label', b.title);
        if (labelled) b.textContent = t.sub || '✓';
        b.onclick = () => openModal(t.id);
        return b;
    }

    function renderGrid() {
        const root = $('groups');
        root.replaceChildren();

        groups.forEach(g => {
            const gt = tests.filter(t => t.group === g);
            if (!gt.length) return;
            const hasInstr = gt.some(t => t.instrument !== 'none');
            const card = el('section', 'group');
            card.dataset.group = g;

            const head = el('div', 'group-head');
            head.append(el('span', 'chev', '▾'), el('h3', '', g));
            const c = counts(gt);
            const nf = c.fail + c.newfail;
            const pill = el('span', 'pill');
            pill.append(el('b', nf ? '' : 'zero', String(nf)),
                ` failing · ${c.pass + c.fixed} passed · ${c.skip} skipped · ${gt.length} tests`);
            head.append(pill);
            head.onclick = () => { card.classList.toggle('collapsed'); fitBoxes(); };
            card.append(head);

            const wrap = el('div', 'table-wrap');
            const table = el('table', 'grid');
            const colgroup = el('colgroup');
            colgroup.append(el('col', 'name'));
            (hasInstr ? instruments : ['']).forEach(() => colgroup.append(el('col')));
            table.append(colgroup);

            if (hasInstr) {
                const hr = el('tr');
                hr.append(el('th', '', 'Test'));
                instruments.forEach(i => {
                    const th = el('th', 'instr', i);
                    th.dataset.instr = i;
                    const r = rate(counts(gt.filter(t => t.instrument === i)));
                    if (r !== null && r < 100) th.append(el('span', 'rate', r.toFixed(0) + '%'));
                    th.title = 'Click to highlight this instrument';
                    th.onclick = () => { filter.instr = filter.instr === i ? null : i; applyFilter(); };
                    hr.append(th);
                });
                const thead = el('thead');
                thead.append(hr);
                table.append(thead);
            }

            // Rows are test names; tests that do not belong to an instrument span the row.
            const rows = new Map();
            gt.forEach(t => {
                const general = t.instrument === 'none';
                const key = (general ? 'g:' : 'i:') + t.name;
                if (!rows.has(key)) rows.set(key, { name: t.name, general, byInstr: {}, list: [] });
                const row = rows.get(key);
                row.list.push(t);
                (row.byInstr[t.instrument] = row.byInstr[t.instrument] || []).push(t);
            });
            const tbody = el('tbody');
            [...rows.values()]
                .sort((a, b) => a.general - b.general || a.name.localeCompare(b.name))
                .forEach(row => {
                    const tr = el('tr', 'test-row');
                    const nameTd = el('td', 'tname', row.name);
                    nameTd.title = row.name;
                    tr.append(nameTd);
                    if (row.general) {
                        const td = el('td', 'cell span-all');
                        td.colSpan = hasInstr ? instruments.length : 1;
                        const boxes = el('div', 'boxes chips');
                        row.list.sort((a, b) => a.sub.localeCompare(b.sub)).forEach(t => boxes.append(boxFor(t, true)));
                        td.append(boxes);
                        tr.append(td);
                    } else {
                        instruments.forEach(i => {
                            const td = el('td', 'cell');
                            td.dataset.instr = i;
                            const list = row.byInstr[i];
                            if (list) {
                                const boxes = el('div', 'boxes');
                                list.sort((a, b) => a.sub.localeCompare(b.sub)).forEach(t => boxes.append(boxFor(t)));
                                td.append(boxes);
                            }
                            tr.append(td);
                        });
                    }
                    tbody.append(tr);
                });
            table.append(tbody);
            wrap.append(table);
            card.append(wrap);
            root.append(card);
        });
    }

    // Lay each cell's boxes out on a grid in which all boxes have the same size:
    // pick the number of rows the cell needs, then spread the boxes evenly over them.
    const MIN_BOX = 12, BOX_GAP = 2;
    function fitBoxes() {
        document.querySelectorAll('.boxes:not(.chips)').forEach(b => {
            const w = b.clientWidth;
            if (!w) return;
            const n = b.children.length;
            const perRow = Math.max(1, Math.floor((w + BOX_GAP) / (MIN_BOX + BOX_GAP)));
            const rows = Math.ceil(n / perRow);
            b.style.gridTemplateColumns = `repeat(${Math.ceil(n / rows)}, 1fr)`;
        });
    }
    let fitTimer;
    addEventListener('resize', () => { clearTimeout(fitTimer); fitTimer = setTimeout(fitBoxes, 50); });

    // ---------- Filtering ----------
    function matches(t) {
        if (filter.state) {
            const s = t.state;
            const ok = filter.state === 'failing' ? isFail(s)
                : filter.state === 'pass' ? (s === 'pass' || s === 'fixed')
                : s === filter.state;
            if (!ok) return false;
        }
        if (filter.instr && t.instrument !== filter.instr) return false;
        if (filter.q) {
            const hay = `${t.name} ${t.sub} ${t.instrument} ${t.group} ${t.test}`.toLowerCase();
            if (!filter.q.split(/\s+/).every(w => hay.includes(w))) return false;
        }
        return true;
    }

    function applyFilter() {
        const active = filter.state || filter.instr || filter.q;
        let any = false;
        document.querySelectorAll('.box[data-id]').forEach(b => {
            if (b.closest('.strip')) return;
            const ok = !active || matches(byId[b.dataset.id]);
            b.classList.toggle('faded', !ok);
            if (ok) any = true;
        });
        document.querySelectorAll('#groups .group').forEach(g => {
            let groupHas = false;
            g.querySelectorAll('tr.test-row').forEach(tr => {
                const has = !active || tr.querySelector('.box:not(.faded)');
                tr.hidden = !has;
                if (has) groupHas = true;
            });
            g.hidden = !groupHas;
            if (active && groupHas) g.classList.remove('collapsed');
        });
        document.querySelectorAll('#groups [data-instr]').forEach(e => {
            const on = filter.instr === e.dataset.instr;
            e.classList.toggle(e.tagName === 'TH' ? 'active' : 'active-col', on);
        });
        document.querySelectorAll('.card').forEach(c => {
            c.classList.toggle('active', c.dataset.key === filter.state);
        });
        $('no-match').hidden = !active || any;
    }

    // ---------- Charts (plain HTML/CSS, no dependencies) ----------
    const oldestFirst = a => a.slice().reverse();
    const tipped = (cls, tip) => {
        const e = el('div', cls);
        e.dataset.tip = tip;
        return e;
    };

    // Round up to a "nice" axis maximum (1, 2, 2.5, 5 x 10^k).
    function niceMax(v) {
        const p = 10 ** Math.floor(Math.log10(v));
        return [1, 2, 2.5, 5, 10].map(m => m * p).find(m => m >= v);
    }

    // Stacked bars (failed, skipped, passed) with one bar per run and a labelled y axis.
    function totalsChart() {
        const g = DATA.charts.global;
        const dates = oldestFirst(g.date);
        const failed = oldestFirst(g.failed), skipped = oldestFirst(g.skipped), passed = oldestFirst(g.success);
        const top = niceMax(Math.max(...dates.map((_, i) => failed[i] + skipped[i] + passed[i]), 1));

        const box = el('div', 'chart-box');
        const yaxis = el('div', 'yaxis');
        const plot = el('div', 'plot');
        [0, 0.5, 1].forEach(f => {
            const label = el('span', '', String(Math.round(top * f)));
            label.style.bottom = f * 100 + '%';
            yaxis.append(label);
            const line = el('i', 'gridline');
            line.style.bottom = f * 100 + '%';
            plot.append(line);
        });
        const bars = el('div', 'bars');
        dates.forEach((d, i) => {
            const col = tipped('bar-col', `${d}\n${failed[i]} failed · ${skipped[i]} skipped · ${passed[i]} passed`);
            [[failed[i], 'var(--fail)'], [skipped[i], 'var(--skip)'], [passed[i], 'var(--pass)']].forEach(([n, color]) => {
                if (!n) return;
                const seg = el('div', 'seg');
                seg.style.height = n / top * 100 + '%';
                seg.style.background = color;
                col.append(seg);
            });
            bars.append(col);
        });
        plot.append(bars);
        box.append(yaxis, plot);
        const axis = el('div', 'axis');
        axis.append(el('span', '', dates[0].slice(0, 10)), el('span', '', dates[dates.length - 1].slice(0, 10)));
        const wrap = el('div');
        wrap.append(box, axis);
        return wrap;
    }

    // One strip per series: a bar per run, coloured from red to green by success rate.
    function rateColor(r) {
        if (r === null) return 'var(--missing)';
        if (r >= 100) return 'var(--pass)';
        const t = Math.min(1, Math.max(0, (r - 60) / 40)) ** 2;
        return `hsl(${Math.round(t * 130)}, 70%, 45%)`;
    }
    function stripChart(series) {
        const box = el('div', 'strips');
        Object.entries(series).forEach(([name, d]) => {
            const dates = oldestFirst(d.date);
            const ok = oldestFirst(d.success), bad = oldestFirst(d.failed), skipped = oldestFirst(d.skipped);
            const rates = ok.map((n, i) => (n + bad[i] ? 100 * n / (n + bad[i]) : null));
            const row = el('div', 'strip-row');
            row.append(el('span', 'strip-name', name));
            const s = el('div', 'strip-bars');
            dates.forEach((dt, i) => {
                const cell = tipped('strip-cell', `${dt}\n${name}: ${rates[i] === null ? 'no tests' : rates[i].toFixed(1) + '% passing'}\n${ok[i]} passed · ${bad[i]} failed · ${skipped[i]} skipped`);
                cell.style.background = rateColor(rates[i]);
                s.append(cell);
            });
            row.append(s);
            const last = rates[rates.length - 1];
            row.append(el('span', 'strip-rate', last === null ? '–' : last.toFixed(0) + '%'));
            box.append(row);
        });
        return box;
    }

    // Tooltip following the pointer over any element carrying a data-tip attribute.
    function setupTooltip(root) {
        const tip = el('div', 'tooltip');
        tip.hidden = true;
        document.body.append(tip);
        root.addEventListener('mousemove', e => {
            const t = e.target.closest('[data-tip]');
            tip.hidden = !t;
            if (!t) return;
            tip.textContent = t.dataset.tip;
            const w = tip.offsetWidth;
            tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, e.clientX - w / 2)) + 'px';
            tip.style.top = (e.clientY + 18) + 'px';
        });
        root.addEventListener('mouseleave', () => { tip.hidden = true; });
    }

    function renderCharts() {
        const root = $('charts');
        [['Passed / failed / skipped', totalsChart()],
         ['Success rate by instrument', stripChart(DATA.charts.instruments)],
         ['Success rate by group', stripChart(DATA.charts.groups)]].forEach(([title, content]) => {
            const sec = el('div', 'chart-section');
            sec.append(el('h3', '', title), content);
            root.append(sec);
        });
        root.append(el('div', 'hint', 'Oldest run on the left. Hover a bar for details.'));
        setupTooltip(root);
    }

    // ---------- Processing chain overview ----------
    function renderOverview() {
        const { steps, instruments: rows } = DATA.overview;
        const root = $('overview');
        const table = el('table', 'overview');
        const head = el('tr');
        head.append(el('th'));
        steps.forEach(step => head.append(el('th', 'step', step)));
        const thead = el('thead');
        thead.append(head);
        table.append(thead);
        const tbody = el('tbody');
        rows.forEach(row => {
            const tr = el('tr');
            tr.append(el('td', 'oname', row.name));
            row.cells.forEach((hist, i) => {
                const td = el('td');
                const state = hist === null ? 'missing' : hist[0] === 'p' ? 'pass' : 'fail';
                const b = el('div', 'obox st-' + state);
                b.dataset.tip = hist === null
                    ? `${row.name} · ${steps[i]}\nNot implemented`
                    : `${row.name} · ${steps[i]}: ${state === 'pass' ? 'passing' : 'failing'}\n` +
                      `Last ${hist.length} runs (newest first): ` + hist.split('').map(c => c === 'p' ? '✅' : '❌').join('');
                td.append(b);
                tr.append(td);
            });
            tbody.append(tr);
        });
        table.append(tbody);
        root.append(table);
        root.append(el('div', 'hint', 'Green: all tests of the step pass. Grey: not implemented.'));
        setupTooltip(root);
    }

    // ---------- Modal ----------
    let current = null;
    let selectedRun = 0;

    function runLabel(i) { return `${runs[i].date} · #${runs[i].id}`; }

    function openModal(id, run) {
        current = byId[id];
        selectedRun = run !== undefined ? run : 0;
        $('modal').hidden = false;
        document.body.style.overflow = 'hidden';
        history.replaceState(null, '', '#' + id);
        renderModal();
    }
    function closeModal() {
        $('modal').hidden = true;
        document.body.style.overflow = '';
        current = null;
        history.replaceState(null, '', location.pathname + location.search);
    }

    function renderModal() {
        const t = current;
        const body = $('modal-body');
        body.replaceChildren();

        body.append(el('h3', '', t.sub ? `${t.name} [${t.sub}]` : t.name));
        const meta = el('div', 'meta');
        const badge = el('span', 'badge st-' + t.state, STATE_LABEL[t.state]);
        meta.append(badge, `${t.group}${t.instrument !== 'none' ? ' · ' + t.instrument : ''} · `);
        meta.append(el('code', '', t.test));
        body.append(meta);

        // Streak of identical results ending at the latest run.
        let streak = 1;
        while (streak < t.history.length && t.history[streak] === t.history[0]) streak++;
        const verb = { p: 'passing', f: 'failing', s: 'skipped', '-': 'not run' }[t.history[0]];
        body.append(el('div', '', `${verb[0].toUpperCase() + verb.slice(1)} for the last ${streak} run${streak > 1 ? 's' : ''}` +
            (streak < t.history.length ? ` (since ${runs[streak - 1].date})` : ' (whole history)')));

        body.append(el('h4', '', `Recent history · ${runs.length} runs, oldest on the left (click a box to inspect that run)`));
        const strip = el('div', 'strip');
        // Oldest run on the left, newest on the right. Colour by the actual status of each run.
        for (let i = t.history.length - 1; i >= 0; i--) {
            const ch = t.history[i];
            const b = el('button', 'box st-' + CODE_STATE[ch] + (i === selectedRun ? ' selected' : ''));
            b.title = `${runLabel(i)}: ${STATE_LABEL[CODE_STATE[ch]]}`;
            b.onclick = () => { selectedRun = i; renderModal(); };
            strip.append(b);
        }
        body.append(strip);
        const axis = el('div', 'strip-axis');
        axis.append(el('span', '', runs[runs.length - 1].date), el('span', '', runs[0].date));
        body.append(axis);

        const ch = t.history[selectedRun];
        const line = el('div', 'run-line');
        const links = el('span', 'links');
        if (t.jobs[selectedRun] >= 0) {
            const a = el('a', '', 'Job log ↗');
            a.href = DATA.jobUrls[t.jobs[selectedRun]];
            a.target = '_blank';
            a.rel = 'noopener';
            links.append(a, ' · ');
        }
        const pa = el('a', '', 'Pipeline ↗');
        pa.href = runs[selectedRun].url;
        pa.target = '_blank';
        pa.rel = 'noopener';
        links.append(pa);
        line.append(links, el('b', '', runLabel(selectedRun)), ' — ', el('span', 'badge st-' + CODE_STATE[ch], STATE_LABEL[CODE_STATE[ch]]));
        body.append(line);

        const err = t.errors[selectedRun];
        if (ch === 'f') {
            const [summary, full] = err || ['', ''];
            if (!summary) {
                body.append(el('p', 'note', 'The test failed but produced no output, see the job log.'));
            } else {
                body.append(el('pre', 'err', summary));
                if (full) {
                    const d = el('details', 'full');
                    d.append(el('summary', '', 'More output'), el('pre', 'err', full));
                    body.append(d);
                }
                const pa = el('a', '', 'Complete output of every run ↗');
                pa.href = t.id + '.html';
                body.append(el('div', 'hint')).append(pa);
            }
        } else if (ch === 's') {
            body.append(el('p', 'note', 'Test skipped, nothing was run.'));
        } else if (ch === 'p') {
            body.append(el('p', 'note', 'Test passed, nothing to report.'));
        } else {
            body.append(el('p', 'note', 'This test did not exist in this run.'));
        }
        body.append(el('div', 'hint', '← older run · → newer run · Esc close'));
    }

    document.addEventListener('keydown', e => {
        if ($('modal').hidden) return;
        if (e.key === 'Escape') closeModal();
        else if (e.key === 'ArrowLeft' && selectedRun < runs.length - 1) { selectedRun++; renderModal(); }
        else if (e.key === 'ArrowRight' && selectedRun > 0) { selectedRun--; renderModal(); }
    });
    $('modal').addEventListener('click', e => { if (e.target.hasAttribute('data-close')) closeModal(); });

    // ---------- Theme ----------
    const themeBtn = $('theme-toggle');
    const showTheme = () => {
        const dark = document.documentElement.dataset.theme === 'dark';
        themeBtn.textContent = dark ? '☀ Light' : '☾ Dark';
    };
    themeBtn.onclick = () => {
        const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
        document.documentElement.dataset.theme = next;
        try { localStorage.setItem('theme', next); } catch (e) { /* storage unavailable */ }
        showTheme();
    };
    showTheme();

    // ---------- Init ----------
    $('search').addEventListener('input', e => { filter.q = e.target.value.trim().toLowerCase(); applyFilter(); });
    renderHeader();
    renderSummary();
    renderLegend();
    renderGrid();
    fitBoxes();
    renderOverview();
    renderCharts();
    if (location.hash && byId[decodeURIComponent(location.hash.slice(1))]) {
        openModal(decodeURIComponent(location.hash.slice(1)));
    }
})();
