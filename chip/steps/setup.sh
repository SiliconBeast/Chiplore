#!/usr/bin/env bash
# Installs the open-source chip tools and the SkyWater 130 nm process files. Takes about a minute.
set -euo pipefail
export CHIP_HOME="${CHIP_HOME:-${RUNNER_TEMP:-$HOME}/chip-tools}"
# One line to change when upgrading. The process files' version comes with LibreLane, so the two always match.
LIBRELANE=3.1.1
mkdir -p "$CHIP_HOME"

# Verilator reads your Verilog for mistakes, Icarus simulates it, KLayout runs one of the two layout rule checks.
sudo apt-get update -qq
sudo apt-get install -y -qq --no-install-recommends verilator iverilog klayout > "$CHIP_HOME/apt.log" 2>&1 || { tail -20 "$CHIP_HOME/apt.log"; exit 1; }

# LibreLane drives the rest: Yosys, OpenROAD, Magic, Netgen.
python3 -m venv "$CHIP_HOME/venv"
"$CHIP_HOME/venv/bin/pip" install -q --disable-pip-version-check "librelane[tools]==$LIBRELANE"

# The process files: just the digital cells and the pads the tools ask for, not all 11 libraries.
hash=$("$CHIP_HOME/venv/bin/python" -c 'import librelane, os, yaml; print(yaml.safe_load(open(os.path.join(os.path.dirname(librelane.__file__), "pdk_hashes.yaml")))["sky130"])')
"$CHIP_HOME/venv/bin/ciel" enable --pdk-root "$CHIP_HOME/pdk" --pdk-family sky130 -l sky130_fd_sc_hd -l sky130_fd_io "$hash"

if [ -n "${GITHUB_ENV:-}" ]; then echo "CHIP_HOME=$CHIP_HOME" >> "$GITHUB_ENV"; fi
