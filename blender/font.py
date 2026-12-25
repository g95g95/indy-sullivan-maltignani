"""Dal disegno 5x7 di map/font.json ricava il carattere dei menu, game/indy.ttf (maiuscoletto, accenti, frecce)."""
import json, os
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); F = {k: [int(v[i:i + 2], 16) for i in range(0, 10, 2)] for k, v in json.load(open(f'{R}/map/font.json')).items() if len(k) == 1}
X = {',': '0050300000', ';': '0056360000', '(': '001C224100', ')': '0041221C00', '"': '0007000700', '&': '3649552250', '€': '143E555541', '★': '4C3E1F3E4C', '←': '081C2A0808', '→': '08082A1C08', '↑': '04027F0204', '↓': '10207F2010', '=': '1414141414', '×': '2214081422', '·': '0000080000', '…': '6000600060', '>': '0041221408', '<': '0814224100'}
F.update({k: [int(v[i:i + 2], 16) for i in range(0, 10, 2)] for k, v in X.items()}); P = {}                                    # pixel (colonna, riga dall'alto)
for k, c in F.items(): P[k] = {(i, j) for i in range(5) for j in range(7) if c[i] >> j & 1}
for a, b, up in (('À', 'A', 0), ('È', 'E', 0), ('É', 'E', 1), ('Ì', 'I', 0), ('Ò', 'O', 0), ('Ù', 'U', 0)): P[a] = P[b] | ({(2, -3), (3, -2)} if not up else {(3, -3), (2, -2)})
P['’'] = P["'"]; P['–'] = P['-']; U = 128; names, cmap, gl, mt = ['.notdef', 'space'], {32: 'space', 160: 'space'}, {}, {}
def draw(px):
    p = TTGlyphPen(None)
    for i, j in sorted(px): x, y = i * U, (6 - j) * U; p.moveTo((x, y)); p.lineTo((x, y + U)); p.lineTo((x + U, y + U)); p.lineTo((x + U, y)); p.closePath()
    return p.glyph()
gl['.notdef'] = gl['space'] = draw(set()); mt['.notdef'] = mt['space'] = (U * 4, 0)
for k, px in P.items():
    l = min(i for i, _ in px); w = max(i for i, _ in px) - l + 1; n = f'u{ord(k):04X}'; names.append(n); gl[n] = draw({(i - l, j) for i, j in px}); mt[n] = (U * (w + 1), 0); cmap[ord(k)] = n
    if k.lower() != k: cmap[ord(k.lower())] = n
for d in '0123456789': n = cmap[ord(d)]; mt[n] = (U * 6, 0)
f = FontBuilder(U * 8); f.setupGlyphOrder(names); f.setupCharacterMap(cmap); f.setupGlyf(gl); f.setupHorizontalMetrics(mt); f.setupHorizontalHeader(ascent=U * 9, descent=-U * 2); f.setupNameTable({'familyName': 'Indy Pix', 'styleName': 'Regular'}); f.setupOS2(sTypoAscender=U * 9, sTypoDescender=-U * 2, usWinAscent=U * 9, usWinDescent=U * 2); f.setupPost(); f.save(f'{R}/game/indy.ttf')
