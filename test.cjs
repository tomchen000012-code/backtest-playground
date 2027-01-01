"use strict";

const assert = require("node:assert/strict");
const { generate, run } = require("./model.js");
const options = { rule: "hold", period: 2, fee: 0, slip: 0 };
const bar = (open, close = open) => ({ open, close });
const near = (actual, expected) => {
  assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) < 1e-8,
    "实际值 " + actual + "，期望值 " + expected);
};

// 首日亏损也计入回撤。最后一期只按收盘价估值。
const held = run([bar(100, 90), bar(95, 120), bar(105, 96)], options);
assert.equal(held.trades.length, 1);
near(held.curve[0].dd, -0.1);
near(held.curve[2].units, 100);
near(held.maxDD, -0.2);
near(held.gain, -0.04);
near(run([bar(100, 107)], options).gain, 0.07);

// 周期为两天。第三天开盘卖出，第五天开盘再买。
const sample = [bar(100), bar(105), bar(120), bar(90), bar(80)];
const cycle = { ...options, rule: "cycle", fee: 50, slip: 100 };
const roundTrip = run(sample, cycle);
const orders = result => result.trades.map(t => [t.signal, t.day, t.side]);
assert.deepEqual(orders(roundTrip), [[0, 1, "buy"], [2, 3, "sell"], [4, 5, "buy"]]);
const [buy, sell] = roundTrip.trades;
const units = 10000 / (101 * 1.005);
near(buy.price, 101);
near(buy.units, units);
near(buy.fee, units * 101 * 0.005);
near(buy.slip, units);
near(sell.price, 118.8);
near(sell.units, units);
near(sell.fee, units * 118.8 * 0.005);
near(sell.slip, units * 1.2);
near(roundTrip.curve[3].cash, units * 118.8 * 0.995);
near(roundTrip.curve[3].units, 0);

// 第二日收盘高于均线，第三日开盘才买。第三日收盘恰好等于均线。
const mean = { ...options, rule: "mean" };
const days = [bar(10), bar(10, 14), bar(17, 14), bar(13, 22)];
const result = run(days, mean);
assert.deepEqual(orders(result), [[2, 3, "buy"], [3, 4, "sell"]]);
near(result.trades[0].price, 17);
near(result.gain, 13 / 17 - 1);
const changed = run([...days.slice(0, 3), bar(50, 2)], mean);
assert.deepEqual(changed.curve.slice(0, 3), result.curve.slice(0, 3));
assert.deepEqual(changed.trades[0], result.trades[0]);
assert.equal(run(days.slice(0, 2), mean).trades.length, 0);

// 在全部虚构场景中独立复核每日账面值、回撤和成本。
for (const scene of ["wave", "rise", "dip"]) {
  const bars = generate(scene);
  assert.equal(bars.length, 144);
  assert.deepEqual(generate(scene), bars);
  for (const { open, close } of bars) {
    assert.ok([open, close].every(p => Number.isFinite(p) && p > 0));
  }
  for (const rule of ["hold", "mean", "cycle"]) {
    const config = { rule, period: 7, fee: 11, slip: 13 };
    const report = run(bars, config);
    assert.equal(report.curve.length, bars.length);
    let peak = 10000;
    let worst = 0;
    report.curve.forEach((p, i) => {
      assert.equal(p.day, i + 1);
      assert.ok(p.units >= 0 && p.cash >= -1e-8);
      near(p.value, p.cash + p.units * bars[i].close);
      peak = Math.max(peak, p.value);
      near(p.dd, p.value / peak - 1);
      worst = Math.min(worst, p.dd);
    });
    near(report.maxDD, worst);
    near(report.gain, report.curve.at(-1).value / 10000 - 1);
    near(report.cost, report.trades.reduce((s, t) => s + t.fee + t.slip, 0));
    const prefix = run(bars.slice(0, 73), config);
    assert.deepEqual(prefix.curve, report.curve.slice(0, 73));
    assert.deepEqual(prefix.trades, report.trades.filter(t => t.day <= 73));
  }
}

assert.throws(() => generate("unknown"));
for (const bad of [[], [bar(0)], [bar(Infinity)], [bar(3, -1)], [bar(1, NaN)]]) {
  assert.throws(() => run(bad, options));
}
for (const bad of [{ rule: "unknown" }, { period: 1 }, { period: 41 }, { period: 2.5 },
  { fee: -1 }, { fee: 101 }, { fee: NaN }, { slip: -1 }, { slip: 101 }, { slip: Infinity }]) {
  assert.throws(() => run(sample, { ...mean, ...bad }));
}
console.log("通过手算样例、成交时序、未来数据隔离、九组场景与规则组合及输入检查。");
