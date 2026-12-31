#!/usr/bin/env python3
"""Generate the layered Khooneh site from content/*.json + _templates/*.html.
Run from the khooneh folder:  python3 _build/build.py
Outputs: index.html (landing), all/, story/, brief/, attempts/, sheets/, questions/, concepts/, proposal/, pictures/, invite/, en/.
Hand-written sources kept as inputs: _src/all.fa.html (Persian all-in-one), _src/all.en.html (English all-in-one)."""
import json, os, re, shutil, sys
from collections import defaultdict
from jinja2 import Environment, FileSystemLoader, select_autoescape
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from views import render_views

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
C = os.path.join(ROOT, 'content')
env = Environment(loader=FileSystemLoader(os.path.join(ROOT, '_templates')), autoescape=select_autoescape(['html']), trim_blocks=True, lstrip_blocks=True)

def load(name, default):
    p = os.path.join(C, name)
    if not os.path.exists(p): print('  (missing)', name); return default
    return json.load(open(p, encoding='utf-8'))

brief = load('brief.json', []); story = load('story.json', []); attempts = load('attempts.json', [])
questions = load('questions.json', []); concepts = load('concepts.json', []); sheets = load('sheets.json', [])
proposal = load('proposal.json', None); voices = load('voices.json', []); views_src = load('views.json', []); plans = load('plans-a1.json', []) + load('plans-a3.json', []) + load('plans-next.json', []); drawn = load('plan-drawings.json', {}); nxt = load('next.json', None)

FA_DIGITS = str.maketrans('0123456789', '۰۱۲۳۴۵۶۷۸۹')
def fa_num(x): return str(x).translate(FA_DIGITS)
def paras(s):
    if not s: return []
    return [p.strip() for p in re.split(r'\n\s*\n', s.strip()) if p.strip()]
def strip_num(s): return re.sub(r'^[\d۰-۹]+[\.\-–—)]\s*', '', s or '')
_NUMERIC = re.compile(r'^(حدود\s*)?[\d۰-۹٫\.,]+$')
def area_fa(v):
    """Unit area for tables: a number (or «حدود ۱۹۰») gets « متر»; empty or «—» prints nothing; any other phrase is printed as is."""
    if v is None: return ''
    t = str(v).strip()
    if not t or t in ('—', '-', '–'): return ''
    return fa_num(t) + ' متر' if _NUMERIC.match(t) else t
env.filters['paras'] = paras; env.filters['fa'] = fa_num; env.filters['strip_num'] = strip_num; env.filters['area_fa'] = area_fa

# ---------- registry of nodes: id -> {kind, title, url}
KIND_FA = {'brief': 'شاخص', 'question': 'پرسش', 'concept': 'مفهوم', 'sheet': 'نقشه', 'attempt': 'طرح', 'event': 'رویداد', 'proposal': 'پیشنهاد', 'voice': 'میان‌پرده', 'next': 'طرح بعدی'}
KIND_GROUP_FA = {'brief': 'شاخص‌ها', 'question': 'پرسش‌های باز', 'concept': 'مفاهیم', 'sheet': 'نقشه‌ها', 'attempt': 'طرح‌ها', 'event': 'داستان', 'proposal': 'پیشنهاد', 'voice': 'در میانهٔ داستان', 'next': 'طرح بعدی، خیالی'}
reg = {}
def add(kind, node, title, url): reg[node['id']] = {'kind': kind, 'title': title, 'url': url, 'node': node}
def brief_label(b):
    """«شاخص N — <short_fa>»; without a short_fa, the first 40 chars of the family's line, with an ellipsis only when something was cut."""
    t = b.get('short_fa') or (b['text_fa'] if len(b['text_fa']) <= 40 else b['text_fa'][:40].rstrip() + '…')
    return f"شاخص {fa_num(b['n'])} — {t}"
