// The devices of unit 4's chip, as C sees them. volatile tells the compiler that a store here is
// the point of the program, and not something it may merge, delay or leave out.
#define SERIAL (*(volatile unsigned *)0x1000)
#define COUNT  (*(volatile unsigned *)0x1010)
#define LED    (*(volatile unsigned *)0x1020)
#define KEEP   __attribute__((noinline))    // stay a function, so that we can watch the call

// The trap registers have no address, so C can't reach them. These lines of assembly can.
#define get_csr(name) ({ unsigned v; asm volatile("csrr %0, " #name : "=r"(v)); v; })
#define set_csr(name, v) asm volatile("csrw " #name ", %0" : : "r"(v))
