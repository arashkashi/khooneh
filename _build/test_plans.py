"""python3 -m unittest discover -s _build — the redrawn floors: every plan has its drawing, every page that shows one finds it."""
import glob, json, os, re, shutil, subprocess, unittest
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def read(*p):
    with open(os.path.join(ROOT, *p), encoding='utf-8') as f: return f.read()
DATA = json.loads(re.search(r'KHOONEH\.plans = (.*);\s*$', read('js', 'plans-data.js'), re.S).group(1))
PAGES = [p for p in glob.glob(os.path.join(ROOT, '**', 'index.html'), recursive=True) if os.sep + '1405' + os.sep not in p]

class Files(unittest.TestCase):
    def test_each_plan_is_drawn_three_ways_alike(self):
        self.assertEqual(len(DATA), 12)
        for k, p in DATA.items():
            self.assertEqual(p['drawing'], 'plans/' + k)
            svg, js = read('drawings', 'plans', k + '.svg'), read('js', 'plans', k + '.js')
            inside = json.loads(re.search(r', (\{.*\})\);\s*$', js, re.S).group(1))[k]
            self.assertEqual(re.sub(r' width="\d+" height="\d+"', '', svg.strip(), count=1), inside)
            self.assertEqual(set(re.findall(r'data-id="([^"]+)"', svg)), {r['id'] for r in p['rooms']})
            for r in p['rooms']: self.assertGreater(r['area'], 0)

class Pages(unittest.TestCase):
    def test_every_plan_place_resolves(self):
        seen = set()
        for f in PAGES:
            t = read(f)
            for m in re.finditer(r'<div class="plan-host" data-plan="([^"]+)"([^>]*)>', t):
                p = DATA[m.group(1)]; seen.add(p['id'])
                for a in ('caption', 'legend', 'toggle'):
                    q = re.search(rf'data-{a}="([^"]+)"', m.group(2))
                    if q: self.assertIn(f'id="{q.group(1)}"', t, (f, a))
                q = re.search(r'data-focus="([^"]+)"', m.group(2))
                if q:
                    want = set(q.group(1).split(','))
                    self.assertTrue(any(o.get('id') in want or want & set(o.get('tags') or []) for o in p['rooms'] + p['elements']), (f, want))
            for m in re.finditer(r'data-(?:plans|stacks)="([^"]+)"', t):
                for k in m.group(1).split(','): self.assertIn(k, DATA, f); seen.add(k)
        self.assertEqual(seen, set(DATA))
    def test_every_drawing_link_leads_to_a_file(self):
        n = 0
        for f in PAGES:
            for r in re.findall(r'(?:src|href|data-full|data-pdf)="([^"]*drawings/[^"]+)"', read(f)):
                n += 1; self.assertTrue(os.path.isfile(os.path.normpath(os.path.join(os.path.dirname(f), r))), (f, r))
        self.assertGreater(n, 60)
    def test_no_card_shows_an_old_floor(self):
        for f in ('sheets', 'attempts/a1', 'attempts/a3', 'all', 'en/all'):
            cards = re.findall(r'<a class="sheet".*?</a>', read(f, 'index.html'), re.S)
            self.assertTrue(cards)
            for c in cards:
                img = re.search(r'<img src="([^"]+)"', c).group(1)
                self.assertTrue('drawings/plans/' in img or 'section-b-b' in img, (f, img))
    def test_the_first_reading_is_gone(self):
        for f in PAGES:
            t = read(f)
            for w in ('شماتیک', 'بی‌تراز', 'یک رایزر پیوسته د', 'only one continuous riser'): self.assertNotIn(w, t, f)