for b in brief: add('brief', b, brief_label(b), f"brief/{b['id']}/")
for q in questions: add('question', q, q['title_fa'], f"questions/{q['id']}/")
for c in concepts: add('concept', c, c['term_fa'], f"concepts/{c['id']}/")
for s in sheets: add('sheet', s, s['title_fa'], f"sheets/{s['id']}/")
ATTEMPT_NAME = {'a1': 'طرح ۱۳۹۹', 'a3': 'طرح ۱۴۰۳'}   # one name per design in all chrome (nav, crumbs, link text, prev/next)
for a in attempts: add('attempt', a, ATTEMPT_NAME.get(a['id'], a['title_fa']), f"attempts/{a['id']}/")
if nxt: add('next', nxt, nxt['title_fa'], 'next/')
for e in story: add('event', e, e['title_fa'], f"story/#{e['id']}")
if proposal: add('proposal', proposal, proposal['title_fa'], 'proposal/')
for v in voices: add('voice', v, v['name_fa'], f"voices/{v['id']}/")

# backlinks: id -> [ids that reference it]
back = defaultdict(list)
for nid, r in reg.items():
    rel = r['node'].get('related') or {}
    for kind, ids in rel.items():
        for t in ids or []:
            if t in reg and t != nid and nid not in back[t]: back[t].append(nid)

def node_title(nid):
    """Display title of a node id for link text; the raw id only if it is unknown (so a typo is visible, not invisible)."""
    return reg[nid]['title'] if nid in reg else nid
env.globals['node_title'] = node_title

def related_ids(node, exclude_id=None):
    rel = node.get('related') or {}
    return [t for v in rel.values() for t in (v or []) if t in reg and t != exclude_id]

def related_groups(node, exclude_id=None, drop_kinds=()):
    """[(group title, [registry entries])] in a fixed order, only for ids that exist. drop_kinds: kinds the page already shows another way."""
    order = ['attempt', 'sheet', 'brief', 'question', 'concept', 'proposal', 'next', 'voice']
    out = []
    for kind in order:
        if kind in drop_kinds: continue
        ids = []
        for t in related_ids(node, exclude_id):
            if reg[t]['kind'] == kind and t not in ids: ids.append(t)
        if ids: out.append((KIND_GROUP_FA[kind], [dict(reg[t], id=t) for t in ids]))
    return out

KIND_TOTAL = defaultdict(int)
for r in reg.values(): KIND_TOTAL[r['kind']] += 1
def backlink_entries(nid, node=None):
    """Other paths to this page: nodes that point here and are not already in the page's own related list.
    A kind most of whose nodes point here (e.g. every question and nearly every concept → an attempt) says nothing and is dropped."""
    listed = set(related_ids(node, nid)) if node else set()
    cand = [t for t in back.get(nid, []) if t not in listed]
    by_kind = defaultdict(int)
    for t in back.get(nid, []): by_kind[reg[t]['kind']] += 1
    return [dict(reg[t], id=t) for t in cand if by_kind[reg[t]['kind']] < 0.75 * KIND_TOTAL[reg[t]['kind']]]

# ---------- navigation and chapters
NAV = [('', 'خانه'), ('brief/', 'شاخص‌ها'), ('story/', 'داستان'), ('attempts/a1/', 'طرح ۱۳۹۹'), ('attempts/a3/', 'طرح ۱۴۰۳'), ('1405/', 'طرح ۱۴۰۵'), ('sheets/', 'نقشه‌ها'),
       ('questions/', 'پرسش‌ها'), ('concepts/', 'مفاهیم'), ('proposal/', 'پیشنهاد'), ('invite/', 'دعوت'), ('all/', 'همه در یک صفحه')]
