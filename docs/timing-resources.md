# Timing: where to read more

The reading behind the explorables, and the best free material we found for each topic.
Use it to write lessons (cite and link, don't copy: most of these are not CC BY-SA) and
to give learners somewhere to go next. Links checked December 2026.

## Setup and hold

- Nandland, [What is setup and hold time in an FPGA?](https://nandland.com/lesson-12-setup-and-hold-time/) — short, beginner-friendly, FPGA framing.
- fpgarelated.com, [Clocks and timing](https://fpgarelated.com/fpga-fundamentals/clocks-and-timing) — FPGA fundamentals chapter.
- Book: Harris & Harris, *Digital Design and Computer Architecture*, ch. 3.5 (timing of sequential logic). The clearest textbook treatment for beginners.

## Metastability and synchronizers

- Ran Ginosar, [Metastability and Synchronizers: A Tutorial](https://webee.technion.ac.il/~ran/papers/Metastability%20and%20Synchronizers.posted.pdf) (IEEE Design & Test, 2011). The reference. The exponential-survivor plot in `MetaResolve` comes from here.
- Ran Ginosar, [Fourteen ways to fool your synchronizer](https://webee.technion.ac.il/%7Eran/papers/Sync_Errors_Feb03.pdf) and [Eleven ways to boost your synchronizer](https://webee.technion.ac.il/~ran/papers/ElevenWaysToBoostYourSynchronizer-2014.pdf). Great "what goes wrong" material for quizzes.
- Nandland, [What is metastability in an FPGA?](https://nandland.com/lesson-13-metastability/)
- SparkFun, [External IO and metastability](https://learn.sparkfun.com/tutorials/external-io-and-metastability/metastability) — the button-press angle, good for absolute beginners.
- Intel/Altera, [Understanding metastability in FPGAs (AN 42)](https://cdrdv2-public.intel.com/653636/an042.pdf) and [Managing metastability with Quartus II (WP-01082)](https://fys4220.github.io/_downloads/df2e54885775d45c8304d0481fa8f12f/wp-01082-quartus-ii-metastability.pdf) — MTBF formula with vendor numbers.
- Xilinx, [Metastable recovery (XAPP094)](https://www.fdi.ucm.es/profesor/mendias/das/docs/xapp094.pdf) — measured τ for real parts.
- Beer et al., [Metastability measurements in FPGAs (FPGA 2010)](https://www.eecg.utoronto.ca/~vaughn/papers/fpga2010_metastability.pdf) — how τ is measured.
- UMBC, [Managing metastability (lecture)](https://eclipse.umbc.edu/robucci/cmpeRSD/Lectures/Lecture09__ManagingMetaStability/index.html)

## Clock-domain crossing

- Clifford Cummings, *Clock Domain Crossing (CDC) Design & Verification Techniques Using SystemVerilog* (SNUG Boston 2008) and *Simulation and Synthesis Techniques for Asynchronous FIFO Design* (SNUG 2002). Industry standard reading; both are on the [Sunburst Design papers page](http://www.sunburst-design.com/papers/). The Gray-code pointer idea in `GrayCrossing` is from the FIFO paper.
- ZipCPU, [Some simple clock-domain crossing solutions](https://zipcpu.com/blog/2017/10/20/cdc.html) and [Moving values and strobes across clock domains](https://zipcpu.com/blog/2020/10/03/tfrvalue.html) — Verilog you can read, with formal proofs.
- Eric LaForest, [A primer on clock domain crossing theory](https://fpgacpu.ca/fpga/cdc.html) — careful, precise, free.
- Nandland, [Crossing clock domains in an FPGA](https://nandland.com/lesson-14-crossing-clock-domains/)
- Dan Gisselquist's and others' async FIFO notes, e.g. [async FIFO notes (ferris)](https://yupferris.github.io/blog/2021/08/10/async-fifo-notes.html)
- UBC EECE lecture, [Clock domain crossing](https://people.ece.ubc.ca/~edc/7660.jan2018/lec11.pdf); University of Oslo IN3160, [Clock domains](https://uio.no/studier/emner/matnat/ifi/IN3160/v22/forelesningsfoiler/in3160-clock-domains.pdf)
- Cambridge Computer Lab, [SoC D/M notes on CDC](https://www.cl.cam.ac.uk/teaching/1516/SysOnChip/sp1rtl/zhp20197de3c.html)
- Berkeley SSL, [Clock domain crossings in the FPGA world](https://research.ssl.berkeley.edu/~teq/research/Clock%20Domain%20Crossings%20in%20the%20FPGA%20World.pdf)
- Applied EE notebook, [Clock domain crossing](https://applied-ee.github.io/ee-notebook/docs/digital/timing-and-synchronization/clock-domain-crossing)

## Static timing analysis and closure

- [OpenSTA](https://github.com/parallaxsw/OpenSTA) — the open-source timer used by OpenROAD and OpenLane. `TimingPath` prints its report in the same layout. Release notes: [Zero ASIC on OpenSTA](https://www.zeroasic.com/blog/opensta-release).
- VLSIDA chip tutorials, [Reading STA reports](https://vlsida.github.io/chip-tutorials/sta-reports.html) — walks through real OpenSTA output line by line.
- Book: J. Bhasker & R. Chadha, *Static Timing Analysis for Nanometer Designs*. The standard text once learners are past the basics.
- [Practical timing closure in FPGA and ASIC designs](https://arxiv.org/pdf/2510.26985) (arXiv 2025) — methods and case studies.
- Interview-style practice for skew, hold fixing and multi-cycle paths is mostly in paid courses; this is a gap Chiplore can fill with free problems.

## Pipelining

- Harris & Harris, ch. 3.6 (parallelism) and ch. 7 (pipelined processor).
- Hennessy & Patterson, *Computer Architecture: A Quantitative Approach*, appendix C — why deep pipelines stopped paying (the Pentium 4 story).

## How to build explorables (craft)

- Bret Victor, [Explorable Explanations](https://worrydream.com/ExplorableExplanations/) — the original essay.
- Nicky Case, [Explorable explanations: the plan](https://blog.ncase.me/explorable-explanations-the-plan) and [4 more design patterns](https://blog.ncase.me/explorable-explanations-4-more-design-patterns/).
- [awesome-explorables](https://github.com/blob42/awesome-explorables) — a long list to study for ideas.
- Bartosz Ciechanowski's essays (ciechanow.ski) and Red Blob Games — the bar for craft.

## Open tools learners can use next

- [OpenSTA](https://github.com/parallaxsw/OpenSTA) for timing; Yosys + nextpnr report fmax for FPGA designs.
- Verilator or Icarus to see a synchronizer in simulation (note: simulators don't model metastability; that is itself a lesson).
