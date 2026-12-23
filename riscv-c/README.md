# C for the learner's CPU

The C programs and official tests of unit 5 of the computer architecture course. Nothing here is served or compiled when the site is built. `node scripts/riscv-c-programs.mjs` turns it into `src/lib/riscv/compiled.json` and `official.json`, which are checked in. It needs `riscv64-unknown-elf-gcc` (on Ubuntu: `apt install gcc-riscv64-unknown-elf`).

| file | what |
|---|---|
| `programs/*.c` | the programs in the lessons, in the last build stage and on the board |
| `chip.h`, `crt0.S`, `link.ld` | the devices, what runs before `main`, and where things go in memory |
| `official/rv32ui`, `official/rv64ui`, `official/test_macros.h` | copied unchanged from [riscv-tests](https://github.com/riscv-software-src/riscv-tests), under the BSD licence in `official/LICENSE` |
| `official/riscv_test.h` | ours: how a test starts, and how it reports |

More in [docs/cpu-course.md](../docs/cpu-course.md).
