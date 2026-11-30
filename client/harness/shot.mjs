import { chromium } from 'playwright';
const out = process.argv[2];
const b = await chromium.launch({ executablePath: process.env.CHROME });
const run = async (v, mode, plan) => {
  const ctx = await b.newContext({ viewport: { width: 900, height: 560 } });
  const p = await ctx.newPage();
  const log = [];
  p.on('framenavigated', (f) => { if (f === p.mainFrame()) log.push('nav@' + Date.now()); });
  const t0 = Date.now();
  await p.goto(`http://localhost:5199/?v=${v}&mode=${mode}`);
  for (const [ms, name] of plan) {
    const left = ms - (Date.now() - t0);
    if (left > 0) await p.waitForTimeout(left);
    await p.screenshot({ path: `${out}/${v}-${mode}-${name}.png` });
  }
  const text = (await p.textContent('body')).trim().slice(0, 80);
  const loads = await p.evaluate(() => sessionStorage.getItem('loads'));
  console.log(v, mode, 'navs', log.length, 'loads', loads, '| final:', text);
  await ctx.close();
};
await run('base', 'loader', [[600, 'a']]);
await run('head', 'loader', [[350, 'a'], [700, 'b'], [1100, 'c'], [1600, 'd'], [2300, 'e']]);
for (const v of ['base', 'head']) {
  await run(v, 'transient', [[250, 'early'], [3500, 'final']]);
  await run(v, 'persistent', [[250, 'early'], [5000, 'final']]);
}
await b.close();
