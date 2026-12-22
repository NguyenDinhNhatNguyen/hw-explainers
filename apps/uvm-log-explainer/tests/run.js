// node tests/run.js: checks the log parser. Expected numbers were counted with grep on the raw logs.
const assert = require('assert');
require('../site/js/samples.js'); require('../site/js/parse.js'); require('../site/js/patterns.js'); require('../site/js/rules.js'); require('../site/js/i18n.js');
const parse = globalThis.parseLog, S = globalThis.SAMPLES;

// real log: every byte is mismatched the same way
let r = parse(S.uart_rx_bug.log);
assert.equal(r.status, 'fail');
assert.equal(r.test, 'uart_demo_test');
assert.equal(r.errors, 23);
assert.equal(r.groups.length, 1);
let g = r.groups[0];
assert.equal(g.count, 23);
assert.equal(g.lineNo, 71);
assert.equal(g.file + ':' + g.line, 'sb.sv:44');
assert.equal(g.first, 29421);                        // ns: @ 29421000 with a 1 ps time unit
assert.equal(g.pairs.length, 23);
assert.deepEqual(g.pairs[4], {name:'', exp:'0x5b', act:'0xda', expBits:'01011011', actBits:'11011010', time:73421});

// real log: assertion failures count, and only part of the UVM errors is printed
r = parse(S.debouncer_bug.log);
assert.equal(r.errors, 72);
assert.equal(r.printed, 15);
assert.equal(r.assertions, 15);
assert.ok(r.groups.some(x => x.kind === 'assert'));
assert.equal(r.groups.filter(x => x.kind === 'uvm').reduce((a, x) => a + x.count, 0), 15);

r = parse(S.uart_rx_pass.log);
assert.equal(r.status, 'pass'); assert.equal(r.groups.length, 0);

// made-up lines in the other formats the repos use
const E = m => `# UVM_ERROR D:/a b/x_sb.sv(9) @ 5000: uvm_test_top.env.sb [sb] ${m}\n`;
const pairs = m => parse(E(m)).groups[0].pairs.map(p => [p.name, p.exp, p.act]);
assert.deepEqual(pairs('READ  addr=0x04: EXPECTED=0x0f ACTUAL=0x1f MISMATCHED'), [['', '0x0f', '0x1f']]);
assert.deepEqual(pairs('RESULT #7 op=2: EXPECTED res=0x10 z=0 c=1  ACTUAL res=0x10 z=1 c=0  MISMATCHED'), [['z', '0', '1'], ['c', '1', '0']]);
assert.deepEqual(pairs('irq: EXPECTED 1 ACTUAL 0 (INT_STATUS 0x01)'), [['', '1', '0']]);
assert.deepEqual(pairs('DELIVER #3: EXPECTED latency 3 destination edges  ACTUAL 2  MISMATCHED'), [['', '3', '2']]);
assert.deepEqual(pairs('RESULT #1 a=-3 b=2: EXPECTED p=-6 ACTUAL p=6 MISMATCHED'), [['p', '-6', '6']]);
assert.deepEqual(pairs('UNDERFLOW: read accepted from an empty FIFO'), []);
assert.equal(parse(E("rx: EXPECTED 8'h0f ACTUAL 8'hxf")).groups[0].pairs[0].actBits, 'xxxx1111');
assert.equal(parse(E("d: EXPECTED 'h1 ACTUAL 'h80")).groups[0].pairs[0].expBits, '00000001');
assert.deepEqual(pairs('CLOCK #33 pwm: EXPECTED 0b1101 ACTUAL 0b0101 (ctrl=0x11)'), [['', '0b1101', '0b0101']]);
assert.equal(parse(E('p: EXPECTED 0b1101 ACTUAL 0b0101') + E('p: EXPECTED 0b0001 ACTUAL 0b0000')).groups.length, 1);
// values printed on the line just before the error, by the same component at the same time
r = parse('# UVM_INFO x_sb.sv(8) @ 5000: uvm_test_top.env.sb [sb] frame #4: EXPECTED byte=0xaa  ACTUAL byte=0x55\n' + E('frame #4: MISMATCHED'));
assert.deepEqual(r.groups[0].pairs.map(p => [p.exp, p.act]), [['0xaa', '0x55']]);

