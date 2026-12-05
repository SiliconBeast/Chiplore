"""Runs every @cocotb.test in a file against a fresh copy of the design."""
import ast
import json
import linecache
import sys
import traceback

import cocotb
from ._kernel import Kernel, SimFailure, Task, fmt_time
from .handle import HierarchyObject

USER_FILE = "/work/test_dut.py"


def _user_frame(tb):
    """The deepest traceback frame that is in the learner's file."""
    hit = None
    while tb is not None:
        if tb.tb_frame.f_code.co_filename == USER_FILE:
            hit = tb
        tb = tb.tb_next
    return hit


def _explain_assert(frame, lineno):
    """For `assert a == b`, say what a and b actually were."""
    src = linecache.getline(USER_FILE, lineno).strip()
    try:
        node = ast.parse(src).body[0]
    except Exception:
        return src, None
    if not isinstance(node, ast.Assert) or not isinstance(node.test, ast.Compare):
        return src, None
    cmp = node.test
    if len(cmp.ops) != 1:
        return src, None
    env = dict(frame.f_globals)
    env.update(frame.f_locals)
    try:
        left = eval(compile(ast.Expression(cmp.left), "<a>", "eval"), env)
        right = eval(compile(ast.Expression(cmp.comparators[0]), "<b>", "eval"), env)
    except Exception:
        return src, None
    lt = ast.unparse(cmp.left)
    rt = ast.unparse(cmp.comparators[0])

    def show(v):
        from .types import LogicArray

        if isinstance(v, LogicArray):
            return str(v) if v._v is None else f"{v._v}"
        return repr(v)

    parts = [f"{lt} was {show(left)}"]
    if not isinstance(cmp.comparators[0], ast.Constant):
        parts.append(f"{rt} was {show(right)}")
    return src, ", ".join(parts)


def _failure(exc, k):
    out = {"kind": type(exc).__name__, "message": str(exc), "line": None, "source": None, "detail": None}
    if isinstance(exc, SimFailure):
        out["kind"] = "Simulation"
        return out
    uf = _user_frame(exc.__traceback__)
    if uf is not None:
        out["line"] = uf.tb_lineno
        out["source"] = linecache.getline(USER_FILE, uf.tb_lineno).strip()
        if isinstance(exc, AssertionError):
            src, detail = _explain_assert(uf.tb_frame, uf.tb_lineno)
            out["detail"] = detail
    if not out["message"] and isinstance(exc, AssertionError):
        out["message"] = "The assertion failed."
    if isinstance(exc, NameError):
        out["message"] += ". Check the spelling, and that it's imported at the top."
    return out


def _stuck_message(k, main):
    waits = []
    for name, lst in k.edges.items():
        if any(not cb.dead for _, cb in lst):
            waits.append(name)
    if waits:
        names = ", ".join(f"dut.{n}" for n in waits)
        return (
            f"The test is waiting for a change on {names}, but nothing is driving it, so time can't move on. "
            "If you're waiting on the clock, start it first: Clock(dut.clk, 10, unit='ns').start()."
        )
    return "The test is waiting for something that can never happen, so the simulation stopped."


def run_file(top_name, max_ps=50_000_000):
    linecache.checkcache(USER_FILE)
    cocotb._tests.clear()
    src = open(USER_FILE).read()
    code = compile(src, USER_FILE, "exec")
    g = {"__name__": "test_dut", "__file__": USER_FILE}
    results = []
    import cocotb.handle as handle_mod  # noqa: F401

    try:
        exec(code, g)
    except SyntaxError as e:
        return json.dumps({"error": {"kind": "SyntaxError", "message": e.msg, "line": e.lineno,
                                     "source": (e.text or "").strip(), "detail": None}})
    except Exception as e:
        k = None
        return json.dumps({"error": _failure(e, k)})

    if not cocotb._tests:
        return json.dumps({"error": {"kind": "NoTests", "line": None, "source": None, "detail": None,
                                     "message": "I didn't find any tests. Put @cocotb.test() on the line above each async def test."}})

    from js import chiplore_backend as sim

    last = None
    for t in cocotb._tests:
        fn = t["fn"]
        if t["skip"]:
            results.append({"name": fn.__name__, "status": "skip"})
            continue
        k = Kernel(sim, top_name)
        cocotb._kernel = k
        dut = HierarchyObject(k, top_name)
        cocotb.top = dut
        res = {"name": fn.__name__, "doc": (fn.__doc__ or "").strip().split("\n")[0]}
        try:
            main = k.start_soon(fn(dut), fn.__name__)
            finished = k.run(main, max_ps)
            if not finished:
                raise SimFailure(_stuck_message(k, main))
            main.result()
            res["status"] = "pass"
        except cocotb._PassTest:
            res["status"] = "pass"
        except BaseException as e:  # noqa: BLE001
            failed = {"status": "fail", "failure": _failure(e, k)}
            if t["expect_fail"] and isinstance(e, AssertionError):
                failed = {"status": "pass", "note": "failed, as expected"}
            res.update(failed)
        res["time"] = k.now
        res["logs"] = k.logs
        for task in k.tasks:
            if not task.done():
                try:
                    task.cancel()
                except Exception:
                    pass
        for task in k.tasks:
            if task._exc and res["status"] == "pass" and task is not main:
                res["status"] = "fail"
                res["failure"] = _failure(task._exc, k)
        res["trace"] = k.trace
        res["widths"] = k.widths
        results.append(res)
        last = k
    cocotb._kernel = None
    return json.dumps({"tests": results})
