"use strict";
// 以轻量页面替身运行离线页，检查脚本、图表、表格和下载内容。
const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const {generate, run} = require("./model.js");
const html = fs.readFileSync(require.resolve("./index.html"), "utf8");
const scripts = Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g), m=>m[1]);
assert.equal(scripts.length, 2);
assert.equal(scripts[0].trim(), fs.readFileSync(require.resolve("./model.js"), "utf8").trim());

const els = {};
let csv = "", clicked = false;
function element() {
  return {
    innerHTML:"", textContent:"", clientWidth:790, clientHeight:255,
    setAttribute(k,v) { this[k]=v; },
    getBoundingClientRect() { return {left:0}; },
    showModal() { this.open=true; }, close() { this.open=false; },
    click() { clicked=true; }, remove() {}
  };
}
for(const m of html.matchAll(/\bid="([^"]+)"/g)) els[m[1]]=element();
Object.assign(els.scene,{value:"wave"});
for(const [id,v] of Object.entries({day:144,period:12,fee:6,slip:4})) els[id].value=v;
const ctx = vm.createContext({
  document:{getElementById:id=>els[id], createElement:element, body:{append(){}}},
  window:{addEventListener(){}}, setTimeout:fn=>fn(),
  URL:{createObjectURL:()=>"sample",revokeObjectURL(){}},
  Blob:class { constructor(parts){csv=parts.join("");} }
});
for(const s of scripts) vm.runInContext(s,ctx);
assert.match(els.insight.textContent, /11\.51%.*9\.19%.*2\.32/);
assert.match(els.metrics.innerHTML, /21 笔/);
els.about.onclick(); assert.ok(els.help.open); els.close.onclick(); assert.ok(!els.help.open);
els.plot.onpointerdown({clientX:0}); assert.equal(els.day.value,1);
els.plot.onpointermove({clientX:800}); assert.equal(els.day.value,144);
let checks=0;
for(const scene of ["wave","rise","dip"]) {
  els.scene.value=scene; els.scene.onchange();
  for(const rule of ["cycle","mean","hold"]) {
    els[rule].onclick();
    assert.equal(els.period.disabled,rule==="hold");
    for(const period of [2,12,40]) for(const [fee,slip] of [[0,0],[6,4],[100,100]]) {
      els.period.value=period; els.period.oninput();
      els.fee.value=fee; els.fee.oninput();
      els.slip.value=slip; els.slip.oninput();
      const r=run(generate(scene),{rule,period,fee,slip});
      assert.ok(els.metrics.innerHTML.includes(r.trades.length+" 笔"));
      assert.equal((els.ledger.innerHTML.match(/<tr/g)||[]).length,1+Math.max(1,r.trades.length));
      assert.equal((els.comparison.innerHTML.match(/<tr/g)||[]).length,4);
      for(const mode of ["gains","drawdown"]) {
        els[mode].onclick();
        els.plot.clientWidth=mode==="gains"?320:840;
        els.day.value=43; els.day.oninput();
        assert.match(els.readout.innerHTML,/第 43 日/);
        assert.equal((els.plot.innerHTML.match(/polyline/g)||[]).length,rule==="hold"?1:2);
        for(const k of ["plot","metrics","ledger","comparison","readout"])
          assert.doesNotMatch(els[k].innerHTML,/NaN|undefined|Infinity/);
        checks++;
      }
      clicked=false; els.download.onclick(); assert.ok(clicked);
      const rows=csv.trim().split("\r\n");
      assert.equal(rows.length,r.trades.length+1);
      for(const [i,t] of r.trades.entries()) {
        const cols=rows[i+1].slice(1,-1).split('","');
        assert.equal(cols.length,15);
        assert.equal(cols[0],"虚构示例");
        assert.equal(cols[7],String(t.signal||"首日前"));
        assert.equal(+cols[8],t.day);
        assert.equal(cols[9],t.side==="buy"?"买入":"卖出");
        assert.equal(cols[11],t.price.toFixed(6));
        assert.equal(cols[13],t.fee.toFixed(4));
        assert.equal(cols[14],t.slip.toFixed(4));
      }
    }
  }
}
els.comparison.onclick({target:{closest:()=>({dataset:{rule:"cycle"}})}});
assert.match(els.ledgerTitle.textContent,/定期轮换/);
els.reset.onclick();
assert.match(els.insight.textContent,/均线开关.*9\.19%/);
assert.equal(els.day.value,144);
console.log("页面模拟检查通过，包含 "+checks+" 个视图和 81 组 CSV 导出。");
