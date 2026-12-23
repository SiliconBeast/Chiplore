#define TESTNUM gp
#define RVTEST_RV32U
#define RVTEST_RV64U
#define RVTEST_CODE_BEGIN .section .text.init; .globl _start; _start:
#define RVTEST_CODE_END
#define RVTEST_PASS li a0, 0; 1: j 1b
#define RVTEST_FAIL mv a0, gp; 1: j 1b
#define RVTEST_DATA_BEGIN
#define RVTEST_DATA_END
#define EXTRA_DATA