CHAPTERS = [
    ('brief/', 'شاخص‌ها', 'نوزده چیزی که یک خانواده از خانه‌اش خواست'),
    ('story/', 'داستان تا اینجا', 'هفت سال، دو طرح، و خانه‌ای که ساخته نشد'),
    ('attempts/a1/', 'طرح ۱۳۹۹', 'سه طبقهٔ در هم تنیده، روی زمینی که از دست رفت'),
    ('attempts/a3/', 'طرح ۱۴۰۳', 'چهار واحد در قالب ضوابط، روی زمین ملاصدرا'),
    ('1405/', 'طرح ۱۴۰۵', 'طرح امروز: نقشه، عدد و تصمیم‌ها، پیش از ساخت'),
    ('sheets/', 'نقشه‌ها', 'دوازده شیت، یکی‌یکی'),
    ('questions/', 'پرسش‌های باز', 'دوازده چیزی که هیچ طرحی جواب نداد'),
    ('proposal/', 'پیشنهاد', 'جمع‌بندی همهٔ این‌ها در یک برش'),
    ('invite/', 'دعوت', 'برای کسی که بخواهد ادامه بدهد'),
]
def next_chapter(url):
    for i, (u, t, s) in enumerate(CHAPTERS):
        if u == url and i + 1 < len(CHAPTERS): return CHAPTERS[i + 1]
    return None
# pages outside the chapter order still get a «فصل بعد»: concepts lead into the open questions, an interlude back into the story
NEXT_EXTRA = {'concepts/': ('questions/', 'پرسش‌های باز', 'ده چیزی که هیچ طرحی جواب نداد'),
              'voices/': ('story/#e-1404-paused', 'داستان', 'ادامهٔ داستان')}
def next_for(url):
    n = next_chapter(url)
    if n: return n
    for prefix, target in NEXT_EXTRA.items():
        if url.startswith(prefix): return target
    return None
def series_nav(items, i, base, label):
    """(prev, nxt, head, tail): neighbours in the series; at the head a link to the series index, at the tail the next chapter."""
    prev = items[i - 1] if i > 0 else None
    nxt = items[i + 1] if i + 1 < len(items) else None
    head = None if prev else (base, label)
    nc = next_for(base)
    tail = None if nxt else ((nc[0], 'فصل بعد: ' + nc[1]) if nc else None)
    return dict(prev=prev, nxt=nxt, head=head, tail=tail)

# ---------- writing
def depth_root(url): return '../' * url.count('/')
_HREF = re.compile(r'href="([^"]*)"')
def fix_links(html):
    """Relative links that end in a folder get an explicit index.html, so pages work from file:// as well as on a server."""
    def fix(m):
        h = m.group(1)
        if h.startswith(('http://', 'https://', 'mailto:', 'data:', '#', '//')): return m.group(0)
        path, frag = (h.split('#', 1) + [''])[:2]
        if path == '' or path.endswith('/'):
            path += 'index.html'
        return f'href="{path}{"#" + frag if frag else ""}"'
    return _HREF.sub(fix, html)
def write(url, template, **ctx):
    out = os.path.join(ROOT, url, 'index.html') if url else os.path.join(ROOT, 'index.html')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    tpl = env.get_template(template)
    html = tpl.render(root=depth_root(url), url=url, nav=NAV, lang='fa', dir='rtl', next_chapter=next_for(url), kind_fa=KIND_FA, attempt_name=ATTEMPT_NAME, **ctx)
    open(out, 'w', encoding='utf-8').write(fix_links(html))
    print('  wrote', url or 'index.html')

sheet_by_id = {s['id']: s for s in sheets}
svg_index = load('../drawings/svg/index.json', {}) if os.path.exists(os.path.join(ROOT, 'drawings', 'svg', 'index.json')) else {}
if not svg_index and os.path.exists(os.path.join(ROOT, 'drawings', 'svg', 'index.json')): svg_index = json.load(open(os.path.join(ROOT, 'drawings', 'svg', 'index.json')))
views = render_views(ROOT, views_src, sheet_by_id) if views_src else []
views_by_node = defaultdict(list)
for v in views:
    for nid in v.get('for', []): views_by_node[nid].append(v)
