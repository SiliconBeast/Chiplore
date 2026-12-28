"""Packs the finished layout into one JSON file for Chiplore's viewer, and draws a picture of it.

The GDS has every shape but no names. The DEF knows which wire is which but only has outlines of the cells.
KLayout reads both, so chip.json can say "this strip of metal 2 is level[3]". The format is described in docs/silicon.md.
"""
import glob, json, os, re, shutil, sys
import klayout.db as kdb
import klayout.lay as lay
from common import PDK_ROOT, CELLS, RUN, OUT, config, sources, stop, metrics

# (name, GDS layer, datatype), bottom to top.
LAYERS = [
    ("nwell", 64, 20), ("ndiff", 65, 20), ("pdiff", 65, 20), ("poly", 66, 20), ("licon", 66, 44), ("li1", 67, 20),
    ("mcon", 67, 44), ("met1", 68, 20), ("via", 68, 44), ("met2", 69, 20), ("via2", 69, 44), ("met3", 70, 20),
    ("via3", 70, 44), ("met4", 71, 20), ("via4", 71, 44), ("met5", 72, 20),
]
INDEX = {name: i for i, (name, _, _) in enumerate(LAYERS)}
WIRES = {(g, d): INDEX[n] for n, g, d in LAYERS if n.startswith(("li", "mcon", "met", "via"))}
TECH = os.path.join(PDK_ROOT, "sky130A", "libs.tech", "klayout", "tech", "sky130A")


def region(layout, cell, g, d):
    i = layout.find_layer(g, d)
    return kdb.Region(cell.begin_shapes_rec(i)).merged() if i is not None else kdb.Region()


def polygons(r):
    """Flat [x, y, x, y, ...] lists. Shapes with holes are cut into simple ones first."""
    out = []
    for p in r.each():
        parts = [p.to_simple_polygon()] if not p.holes() else [s.to_simple_polygon() if hasattr(s, "to_simple_polygon") else s for s in p.decompose_trapezoids()]
        out += [[v for pt in s.each_point() for v in (pt.x, pt.y)] for s in parts]
    return out


def cell_sizes():
    """Width, height and pin positions from the library's LEF, in nanometres."""
    sizes = {}
    text = open(os.path.join(CELLS, "lef", "sky130_fd_sc_hd.lef")).read()
    for m in re.finditer(r"^MACRO (\S+)\n(.*?)^END \1", text, re.M | re.S):
        s = re.search(r"SIZE\s+([\d.]+)\s+BY\s+([\d.]+)", m[2])
        pins = {}
        for p in re.finditer(r"^  PIN (\S+)\n(.*?)^  END \1", m[2], re.M | re.S):
            r = re.search(r"RECT\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)", p[2])
            if r and "USE POWER" not in p[2] and "USE GROUND" not in p[2]:
                x0, y0, x1, y1 = (float(v) * 1000 for v in r.groups())
                pins[p[1]] = [round((x0 + x1) / 2), round((y0 + y1) / 2)]
        sizes[m[1]] = (round(float(s[1]) * 1000), round(float(s[2]) * 1000), pins)
    return sizes


def read_def(path):
    o = kdb.LoadLayoutOptions()
    c = o.lefdef_config
    c.lef_files = [os.path.join(CELLS, "techlef", "sky130_fd_sc_hd__nom.tlef"), os.path.join(CELLS, "lef", "sky130_fd_sc_hd.lef")]
    c.read_lef_with_def = False
    c.net_property_name, c.instance_property_name, c.pin_property_name = "net", "inst", "pin"
    c.map_file = TECH + ".map"
    c.macro_resolution_mode = 1
    c.dbu = 0.001
    l = kdb.Layout()
    l.read(path, o)
    return l


