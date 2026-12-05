"""Generate the Chiplore Blinky board (ATtiny85 + LED) used by the PCB lessons.

Run with KiCad 7's Python:  python3 boards/blinky/make_board.py
Writes boards/blinky/blinky.kicad_pcb and copies it to public/boards/.
Board design: CC BY-SA 4.0, like the rest of Chiplore's lesson content.
"""
import os, shutil
import pcbnew as P

HERE = os.path.dirname(os.path.abspath(__file__))
FP = '/usr/share/kicad/footprints'
mm = P.FromMM
pt = lambda x, y: P.VECTOR2I(mm(x), mm(y))

b = P.BOARD()
b.SetCopperLayerCount(2)
nets = {}
for name in ['VCC', 'GND', 'LED', 'RESET']:
    n = P.NETINFO_ITEM(b, name); b.Add(n); nets[name] = n

def part(lib, name, ref, value, x, y, rot=0, padnets=None):
    f = P.FootprintLoad(f'{FP}/{lib}.pretty', name)
    f.SetReference(ref); f.SetValue(value)
    f.SetPosition(pt(x, y)); f.SetOrientationDegrees(rot)
    b.Add(f)
    for pad in f.Pads():
        n = (padnets or {}).get(pad.GetNumber())
        if n: pad.SetNet(nets[n])
    return f

part('Connector_PinHeader_2.54mm', 'PinHeader_1x02_P2.54mm_Vertical', 'J1', '5V in', 104, 108, 0, {'1': 'VCC', '2': 'GND'})
part('Package_SO', 'SOIC-8_3.9x4.9mm_P1.27mm', 'U1', 'ATtiny85', 118, 111, 0, {'1': 'RESET', '4': 'GND', '5': 'LED', '8': 'VCC'})
part('Capacitor_SMD', 'C_0805_2012Metric', 'C1', '100nF', 124, 110, 270, {'1': 'VCC', '2': 'GND'})
part('Resistor_SMD', 'R_0805_2012Metric', 'R1', '330', 126, 114, 0, {'1': 'LED'})
part('LED_SMD', 'LED_0805_2012Metric', 'D1', 'green', 130.5, 114, 180, {'1': 'GND'})
part('Resistor_SMD', 'R_0805_2012Metric', 'R2', '10k', 112, 105, 0, {'1': 'VCC', '2': 'RESET'})

# R1 to the LED anode gets its own net.
na = P.NETINFO_ITEM(b, 'LED_A'); b.Add(na); nets['LED_A'] = na
for f in b.GetFootprints():
    for pad in f.Pads():
        if (f.GetReference(), pad.GetNumber()) in [('R1', '2'), ('D1', '2')]:
            pad.SetNet(na)

def track(net, *pts, w=0.4, layer=P.F_Cu):
    for (x1, y1), (x2, y2) in zip(pts, pts[1:]):
        t = P.PCB_TRACK(b); t.SetStart(pt(x1, y1)); t.SetEnd(pt(x2, y2))
        t.SetWidth(mm(w)); t.SetLayer(layer); t.SetNet(nets[net]); b.Add(t)

def via(net, x, y):
    v = P.PCB_VIA(b); v.SetPosition(pt(x, y)); v.SetDrill(mm(0.4)); v.SetWidth(mm(0.8))
    v.SetNet(nets[net]); b.Add(v)

# Power trunk along the top, down to the chip and its decoupling cap.
track('VCC', (104, 108), (104, 103.5), (123, 103.5), (123, 109.05), (124, 109.05), w=0.5)
track('VCC', (123, 109.095), (120.475, 109.095), w=0.5)
track('VCC', (111.05, 105), (111.05, 103.5))
track('RESET', (112.95, 105), (112.95, 107.5), (114.5, 109.095), (115.525, 109.095), w=0.25)
track('LED', (120.475, 112.905), (122.5, 112.905), (123.6, 114), (125.05, 114), w=0.3)
track('LED_A', (126.95, 114), (129.55, 114), w=0.3)
# Ground goes straight down through vias into the bottom-layer pour.
track('GND', (115.525, 112.905), (113.6, 112.905)); via('GND', 113.6, 112.905)
track('GND', (124, 110.95), (124, 112.2)); via('GND', 124, 112.2)
track('GND', (131.45, 114), (133, 114)); via('GND', 133, 114)