# the redrawn floors (drawings/plans/*.svg, made by the design project) bring measured geometry: it replaces the rough plan's
for p in plans: p.update(drawn.get(p['id'], {}))
# plans → js/plans-data.js, and which plans illustrate which node (by room/element tags)
plans_by_id = {p['id']: p for p in plans}
plans_by_sheet = defaultdict(list)
for p in plans:
    if p.get('sheet'): plans_by_sheet[p['sheet']].append(p['id'])
plan_focus = defaultdict(lambda: defaultdict(int))
for p in plans:
    if p.get('idea'): continue   # the family's idea boxes never stand in for measured plans on other pages
    for r in p.get('rooms', []) + p.get('elements', []):
        for t in r.get('tags', []): plan_focus[t][p['id']] += 1
def focus_plans(nid, limit=3):
    return [pid for pid, n in sorted(plan_focus.get(nid, {}).items(), key=lambda kv: -kv[1])[:limit]]
if plans:
    os.makedirs(os.path.join(ROOT, 'js'), exist_ok=True)
    with open(os.path.join(ROOT, 'js', 'plans-data.js'), 'w', encoding='utf-8') as f:
        f.write('/* generated by _build/build.py from content/plans-*.json and content/plan-drawings.json — plans in metres, north up */\n')
        f.write('window.KHOONEH = window.KHOONEH || {}; window.KHOONEH.plans = ' + json.dumps(plans_by_id, ensure_ascii=False) + ';\n')
    print('  wrote js/plans-data.js')
# the south part of the first floor's loft is printed on the second floor's sheet, at the same level (+6.08)
PLAN_PART = {'a1-second-loft': {'a1-loft1': dict(focus='b-loft,b-loft-closet,b-loft-bath', say_fa='کادر نیم‌طبقهٔ همین شیت، در تراز ۶٫۰۸+: بخش جنوبی همان نیم‌طبقهٔ طبقهٔ اول است و با پله به نشیمن واحد جنوبی بالا می‌رسد.')}}
for sid, more in PLAN_PART.items(): plans_by_sheet[sid] += [pid for pid in more if pid in plans_by_id]
for s in sheets:
    first = next((plans_by_id[i] for i in plans_by_sheet.get(s['id'], []) if plans_by_id[i].get('drawing')), None)
    if first: s.update(plan_svg=f"drawings/plans/{first['id']}.svg", plan_w=first['size'][0], plan_h=first['size'][1])
a1_sheets = [s for s in sheets if s['attempt'] == 'a1']; a3_sheets = [s for s in sheets if s['attempt'] == 'a3']

print('building…')
# landing
write('', 'landing.html', chapters=CHAPTERS, brief_count=len(brief), sheets_count=len(sheets), questions_count=len(questions))
# story
write('story/', 'story.html', events=[dict(e, groups=related_groups(e)) for e in story], voices=voices)
for v in voices:
    write(f"voices/{v['id']}/", 'voice.html', v=v, groups=related_groups(v, v['id']), backs=backlink_entries(v['id'], v))
# brief
write('brief/', 'brief_index.html', items=brief)
for i, b in enumerate(brief):
    unanswered = all((b.get(k) or '').strip() in ('', '—', '-', '–') for k in ('in_attempt1_fa', 'in_attempt3_fa'))
    write(f"brief/{b['id']}/", 'brief_item.html', b=b, groups=related_groups(b, b['id']), backs=backlink_entries(b['id'], b), views=views_by_node.get(b['id'], []), plans=[plans_by_id[i] for i in focus_plans(b['id'])],
          unanswered=unanswered, open_questions=[dict(reg[q], id=q) for q in (b.get('related') or {}).get('questions') or [] if q in reg],
          **series_nav(brief, i, 'brief/', 'همهٔ شاخص‌ها'))