def def_nets(path):
    """Which cell pins and chip ports each net joins."""
    text = open(path).read()
    body = re.search(r"^NETS \d+ ;\n(.*?)^END NETS", text, re.M | re.S)
    nets = {}
    for m in re.finditer(r"^\s*- (\S+)((?:\s*\( \S+ \S+ \))+)(.*?);\s*$", body[1] if body else "", re.M | re.S):
        use = re.search(r"\+ USE (\w+)", m[3])
        nets[m[1].replace("\\", "")] = (re.findall(r"\( (\S+) (\S+) \)", m[2]), use[1].lower() if use else "signal")
    return nets


def def_vias(path):
    """{(x, y): net} for every via. KLayout keeps a via's shape but not whose it is."""
    text, where = open(path).read(), {}
    for section in ("SPECIALNETS", "NETS"):
        body = re.search(rf"^{section} \d+ ;\n(.*?)^END {section}", text, re.M | re.S)
        for m in re.finditer(r"^\s*- (\S+)(.*?);\s*$", body[1] if body else "", re.M | re.S):
            routed = re.search(r"\+ (?:ROUTED|FIXED|COVER)\b(.*)", m[2], re.S)
            x = y = None
            for at, px, py, word in re.findall(r"(\(\s*(\S+)\s+(\S+)[^)]*\))|([^\s()]+)", routed[1] if routed else ""):
                if at:
                    x, y = (x if px == "*" else int(px)), (y if py == "*" else int(py))
                elif re.search(r"_PR|^via\d", word) and x is not None:
                    where[(x, y)] = m[1].replace("\\", "")
    return where


GRID = 5  # nanometres: every corner on this process sits on a 5 nm grid


def tidy(boxes):
    """Boxes of one net as [layer, dx, dy, w, h, dx, dy, w, h, ...] per layer, counted in grid steps, each corner from
    the one before. Boxes that lie inside another (the metal pads of vias, mostly) are dropped: a CPU has 200,000."""
    out = []
    for layer in sorted({b[0] for b in boxes}):
        keep = []
        for b in sorted({tuple(b[1:]) for b in boxes if b[0] == layer}, key=lambda b: -(b[2] - b[0]) * (b[3] - b[1])):
            if not any(k[0] <= b[0] and k[1] <= b[1] and k[2] >= b[2] and k[3] >= b[3] for k in keep):
                keep.append(b)
        row, px, py = [layer], 0, 0
        for x0, y0, x1, y1 in sorted(keep):
            # Rounded rather than cut, in case a shape is ever off the grid.
            x, y = round(x0 / GRID), round(y0 / GRID)
            row += [x - px, y - py, round(x1 / GRID) - x, round(y1 / GRID) - y]
            px, py = x, y
        out.append(row)
    return out


def slowest_path():
    """The slowest path in the slowest conditions (hot, low voltage, slow transistors), from the timing report."""
    found = glob.glob(os.path.join(RUN, "*-openroad-stapostpnr", "max_ss_100C_1v60", "max.rpt"))
    if not found:
        return None
    best = None
    for block in open(found[0]).read().split("Startpoint: ")[1:]:
        slack = re.search(r"(-?[\d.]+)\s+slack", block)
        if not slack or (best and float(slack[1]) >= best["slack"]):
            continue
        steps = []
        for t, edge, inst, pin, cell in re.findall(r"^\s*(?:\d+\s+)?(?:[\d.]+\s+){0,2}[\d.]+\s+(-?[\d.]+) ([v^]) (\S+?)/(\S+) \((\S+)\)$", block.split("data arrival time")[0], re.M):
            steps.append([inst.replace("\\", ""), pin, float(t), edge])
        best = {
            "slack": float(slack[1]), "from": block.split(" ")[0].strip(), "to": re.search(r"Endpoint: (\S+)", block)[1],
            "arrive": float(re.search(r"(-?[\d.]+)\s+data arrival time", block)[1]), "steps": steps,
        }
    return best


