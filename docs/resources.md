# Resource index

What Chiplore lessons are built on. Every lesson cites the sources it used at the bottom of the page; this file is the shared shelf those citations come from.

**How to use a source**

- **Open licence (CC BY, CC BY-SA, Apache, MIT):** you may adapt text and figures, with attribution in the lesson's Sources list. CC BY-SA content can be adapted straight into our CC BY-SA lessons.
- **NC licences (CC BY-NC-SA, e.g. MIT OCW):** read and link only. Our content is CC BY-SA without an NC clause, so NC material cannot be adapted into it.
- **Free to read, all rights reserved (papers, free books, course notes):** read, learn, cite and link. Never paraphrase closely. Write the idea in our own words with our own examples and figures.
- **Topic checklists only (ChipVerify, commercial tutorials, paid courses):** use to check we haven't missed a topic. Do not cite, do not adapt.
- **Standards (IEEE, JEDEC):** the authority on semantics. Cite clause numbers, never reproduce text.

Licences below were checked when the entry was added. If you rely on adapting something, re-check the licence on the source's own page first.

---

## Physics and devices

| Source | Licence | Use it for |
| --- | --- | --- |
| [OpenStax University Physics Vol. 3, ch. 9: band theory, semiconductors and doping](https://openstax.org/books/university-physics-volume-3/pages/9-6-semiconductors-and-doping) | CC BY 4.0 | Why silicon conducts a little, doping, p-n junctions |
| [OpenStax University Physics Vol. 2](https://openstax.org/details/books/university-physics-volume-2) | CC BY 4.0 | Charge, capacitance, RC circuits |
| [Lessons in Electric Circuits (Kuphaldt), all volumes](https://www.circuitbread.com/textbooks/lessons-in-electric-circuits-volume-iv-digital) | CC BY 1.0 (see the book's licence appendix) | DC/AC basics, semiconductors, digital volume |
| [Modular Electronics Learning project (Kuphaldt)](https://ibiblio.org/kuphaldt/socratic/model/index.html) | CC BY 4.0 (stated per module) | Problem ideas, Boolean modules |
| [Electromagnetics Vol. 1 and 2 (Ellingson, Virginia Tech)](https://vtechworks.lib.vt.edu/handle/10919/84164) | CC BY-SA 4.0 | Transmission lines, Smith chart, waves (RF course) |

## Digital logic and computer architecture

| Source | Licence | Use it for |
| --- | --- | --- |
| [An Animated Introduction to Digital Logic Design (Carpinelli, NJIT)](https://digitalcommons.njit.edu/oat/4) | Open textbook (check edition licence) | Gates, K-maps, sequential logic, with animations |
| [Digital Design: A Datapath and Control Approach (Open Textbook Library)](https://open.umn.edu/opentextbooks/textbooks/digital-design-a-datapath-and-control) | Open textbook (check listing) | Datapath + controller structure |
| [Digital Design with Chisel (Schoeberl, DTU)](https://www.imm.dtu.dk/~masca/chisel-book.html) | Free PDF; source on GitHub | Modern digital design, pipelining, FIFOs |
| [Harris & Harris, Digital Design and Computer Architecture: RISC-V Edition (companion site)](https://pages.hmc.edu/harris/ddca/ddcarv.html) | Book is commercial; slides/labs free for teaching | Reference only; single-cycle and pipelined RISC-V |
| [ETH Zürich DDCA (Mutlu), lectures on YouTube "Onur Mutlu Lectures"](https://safari.ethz.ch/ddca/spring2025/doku.php?id=start) | Free to watch | Learner-facing "watch next" links |
| [Berkeley EECS 151/251A](https://inst.eecs.berkeley.edu/~eecs151/fa23) | Free to read | Course structure, ASIC flow labs |
| [Cambridge Introduction to Computer Architecture materials](https://www.cl.cam.ac.uk/teaching/2425/IntComArch/materials.html) | Free to read | RISC-V architecture course notes |
| [MIT OCW 6.374 Digital Integrated Circuits lecture notes](https://ocw.mit.edu/courses/6-374-analysis-and-design-of-digital-integrated-circuits-fall-2003/pages/lecture-notes) | CC BY-NC-SA (link only) | Reading list for advanced learners |

## CMOS, VLSI and chip design

| Source | Licence | Use it for |
| --- | --- | --- |
| [Chip design book (Schoeberl, DTU)](https://www.imm.dtu.dk/~masca/chip-design-book.pdf) | Free PDF | Open-source ASIC flow, Tiny Tapeout context |
| [SkyWater SKY130 PDK documentation](https://skywater-pdk.readthedocs.io/en/main/) | Apache 2.0 | Real cell libraries, layers, design rules |
| [Tiny Tapeout HDL resources](https://tinytapeout.com/hdl/resources) | Site content (check per page); templates are open | Tapeout workflow, beginner resources |
| [OpenROAD documentation](https://openroad.readthedocs.io/en/latest/main/README.html) | BSD-3 (code), docs alongside | Place and route, CTS, the OpenSTA engine |
| [OpenSTA README](https://raw.githubusercontent.com/The-OpenROAD-Project/OpenSTA/master/README.md) | GPL-3 (code) | STA commands and report format |
| [VLSIDA chip tutorials: STA and constraints (UCSC)](https://vlsida.github.io/chip-tutorials/sta-constraints.html) | Free to read | SDC constraints with open tools |
| [Cal Poly RAMP ASIC class slides (OpenLane & STA, formal)](https://cal-poly-ramp.github.io/_static/pdf/asic-class-slides/Lecture%205%20-%20OpenLane%20&%20STA.pdf) | Free to read | Lab-style ASIC flow |
| [Harvey Mudd E158 Introduction to CMOS VLSI Design (Harris)](https://pages.hmc.edu/harris/class/e158/11/index.html) | Free to read | CMOS gates, logical effort |
| [UC Davis EEC 116 (Baas)](https://www.ece.ucdavis.edu/~bbaas/116/) | Free to read | CMOS delay, power |
| [Cornell ECE 6745 handouts](https://www.csl.cornell.edu/courses/ece6745/handouts.html) | Free to read | ASIC design flow, modern tools |
| [Antmicro: timing path reports in OpenROAD (2026)](https://antmicro.com/blog/2026/02/timing-paths-reports-in-openroad) | Blog | Real STA reports from open tools |

## Timing, metastability, CDC and resets

| Source | Licence | Use it for |
| --- | --- | --- |
| [Ginosar, "Metastability and Synchronizers: A Tutorial" (IEEE D&T 2011)](https://webee.technion.ac.il/~ran/papers/Metastability%20and%20Synchronizers.posted.pdf) | Author's copy, free to read | The MTBF equation, τ and T_W, measurement |
| [Ginosar et al., "Eleven ways to boost your synchronizer"](https://webee.technion.ac.il/~ran/papers/ElevenWaysToBoostYourSynchronizer-2014.pdf) | Author's copy | Practical synchronizer design |
| Cummings, "Clock Domain Crossing (CDC) Design & Verification Techniques Using SystemVerilog" (SNUG Boston 2008). Find the author's copy on sunburst-design.com; avoid re-hosted copies on Scribd | Free to read | Multi-bit CDC, Gray codes, async FIFOs |
| [Cummings, Mills, Golson, "Asynchronous & Synchronous Reset Design Techniques" (SNUG Boston 2003)](https://docenti.ing.unipi.it/~a011468/didattica/SE/Ppt/CummingsSNUG2003Boston_Resets.pdf) | Free to read | Reset synchronizers, sync vs async |
| [Cummings, "Nonblocking Assignments in Verilog Synthesis" (SNUG 2000)](https://rfsoc.mit.edu/6S965/_static/F24/lectures/CummingsSNUG2000SJ_NBA.pdf) | Free to read | The blocking vs non-blocking rules |
| [Sutherland, "Standard Gotchas" (SNUG Boston 2006)](https://sutherland-hdl.com/papers/2006-SNUG-Boston_standard_gotchas_paper.pdf) | Free to read | Verilog/SV pitfalls |
| [UBC lecture on synchronizers (EECE 7660)](https://people.ece.ubc.ca/edc/7660.jan2018/lec11.pdf) | Free to read | Second view on metastability |
| [WUSTL CSE 464 metastability notes](https://classes.engineering.wustl.edu/cse464/images/6/60/Metastability.pdf) | Free to read | Worked MTBF numbers |
| [Resets and Reset Domain Crossings in ASIC and FPGA designs (Berkeley SSL)](https://research.ssl.berkeley.edu/~teq/research/Resets%20and%20Reset%20Domain%20Crossings%20in%20ASIC%20and%20FPGA%20designs.pdf) | Free to read | RDC |

## FPGAs

| Source | Licence | Used for |
| --- | --- | --- |
| [iCE40 UltraPlus Family Data Sheet](https://pages.hmc.edu/brake/class/e155/fa23/assets/doc/FPGA-DS-02008-2-0-iCE40-UltraPlus-Family-Data-Sheet.pdf) (Lattice FPGA-DS-02008) | Copyrighted, facts only | Cells, memory and multiplier blocks, global wires, configuration |
| [Project IceStorm: logic tile documentation](https://prjicestorm.readthedocs.io/en/latest/logic_tile.html) | Free to read | Where each stored bit of a cell sits |
| [Ken Shirriff, Reverse-engineering the first FPGA chip](https://www.righto.com/2020/09/reverse-engineering-first-fpga-chip.html) | Free to read, link only | The XC2064 |
| [AMD Versal Premium VP1902](https://www.amd.com/en/products/adaptive-socs-and-fpgas/versal/premium-series/vp1902.html) | Copyrighted, facts only | The size of a very large FPGA |
| [AMD UG1192, Clocking RTL Best Practices](https://docs.amd.com/r/en-US/conversion-methodology/Clocking-RTL-Best-Practices) | Copyrighted, facts only | Clock enables instead of gated clocks |
| [Analog Devices, Determining Clock Accuracy Requirements for UART Communications](https://www.analog.com/en/resources/technical-articles/determining-clock-accuracy-requirements-for-uart-communications.html) | Copyrighted, facts only | How far apart two serial clocks may be, 16 samples a bit |
| [Microchip ATmega8A, Asynchronous Data Recovery](https://onlinedocs.microchip.com/oxy/GUID-80B1922D-872B-40C8-A8A5-0CBE009FD908-en-US-3/GUID-933461CE-09AE-45E6-8D54-1FB9CA0C114F.html) | Copyrighted, facts only | Three samples a bit, and the majority wins |
| [Linux kernel documentation, viafb](https://docs.kernel.org/fb/viafb.html) | GPL-2.0, facts only | Timings for 640 × 480 and 800 × 600 at 60 Hz |
| [iCEBreaker documentation, DVI Pmod](https://docs.icebreaker-fpga.org/hardware/pmod/dvi/) | Facts only | What the DVI board does |
| [Synopsys, Reduced Blanking for Low Power, High Res Displays](https://www.synopsys.com/blogs/chip-design/reduced-blanking-high-res-displays.html) | Copyrighted, facts only | How much dark time modern timings leave out |

## Verification and formal

| Source | Licence | Use it for |
| --- | --- | --- |
| [IEEE 1800-2023 SystemVerilog, free via the IEEE GET program](https://accellera.org/news/press-releases/394-accellera-announces-ieee-1800-2023-standard-available-through-ieee-get-program) | Free download, copyrighted | Authoritative semantics (cite clause numbers) |
| [cocotb documentation](https://docs.cocotb.org/) | BSD-3 | Python testbenches |
| [Verilator](https://github.com/verilator/verilator) via [verilator-wasm](https://github.com/wavedrom/verilator-wasm) 1.1.1 | LGPL-3.0-only or Artistic-2.0 (Verilator), MIT (wrapper) | Self-hosted in `public/engines/verilator/` to check SV labs before they run; licence texts copied beside it |
| [ZipCPU formal verification tutorial](https://zipcpu.com/tutorial/formal.html) | Free to read | SymbiYosys from scratch, real bugs found |
| [ZipCPU formal posts index](https://zipcpu.com/formal/formal.html) | Free to read | Worked proofs of FIFOs, buses |
| [SymbiYosys documentation](https://readthedocs.org/projects/symbiyosys/downloads/pdf/latest/) | ISC (tool) | Formal tool reference |
| [awesome-open-hardware-verification](https://github.com/ben-marshall/awesome-open-hardware-verification) | List | Finding open verification tools |
| [MIT SHD recitation: formal](https://shd.mit.edu/2025/recitations/formal.html) | Free to read | Intro to formal for students |

## DFT, low power, analog

| Source | Licence | Use it for |
| --- | --- | --- |
| [UT Austin VLSI I lecture 17: DFT](https://users.ece.utexas.edu/~mcdermot/vlsi1/main/lectures/lecture_17.pdf) | Free to read | Scan chains, stuck-at faults |
| [NYCU Testing course ch. 8: DFT](https://tiger.iee.nycu.edu.tw/course/Testing2016/notes/pdf/ch8.DFT.pdf) | Free to read | DFT in depth |
| [Low Power Methodology Manual (Keating et al.), free from Synopsys](https://synopsys.com/company/resources/synopsys-press/low-power-methodology-manual-download.html) | Free download, registration | Clock gating, power gating, multi-voltage |
| [Designing Analog Chips (Camenzind)](https://designinganalogchips.com/) | Free PDF from the author's site | Analog intuition for digital people |

## PCB, RF, embedded

| Source | Licence | Use it for |
| --- | --- | --- |
| [Electromagnetics Vol. 1 (Ellingson), also on LibreTexts](https://eng.libretexts.org/Bookshelves/Electrical_Engineering/Electro-Optics/Book%3A_Electromagnetics_I_(Ellingson)) | CC BY-SA 4.0 | Transmission lines, Smith chart |
| [Valvano, Embedded Systems: Shape the World (UT Austin e-book)](https://users.ece.utexas.edu/~valvano/Volume1/E-Book/EbookIndex.htm) | Free to read | Bare-metal Cortex-M |
| [Valvano, Introduction to Embedded Systems using the MSPM0+](https://users.ece.utexas.edu/~valvano/mspm0/ebook/preface.htm) | Free to read | Current-generation MCU course |

## Topic checklists only (do not cite or adapt)

- ChipVerify: used to check topic coverage for Verilog, SystemVerilog, UVM. Content is copyrighted.

## Still to find

- An openly licensed (CC BY or BY-SA) CMOS/VLSI textbook. None found yet with a compatible licence; until then CMOS lessons are written from first principles and cite free-to-read notes.
- Open, real-world post-silicon bring-up stories (conference talks, blog posts from Tiny Tapeout shuttle users).
- PCB signal-integrity material under an open licence.