# 3D model specs per attempt (elevations from the sheets where drawn; 1403 floor-to-floor assumed 3.20 m)
MODEL = {
 'a1': dict(plans=['a1-basement', 'a1-ground', 'a1-first', 'a1-loft1', 'a1-second', 'a1-third'],
            elev={'a1-basement': -3.12, 'a1-ground': 0.0, 'a1-first': 2.96, 'a1-loft1': 6.08, 'a1-second': 8.88, 'a1-third': 12.58},
            clear={'a1-basement': 2.72, 'a1-ground': 2.56, 'a1-first': 2.8, 'a1-loft1': 2.5, 'a1-second': 3.3, 'a1-third': 3.3}),
 'next': dict(plans=['next-basement', 'next-ground', 'next-first', 'next-second', 'next-third', 'next-fourth', 'next-roof'],
            elev={'next-basement': -3.2, 'next-ground': 0.0, 'next-first': 3.0, 'next-second': 6.2, 'next-third': 9.4, 'next-fourth': 12.6, 'next-roof': 15.8},
            clear={'next-basement': 2.9, 'next-ground': 2.7, 'next-first': 2.9, 'next-second': 2.9, 'next-third': 2.9, 'next-fourth': 2.9, 'next-roof': 0.0}),
 'a3': dict(plans=['a3-basement', 'a3-ground', 'a3-first', 'a3-second', 'a3-third', 'a3-fourth'],
            elev={'a3-basement': -3.5, 'a3-ground': 0.0, 'a3-first': 3.0, 'a3-second': 6.2, 'a3-third': 9.4, 'a3-fourth': 12.6},
            clear={'a3-basement': 3.0, 'a3-ground': 2.7, 'a3-first': 2.9, 'a3-second': 2.9, 'a3-third': 2.9, 'a3-fourth': 2.9},
            mode='exploded'),   # floor-spacing slider with stairs/lift as connectors (1399 keeps the plain stacked massing)
}
# attempts
for a in attempts:
    write(f"attempts/{a['id']}/", 'attempt.html', a=a, title=ATTEMPT_NAME.get(a['id'], a['title_fa']), sheets=[s for s in sheets if s['attempt'] == a['id']], groups=related_groups(a, a['id'], drop_kinds=('sheet',)), backs=backlink_entries(a['id'], a), plan_ids=[p['id'] for p in plans if p['attempt'] == a['id']], model_json=json.dumps(MODEL.get(a['id'], {}), ensure_ascii=False) if plans else '')
# sheets
write('sheets/', 'sheets_index.html', a1=a1_sheets, a3=a3_sheets)
for i, s in enumerate(sheets):
    write(f"sheets/{s['id']}/", 'sheet.html', s=s, groups=related_groups(s, s['id']), backs=backlink_entries(s['id'], s), plan_ids=plans_by_sheet.get(s['id'], []),
          svg=svg_index.get(s['id']), plan_part=PLAN_PART.get(s['id'], {}), floor_models=[json.dumps(dict(mode='floor', plans=[pid], clear={pid: (MODEL['a1']['clear'].get(pid) or MODEL['a3']['clear'].get(pid) or 3.0)}), ensure_ascii=False) for pid in plans_by_sheet.get(s['id'], []) if pid not in PLAN_PART.get(s['id'], {})],
          jump={'prev': ATTEMPT_NAME[sheets[i - 1]['attempt']] if i > 0 and sheets[i - 1]['attempt'] != s['attempt'] else None,
                'next': ATTEMPT_NAME[sheets[i + 1]['attempt']] if i + 1 < len(sheets) and sheets[i + 1]['attempt'] != s['attempt'] else None},
          **series_nav(sheets, i, 'sheets/', 'همهٔ نقشه‌ها'))
# questions
write('questions/', 'questions_index.html', items=questions)
for i, q in enumerate(questions):
    write(f"questions/{q['id']}/", 'question.html', q=q, groups=related_groups(q, q['id']), backs=backlink_entries(q['id'], q), views=views_by_node.get(q['id'], []), plans=[plans_by_id[i] for i in focus_plans(q['id'])],
          **series_nav(questions, i, 'questions/', 'همهٔ پرسش‌ها'))