@unittest.skipUnless(shutil.which('node'), 'node is not here')
class Viewer(unittest.TestCase):
    """js/plan.js run against a small stand-in for the page."""
    def run_js(self, body):
        src = '''
const el = (o = {}) => { const c = new Set(); return Object.assign({ dataset: {}, style: {}, attrs: {}, kids: [], on: {}, innerHTML: '', offsetHeight: 0,
  classList: { add: x => c.add(x), remove: x => c.delete(x), toggle: (x, v) => v ? c.add(x) : c.delete(x), contains: x => c.has(x) },
  setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k]; }, removeAttribute(k) { delete this.attrs[k]; },
  addEventListener(k, f) { this.on[k] = f; }, appendChild(n) { this.kids.push(n); return n; }, querySelector() { return null; }, querySelectorAll() { return []; } }, o); };
global.window = global; const scripts = [];
global.document = { currentScript: { src: 'x/js/plan.js?v=9' }, head: { appendChild: s => scripts.push(s) }, createElement: () => el(), createElementNS: () => el(), querySelectorAll: () => [], getElementById: () => null };
global.KHOONEH = { lang: 'fa', T: (o, k) => o[k + '_fa'] || o[k] };
const fs = require('fs'), load = f => (0, eval)(fs.readFileSync(f, 'utf8'));
load('js/plans-data.js'); load('js/plan.js'); const K = KHOONEH;
const page = id => { const rooms = K.plans[id].rooms.map(r => el({ dataset: { id: r.id } })), svg = el({ attrs: { viewBox: '-155 -225 1305 1585' }, querySelectorAll: q => q === '.room' ? rooms : [] });
  const scroll = el({ scrollWidth: 10, clientWidth: 10 }); const host = el({ querySelector: q => q === 'svg' ? svg : scroll }); return { host, svg, rooms, caption: el(), legend: el(), toggle: el() }; };
const tick = () => new Promise(r => setTimeout(r, 5)); const out = {};
(async () => { %s; console.log(JSON.stringify(out)); })().catch(e => { console.error(e); process.exit(1); });''' % body
        r = subprocess.run(['node', '-e', src], cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr); return json.loads(r.stdout)
    def test_floor_caption_legend_and_room(self):
        o = self.run_js('''const p = page('a1-second'); K.renderPlan(p.host, K.plans['a1-second'], p); out.url = scripts[0].src; out.wait = p.host.innerHTML;
          load('js/plans/a1-second.js'); scripts[0].onload(); await tick(); out.html = p.host.innerHTML.slice(0, 200); out.start = p.caption.innerHTML; out.legend = p.legend.innerHTML; p.rooms[0].on.click(); out.room = p.caption.innerHTML; out.busy = 'aria-busy' in p.host.attrs; out.box = p.svg.attrs.viewBox''')
        self.assertEqual(o['url'], 'x/js/plans/a1-second.js?v=1'); self.assertIn('نقشه می‌آید', o['wait']); self.assertIn('<svg', o['html'])
        self.assertIn('+۸.۸۸', o['start']); self.assertIn('دیوار همسایه', o['legend']); self.assertIn('متر مربع', o['room']); self.assertFalse(o['busy']); self.assertEqual(o['box'], '-155 -225 1305 1585')
    def test_part_of_a_floor(self):
        o = self.run_js('''const id = 'a1-loft1', p = page(id); K.renderPlan(p.host, K.plans[id], Object.assign({ focus: ['b-loft', 'b-loft-bath'] }, p)); load('js/plans/' + id + '.js'); scripts[0].onload(); await tick();
          out.near = p.svg.attrs.viewBox; out.marks = p.svg.kids.length; out.hidden = p.toggle.hidden; p.toggle.onclick(); out.far = p.svg.attrs.viewBox''')
        self.assertNotEqual(o['near'], o['far']); self.assertEqual(o['far'], '-155 -225 1305 1585'); self.assertEqual(o['marks'], 3); self.assertIs(o['hidden'], False)
    def test_a_missing_script_falls_back_to_the_picture_and_a_late_one_is_ignored(self):
        o = self.run_js('''const p = page('a1-first'); K.renderPlan(p.host, K.plans['a1-first'], p); scripts[0].onerror(); await tick(); out.still = p.host.innerHTML;
          const q = page('a1-first'); K.renderPlan(q.host, K.plans['a1-third'], q); K.renderPlan(q.host, K.plans['a3-ground'], q); load('js/plans/a3-ground.js'); scripts[2].onload(); await tick(); load('js/plans/a1-third.js'); scripts[1].onload(); await tick(); out.last = q.host.innerHTML''')
        self.assertIn('<img src="x/drawings/plans/a1-first.svg"', o['still']); self.assertIn('hatch-a3-ground', o['last']); self.assertNotIn('hatch-a1-third', o['last'])
    def test_every_focus_on_the_site_shows_something(self):
        asks = sorted({(m[0], m[1]) for f in PAGES for m in re.findall(r'data-plan="([^"]+)" data-focus="([^"]+)"', read(f))})
        self.assertGreater(len(asks), 40)
        o = self.run_js('const q = %s; out.bad = q.filter(([p, f]) => !K.planFocus(K.plans[p], f.split(",")))' % json.dumps(asks)); self.assertEqual(o['bad'], [])

