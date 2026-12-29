"""Runs LibreLane from Verilog to a checked layout, then runs the learner's testbench again on the finished gates."""
import json, os, shutil, subprocess, sys, time
import yaml
from common import HOME, HERE, PDK_ROOT, CELLS, RUN, config, sources, stop, note, metrics
from check import simulate

# Below this many square microns of cells, the automatic floorplan is too small for the power straps.
SMALL = 1000
SMALL_DIE = [0, 0, 58, 68]
# What a failing step means, by the start of its name.
MEANS = {
    "Yosys": "Synthesis could not turn the Verilog into gates. The log above says which line it stopped at.",
    "OpenROAD.GeneratePDN": "There was no room for the power wiring. A larger DIE_AREA in chip.yaml fixes it.",
    "OpenROAD.GlobalPlacement": "The cells don't fit. Lower FP_CORE_UTIL in chip.yaml, for example to 35.",
    "OpenROAD.DetailedPlacement": "The cells don't fit. Lower FP_CORE_UTIL in chip.yaml, for example to 35.",
    "OpenROAD.GlobalRouting": "There were more wires than room for them. Lower FP_CORE_UTIL in chip.yaml, for example to 35.",
    "OpenROAD.DetailedRouting": "There were more wires than room for them. Lower FP_CORE_UTIL in chip.yaml, for example to 35.",
}


def librelane(configs, *args):
    env = {**os.environ, "PATH": os.path.join(HOME, "venv", "bin") + os.pathsep + os.environ["PATH"]}
    return subprocess.run([
        os.path.join(HOME, "venv", "bin", "librelane"), "--manual-pdk", "--pdk-root", PDK_ROOT, "--pdk", "sky130A",
        "--condensed", "--hide-progress-bar", "--log-level", "INFO", "--design-dir", ".",
        # It reads the LEF that base.yaml turns off.
        "--skip", "Odb.CheckDesignAntennaProperties", *args, *configs], env=env).returncode


def last_step():
    steps = sorted(d for d in os.listdir(RUN) if d[:2].isdigit()) if os.path.isdir(RUN) else []
    if not steps:
        return None, ""
    p = os.path.join(RUN, steps[-1], "config.json")
    name = json.load(open(p)).get("meta", {}).get("step", steps[-1]) if os.path.exists(p) else steps[-1]
    return steps[-1], name


def main():
    began = time.time()
    c = config()
    sources(c)
    shutil.rmtree("build/runs", ignore_errors=True)
    os.makedirs(RUN, exist_ok=True)
    mine = {k: v for k, v in c.items() if k != "_path"}
    mine.setdefault("VERILOG_FILES", "dir::src/*.v")
    mine.setdefault("CLOCK_PERIOD", 20)
    mine.setdefault("CLOCK_PORT", None)
    both = {**yaml.safe_load(open(os.path.join(HERE, "base.yaml"))), **mine}
    path = os.path.join("build", "config.json")
    json.dump(both, open(path, "w"), indent=2)
    # An absolute folder: the config is in build/, the Verilog is not.
    os.environ["PWD"] = os.getcwd()
    tag = ["--run-tag", os.path.abspath(RUN)]

    # First synthesis alone, to learn how big the design is.
    if librelane([path], *tag, "--to", "Checker.NetlistAssignStatements"):
        fail()
    area = json.load(open(newest_state()))["metrics"].get("design__instance__area", 0)
    if not area:
        stop("Nothing was left to build", "Synthesis removed every gate. That happens when no output depends on an input: check that the top module's outputs are driven, and that DESIGN_NAME is the right module.")
    if area < SMALL and "DIE_AREA" not in both:
        both.update(FP_SIZING="absolute", DIE_AREA=SMALL_DIE)
        json.dump(both, open(path, "w"), indent=2)
        print(f"Your design needs only {area:.0f} square microns of cells, so it gets the smallest die the power wiring fits on.")
    code = librelane([path], *tag, "--from", "OpenROAD.CheckSDCFiles")
    # The wiring check is the last big step. If it never ran, the tools stopped part way and there is no finished layout.
    if "design__lvs_error__count" not in metrics():
        fail()
    # A layout that came out but broke a rule is still worth looking at, so carry on and say so in the report.
    after_gates(c)
    results = json.load(open("build/gates.json"))
    passed = code == 0 and results["ok"] is not False
    json.dump({"passed": passed, "seconds": round(time.time() - began)}, open("build/result.json", "w"))
    if os.environ.get("GITHUB_OUTPUT"):
        open(os.environ["GITHUB_OUTPUT"], "a").write(f"passed={'true' if passed else 'false'}\n")


def newest_state():
    steps = sorted(d for d in os.listdir(RUN) if d[:2].isdigit() and os.path.exists(os.path.join(RUN, d, "state_out.json")))
    return os.path.join(RUN, steps[-1], "state_out.json")


def after_gates(c):
    """The same testbench, now on the gates that were placed. This catches a chip that no longer does what the Verilog said."""
    net = os.path.join(RUN, "final", "nl", f"{c['DESIGN_NAME']}.nl.v")
    models = [os.path.join(CELLS, "verilog", f) for f in ("primitives.v", "sky130_fd_sc_hd.v")]
    failed, text = simulate([net], "after", extra=models, defines=("GATES", "FUNCTIONAL", "UNIT_DELAY=#1"))
    if failed is None:
        ok, why = None, "There is no testbench in test/."
    elif failed == "build":
        ok, why = None, "The testbench doesn't fit the finished chip. It can only use the ports: signals inside your modules and parameters are gone by now."
        print(text[-3000:])
    elif failed:
        ok, why = False, "The testbench passed on the Verilog but not on the finished gates. The usual reason is a register that never gets reset: simulation of real gates starts them as unknown."
        print(text[-3000:])
        note("error", "The finished chip behaves differently", why)
    else:
        ok, why = True, "The testbench passed on the finished gates too."
        print(why)
    json.dump({"ok": ok, "why": why}, open("build/gates.json", "w"))


def fail():
    folder, name = last_step()
    log = os.path.join(RUN, "error.log")
    if os.path.exists(log):
        print(open(log, encoding="utf-8", errors="replace").read()[-3000:])
    why = next((w for k, w in MEANS.items() if name.startswith(k)), "The log above has the tool's own message.")
    stop(f"The layout stopped at {name or 'the start'}", why)


if __name__ == "__main__":
    main()
