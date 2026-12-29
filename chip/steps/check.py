"""Reads the Verilog for mistakes, then runs the learner's own testbench, before spending minutes on a layout."""
import glob, os, re, subprocess
from common import config, sources, stop, note

# Style remarks that don't change the chip.
QUIET = ["DECLFILENAME", "EOFNEWLINE", "UNUSEDSIGNAL", "UNUSEDPARAM", "VARHIDDEN", "TIMESCALEMOD"]
# The ones that usually are a bug, in words.
WORDS = {
    "LATCH": "Some path through this block leaves the output unassigned, so the chip has to remember the old value. That makes a latch. Give the output a value on every path.",
    "WIDTHTRUNC": "The right side has more bits than the left, so the top ones are thrown away.",
    "WIDTHEXPAND": "The right side has fewer bits than the left. The missing ones become 0.",
    "STMTDLY": "Real gates can't wait for a number like #5. The delay is ignored.",
    "UNDRIVEN": "Nothing ever sets this signal.",
    "BLKSEQ": "Use <= in a clocked block, so every flip-flop updates at the same moment.",
    "MULTIDRIVEN": "Two blocks drive the same signal. In a chip that is two outputs shorted together.",
}
FATAL = {"MULTIDRIVEN"}


def lint(top, files):
    cmd = ["verilator", "--lint-only", "-Wall", "-Wno-fatal", "--top-module", top, *[f"-Wno-{q}" for q in QUIET], *files]
    text = subprocess.run(cmd, capture_output=True, text=True).stderr
    bad = 0
    for kind, code, file, line, msg in re.findall(r"^%(Error|Warning)(?:-(\w+))?: (?:([^:\n]+):(\d+):(?:\d+:)? )?(.+)$", text, re.M):
        if msg.startswith("Exiting due to"):
            continue
        fatal = kind == "Error" or code in FATAL
        bad += fatal
        note("error" if fatal else "warning", msg.strip(), WORDS.get(code, "Verilator found this while reading your Verilog."), file or None, line or None)
    if bad:
        stop("Your Verilog needs a fix first", f"{bad} problem{'s' if bad > 1 else ''} above would stop the chip from being built.")
    print("Verilator read your Verilog and found nothing that would stop it.")


def simulate(files, label, extra=(), defines=()):
    """Runs test/*.v. A testbench says it failed by calling $fatal or $error."""
    tests = sorted(glob.glob("test/*.v") + glob.glob("test/*.sv"))
    # A file with only comments in it is not a test.
    tests = [t for t in tests if re.search(r"^\s*module\b", open(t, encoding="utf-8", errors="replace").read(), re.M)]
    if not tests:
        return None, "No testbench in test/."
    os.makedirs("build", exist_ok=True)
    exe = os.path.join("build", f"{label}.vvp")
    c = subprocess.run(["iverilog", "-g2012", *[f"-D{d}" for d in defines], "-o", exe, *extra, *files, *tests], capture_output=True, text=True)
    if c.returncode:
        return "build", c.stderr
    try:
        r = subprocess.run(["vvp", "-n", exe], capture_output=True, text=True, timeout=600)
    except subprocess.TimeoutExpired:
        return "slow", "It was still running after 10 minutes. Does the testbench call $finish?"
    text = r.stdout + r.stderr
    return (r.returncode != 0 or re.search(r"^(ERROR|FATAL)\b", text, re.M) is not None), text


if __name__ == "__main__":
    c = config()
    files = sources(c)
    lint(c["DESIGN_NAME"], files)
    failed, text = simulate(files, "before")
    print(text)
    if failed is None:
        note("warning", "No testbench", "Add one in test/ and it runs twice: on your Verilog now, and on the finished chip's gates at the end.")
    elif failed:
        stop("Your testbench failed", "Fix the design (or the test) before laying it out. The messages are above.")
    else:
        print("Your testbench passed on the Verilog.")
