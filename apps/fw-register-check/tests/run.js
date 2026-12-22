// Tests written from the spec in the plan, before the code.
const assert = require('assert');
require('../site/js/core.js');
const {parseHeader, diffHeaders, scanC, usages, checkAccess, parseRuns, compareRuns} = globalThis.FRC;

// ---------- headers ----------
const v1 = parseHeader(`#ifndef IPX_REGS_H
#define IPX_BASE            0x40001000u
#define IPX_CTRL_OFFSET     0x00u     /* RW */
#define IPX_CTRL_EN_POS     0u
#define IPX_CTRL_EN_MSK     (0x1u << IPX_CTRL_EN_POS)   /* RW, reset 0x0 */
#define IPX_STS_OFFSET      0x04u     /* RO */
#define IPX_STS_DONE_MSK    (1u << 0) /* W1C */
#define IPX_STS_BUSY_MSK    (1u << 1) /* RO */
#define IPX_DATA_OFFSET     0x08u     // RC: reading pops the FIFO
#define IPX_KEY_OFFSET      0x0Cu     /* WO */
#define IPX_SWRST_OFFSET    0x10u     /* RW */
#define IPX_LONG_MSK        (0xFFFFu \\
                             << 16)
#define IPX_FN(x)           ((x) & 0x3u)
#endif`, 'ipx_regs.h');
assert.equal(v1.get('IPX_BASE').value, 0x40001000n);
assert.equal(v1.get('IPX_CTRL_EN_MSK').value, 1n, 'macros defined from other macros are evaluated');
assert.equal(v1.get('IPX_LONG_MSK').value, 0xFFFF0000n, 'line continuation and 32-bit shifts without sign trouble');
assert.equal(v1.get('IPX_STS_OFFSET').access, 'RO');
assert.equal(v1.get('IPX_STS_DONE_MSK').access, 'W1C');
assert.equal(v1.get('IPX_DATA_OFFSET').access, 'RC');
assert.equal(v1.get('IPX_CTRL_EN_MSK').reset, 0n);
assert.equal(v1.get('IPX_CTRL_OFFSET').line, 3);
assert.equal(v1.get('IPX_FN').value, null, 'function-like macros have no value');
assert.ok(!v1.has('IPX_REGS_H'), 'include guards are not registers');

const v2 = parseHeader(`#define IPX_BASE            0x40001000u
#define IPX_CTRL_OFFSET     0x00u     /* RW */
#define IPX_CTRL_EN_POS     1u
#define IPX_CTRL_EN_MSK     (0x1u << IPX_CTRL_EN_POS)   /* RW */
#define IPX_STS_OFFSET      0x04u     /* RO */
#define IPX_STS_DONE_MSK    (1u << 0) /* RO */
#define IPX_STS_BUSY_MSK    (1u << 1) /* RO */
#define IPX_DATA_OFFSET     0x08u     // RC
#define IPX_KEY_OFFSET      0x0Cu     /* WO */
#define IPX_LONG_MSK        0xFFFF0000u
#define IPX_FIFO_LVL_OFFSET 0x14u     /* RO */
#define IPX_FN(x)           ((x) & 0x7u)`, 'ipx_regs.h');
const d = diffHeaders(v1, v2), kind = n => (d.find(c => c.name === n) || {}).kind;
assert.equal(kind('IPX_SWRST_OFFSET'), 'removed');
assert.equal(kind('IPX_FIFO_LVL_OFFSET'), 'added');
assert.equal(kind('IPX_CTRL_EN_POS'), 'value');
assert.equal(kind('IPX_CTRL_EN_MSK'), 'value', 'a change reaches the macros built on it');
assert.equal(kind('IPX_STS_DONE_MSK'), 'access');
assert.equal(kind('IPX_LONG_MSK'), undefined, 'same value written differently is not a change');
assert.equal(kind('IPX_FN'), 'text', 'function-like macros compare by text');
assert.equal(kind('IPX_BASE'), undefined);

// ---------- C code ----------
const app = scanC([{name:'t01.c', text:`#include "ipx_regs.h"
#define REG32(a) (*(volatile uint32_t *)(a))
/* IPX_SWRST_OFFSET in a comment is not a use */
int t01(void) {
  const char *s = "IPX_SWRST_OFFSET";
  REG32(IPX_BASE + IPX_SWRST_OFFSET) = 1u;
  REG32(IPX_BASE + IPX_CTRL_OFFSET) = IPX_CTRL_EN_MSK;
  REG32(IPX_BASE + IPX_STS_OFFSET) |= IPX_STS_DONE_MSK;
  REG32(IPX_BASE + IPX_STS_OFFSET) = IPX_STS_BUSY_MSK;
  write32(IPX_BASE + IPX_CTRL_OFFSET,
          IPX_STS_BUSY_MSK);
  uint32_t v = read32(IPX_BASE + IPX_DATA_OFFSET);
  v = REG32(IPX_BASE + IPX_KEY_OFFSET);
  REG32(IPX_BASE + IPX_KEY_OFFSET) = 0x5A5Au;
  if (REG32(IPX_BASE + IPX_STS_OFFSET) & IPX_STS_BUSY_MSK) return 1;
  REG32(IPX_BASE + IPX_TIMEOUT_OFFSET) = 3u;
  return LOCAL_DEFINE + UINT32_MAX;
}
#define LOCAL_DEFINE 2`}]);
const u = usages(app, d);
assert.deepEqual(u.get('IPX_SWRST_OFFSET').map(x => x.line), [6], 'comments and strings are not uses');
assert.deepEqual(u.get('IPX_CTRL_EN_MSK').map(x => x.line), [7]);
assert.ok(!u.has('IPX_BASE'), 'unchanged macros have no usage list');

