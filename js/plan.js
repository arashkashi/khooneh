/* Schematic floor plans, drawn from measured rooms (metres, north up). Same visual language as the section diagram.
   KHOONEH.renderPlan(host, plan, { focus: [ids/tags], caption, legend }) — focus highlights matching rooms/elements and zooms to them. */
(function () {
  const K = window.KHOONEH;
  const NS = 'http://www.w3.org/2000/svg';
  const T = (o, k) => K.T(o, k);
  const fa = K.lang === 'fa';
  const KIND_FA = { living: 'نشیمن', kitchen: 'آشپزخانه', dining: 'ناهارخوری', bedroom: 'خواب', bath: 'سرویس / حمام', study: 'کار', storage: 'انباری', service: 'تأسیسات', circulation: 'پله و آسانسور', outdoor: 'فضای باز', void: 'ووید', parking: 'پارکینگ', water: 'آب', green: 'سبز', caretaker: 'سرایدار', hall: 'هال' };
  const KIND_EN = { living: 'living', kitchen: 'kitchen', dining: 'dining', bedroom: 'bedroom', bath: 'bath', study: 'study', storage: 'storage', service: 'plant', circulation: 'stair & lift', outdoor: 'outdoor', void: 'void', parking: 'parking', water: 'water', green: 'green', caretaker: 'caretaker', hall: 'hall' };
  const faDigits = s => fa ? String(s).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]) : String(s);
  const FILL = {"living": "#E6EFEB", "kitchen": "#F5E6C6", "dining": "#F2E3C4", "bedroom": "#E8E5F2", "bath": "#D8EDF4", "study": "#EFE9D7", "storage": "#E9E9E4", "service": "#E2DDD6", "circulation": "#F4F4F1", "outdoor": "#E5EEDD", "void": "#DDEFED", "parking": "#EBECE8", "water": "#BFE0DE", "green": "#CFE3C6", "caretaker": "#F0E3D2", "hall": "#F6F6F3"};


  /* ---- Redrawn floors: a finished drawing per plan (drawings/plans/<id>.svg, js/plans/<id>.js), 100 units to the metre.
     This part puts it in the page and adds what a picture can't do: the name and note of a room, the highlighted part, the zoom. */
  const U = 100;
  const base = (document.currentScript && document.currentScript.src || '').replace(/js\/plan\.js.*$/, '');
  const loading = {};
  const drawing = id => loading[id] || (loading[id] = new Promise((ok, no) => {   // a script tag, not fetch: it also works from a folder on disk
    if (K.drawings && K.drawings[id]) return ok(K.drawings[id]);
    const s = document.createElement('script'); s.src = `${base}js/plans/${id}.js?v=1`;
    s.onload = () => K.drawings && K.drawings[id] ? ok(K.drawings[id]) : no(new Error('no drawing ' + id)); s.onerror = () => { delete loading[id]; no(new Error('no drawing ' + id)); };
    document.head.appendChild(s);
  }));
  // what a focus list means on one plan: the rooms it names, the pieces it names outside those rooms, and the part of the sheet to show
  K.planFocus = function (plan, list) {
    const want = new Set(list || []), hit = o => want.has(o.id) || (o.tags || []).some(t => want.has(t));
    if (!want.size) return null;
    const rooms = (plan.rooms || []).filter(hit);
    const inside = m => rooms.some(r => { const x = (m[0] + m[2]) / 2, y = (m[1] + m[3]) / 2; return x > r.m[0] && x < r.m[2] && y > r.m[1] && y < r.m[3]; });
    const marks = (plan.elements || []).filter(hit).filter(e => !inside(e.m));
    const boxes = rooms.map(r => r.m).concat(marks.map(e => e.m));
    if (!boxes.length) return null;
    const x0 = Math.min(...boxes.map(b => b[0])), y0 = Math.min(...boxes.map(b => b[1])), x1 = Math.max(...boxes.map(b => b[2])), y1 = Math.max(...boxes.map(b => b[3]));
    const w = Math.max(x1 - x0 + 3.2, 6), h = Math.max(y1 - y0 + 3.2, 5);
    const shape = o => o.poly ? 'M' + o.poly.map(p => `${Math.round(p[0] * U)} ${Math.round(p[1] * U)}`).join('L') + 'Z'
      : `M${Math.round(o.m[0] * U)} ${Math.round(o.m[1] * U)}H${Math.round(o.m[2] * U)}V${Math.round(o.m[3] * U)}H${Math.round(o.m[0] * U)}Z`;
    return { view: [(x0 + x1 - w) / 2, (y0 + y1 - h) / 2, w, h].map(v => Math.round(v * U)), shapes: rooms.concat(marks).map(shape) };
  };
  const KEY = fa ? [['#121614', 'ستون'], ['#2F3634', 'دیوار بیرونی'], ['#5B6461', 'دیوار همسایه'], ['#8A918E', 'دیوار داخلی'], ['#0E8C98', 'پنجره'], ['#F1F6F9', 'فضای تر'], ['#EEF2EA', 'فضای باز']]
                 : [['#121614', 'column'], ['#2F3634', 'outer wall'], ['#5B6461', 'party wall'], ['#8A918E', 'inner wall'], ['#0E8C98', 'window'], ['#F1F6F9', 'wet room'], ['#EEF2EA', 'outdoor']];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function renderDrawing(host, plan, opts) {
    const title = T(plan, 'name') || '', file = `${base}drawings/plans/${plan.id}.svg`, focus = K.planFocus(plan, opts.focus);
    const now = host.dataset.shown = plan.id;                              // a slower drawing never replaces one asked for later
    const kept = host.offsetHeight; if (kept) host.style.minHeight = kept + 'px';   // the page doesn't jump while the next floor loads
    host.classList.add('drawn'); host.classList.toggle('is-part', !!focus); host.setAttribute('aria-busy', 'true');
    if (!host.firstElementChild || host.firstElementChild.tagName === 'NOSCRIPT') host.innerHTML = `<p class="plan-wait">${fa ? 'نقشه می‌آید…' : 'Loading the plan…'}</p>`;
    const done = () => { host.removeAttribute('aria-busy'); host.style.minHeight = ''; };
    const big = `<a class="plan-big" href="${file}" target="_blank" rel="noopener">${fa ? 'نقشه در اندازهٔ بزرگ' : 'Open the plan full size'}</a>`;
    if (opts.legend) opts.legend.innerHTML = KEY.map(([c, t]) => `<li><i style="background:${c};outline:1px solid #CFD5D2"></i>${t}</li>`).join('');
    const about = () => { if (opts.caption) opts.caption.innerHTML = `<strong>${esc(title)}</strong>${plan.elev != null ? ` <span dir="ltr">${faDigits((plan.elev > 0 ? '+' : plan.elev === 0 ? '±' : '−') + Math.abs(plan.elev).toFixed(2))}</span>` : ''}<br>${fa ? 'روی هر فضا بزنید تا نام، متراژ و توضیحش بیاید.' : 'Tap a room for its name, area and note.'}`; };
    about();
    drawing(plan.id).then(text => {
      if (host.dataset.shown !== now) return;
      host.innerHTML = `<div class="plan-scroll">${text}</div>${big}`; done();
      const svg = host.querySelector('svg'), full = svg.getAttribute('viewBox');
      svg.setAttribute('role', 'group'); svg.setAttribute('aria-label', title + (focus ? ' — ' + (fa ? 'با تأکید بر بخش انتخاب‌شده' : 'with the selected part highlighted') : ''));
      const by = Object.fromEntries((plan.rooms || []).map(r => [r.id, r]));
      svg.querySelectorAll('.room').forEach(p => {
        const r = by[p.dataset.id]; if (!r) return;
        const on = () => {
          svg.querySelectorAll('.room.is-on').forEach(q => q.classList.remove('is-on')); p.classList.add('is-on');
          if (opts.caption) opts.caption.innerHTML = `<strong>${esc(T(r, 'name'))}</strong> <span>${faDigits(r.area.toFixed(1)).replace('.', fa ? '٫' : '.')} ${fa ? 'متر مربع' : 'm²'}</span>${r.note_fa || r.note ? '<br>' + esc(T(r, 'note') || '') : ''}`;
        };
        ['mouseenter', 'focus', 'click'].forEach(e => p.addEventListener(e, on));
      });
      if (focus) {
        const el = (d, a) => { const n = document.createElementNS(NS, 'path'); n.setAttribute('d', d); for (const k in a) n.setAttribute(k, a[k]); n.setAttribute('pointer-events', 'none'); svg.appendChild(n); };
        const [x, y, w, h] = full.split(' ').map(Number);
        el(`M${x} ${y}h${w}v${h}h${-w}Z` + focus.shapes.join(''), { fill: '#fff', 'fill-opacity': .6, 'fill-rule': 'evenodd' });
        focus.shapes.forEach(d => el(d, { fill: 'none', stroke: '#1D8F8A', 'stroke-width': 5, 'stroke-linejoin': 'round' }));
        svg.setAttribute('viewBox', focus.view.join(' '));
        if (opts.toggle) {
          let near = true; const name = () => { opts.toggle.textContent = near ? (fa ? 'کل طبقه' : 'Whole floor') : (fa ? 'بخش انتخاب‌شده' : 'Selected part'); };
          name(); opts.toggle.hidden = false;
          opts.toggle.onclick = () => { near = !near; svg.setAttribute('viewBox', near ? focus.view.join(' ') : full); host.classList.toggle('is-part', near); name(); };
        }
      }
      const s = host.querySelector('.plan-scroll'); if (s.scrollWidth > s.clientWidth) s.scrollLeft = (s.scrollWidth - s.clientWidth) / 2;
    }).catch(() => {                                                        // no script: the same drawing as a plain picture
      if (host.dataset.shown !== now) return;
      host.innerHTML = `<div class="plan-scroll"><img src="${file}" alt="${esc(title)}"></div>${big}`; done();
    });
  }

  K.renderPlan = function (host, plan, opts = {}) {
    if (!host || !plan) return;
    if (plan.drawing) return renderDrawing(host, plan, opts);
    const S = 24, M = 26, MR = 26, MT = 56, MB = 30;
    const w = plan.plot.w, d = plan.plot.d;
    const W = M + w * S + MR, H = MT + d * S + MB;
    const X = m => M + m * S, Y = m => MT + m * S;
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'plan'); svg.setAttribute('role', 'img'); svg.setAttribute('style', 'background:#fff');
    svg.setAttribute('aria-label', (T(plan, 'name') || '') + (opts.focus ? ' — ' + (fa ? 'با تأکید بر بخش انتخاب‌شده' : 'with the selected part highlighted') : ''));
    host.innerHTML = ''; host.appendChild(svg);
    const el = (tag, attrs = {}, parent) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); (parent || svg).appendChild(n); return n; };
    const rect = (r, attrs, parent) => el('rect', Object.assign({ x: X(r[0]), y: Y(r[1]), width: (r[2] - r[0]) * S, height: (r[3] - r[1]) * S }, attrs), parent);
    const text = (x, y, s, attrs, parent) => { const t = el('text', Object.assign({ x: X(x), y: Y(y) }, attrs), parent); t.textContent = s; return t; };
    const focus = new Set(opts.focus || []);
    const matches = o => focus.size && (focus.has(o.id) || (o.tags || []).some(t => focus.has(t)));

    // plot and yard
    rect([0, 0, w, d], { class: 'plot', fill: 'none', stroke: '#CFD5D2', 'stroke-dasharray': '4 4' });
    (plan.yard || []).forEach(r => rect(r, { class: 'yard', fill: '#ECEDE9' }));
    // footprint (walls)
    (plan.footprint || []).forEach(r => rect(r, { class: 'body', fill: '#fff', stroke: '#161C1B', 'stroke-width': 3 }));
    // rooms
    const focusBoxes = [];
    const rooms = el('g', { class: 'rooms' });
    const labelLayer = el('g', { class: 'room-labels', style: 'pointer-events:none' });   // appended after everything else
    (plan.rooms || []).forEach(r => {
      const g = el('g', { class: 'room kind-' + r.kind + (matches(r) ? ' is-focus' : focus.size ? ' is-dim' : ''), tabindex: 0, role: 'button' }, rooms);
      if (r.poly) el('polygon', { points: r.poly.map(([x, y]) => `${X(x)},${Y(y)}`).join(' '), class: 'room-fill', fill: FILL[r.kind] || '#EDEDE8', stroke: '#5A6664', 'stroke-width': .8 }, g);
      else rect(r.m, { class: 'room-fill', fill: FILL[r.kind] || '#EDEDE8', stroke: '#5A6664', 'stroke-width': .8 }, g);
      const rw = (r.m[2] - r.m[0]), rh = (r.m[3] - r.m[1]);
      const shoelace = pts => Math.abs(pts.reduce((a, [x, y], i) => { const [x2, y2] = pts[(i + 1) % pts.length]; return a + x * y2 - x2 * y; }, 0)) / 2;
      const area = (r.poly ? shoelace(r.poly) : rw * rh).toFixed(1); // polygon rooms: true area, not the bounding box
      const name = T(r, 'name') || KIND_FA[r.kind];
      const est = str => str.length * 6.6 + 8;   // rough text width at 10.5px (Persian glyphs are wide)
      const short = r.short_fa || (name.includes(' — ') ? name.split(' — ').pop() : name);
      const label = rw * S > est(name) ? name : rw * S > est(short) ? short : null;
      if (label && rh * S > 16) {
        text((r.m[0] + r.m[2]) / 2, (r.m[1] + r.m[3]) / 2 + 0.15, label, { class: 'room-label', 'text-anchor': 'middle', fill: '#161C1B', 'font-size': '10.5px', style: 'paint-order:stroke;stroke:#fff;stroke-width:3px;stroke-linejoin:round;stroke-opacity:.85' }, labelLayer);
        if (rw * S > 70 && rh * S > 34) text((r.m[0] + r.m[2]) / 2, (r.m[1] + r.m[3]) / 2 + 0.7, faDigits(area) + ' m²', { class: 'room-area', 'text-anchor': 'middle', fill: '#5A6664', 'font-size': '9px', style: 'paint-order:stroke;stroke:#fff;stroke-width:3px;stroke-linejoin:round;stroke-opacity:.85' }, labelLayer);
      }
      g.setAttribute('aria-label', `${name}, ${area} m²`);
      const on = () => { if (opts.caption) opts.caption.innerHTML = `<strong>${name}</strong> <span>${faDigits(area)} m²${r.poly ? '' : ' · ' + faDigits(rw.toFixed(1)) + ' × ' + faDigits(rh.toFixed(1))}</span>${r.note ? '<br>' + (T(r, 'note') || '') : ''}`; };
      g.addEventListener('mouseenter', on); g.addEventListener('focus', on); g.addEventListener('click', on);
      if (matches(r)) focusBoxes.push(r.m);
    });
    // furniture (idea plans): light line-art so the rooms read at a glance — scale, use, where the bed and the table go
    const FS = { fill: '#fff', stroke: '#7A8280', 'stroke-width': .8 }, FL = { stroke: '#7A8280', 'stroke-width': .7, fill: 'none' };
    const frect = (x0, y0, x1, y1, g, extra = {}, rx = 0) => el('rect', Object.assign({ x: X(x0), y: Y(y0), width: (x1 - x0) * S, height: (y1 - y0) * S, rx: rx * S }, FS, extra), g);
    const fline = (x0, y0, x1, y1, g) => el('line', Object.assign({ x1: X(x0), y1: Y(y0), x2: X(x1), y2: Y(y1) }, FL), g);
    const fcircle = (x, y, r, g, extra = {}) => el('circle', Object.assign({ cx: X(x), cy: Y(y), r: r * S }, FS, extra), g);
    const FURN = {
      bed: (m, g, ew, eh) => { // headboard on the shorter side that touches a wall: the longer dimension is the length
        frect(m[0], m[1], m[2], m[3], g, {}, 0.05);
        const along = ew >= eh; // pillows at the "top" (north or west end)
        const pw = 0.45, gap = 0.08;
        if (along) { const n = eh > 1.2 ? 2 : 1; for (let i = 0; i < n; i++) { const y0 = m[1] + gap + i * (eh - 2 * gap) / n; frect(m[0] + gap, y0 + gap / 2, m[0] + gap + pw, y0 + (eh - 2 * gap) / n - gap / 2, g, {}, 0.05); } fline(m[0] + pw + 3 * gap, m[1], m[0] + pw + 3 * gap, m[3], g); }
        else { const n = ew > 1.2 ? 2 : 1; for (let i = 0; i < n; i++) { const x0 = m[0] + gap + i * (ew - 2 * gap) / n; frect(x0 + gap / 2, m[1] + gap, x0 + (ew - 2 * gap) / n - gap / 2, m[1] + gap + pw, g, {}, 0.05); } fline(m[0], m[1] + pw + 3 * gap, m[2], m[1] + pw + 3 * gap, g); }
      },
      wardrobe: (m, g) => { frect(m[0], m[1], m[2], m[3], g); fline(m[0], m[1], m[2], m[3], g); fline(m[2], m[1], m[0], m[3], g); },
      sofa: (m, g, ew, eh) => { frect(m[0], m[1], m[2], m[3], g, {}, 0.12); if (ew >= eh) { fline(m[0], m[3] - 0.28, m[2], m[3] - 0.28, g); fline(m[0] + 0.3, m[1], m[0] + 0.3, m[3] - 0.28, g); fline(m[2] - 0.3, m[1], m[2] - 0.3, m[3] - 0.28, g); } else { fline(m[0] + 0.28, m[1], m[0] + 0.28, m[3], g); fline(m[0] + 0.28, m[1] + 0.3, m[2], m[1] + 0.3, g); fline(m[0] + 0.28, m[3] - 0.3, m[2], m[3] - 0.3, g); } },
      armchair: (m, g) => { frect(m[0], m[1], m[2], m[3], g, {}, 0.12); fline(m[0] + 0.2, m[1] + 0.2, m[2] - 0.2, m[1] + 0.2, g); },
      table: (m, g, ew, eh, cx, cy) => { // rectangular table with chairs around; a square-ish one becomes round
        if (Math.abs(ew - eh) < 0.3) { fcircle(cx, cy, Math.min(ew, eh) / 2 - 0.35, g); const rr = Math.min(ew, eh) / 2 - 0.1; [0, 90, 180, 270].forEach(a => { const t = a * Math.PI / 180; fcircle(cx + rr * Math.cos(t), cy + rr * Math.sin(t), 0.2, g); }); return; }
        const pad = 0.5; frect(m[0] + pad, m[1] + pad, m[2] - pad, m[3] - pad, g);
        const c = 0.42, along = ew >= eh, L = along ? ew - 2 * pad : eh - 2 * pad, n = Math.max(1, Math.floor(L / 0.7));
        for (let i = 0; i < n; i++) { const p = (along ? m[0] : m[1]) + pad + (i + 0.5) * L / n; if (along) { frect(p - c / 2, m[1] + 0.05, p + c / 2, m[1] + pad - 0.05, g, {}, 0.06); frect(p - c / 2, m[3] - pad + 0.05, p + c / 2, m[3] - 0.05, g, {}, 0.06); } else { frect(m[0] + 0.05, p - c / 2, m[0] + pad - 0.05, p + c / 2, g, {}, 0.06); frect(m[2] - pad + 0.05, p - c / 2, m[2] - 0.05, p + c / 2, g, {}, 0.06); } }
        if (along) { frect(m[0] + 0.05, cy - c / 2, m[0] + pad - 0.05, cy + c / 2, g, {}, 0.06); frect(m[2] - pad + 0.05, cy - c / 2, m[2] - 0.05, cy + c / 2, g, {}, 0.06); } else { frect(cx - c / 2, m[1] + 0.05, cx + c / 2, m[1] + pad - 0.05, g, {}, 0.06); frect(cx - c / 2, m[3] - pad + 0.05, cx + c / 2, m[3] - 0.05, g, {}, 0.06); }
      },
      counter: (m, g, ew, eh) => { frect(m[0], m[1], m[2], m[3], g); const along = ew >= eh; const L = along ? ew : eh; const at = f => along ? [m[0] + f * L, (m[1] + m[3]) / 2] : [(m[0] + m[2]) / 2, m[1] + f * L]; const [sx, sy] = at(0.28); const [hx, hy] = at(0.72); frect(sx - 0.25, sy - 0.2, sx + 0.25, sy + 0.2, g, {}, 0.08); fcircle(sx, sy, 0.05, g); [[-0.13, -0.13], [0.13, -0.13], [-0.13, 0.13], [0.13, 0.13]].forEach(([dx, dy]) => fcircle(hx + dx, hy + dy, 0.08, g)); },
      wc: (m, g, ew, eh, cx, cy) => { const along = ew >= eh; el('ellipse', Object.assign({ cx: X(cx), cy: Y(cy), rx: (along ? 0.28 : 0.2) * S, ry: (along ? 0.2 : 0.28) * S }, FS), g); if (along) frect(m[2] - 0.2, cy - 0.22, m[2], cy + 0.22, g); else frect(cx - 0.22, m[1], cx + 0.22, m[1] + 0.2, g); },
      basin: (m, g, ew, eh, cx, cy) => { frect(m[0], m[1], m[2], m[3], g); el('ellipse', Object.assign({ cx: X(cx), cy: Y(cy), rx: 0.2 * S, ry: 0.15 * S }, FS), g); },
      tub: (m, g) => { frect(m[0], m[1], m[2], m[3], g, {}, 0.1); frect(m[0] + 0.12, m[1] + 0.12, m[2] - 0.12, m[3] - 0.12, g, {}, 0.25); },
      shower: (m, g) => { frect(m[0], m[1], m[2], m[3], g); fline(m[0], m[1], m[2], m[3], g); fcircle((m[0] + m[2]) / 2, (m[1] + m[3]) / 2, 0.06, g); },
      desk: (m, g, ew, eh, cx, cy) => { frect(m[0], m[1], m[2], m[3], g); const along = ew >= eh; if (along) frect(cx - 0.22, m[3] + 0.05, cx + 0.22, m[3] + 0.45, g, {}, 0.06); else frect(m[2] + 0.05, cy - 0.22, m[2] + 0.45, cy + 0.22, g, {}, 0.06); },
      bench: (m, g, ew, eh) => { frect(m[0], m[1], m[2], m[3], g); const n = 3; for (let i = 1; i < n; i++) { if (ew >= eh) fline(m[0], m[1] + eh * i / n, m[2], m[1] + eh * i / n, g); else fline(m[0] + ew * i / n, m[1], m[0] + ew * i / n, m[3], g); } },
      basin_big: (m, g) => { frect(m[0], m[1], m[2], m[3], g, { fill: '#BFE0DE' }, 0.15); frect(m[0] + 0.25, m[1] + 0.25, m[2] - 0.25, m[3] - 0.25, g, { fill: '#A8D3D0' }, 0.1); },
      bike: (m, g, ew, eh, cx, cy) => { const along = ew >= eh; const r = 0.3; if (along) { fcircle(cx - 0.55, cy, r, g); fcircle(cx + 0.55, cy, r, g); fline(cx - 0.55, cy, cx + 0.55, cy, g); } else { fcircle(cx, cy - 0.55, r, g); fcircle(cx, cy + 0.55, r, g); fline(cx, cy - 0.55, cx, cy + 0.55, g); } },
      plant: (m, g, ew, eh, cx, cy) => { fcircle(cx, cy, Math.min(ew, eh) / 2, g, { fill: '#CFE3C6' }); fcircle(cx - 0.12, cy - 0.1, Math.min(ew, eh) / 4, g, { fill: '#BFD8B4' }); },
      island: (m, g) => { frect(m[0], m[1], m[2], m[3], g, {}, 0.05); }
    };
    // elements
    const els = el('g', { class: 'elements' });
    (plan.elements || []).forEach(e => {
      const m = e.m; const g = el('g', { class: 'elem elem-' + e.type + (matches(e) ? ' is-focus' : focus.size ? ' is-dim' : '') }, els);
      const cx = (m[0] + m[2]) / 2, cy = (m[1] + m[3]) / 2, ew = m[2] - m[0], eh = m[3] - m[1];
      if (e.type === 'stair') {
        rect(m, { class: 'stair', fill: '#F4F4F1', stroke: '#5A6664', 'stroke-width': .8 }, g);
        const n = Math.max(3, Math.round(Math.max(ew, eh) / 0.28));
        for (let i = 1; i < n; i++) {
          if (ew >= eh) el('line', { x1: X(m[0] + ew * i / n), y1: Y(m[1]), x2: X(m[0] + ew * i / n), y2: Y(m[3]), class: 'tread', stroke: '#5A6664', 'stroke-width': .7 }, g);
          else el('line', { x1: X(m[0]), y1: Y(m[1] + eh * i / n), x2: X(m[2]), y2: Y(m[1] + eh * i / n), class: 'tread', stroke: '#5A6664', 'stroke-width': .7 }, g);
        }
      } else if (e.type === 'lift') {
        rect(m, { class: 'lift', fill: '#F4F4F1', stroke: '#5A6664', 'stroke-width': .8 }, g);
        el('line', { x1: X(m[0]), y1: Y(m[1]), x2: X(m[2]), y2: Y(m[3]), class: 'tread', stroke: '#5A6664', 'stroke-width': .7 }, g); el('line', { x1: X(m[2]), y1: Y(m[1]), x2: X(m[0]), y2: Y(m[3]), class: 'tread', stroke: '#5A6664', 'stroke-width': .7 }, g);
      } else if (FURN[e.type]) {
        FURN[e.type](m, g, ew, eh, cx, cy);
      } else if (e.type === 'car') {
        el('rect', { x: X(m[0]) + 2, y: Y(m[1]) + 2, width: ew * S - 4, height: eh * S - 4, rx: 9, class: 'car-top', fill: '#ECEDE9', stroke: '#5A6664' }, g);
        el('rect', { x: X(m[0]) + ew * S * 0.22, y: Y(m[1]) + eh * S * 0.18, width: ew * S * 0.56, height: eh * S * 0.64, rx: 6, class: 'car-roof', fill: '#fff', stroke: '#5A6664', 'stroke-width': .7 }, g);
      } else if (e.type === 'tree') {
        const r = Math.max(ew, eh) / 2;
        [[0, 0, r], [-r * 0.45, -r * 0.35, r * 0.62], [r * 0.5, -r * 0.2, r * 0.6], [0.1 * r, r * 0.45, r * 0.55]].forEach(([dx, dy, rr]) => el('circle', { cx: X(cx + dx), cy: Y(cy + dy), r: rr * S, class: 'canopy', fill: '#4F7D4A', opacity: .38 }, g));
        el('circle', { cx: X(cx), cy: Y(cy), r: 0.12 * S, class: 'trunk-dot', fill: '#9C6B3C' }, g);
      } else if (e.type === 'void') rect(m, { class: 'void', fill: '#DDEFED', 'fill-opacity': .6, stroke: '#1D8F8A', 'stroke-dasharray': '4 3' }, g);
      else if (e.type === 'water') rect(m, { class: 'water', fill: '#1D8F8A', opacity: .75 }, g);
      else if (e.type === 'green') rect(m, { class: 'green-bed', fill: '#4F7D4A', opacity: .45 }, g);
      else if (e.type === 'balcony') rect(m, { class: 'balcony', fill: 'none', stroke: '#5A6664', 'stroke-dasharray': '3 3' }, g);
      else if (e.type === 'door') rect(m, { class: 'door', fill: '#fff' }, g);
      if (e.label_fa || e.label) {
        const lab = T(e, 'label');
        if (ew * S > 40) text(cx, cy + 0.15, lab, { class: 'elem-label', 'text-anchor': 'middle', fill: '#5A6664', 'font-size': '9.5px' }, g);
      }
      if (matches(e)) focusBoxes.push(m);
    });
    // walls (thick ink lines) and openings
    (plan.walls || []).forEach(wl => el('line', { x1: X(wl[0]), y1: Y(wl[1]), x2: X(wl[2]), y2: Y(wl[3]), class: 'wall', stroke: '#161C1B', 'stroke-width': Math.max(2, (wl[4] || 0.2) * S), 'stroke-linecap': 'square' }));
    (plan.windows || []).forEach(wn => el('line', { x1: X(wn[0]), y1: Y(wn[1]), x2: X(wn[2]), y2: Y(wn[3]), class: 'window', stroke: '#1D8F8A', 'stroke-width': 2 }));
    (plan.doors || []).forEach(dr => { const [x, y, wd, dir] = dr; const r0 = wd * S; const cx0 = X(x), cy0 = Y(y);
      const gt = 0.11; // the opening: a paper-coloured cut through the wall line, so the door reads as a door and not a glued-on arc
      if (dir === 'n' || dir === 's') el('rect', { x: X(x), y: Y(y - gt), width: wd * S, height: 2 * gt * S, fill: '#fff', class: 'door-gap' });
      else el('rect', { x: X(x - gt), y: Y(y), width: 2 * gt * S, height: wd * S, fill: '#fff', class: 'door-gap' });
      if (dir === 'n' || dir === 's') el('line', { x1: X(x), y1: Y(y), x2: X(x + wd), y2: Y(y), stroke: '#5A6664', 'stroke-width': .5, 'stroke-dasharray': '2 2', class: 'door-sill' });
      else el('line', { x1: X(x), y1: Y(y), x2: X(x), y2: Y(y + wd), stroke: '#5A6664', 'stroke-width': .5, 'stroke-dasharray': '2 2', class: 'door-sill' });
      const ends = { n: [cx0 + r0, cy0, cx0, cy0 - r0], s: [cx0 + r0, cy0, cx0, cy0 + r0], e: [cx0, cy0 + r0, cx0 + r0, cy0], w: [cx0, cy0 + r0, cx0 - r0, cy0] }[dir || 'n'];
      el('path', { d: `M${ends[0]} ${ends[1]} A${r0} ${r0} 0 0 ${dir === 's' || dir === 'w' ? 1 : 0} ${ends[2]} ${ends[3]}`, fill: 'none', stroke: '#5A6664', 'stroke-width': .8, class: 'door-arc' });
      el('line', { x1: cx0, y1: cy0, x2: ends[2], y2: ends[3], stroke: '#5A6664', 'stroke-width': 1.2, class: 'door-leaf' }); });
    // idea plans (the family's coarse boxes): grid lines, columns, risers, dashed frame and a watermark — never mistaken for a measured drawing
    if (plan.grid || plan.columns || plan.risers) {
      const gi = el('g', { class: 'idea-structure' });
      (plan.grid && plan.grid.x || []).forEach(gx => el('line', { x1: X(gx), y1: Y(-0.6), x2: X(gx), y2: Y(d + 0.2), stroke: '#9C6B3C', 'stroke-width': .6, 'stroke-dasharray': '6 4', opacity: .7 }, gi));
      (plan.grid && plan.grid.y || []).forEach(gy => el('line', { x1: X(-0.4), y1: Y(gy), x2: X(w + 0.4), y2: Y(gy), stroke: '#9C6B3C', 'stroke-width': .6, 'stroke-dasharray': '6 4', opacity: .7 }, gi));
      (plan.risers || []).forEach(r => { el('rect', { x: X(r[0]), y: Y(r[1]), width: (r[2] - r[0]) * S, height: (r[3] - r[1]) * S, fill: '#1D8F8A', opacity: .22 }, gi); text((r[0] + r[2]) / 2, (r[1] + r[3]) / 2 + 0.15, fa ? 'رایزر' : 'riser', { class: 'tag', 'text-anchor': 'middle', fill: '#1D8F8A', 'font-size': '8px', transform: `rotate(-90 ${X((r[0] + r[2]) / 2)} ${Y((r[1] + r[3]) / 2)})` }, gi); });
      (plan.columns || []).forEach(([cx, cy]) => el('rect', { x: X(cx) - 0.22 * S, y: Y(cy) - 0.22 * S, width: 0.44 * S, height: 0.44 * S, fill: '#161C1B' }, gi));
    }
    if (plan.idea) {
      const fp0 = (plan.footprint || [])[0];
      if (fp0) el('rect', { x: X(fp0[0]) - 3, y: Y(fp0[1]) - 3, width: (fp0[2] - fp0[0]) * S + 6, height: (fp0[3] - fp0[1]) * S + 6, fill: 'none', stroke: '#9C6B3C', 'stroke-width': 1.2, 'stroke-dasharray': '10 6' });
      const wm = el('text', { x: X(w / 2), y: Y(d * 0.42), class: 'idea-mark', 'text-anchor': 'middle', fill: '#9C6B3C', opacity: .28, 'font-size': '22px', 'font-weight': '700', transform: `rotate(-18 ${X(w / 2)} ${Y(d * 0.42)})` });
      wm.textContent = T(plan, 'idea_note') || (fa ? 'ایدهٔ خانواده — ترسیم معماری نیست' : 'the family’s idea — not an architectural drawing');
    }
    // north arrow, street / yard tags, scale bar
    const na = el('g', { class: 'north', transform: `translate(${X(w) + 14} ${Y(0) + 10})` });
    el('path', { d: 'M0 -9 L5 6 L0 3 L-5 6 Z', class: 'north-arrow', fill: '#161C1B' }, na);
    const nt = el('text', { x: 0, y: 18, class: 'tag', 'text-anchor': 'middle', fill: '#5A6664', 'font-size': '10px' }, na); nt.textContent = fa ? 'شمال' : 'N';
    const minY = Math.min(0, ...(plan.elements || []).map(e => e.m[1]), ...(plan.rooms || []).map(r => r.m[1]));
    text(w / 2, minY - 0.45, T(plan, 'street') || (fa ? 'کوچه (شمال)' : 'street (north)'), { class: 'tag', 'text-anchor': 'middle', fill: '#5A6664', 'font-size': '10px' });
    const yardR = (plan.yard || [])[0];
    text(w / 2, yardR ? (yardR[1] + yardR[3]) / 2 + 0.15 : d - 0.5, T(plan, 'yardLabel') || (fa ? 'حیاط (جنوب)' : 'yard (south)'), { class: 'tag', 'text-anchor': 'middle', fill: '#5A6664', 'font-size': '10px' });
    const sb = el('g', { class: 'scale', transform: `translate(${X(0)} ${Y(d) + 18})` });
    el('line', { x1: 0, y1: 0, x2: 5 * S, y2: 0, class: 'scale-line', stroke: '#5A6664' }, sb);
    for (let i = 0; i <= 5; i++) el('line', { x1: i * S, y1: -3, x2: i * S, y2: 3, class: 'scale-line', stroke: '#5A6664' }, sb);
    const st = el('text', { x: 5 * S + 6, y: 4, class: 'tag', fill: '#5A6664', 'font-size': '10px' }, sb); st.textContent = faDigits(5) + ' m';

    svg.appendChild(labelLayer);
    // viewBox: whole plan, or zoom to the focus
    let full = [0, 0, W, H];
    let vb = full;
    if (focusBoxes.length) {
      const x0 = Math.min(...focusBoxes.map(b => b[0])), y0 = Math.min(...focusBoxes.map(b => b[1]));
      const x1 = Math.max(...focusBoxes.map(b => b[2])), y1 = Math.max(...focusBoxes.map(b => b[3]));
      const pad = 1.6, bw = Math.max(x1 - x0 + 2 * pad, 6), bh = Math.max(y1 - y0 + 2 * pad, 5);
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      vb = [X(cx - bw / 2), Y(cy - bh / 2), bw * S, bh * S];
    }
    svg.setAttribute('viewBox', vb.join(' '));
    if (opts.toggle && focusBoxes.length) {
      let zoomed = true;
      opts.toggle.textContent = fa ? 'کل طبقه' : 'Whole floor';
      opts.toggle.hidden = false;
      opts.toggle.onclick = () => { zoomed = !zoomed; svg.setAttribute('viewBox', (zoomed ? vb : full).join(' ')); opts.toggle.textContent = zoomed ? (fa ? 'کل طبقه' : 'Whole floor') : (fa ? 'بخش انتخاب‌شده' : 'Selected part'); };
    }
    if (opts.caption && !opts.caption.innerHTML) {
      opts.caption.innerHTML = `<strong>${T(plan, 'name') || ''}</strong>${plan.elev != null ? ` <span>${(plan.elev > 0 ? '+' : plan.elev === 0 ? '±' : '−') + Math.abs(plan.elev).toFixed(2)}</span>` : ''}<br>${fa ? 'نام و متراژ هر فضا با اشاره به آن دیده می‌شود.' : 'Hover a room for its name and area.'}`;
    }
    if (opts.legend) {
      const kinds = [...new Set((plan.rooms || []).map(r => r.kind))];
      opts.legend.innerHTML = kinds.map(k => `<li><i class="kind-${k}"></i>${fa ? KIND_FA[k] : KIND_EN[k]}</li>`).join('');
    }
  };

  // auto-init: [data-plan] hosts, optional data-focus (comma list), data-caption, data-toggle, data-legend
  document.querySelectorAll('[data-plan]').forEach(h => {
    const plans = K.plans || {}; const plan = plans[h.dataset.plan]; if (!plan) return;
    const focus = h.dataset.focus ? h.dataset.focus.split(',').map(s => s.trim()).filter(Boolean) : null;
    K.renderPlan(h, plan, { focus, caption: document.getElementById(h.dataset.caption), toggle: document.getElementById(h.dataset.toggle), legend: document.getElementById(h.dataset.legend) });
  });
  // plan browser: tabs over several plans
  document.querySelectorAll('.plan-browser').forEach(b => {
    const ids = (b.dataset.plans || '').split(',').map(s => s.trim()).filter(id => (K.plans || {})[id]);
    if (!ids.length) return;
    const tabs = document.createElement('div'); tabs.className = 'plan-tabs'; tabs.setAttribute('role', 'tablist');
    const host = document.createElement('div'); host.className = 'plan-host';
    const cap = document.createElement('p'); cap.className = 'fig-note'; cap.setAttribute('aria-live', 'polite');
    const legend = document.createElement('ul'); legend.className = 'legend plan-legend';
    b.append(tabs, host, legend, cap);
    const show = id => {
      tabs.querySelectorAll('button').forEach(x => x.setAttribute('aria-selected', x.dataset.id === id));
      cap.innerHTML = ''; K.renderPlan(host, K.plans[id], { caption: cap, legend });
    };
    ids.forEach((id, i) => { const t = document.createElement('button'); t.type = 'button'; t.dataset.id = id; t.setAttribute('role', 'tab'); t.textContent = T(K.plans[id], 'name'); t.addEventListener('click', () => show(id)); tabs.appendChild(t); });
    show(ids[Math.min(ids.length - 1, b.dataset.start ? ids.indexOf(b.dataset.start) : ids.length > 2 ? 2 : 0)]);
  });
})();
