"""python3 -m unittest discover -s _build"""
import html.parser, json, os, sys, tempfile, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pictures as P
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def data(*its): return {'groups': [{'items': [dict({'title_fa': 't', 'text_fa': 'x', 'en': 'e', 'w': 300, 'h': 200}, **i) for i in its]}]}

class Copies(unittest.TestCase):
    def test_fit(self):
        self.assertEqual(P.fit(3840, 2160, 960), (960, 540))
        self.assertEqual(P.fit(2880, 3600, 2560), (2048, 2560))
        self.assertEqual(P.fit(300, 200, 960), (300, 200))
    def test_make_then_no_problems(self):
        with tempfile.TemporaryDirectory() as d:
            Image.new('RGB', (300, 200)).save(d + '/a.png'); x = data({'id': 'a'})
            P.make(x, d, d + '/o'); self.assertEqual(P.problems(x, d + '/o'), [])
            os.remove(d + '/o/a-960.webp'); self.assertEqual(P.problems(x, d + '/o'), ['missing a-960.webp'])
    def test_wrong_size_refused(self):
        with tempfile.TemporaryDirectory() as d:
            Image.new('RGB', (301, 200)).save(d + '/a.png')
            with self.assertRaises(ValueError): P.make(data({'id': 'a'}), d, d + '/o')
    def test_double_id_and_empty_text(self):
        got = P.problems(data({'id': 'a'}, {'id': 'a', 'en': ''}), '/nowhere')
        self.assertIn('double id a', got); self.assertIn('a: no en', got)

class Page(unittest.TestCase):
    """The page as built: every link and picture resolves, sizes are true, no metadata."""
    def test_links_and_sizes(self):
        page = os.path.join(ROOT, 'pictures', 'index.html'); base = os.path.dirname(page); tags = []
        class R(html.parser.HTMLParser):
            def handle_starttag(s, t, a): tags.append((t, dict(a)))
        R().feed(open(page, encoding='utf-8').read())
        for t, a in tags:
            for r in filter(None, (a.get('href'), a.get('src'))):
                if not r.startswith(('http', 'data:', 'mailto:', '#')):
                    self.assertTrue(os.path.isfile(os.path.join(base, r.split('?')[0].split('#')[0])), r)
        shown = [a for t, a in tags if t == 'img' and a.get('src')]
        want = P.items(json.load(open(os.path.join(ROOT, 'content', 'pictures.json'), encoding='utf-8')))
        self.assertEqual(len(shown), len(want))
        for a in shown:
            with Image.open(os.path.join(base, a['src'])) as im:
                self.assertEqual(im.size, (int(a['width']), int(a['height']))); self.assertFalse(im.getexif()); self.assertNotIn('xmp', im.info)
    def test_home_pages_link_here(self):
        for p, l in (('index.html', 'pictures/index.html'), ('en/index.html', '../pictures/index.html')):
            self.assertIn(f'href="{l}"', open(os.path.join(ROOT, p), encoding='utf-8').read())

if __name__ == '__main__': unittest.main()
