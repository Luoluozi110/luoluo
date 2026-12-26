// 仅用于对局规则。动画、音乐、预览都不能消耗这条序列。
// Mulberry32 用整数运算，供浏览器和小程序从同一检查点逐骰重放。
const ALGORITHM = 'mulberry32-v1';
const STEP = 0x6D2B79F5;
const isWord = n => Number.isInteger(n) && n >= 0 && n <= 0xffffffff;

export function validRunRandom(snapshot) {
  return snapshot?.algorithm === ALGORITHM && isWord(snapshot.seed) &&
    isWord(snapshot.state) && Number.isSafeInteger(snapshot.calls) && snapshot.calls >= 0 &&
    snapshot.state === ((snapshot.seed + Math.imul(snapshot.calls, STEP)) >>> 0);
}

export function createRunRandom(seed = Math.floor(Math.random() * 4294967296)) {
  if (!isWord(seed)) throw new RangeError('对局种子必须为 32 位无符号整数');
  let state = seed;
  let calls = 0;
  function random() {
    state = (state + STEP) >>> 0;
    calls++;
    let x = Math.imul(state ^ (state >>> 15), state | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  }
  random.snapshot = () => ({ algorithm: ALGORITHM, seed, state, calls });
  random.restore = snapshot => {
    if (!validRunRandom(snapshot)) throw new Error('存档中的随机序列进度无效');
    ({seed, state, calls} = snapshot);
    return random;
  };
  return random;
}
