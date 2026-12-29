"""Bits the steps share."""
import glob, json, os, re, sys
import yaml

HOME = os.environ.get("CHIP_HOME") or os.path.expanduser("~/chip-tools")
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PDK_ROOT = os.path.join(HOME, "pdk")
CELLS = os.path.join(PDK_ROOT, "sky130A", "libs.ref", "sky130_fd_sc_hd")
RUN = os.path.join("build", "runs", "chip")
OUT = os.path.join("build", "out")


def stop(title, why, file=None):
    """End the run with a message a person can act on."""
    note("error", title, why, file)
    sys.exit(1)


def note(kind, title, why, file=None, line=None):
    """Print a message, and pin it to the file on GitHub when we know where it belongs."""
    print(f"\n{title}\n{why}\n")
    if os.environ.get("GITHUB_ACTIONS"):
        where = (f"file={file}," if file else "") + (f"line={line}," if line else "")
        esc = lambda s: s.replace("%", "%25").replace("\r", "").replace("\n", "%0A")
        print(f"::{kind} {where}title={esc(title)}::{esc(why)}")


def config():
    path = next((p for p in ("chip.yaml", "chip.yml") if os.path.exists(p)), None)
    if not path:
        stop("There is no chip.yaml", "It tells the tools which module is your chip and which port is its clock. Copy the one from the starter project.")
    try:
        c = yaml.safe_load(open(path, encoding="utf-8")) or {}
    except yaml.YAMLError as e:
        stop("chip.yaml could not be read", str(e), path)
    if not isinstance(c, dict) or not c.get("DESIGN_NAME"):
        stop("chip.yaml has no DESIGN_NAME", "Set it to the name of your top module, the one that holds all the others.", path)
    if not re.fullmatch(r"[A-Za-z_]\w*", str(c["DESIGN_NAME"])):
        stop("DESIGN_NAME isn't a module name", f"{c['DESIGN_NAME']!r} should be the name written after `module` in your Verilog.", path)
    c["_path"] = path
    return c


def sources(c):
    want = c.get("VERILOG_FILES", "dir::src/*.v")
    files = []
    for w in want if isinstance(want, list) else [want]:
        found = sorted(glob.glob(str(w).removeprefix("dir::"), recursive=True))
        if not found:
            stop("No Verilog found", f"chip.yaml asks for {str(w).removeprefix('dir::')}, and nothing matches it.", c["_path"])
        files += [f for f in found if f not in files]
    return files


def metrics():
    p = os.path.join(RUN, "final", "metrics.json")
    return json.load(open(p)) if os.path.exists(p) else {}