# Board outline, rounded corners.
x0, y0, x1, y1, r = 100, 100, 136, 122, 2
edges = [((x0 + r, y0), (x1 - r, y0)), ((x1, y0 + r), (x1, y1 - r)), ((x1 - r, y1), (x0 + r, y1)), ((x0, y1 - r), (x0, y0 + r))]
for s, e in edges:
    l = P.PCB_SHAPE(b); l.SetShape(P.SHAPE_T_SEGMENT); l.SetStart(pt(*s)); l.SetEnd(pt(*e))
    l.SetLayer(P.Edge_Cuts); l.SetWidth(mm(0.1)); b.Add(l)
for cx, cy, sx, sy in [(x0 + r, y0 + r, x0, y0 + r), (x1 - r, y0 + r, x1 - r, y0), (x1 - r, y1 - r, x1, y1 - r), (x0 + r, y1 - r, x0 + r, y1)]:
    a = P.PCB_SHAPE(b); a.SetShape(P.SHAPE_T_ARC); a.SetCenter(pt(cx, cy)); a.SetStart(pt(sx, sy))
    a.SetArcAngleAndEnd(P.EDA_ANGLE(90, P.DEGREES_T)); a.SetLayer(P.Edge_Cuts); a.SetWidth(mm(0.1)); b.Add(a)

# Ground pour on the bottom layer.
z = P.ZONE(b); z.SetLayer(P.B_Cu); z.SetNet(nets['GND']); z.SetIsFilled(False)
z.SetLocalClearance(mm(0.3)); z.SetMinThickness(mm(0.25))
o = z.Outline(); o.NewOutline()
for x, y in [(x0 + 0.5, y0 + 0.5), (x1 - 0.5, y0 + 0.5), (x1 - 0.5, y1 - 0.5), (x0 + 0.5, y1 - 0.5)]:
    o.Append(mm(x), mm(y))
b.Add(z)

def text(s, x, y, size=1.0, layer=P.F_SilkS):
    t = P.PCB_TEXT(b); t.SetText(s); t.SetPosition(pt(x, y)); t.SetLayer(layer)
    t.SetTextSize(P.VECTOR2I(mm(size), mm(size))); t.SetTextThickness(mm(size * 0.15)); b.Add(t)
text('CHIPLORE BLINKY', 121, 119.6, 1.1)
text('+5V', 107.2, 108, 0.8); text('GND', 107.4, 110.54, 0.8)
t = P.PCB_TEXT(b); t.SetText('CC BY-SA 4.0'); t.SetPosition(pt(118, 119)); t.SetLayer(P.B_SilkS)
t.SetMirrored(True); t.SetTextSize(P.VECTOR2I(mm(0.8), mm(0.8))); t.SetTextThickness(mm(0.12)); b.Add(t)

out = os.path.join(HERE, 'blinky.kicad_pcb')
P.SaveBoard(out, b)
# Filling zones on a board built in memory crashes KiCad 7; reload it from disk first.
b = P.LoadBoard(out)
P.ZONE_FILLER(b).Fill(b.Zones())
P.SaveBoard(out, b)
pub = os.path.join(HERE, '..', '..', 'public', 'boards')
os.makedirs(pub, exist_ok=True)
shutil.copy(out, os.path.join(pub, 'blinky.kicad_pcb'))
print('wrote', out)

# Export each layer as SVG for the "peel the board" explorable (src/components/BoardStack.astro).
import json, re, subprocess, tempfile
LAYERS = ['B.Cu', 'B.Mask', 'F.Cu', 'F.Mask', 'F.Silkscreen', 'Edge.Cuts']
data = {'layers': {}}
with tempfile.TemporaryDirectory() as tmp:
    for L in LAYERS:
        f = os.path.join(tmp, L + '.svg')
        subprocess.run(['kicad-cli', 'pcb', 'export', 'svg', '--layers', L, '--exclude-drawing-sheet',
                        '--page-size-mode', '2', '--black-and-white', '-o', f, out], check=True, capture_output=True)
        svg = open(f).read()
        data['viewBox'] = re.search(r'viewBox="([^"]+)"', svg).group(1)
        inner = svg[svg.index('</desc>') + 7: svg.rindex('</svg>')]
        inner = re.sub(r'\s+', ' ', inner)
        inner = inner.replace('#000000', 'currentColor').replace('#FFFFFF', 'var(--bg)')
        inner = re.sub(r'(\d+\.\d{2})\d+', r'\1', inner)
        data['layers'][L] = inner.strip()
dst = os.path.join(HERE, '..', '..', 'src', 'data', 'boards', 'blinky-layers.json')
os.makedirs(os.path.dirname(dst), exist_ok=True)
json.dump(data, open(dst, 'w'))
print('wrote', dst, os.path.getsize(dst), 'bytes')
