"""Writes the run's summary page, or (with `readme`) the front page of the chip-layout branch."""
import json, os, sys
from common import OUT

SITE = "https://siliconbeast.github.io/Chiplore/silicon/view/"


def clean(n, what, none):
    return f"✓ {none}" if n == 0 else f"✗ {n} {what}{'s' if n != 1 else ''}"


def table(c):
    k, f = c["checks"], c["facts"]
    logic = [i for i in c["insts"] if not c["masters"][i[1]]["name"].startswith(("fill", "decap", "tap"))]
    w, h = (c["die"][2] - c["die"][0]) / 1000, (c["die"][3] - c["die"][1]) / 1000
    rows = [
        ("Can it be printed?", clean(k["drc"] + (k["drc2"] or 0), "rule broken", "Every shape follows the factory's rules (DRC, checked by two tools)")),
        ("Is it wired the way you wrote it?", clean(k["lvs"], "difference", "The wires drawn match the gates asked for (LVS)")),
        ("Is it fast enough?", "There is no clock, so there is no tick to miss." if not isinstance(f["slack"], (int, float)) or abs(f["slack"]) > 1e6 else f"✓ Slowest path has {f['slack']:.2f} ns to spare at {1000 / f['period']:.0f} MHz" if k["setup"] == 0 else f"✗ Slowest path is {-f['slack']:.2f} ns too slow for {1000 / f['period']:.0f} MHz"),
        ("Do signals wait long enough?", clean(k["hold"], "flip-flop", "Nothing changes too soon after the clock (hold)") + ("" if k["hold"] == 0 else " would catch the wrong value (hold)")),
        ("Does it still pass your test?", {True: "✓ ", False: "✗ ", None: "Not checked. "}[k["gates"]] + k["gatesWhy"]),
    ]
    out = ["| | |", "|---|---|", *[f"| {a} | {b} |" for a, b in rows], "", "| | |", "|---|---|",
           f"| Size | {w:.0f} × {h:.0f} µm |", f"| Gates and flip-flops | {len(logic)} |",
           f"| Wire | {f['wire'] / 1000:.2f} mm, with {f['vias']} vias |", f"| Time to lay out | {f['seconds'] // 60} min {f['seconds'] % 60} s |"]
    return "\n".join(out)


def main():
    c = json.load(open(os.path.join(OUT, "chip.json")))
    repo, sha = os.environ.get("GITHUB_REPOSITORY", ""), os.environ.get("CHIP_LAYOUT_SHA")
    if "readme" in sys.argv:
        print(f"# {c['name']}, as a chip\n\n**[Look around inside it on Chiplore]({SITE}?repo={repo})**\n\n![The layout](layout.png)\n\n{table(c)}\n")
        print(f"`{c['name']}.gds` is the file a chip factory reads. `chip.json` is the same layout for Chiplore's viewer.\n\nMade with LibreLane and the open SkyWater 130 nm process files (Apache 2.0) by [Chiplore's recipe](https://github.com/SiliconBeast/Chiplore/tree/main/chip).")
        return
    link = f"**[Look around inside it on Chiplore]({SITE}?repo={repo}&at={sha})**\n\n![The layout](https://raw.githubusercontent.com/{repo}/{sha}/layout.png)" if sha else f"Download **chip-layout** below, unzip it, and drop `chip.json` on [Chiplore's viewer]({SITE})."
    title = "is a chip" if c["facts"]["passed"] else "is laid out, but it isn't ready yet"
    text = f"## {c['name']} {title}\n\n{link}\n\n{table(c)}\n"
    print(text)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        open(os.environ["GITHUB_STEP_SUMMARY"], "a").write(text)
    if not c["facts"]["passed"]:
        print("::error title=The layout is not ready yet::It was drawn, and you can look at it, but at least one check failed. The run's summary says which.")
        sys.exit(1)


if __name__ == "__main__":
    main()
