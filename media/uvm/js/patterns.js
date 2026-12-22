// guess(pairs): how the actual value was corrupted, as a list of keys, or [] when nothing fits.
//
// pairs: mismatches of one signal, in time order. expBits and actBits are bit strings of the same
//        length, MSB first ('01011011'), or null when the log printed a decimal.
// A pattern counts only if every pair follows it. The wording for each key lives in i18n.js.
(() => {
  const FLIP = {0:'1', 1:'0'};
  const reverse = b => [...b].reverse().join('');
  const invert = b => [...b].map(c => FLIP[c]).join('');
  const wrongBits = p => [...p.expBits].flatMap((c, i) => c === p.actBits[i] ? [] : [i]);

  // Each test gets one pair and the pair before it.
  const PATTERNS = {
    reversed:   p => p.actBits === reverse(p.expBits),
    inverted:   p => p.actBits === invert(p.expBits),
    shiftLeft:  p => p.actBits.slice(0, -1) === p.expBits.slice(1),    // any fill bit at the LSB
    shiftRight: p => p.actBits.slice(1) === p.expBits.slice(0, -1),    // any fill bit at the MSB
    late:       (p, before) => !before || p.actBits === before.expBits,
  };

  function isStuck(pairs) {
    const [bit, ...others] = wrongBits(pairs[0]), level = pairs[0].actBits[bit];
    return !others.length && pairs.every(p => p.actBits[bit] === level && wrongBits(p).join() === String(bit));
  }

  globalThis.guess = pairs => {
    if (pairs.length < 3 || pairs.some(p => !p.expBits || p.expBits.length < 2 || /[^01]/.test(p.expBits + p.actBits))) return [];
    const found = isStuck(pairs) ? ['stuck'] : [];
    // Few distinct values fit several patterns by chance: 0000 -> 0001 is also a shift.
    if (new Set(pairs.map(p => p.expBits)).size < 3) return found;
    return [...Object.keys(PATTERNS).filter(k => pairs.every((p, i) => PATTERNS[k](p, pairs[i - 1]))), ...found];
  };
})();