// numbers differ -> same group, signal differs -> another group
r = parse(E('CLOCK #1 PWDATA: EXPECTED 0x1 ACTUAL 0x2') + E('CLOCK #22 PWDATA: EXPECTED 0x3 ACTUAL 0x4') + E('CLOCK #3 PSEL: EXPECTED 1 ACTUAL 0'));
assert.deepEqual(r.groups.map(x => x.count), [2, 1]);

// an assertion alone fails the run even when UVM reports no error
const SUM = '# --- UVM Report Summary ---\n# UVM_INFO :    3\n# UVM_WARNING :    0\n# UVM_ERROR :    0\n# UVM_FATAL :    0\n';
r = parse('# ** Error: A_X: bad\n#    Time: 91 ns Started: 91 ns  Scope: top.i.A_X File: D:/x/i.sv Line: 23\n' + SUM);
assert.equal(r.status, 'fail'); assert.equal(r.groups[0].first, 91); assert.equal(r.groups[0].line, 23);
assert.equal(parse(SUM).status, 'pass');
assert.equal(parse('# UVM_INFO @ 0: reporter [RNTST] Running test t...\n').status, 'cut');   // no summary: the run did not finish
assert.equal(parse('hello').status, 'unknown');
assert.equal(parse(E('a').replace('UVM_ERROR', 'UVM_FATAL') ).status, 'fail');
assert.equal(parse(S.uart_rx_bug.log.replace(/\n/g, '\r\n')).errors, 23);
assert.equal(parse(S.uart_rx_bug.log.replace(/^# /gm, '')).groups[0].count, 23);                 // simulator without the "# " prefix

// every occurrence keeps its own log line, for the viewer
r = parse(S.uart_rx_bug.log); g = r.groups[0];
assert.equal(g.hits.length, 23);
assert.deepEqual([g.hits[1].lineNo, g.hits[1].time, g.hits[1].pairs[0].act], [76, 40861, '0x55']);
assert.equal(r.sim, 'Questa Sim-64 10.2c'); assert.equal(r.seed, 'random');
assert.equal(parse(S.debouncer_bug.log).seed, '1');

// warnings are grouped apart and never fail the run
r = parse('# UVM_WARNING a.sv(3) @ 5000: uvm_test_top.env.sb [sb] retry 1\n# UVM_WARNING a.sv(3) @ 6000: uvm_test_top.env.sb [sb] retry 2\n' + SUM);
assert.equal(r.status, 'pass'); assert.equal(r.groups.length, 0); assert.equal(r.warnGroups[0].count, 2);

// the file and line in the log point at the statement that reported the failure
for (const s of [S.uart_rx_bug, S.spi_slave_bug, S.debouncer_bug]) for (const x of parse(s.log).groups) {
  const f = s.src.find(y => y.name === x.file);
  assert.ok(f, x.file);
  assert.match(f.text.split('\n').slice(x.line - 2, x.line + 1).join('\n'), x.kind === 'assert' ? /assert|\$error/ : /uvm_error/);
}

// rules that need no knowledge of the bit pattern
const keys = m => explain(parse(m).groups[0]).map(x => x.key), many = (...a) => a.map(E).join('');
assert.deepEqual(keys(many('irq: EXPECTED 1 ACTUAL 0', 'irq: EXPECTED 1 ACTUAL 0')), ['never']);
assert.deepEqual(keys(many('irq: EXPECTED 0 ACTUAL 1')), ['extra']);
assert.deepEqual(keys(many('irq: EXPECTED 0 ACTUAL 1', 'irq: EXPECTED 1 ACTUAL 0')), ['gen']);
assert.deepEqual(explain(parse(many('n: EXPECTED 3 ACTUAL 2', 'n: EXPECTED 7 ACTUAL 6', 'n: EXPECTED 5 ACTUAL 4')).groups[0]), [{key:'offset', name:'', arg:'-1'}]);
assert.deepEqual(keys(many('d: EXPECTED 0x11 ACTUAL 0x00', 'd: EXPECTED 0x25 ACTUAL 0x00', 'd: EXPECTED 0x3c ACTUAL 0x00')), ['frozen']);
assert.deepEqual(keys(many('d: EXPECTED 0x11 ACTUAL 0xxx')), ['unknown']);
assert.deepEqual(keys(many('UNDERFLOW: read accepted')), ['gen']);
// response codes and one-hot values are not counters
assert.deepEqual(keys(many(...Array(3).fill('w: EXPECTED bresp=2 ACTUAL bresp=0'))), ['gen']);
assert.deepEqual(keys(many(...Array(3).fill('g: EXPECTED grant=0000 ACTUAL grant=0001'))), ['gen']);
assert.ok(explain(parse(S.debouncer_bug.log).groups[1]).some(x => x.key === 'assert'));

// both languages have the same keys, and every hint has a label and a text
const T = globalThis.TEXT, ks = o => Object.keys(o).sort().join();
assert.equal(ks(T.vi), ks(T.en)); assert.equal(ks(T.vi.H), ks(T.en.H)); assert.equal(ks(T.vi.L), ks(T.en.L)); assert.equal(ks(T.vi.H), ks(T.vi.L));
for (const k of ['reversed', 'inverted', 'shiftLeft', 'shiftRight', 'stuck', 'late', 'assert', 'never', 'extra', 'offset', 'frozen', 'unknown', 'gen']) assert.ok(T.vi.H[k] && T.en.H[k], k);
// Xcelium: assertion failures come from the simulator, the UVM summary still says 0 errors
const xm = parseLog(`TOOL:	xrun(64)	25.03-s001: Started on Jul 28, 2026 at 14:59:19 EDT
SVSEED set randomly from command line: 2142122508
UVM_INFO @ 0: reporter [RNTST] Running test axi_test...
xmsim: *E,ASRTST (./axi_sva.sv,81): (time 835 NS) Assertion tb_top.sva.p_rvalid has failed
xmsim: *E,ASRTST (./axi_sva.sv,81): (time 9855 NS) Assertion tb_top.sva.p_rvalid has failed
UVM_INFO /uvm/uvm_report_server.svh(851) @ 9865000: reporter [UVM/REPORT/SERVER]
UVM_ERROR :    0
UVM_FATAL :    0
Simulation complete via $finish(1) at time 9865 NS + 65
/uvm/uvm_root.svh:543     $finish;`);
assert.deepEqual([xm.status, xm.assertions, xm.end, xm.unitKnown, xm.sim, xm.seed], ['fail', 2, 9865, true, 'Xcelium 25.03-s001', '2142122508']);
assert.deepEqual(xm.groups.map(g => [g.count, g.comp, g.file, g.line, g.first, g.last]), [[2, 'tb_top.sva.p_rvalid', 'axi_sva.sv', 81, 835, 9855]]);

// VCS: the failing expression is on the next line, the time unit a few lines after $finish
const vcs = parseLog(`Command: ./simv -l simv.log +ntb_random_seed=7 +UVM_TESTNAME=bus_test
Compiler version P-2019.06-1; Runtime version P-2019.06-1;  Aug 13 02:14 2020
UVM_INFO @ 0: reporter [RNTST] Running test ...
"bus_if.sv", 38: top.bus.a_grant: started at 5ns failed at 15ns
	Offending '$onehot(grant)'
UVM_INFO /uvm/uvm_report_server.svh(894) @ 525000: reporter [UVM/REPORT/SERVER]
UVM_ERROR :    0
UVM_FATAL :    0
$finish called from file "/uvm/uvm_root.svh", line 527.
$finish at simulation time               525000
           V C S   S i m u l a t i o n   R e p o r t
Time: 525000 ps`);
assert.deepEqual([vcs.status, vcs.assertions, vcs.end, vcs.unitKnown, vcs.sim, vcs.seed, vcs.test], ['fail', 1, 525, true, 'VCS P-2019.06-1', '7', '']);
assert.deepEqual(vcs.groups.map(g => [g.comp, g.file, g.line, g.first, g.msg]), [['top.bus.a_grant', 'bus_if.sv', 38, 15, "a_grant: Offending '$onehot(grant)'"]]);

console.log('all tests passed');
