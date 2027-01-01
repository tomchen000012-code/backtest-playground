// 纯数学曲线，不依赖行情、日历、账户或系统时间。
(function () {
  "use strict";
  const initial = 10000;
  const scenes = ["wave", "rise", "dip"];
  const rules = ["mean", "cycle", "hold"];

  function generate(scene) {
    if (!scenes.includes(scene)) throw new RangeError("未知场景");
    const cents = x => Math.round(100 * x) / 100;
    const bars = [];
    // 每个场景都有相同的细小扰动。开盘只参考上一期收盘和当期数学扰动。
    for (let i = 0; i < 144; i++) {
      const x = i / 143;
      const wave = 6.2 * Math.sin(6 * Math.PI * x) + 2.6 * Math.sin(15 * Math.PI * x);
      const noise = 0.92 * Math.sin(i * 1.71) + 0.68 * Math.sin(i * 2.19);
      const level = scene === "rise" ? 100 + 35 * x + 0.58 * wave
        : scene === "dip" ? 100 + 8 * x + 0.7 * wave - 31 * Math.exp(-(((x - 0.47) / 0.16) ** 2))
        : 100 + 4 * x + wave;
      const open = i === 0 ? 100 : cents(bars[i-1].close + 0.53 * Math.sin(i * 1.26));
      bars.push({open, close: cents(level + noise)});
    }
    return bars;
  }

  // day 从 1 开始，0 表示首日前已作决定。金额在显示时才舍入。
  function run(bars, {rule, period, fee, slip}) {
    if (!Array.isArray(bars) || !bars.length || !rules.includes(rule) ||
        !Number.isInteger(period) || period < 2 || period > 40 ||
        ![fee, slip].every(n => Number.isFinite(n) && n >= 0 && n <= 100)) {
      throw new RangeError("请检查样本、规则、周期和成本");
    }
    const curve = [], trades = [];
    const rate = fee / 10000, spread = slip / 10000;
    let cash = initial, units = 0, peak = initial, maxDD = 0, cost = 0;
    let want = rule !== "mean";
    for (let i = 0; i < bars.length; i++) {
      const {open, close} = bars[i];
      if (![open, close].every(n => Number.isFinite(n) && n > 0)) {
        throw new RangeError("开盘价和收盘价必须为正数");
      }
      const day = i + 1;
      // 先按已有决定在开盘模拟成交，再用本日收盘更新估值和下一日决定。
      if (want !== (units > 0)) {
        const price = open * (1 + (want ? spread : -spread));
        const quantity = want ? cash / (price * (1 + rate)) : units;
        const gross = quantity * price;
        const charge = gross * rate;
        const impact = quantity * Math.abs(price - open);
        cash = want ? 0 : gross - charge;
        units = want ? quantity : 0;
        cost += charge + impact;
        trades.push({day, signal: i, side: want ? "buy" : "sell", price,
                     units: quantity, fee: charge, slip: impact});
      }
      const value = cash + units * close;
      peak = Math.max(peak, value);
      const dd = value / peak - 1;
      maxDD = Math.min(maxDD, dd);
      curve.push({day, value, dd, cash, units});

      if (rule === "cycle") want = Math.floor(day / period) % 2 === 0;
      if (rule === "mean" && day >= period) {
        let sum = 0;
        for (let j = day - period; j < day; j++) sum += bars[j].close;
        // 用价格精度的远小量消除相同小数累加时的浮点舍入误差。
        want = close - sum / period > 1e-10;
      }
    }
    const gain = curve[curve.length-1].value / initial - 1;
    return {curve, trades, gain, maxDD, cost};
  }
  const model = Object.freeze({initial, generate, run});
  if (typeof module === "object" && module.exports) module.exports = model;
  else globalThis.Playground = model;
})();
