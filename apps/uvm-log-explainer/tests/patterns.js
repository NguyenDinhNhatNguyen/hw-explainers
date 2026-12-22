// node tests/patterns.js: checks guess() in site/js/patterns.js.
// npm test also runs this file.
require('../site/js/samples.js'); require('../site/js/parse.js'); require('../site/js/patterns.js');
const P = list => list.map(([exp, act], i) => ({name:'', exp, act, expBits:exp, actBits:act, time:i}));
const uart = globalThis.parseLog(globalThis.SAMPLES.uart_rx_bug.log).groups[0].pairs;
const cases = [
  ['reversed: real uart_rx log', uart, ['reversed']],
  ['inverted', P([['00001111', '11110000'], ['01010011', '10101100'], ['11111110', '00000001']]), ['inverted']],
  ['shifted left by one', P([['00010011', '00100110'], ['01100101', '11001011'], ['00000111', '00001110']]), ['shiftLeft']],
  ['shifted right by one', P([['00010011', '00001001'], ['01100101', '10110010'], ['00000111', '00000011']]), ['shiftRight']],
  ['bit 2 stuck at 0', P([['00000100', '00000000'], ['11110111', '11110011'], ['01010101', '01010001']]), ['stuck']],
  ['bit 2 flipped both ways is not stuck', P([['00000100', '00000000'], ['11110011', '11110111'], ['01010101', '01010001']]), []],
  ['one sample late', P([['00010001', '10000000'], ['01100110', '00010001'], ['10111000', '01100110'], ['00000111', '10111000']]), ['late']],
  ['the same pair repeated only proves a stuck bit', P(Array(6).fill(['00000000', '00000001'])), ['stuck']],
  ['no pattern', P([['00010001', '01000111'], ['01100110', '10111001'], ['10111000', '00110110']]), []],
  ['one pair out of four breaks the pattern', P([['00001111', '11110000'], ['01010011', '10101100'], ['11111110', '00000001'], ['00110001', '00110000']]), []],
  ['too few pairs to tell', P([['01010101', '10101010'], ['00001111', '11110000']]), []],
  ['unknown bits never match', P([['0000', 'xxxx'], ['0011', 'xxxx'], ['0101', 'xxxx']]), []],
  ['decimal values have no bits', P([['3', '2'], ['5', '4'], ['9', '8']]).map(p => ({...p, expBits:null, actBits:null})), []],
];
let bad = 0;
for (const [name, pairs, want] of cases) {
  let got; try { got = globalThis.guess(pairs); } catch (e) { got = String(e); }
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) bad++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `want ${JSON.stringify(want)} got ${JSON.stringify(got)}`);
}
console.log(`${cases.length - bad}/${cases.length} passed`);
process.exitCode = bad ? 1 : 0;