def main():
    c = config()
    top = c["DESIGN_NAME"]
    final = os.path.join(RUN, "final")
    d = read_def(os.path.join(final, "def", f"{top}.def"))
    g = kdb.Layout()
    g.read(os.path.join(final, "gds", f"{top}.gds"))
    dt, sizes = d.top_cell(), cell_sizes()

    masters, order, insts = [], {}, []
    # Nets, by name, with their strips of metal as boxes: [layer, x0, y0, x1, y1].
    joins = def_nets(os.path.join(final, "def", f"{top}.def"))
    nets = {}
    def net(name):
        name = (name or "").replace("\\", "")
        if name not in nets:
            pins, use = joins.get(name, ([], "power" if name in ("VPWR", "VGND") else "signal"))
            nets[name] = {"name": name, "use": use, "pins": pins, "boxes": []}
        return nets[name]
    for name in joins:
        net(name)

    def boxes(cell, trans, name):
        for li in d.layer_indexes():
            info = d.get_info(li)
            layer = WIRES.get((info.layer, info.datatype))
            if layer is None:
                continue
            for s in cell.shapes(li).each():
                if s.is_text():
                    continue
                b = s.bbox().transformed(trans)
                net(name or s.property("net"))["boxes"].append([layer, b.left, b.bottom, b.right, b.top])

    boxes(dt, kdb.Trans(), None)
    vias, lost = def_vias(os.path.join(final, "def", f"{top}.def")), 0
    for i in dt.each_inst():
        kind = i.cell.name
        if kind.startswith("VIA_"):
            for t in i.cell_inst.each_trans():
                whose = vias.get((t.disp.x, t.disp.y))
                lost += whose is None
                boxes(i.cell, t, whose)
            continue
        if kind not in order:
            order[kind] = len(masters)
            gc = g.cell(kind)
            w, h, pins = sizes[kind]
            shapes = {}
            well, diff, poly = region(g, gc, 64, 20), region(g, gc, 65, 20) + region(g, gc, 65, 44), region(g, gc, 66, 20)
            for name, gl, dt_ in LAYERS:
                r = region(g, gc, gl, dt_)
                if name == "ndiff":
                    r = diff - well
                elif name == "pdiff":
                    r = diff & well
                if not r.is_empty():
                    shapes[INDEX[name]] = polygons(r)
            masters.append({"name": kind.replace("sky130_fd_sc_hd__", ""), "w": w, "h": h, "pins": pins, "gates": (poly & diff).merged().count(), "shapes": shapes})
        t = i.trans
        insts.append([(i.property("inst") or "").replace("\\", ""), order[kind], t.disp.x, t.disp.y, t.rot])

    index = {n[0]: k for k, n in enumerate(insts)}
    # Two thirds of a chip's cells can be filler, and nobody asks a filler its name.
    insts = [("" if re.match(r"(FILLER|TAP|PHY|decap|fill)", n[0]) else n[0], *n[1:]) for n in insts]
    m = metrics()
    die = [round(float(v) * 1000) for v in m["design__die__bbox"].split()]
    core = [round(float(v) * 1000) for v in m["design__core__bbox"].split()]
    ports = []
    for name, (pins, _) in joins.items():
        if any(p[0] == "PIN" for p in pins):
            ports.append(name)
    direction = {n.replace("\\", ""): way.lower() for n, way in re.findall(r"^\s*- (\S+) \+ NET \S+.*?\+ DIRECTION (\w+)", open(os.path.join(final, "def", f"{top}.def")).read(), re.M)}
    result = json.load(open("build/result.json"))
    gates = json.load(open("build/gates.json"))
    count = lambda k: m.get(k, 0)
    chip = {
        "v": 1, "name": top, "process": "sky130", "made": os.environ.get("CHIP_DATE") or __import__("datetime").date.today().isoformat(),
        "repo": os.environ.get("GITHUB_REPOSITORY"), "commit": os.environ.get("GITHUB_SHA"),
        "die": die, "core": core, "grid": GRID, "layers": [n for n, _, _ in LAYERS],
        "masters": masters, "insts": insts,
        "nets": [[n["name"], n["use"], [[index[a], b] for a, b in n["pins"] if a in index], tidy(n["boxes"])] for n in nets.values() if n["name"]],
        "ports": [[p, direction.get(p, "input")] for p in ports],
        "checks": {
            "drc": count("magic__drc_error__count"), "drc2": m.get("klayout__drc_error__count"),
            "lvs": count("design__lvs_error__count"), "xor": count("design__xor_difference__count"),
            "antenna": count("route__antenna_violation__count"),
            "setup": count("timing__setup_vio__count"), "hold": count("timing__hold_vio__count"),
            "gates": gates["ok"], "gatesWhy": gates["why"],
        },
        "facts": {
            "passed": result["passed"], "seconds": result["seconds"], "period": float(c.get("CLOCK_PERIOD", 20)), "clock": c.get("CLOCK_PORT"),
            "slack": m.get("timing__setup__ws"), "holdSlack": m.get("timing__hold__ws"), "power": m.get("power__total"),
            "use": m.get("design__instance__utilization__stdcell"), "wire": m.get("route__wirelength"), "vias": m.get("route__vias"),
        },
        "path": slowest_path(),
        "source": {f: open(f, encoding="utf-8", errors="replace").read() for f in sources(c)},
    }
    shutil.rmtree(OUT, ignore_errors=True)
    os.makedirs(OUT)
    json.dump(chip, open(os.path.join(OUT, "chip.json"), "w"), separators=(",", ":"))
    shutil.copy(os.path.join(final, "gds", f"{top}.gds"), OUT)
    shutil.copy(os.path.join(final, "nl", f"{top}.nl.v"), os.path.join(OUT, f"{top}.gates.v"))
    json.dump(m, open(os.path.join(OUT, "metrics.json"), "w"), indent=1)
    draw(os.path.join(OUT, f"{top}.gds"), os.path.join(OUT, "layout.png"), die)
    size = os.path.getsize(os.path.join(OUT, "chip.json"))
    if lost:
        print(f"{lost} vias could not be matched to a wire, so the viewer leaves them out.")
    print(f"Packed {len(insts)} cells and {len(chip['nets'])} wires into chip.json ({size / 1e6:.1f} MB).")