# concepts
write('concepts/', 'concepts_index.html', items=concepts)
for i, c in enumerate(concepts):
    write(f"concepts/{c['id']}/", 'concept.html', c=c, groups=related_groups(c, c['id']), backs=backlink_entries(c['id'], c), views=views_by_node.get(c['id'], []), plans=[plans_by_id[j] for j in focus_plans(c['id'])],
          **series_nav(concepts, i, 'concepts/', 'همهٔ مفاهیم'))
# proposal
if proposal:
    # dataset for the diagrams
    lv = []
    for L in proposal['levels']:
        d = dict(id=L['id'], name_fa=L['name_fa'], name=L['name_fa'], elev=L['elev'], clear=L['clear'], note_fa=L.get('program_fa', ''), note=L.get('program_fa', ''))
        if L['id'] == 'm2': d['ghost'] = True; d['short_fa'] = '۲−'; d['label_fa'] = 'طبقهٔ ۲− — مشروط'
        if L['id'].startswith('l'): d['loft'] = True; d['span'] = [12.5, 20.14]
        if L['clear'] >= 5: d['double'] = True; d['voidSpan'] = [6.07, 12.5]; d['default'] = True
        lv.append(d)
    lv.sort(key=lambda x: x['elev'])
    section_ds = dict(plot={'width': 10.5, 'depth': 20.14}, yardDepth=6.07, bodyDepth=14.01, console=1.2, levels=lv,
                      tags={'yard_fa': 'حیاط', 'street_fa': 'کوچه', 'shabak_fa': 'مشبک', 'hoz_fa': 'حوض', 'plot_fa': 'زمین', 'clear_fa': 'متر مفید', 'ghost_fa': 'مشروط',
                            'yard': 'yard', 'street': 'street', 'shabak': 'shabak', 'hoz': 'hoz', 'plot': 'plot', 'clear': 'm clear', 'ghost': 'conditional'},
                      aria_fa='برش پیشنهادی: حیاط عمودی از گودال‌باغچه تا بام')
    units_ds = dict(units={k: dict(name_fa=v['name_fa'], name=v['name_fa'], color=v['color'], area=v.get('area')) for k, v in proposal['units'].items()},
                    floors=[dict(name_fa=f['name_fa'], name=f['name_fa'], segs=[[s[0], s[1], s[2], s[2]] for s in f['segs']]) for f in proposal['floors']],
                    axis={'north_fa': 'کوچه (شمال)', 'south_fa': 'حیاط (جنوب)', 'north': 'street (north)', 'south': 'yard (south)'},
                    caption_fa='هر صفحه توضیح خودش را دارد؛ رنگ‌ها واحدها را دنبال می‌کنند.')
    write('proposal/', 'proposal.html', p=proposal, groups=related_groups(proposal, 'p1'), backs=backlink_entries('p1', proposal),
          section_json=json.dumps(section_ds, ensure_ascii=False), units_json=json.dumps(units_ds, ensure_ascii=False))
# pictures of design 1405 (made outside this folder; the WebP copies in pictures/img are kept in git)
pictures = load('pictures.json', None)
if pictures:
    import pictures as pics
    bad = pics.problems(pictures, os.path.join(ROOT, 'pictures', 'img'))
    if bad: sys.exit('pictures: ' + '; '.join(bad))
    for i in pics.items(pictures): i['tw'], i['th'] = pics.fit(i['w'], i['h'], 960)
    write('pictures/', 'pictures.html', p=pictures)
# invite
write('invite/', 'invite.html', sheets=sheets, proposal=proposal, svg_index=svg_index, plan_files=[p for p in plans if p.get('drawing')])
# next design (the family's imagination, coarse boxes)
if nxt:
    write('next/', 'next.html', n=nxt, plan_ids=MODEL['next']['plans'], model_json=json.dumps(dict(MODEL['next'], mode='exploded', idea=True), ensure_ascii=False), groups=related_groups(nxt, nxt['id']), backs=backlink_entries(nxt['id'], nxt))