const found = checkAccess(app, v1).map(f => `${f.rule}@${f.line}`);
assert.deepEqual(found.sort(), [
  'rmw-w1c@8',            // |= on a register with a W1C flag clears the other flags
  'ro-write@9',           // writing a read-only field
  'ro-write@10',          // the value names a read-only field, on a statement that spans two lines
  'read-clears@12',       // reading DATA pops the FIFO
  'wo-read@13',           // reading a write-only register
  'unknown@16',           // IPX_ prefix but not in any header: renamed or removed
].sort());
assert.ok(!found.includes('ro-write@15'), 'testing a read-only bit is fine');
const ro9 = checkAccess(app, v1).find(f => f.rule === 'ro-write' && f.line === 9);
assert.equal(ro9.text, 'REG32(IPX_BASE + IPX_STS_OFFSET) = IPX_STS_BUSY_MSK;', 'a finding quotes only its own statement');
assert.equal(checkAccess(app, v1).find(f => f.line === 10).text.split('\n').length, 2, 'a statement over two lines quotes both');
assert.ok(!found.some(f => f.endsWith('@14')), 'writing a write-only register is fine');
// Names a project declares itself are not missing register macros: enum constants and constant tables, in a .c or another header.
const decl = scanC([{name: 'ipx_drv.h', text: 'typedef enum {\n  IPX_OK = 0,\n  IPX_ERR_PARAM,\n  IPX_ERR_STATE = -3\n} ipx_status_t;\n'},
  {name: 'ipx_drv.c', text: '#include "ipx_drv.h"\nstatic const unsigned IPX_IV[2] = {1u, 2u};\nint f(int x) { if (x) return IPX_ERR_PARAM; return IPX_OK + IPX_IV[0] + IPX_ERR_STATE + IPX_GONE; }\n'}]);
assert.deepEqual(checkAccess(decl, v1).map(f => f.rule + ':' + f.name), ['unknown:IPX_GONE'], 'enum constants and declared tables are known');

// ---------- board logs ----------
const A = parseRuns(`boot ok
[T02] step 3 FAIL rx byte 0
[T02] step 4 PASS
[T02] step 6 FAIL got 0x11 exp 0x22
[T02] RESULT FAIL 2/4
T04.2 PASS
T04.5 FAIL id0 0x0802
[FW] TEST T1-GPIO0-RST PASS
[FW] TEST T2-GPIO0-LOOP FAIL loop data`);
assert.deepEqual([...A.keys()], ['T02.3', 'T02.4', 'T02.6', 'T04.2', 'T04.5', 'T1-GPIO0-RST', 'T2-GPIO0-LOOP']);
assert.equal(A.get('T02.6')[0].detail, 'got 0x11 exp 0x22');
const B = parseRuns(`[T02] step 3 PASS
[T02] step 4 FAIL
[T02] step 6 FAIL got 0x11 exp 0x23
T04.2 PASS
T04.5 skip
[FW] TEST T1-GPIO0-RST PASS
[FW] TEST T3-NEW PASS`);
const cmp = compareRuns(A, B), st = k => cmp.find(r => r.step === k).state;
assert.equal(st('T02.3'), 'fixed');
assert.equal(st('T02.4'), 'broke');
assert.equal(st('T02.6'), 'still');
assert.equal(st('T04.2'), 'same');
assert.equal(st('T04.5'), 'changed');
assert.equal(st('T2-GPIO0-LOOP'), 'gone');
assert.equal(st('T3-NEW'), 'new');
// the same step run on two CPUs in one log keeps both results
const two = parseRuns('[T05] step 1 PASS\n[T05] step 1 FAIL');
assert.deepEqual(two.get('T05.1').map(r => r.result), ['PASS', 'FAIL']);
// a custom pattern with named groups
const custom = parseRuns('case=7 verdict=ok\ncase=8 verdict=bad', {re:'case=(?<step>\\d+) verdict=(?<result>\\w+)', pass:'ok', fail:'bad'});
assert.deepEqual([...custom].map(([k, v]) => k + v[0].result), ['7PASS', '8FAIL']);

// UART capture: ANSI colour and a leading timestamp must not hide a step line, line numbers stay
const uart = parseRuns('\x1b[32m[T02] step 3 PASS\x1b[0m\r\n[00:00:01.234] [T02] step 4 FAIL bad id\n[  12.345678] T04.2 PASS');
assert.deepEqual([...uart.keys()], ['T02.3', 'T02.4', 'T04.2']);
assert.equal(uart.get('T02.4')[0].detail, 'bad id');
assert.equal(uart.get('T02.4')[0].line, 2);
assert.equal(uart.get('T02.3')[0].result, 'PASS');

// ---------- page text ----------
{
  const fs = require('fs'), path = require('path');
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  const html = fs.readFileSync(path.join(__dirname, '..', 'site', 'index.html'), 'utf8');
  assert.ok(html.includes('FW Register Check ' + pkg.version + '<'), 'the footer shows the package version');
  require('../site/js/i18n.js');
  const E = TEXT.en;
  assert.equal(E.rBroke('1'), '1 step broke');
  assert.equal(E.rSub('1', '1'), '1 step fixed, 1 still fails.');
  assert.equal(E.rBroke('2'), '2 steps broke');
  assert.equal(E.dFix('1'), '1 app line must change');
  assert.equal(E.cFix('1'), '1 place must be fixed');
  assert.equal(E.cSub('1', '1'), '1 C file, 1 register in the headers.');
  assert.equal(E.read('1', '1'), 'Read 1 file, 1 line');
  assert.equal(E.unit('1', 'lines'), 'line');
  assert.equal(E.unit('3', 'steps'), 'steps');
  assert.equal(TEXT.vi.unit('1', 'steps'), 'bước');
}

console.log('all tests passed');