@unittest.skipUnless(shutil.which('node'), 'node is not here')
class Model(unittest.TestCase):
    def test_every_door_gets_a_leaf_in_3d(self):
        src = read('js', 'three-model.js'); a, b = src.index('// ---------- walls ----------'), src.index('// crossings:')
        js = '''global.window = global; const WALL_T = 0.1, DOOR_H = 2.1, SILL = 0.9, OPEN_KINDS = new Set(), snapper = () => x => x, rectPts = m => [], pointInRoom = () => false;
          const unionIntervals = (iv, gap) => { const o = []; iv.map(q => q.slice()).sort((p, q) => p[0] - q[0]).forEach(q => { const l = o[o.length - 1]; if (l && q[0] <= l[1] + gap) l[1] = Math.max(l[1], q[1]); else o.push(q); }); return o; };
          %s
          (0, eval)(require('fs').readFileSync('js/plans-data.js', 'utf8')); const out = {};
          for (const [k, p] of Object.entries(KHOONEH.plans)) { const w = collectWalls(p, 2.8), d = applyOpenings(w.hs, w.vs, p, 2.8); out[k] = [d.length, p.doors.length, d.every((q, i) => { const [x, y, , s] = p.doors[i] || []; return Math.abs(q.hinge - (q.axis === 'h' ? x : y)) < 0.12; })]; }
          console.log(JSON.stringify(out));''' % src[a:b]
        r = subprocess.run(['node', '-e', js], cwd=ROOT, capture_output=True, text=True); self.assertEqual(r.returncode, 0, r.stderr)
        for k, (made, asked, right) in json.loads(r.stdout).items(): self.assertEqual((made, right), (asked, True), k)
    def test_only_the_homes_own_stairs_are_private_in_3d(self):
        rule = re.search(r'const isPrivateStair = (.*?);  ', read('js', 'three-model.js')).group(1)
        js = "global.window = global; (0, eval)(require('fs').readFileSync('js/plans-data.js', 'utf8')); const f = %s; console.log(JSON.stringify(Object.entries(KHOONEH.plans).filter(([k]) => k.startsWith('a3')).flatMap(([, p]) => p.rooms.filter(f).map(r => r.id))))" % rule
        r = subprocess.run(['node', '-e', js], cwd=ROOT, capture_output=True, text=True); self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual({i[:-3] if i.endswith('-up') else i for i in json.loads(r.stdout)}, {'a-stair', 's-spiral', 'b-stair'})

    def test_the_duct_count_in_the_text_is_the_diagrams(self):
        far = 0
        for k, p in json.loads(read('content', 'plan-drawings.json')).items():
            if not k.startswith('a1') or k == 'a1-basement' or k == 'a1-ground': continue
            ducts = [r['m'] for r in p['rooms'] if 'shaft' in r['id'] or 'duct' in r['id']]
            for r in p['rooms']:
                if r['kind'] in ('bath', 'kitchen'):
                    m = r['m']; d = [((max(a[0] - m[2], m[0] - a[2], 0)) ** 2 + max(a[1] - m[3], m[1] - a[3], 0) ** 2) ** .5 for a in ducts]
                    far += not d or round(min(d) * 10) > 15
        self.assertEqual(far, 8); self.assertIn('eight are farther away', read('content', 'questions.json'))

if __name__ == '__main__': unittest.main()