# all-in-one pages: post-process the hand-written single pages
def nav_html(root, lang):
    if lang == 'fa':
        items = ''.join(f'<a href="{root}{u}">{t}</a>' for u, t in NAV)
        return f'<nav aria-label="بخش‌ها">{items}<a class="lang" href="{root}en/" hreflang="en" lang="en">English</a></nav>'
    items = ''.join(f'<a href="{root}en/">Home</a><a href="{root}en/all/">Everything on one page</a>' for _ in [0])
    return f'<nav aria-label="Sections">{items}<a class="lang" href="{root}" hreflang="fa" lang="fa">فارسی</a></nav>'
def relocate(html, root):
    html = re.sub(r'(href|src|content|data-full|data-pdf)="(css/|js/|drawings/)', lambda m: f'{m.group(1)}="{root}{m.group(2)}', html)
    return html
def redrawn_cards(html, lang):
    """On the one-page versions a floor's card shows its redrawn plan(s); its PDF link stays the architect's sheet."""
    note = ' · بازترسیم از روی شیت' if lang == 'fa' else ' · redrawn from the sheet'
    for s in sheets:
        ids = [i for i in plans_by_sheet.get(s['id'], []) if plans_by_id[i].get('drawing') and i not in PLAN_PART.get(s['id'], {})]
        m = re.search(r'<a class="sheet" href="' + re.escape(s['src']) + r'".*?</a>', html, re.S)
        if not ids or not m: continue
        cards = []
        for k, pid in enumerate(ids):
            p, card = plans_by_id[pid], m.group(0)
            f, (w, h) = f'drawings/plans/{pid}.svg', p['size']
            card = card.replace(f'href="{s["src"]}"', f'href="{f}"').replace(f'data-full="{s["src"]}"', f'data-full="{f}"')
            card = re.sub(r'<img src="[^"]*"', f'<img src="{f}"', card)
            card = re.sub(r'width="\d+" height="\d+"', f'width="{w}" height="{h}"', card)
            card = re.sub(r'data-meta="([^"]*)"', lambda q: f'data-meta="{q.group(1)}{note}"', card)
            if k:   # a second plan on the same sheet: its own card and its own name
                nm = p['name_' + lang]
                card = re.sub(r'data-title="[^"]*"', f'data-title="{nm}"', card); card = re.sub(r'alt="[^"]*"', f'alt="{nm}"', card); card = re.sub(r'<span>.*?</span>', f'<span>{nm}</span>', card, flags=re.S)
            cards.append(card)
        html = html[:m.start()] + '\n    '.join(cards) + html[m.end():]
    return html
def all_page(src, url, lang):
    p = os.path.join(ROOT, src)
    if not os.path.exists(p): print('  (missing)', src); return
    html = open(p, encoding='utf-8').read()
    root = depth_root(url)
    html = re.sub(r'<nav aria-label="[^"]*">.*?</nav>', nav_html(root, lang), html, count=1, flags=re.S)
    html = redrawn_cards(html, lang)
    html = relocate(html, root)
    html = html.replace('href="#top"', f'href="{root}"')
    out = os.path.join(ROOT, url, 'index.html'); os.makedirs(os.path.dirname(out), exist_ok=True)
    open(out, 'w', encoding='utf-8').write(fix_links(html)); print('  wrote', url)
all_page('_src/all.fa.html', 'all/', 'fa')
all_page('_src/all.en.html', 'en/all/', 'en')
# English landing
write_en = env.get_template('landing_en.html').render(root='../', url='en/', chapters=CHAPTERS, proposal=proposal)
os.makedirs(os.path.join(ROOT, 'en'), exist_ok=True); open(os.path.join(ROOT, 'en', 'index.html'), 'w', encoding='utf-8').write(fix_links(write_en)); print('  wrote en/')
print('done.')