# The site's colours, bottom to top. Wide straps of power metal go under the thin wires so both can be seen.
PAINT = [(64, 20, 0x172130), (72, 20, 0x3A3320), (71, 20, 0x4A3D1E), (65, 20, 0x2C7A57), (65, 44, 0x2C7A57), (66, 20, 0xC4574F), (67, 20, 0x5B6B82),
         (68, 20, 0x6E8FD8), (69, 20, 0xC3A6FF), (70, 20, 0xE7A93A)]


def draw(gds, png, die):
    view = lay.LayoutView()
    view.set_config("background-color", "#0D131C")
    for k in ("grid-visible", "text-visible", "guiding-shape-visible"):
        view.set_config(k, "false")
    view.load_layout(gds, False)
    view.clear_layers()
    for layer, dt, colour in PAINT:
        p = lay.LayerPropertiesNode()
        p.source = f"{layer}/{dt}"
        p.fill_color = p.frame_color = colour
        p.dither_pattern, p.width = 0, 0
        view.insert_layer(view.end_layers(), p)
    view.max_hier()
    w, h = die[2] - die[0], die[3] - die[1]
    pad = 0.02 * max(w, h)
    box = kdb.DBox((die[0] - pad) / 1000, (die[1] - pad) / 1000, (die[2] + pad) / 1000, (die[3] + pad) / 1000)
    long = 1600
    size = (long, round(long * box.height() / box.width())) if w > h else (round(long * box.width() / box.height()), long)
    view.save_image_with_options(png, size[0], size[1], 0, 2, 0, box, False)


if __name__ == "__main__":
    main()
