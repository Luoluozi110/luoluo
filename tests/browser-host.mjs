// 可选浏览器回归。安装 playwright，或令 PLAYWRIGHT_MODULE 指向已有模块的 file: URL。
// 只监听回环地址。云端工程读取本地副本，不会触达线上服务。
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../', import.meta.url));

// 主操作使用纯色背景。读渲染结果以覆盖层叠、悬停与不同断点的变化。
export async function checkPrimary(button) {
  await button.waitFor();
  const page=button.page();
  const ratio=async()=>button.evaluate(el=>{
    const style=getComputedStyle(el);
    if(style.backgroundImage!=='none'||style.filter!=='none')return 0;
    const luminance=rgb=>{
      const [r,g,b]=rgb.match(/[\d.]+/g).map(Number).slice(0,3).map(n=>{
        const c=n/255;
        return c<=.04045?c/12.92:Math.pow((c+.055)/1.055,2.4);
      });
      return r*.2126+g*.7152+b*.0722;
    };
    return (luminance(style.color)+.05)/(luminance(style.backgroundColor)+.05);
  });
  const settle=()=>button.evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished.catch(()=>{}))));
  await page.mouse.move(0,0);
  await settle();
  const normal=await ratio();
  await button.hover();
  await settle();
  const hover=await ratio();
  await page.mouse.move(0,0);
  await settle();
  assert.ok(Math.min(normal,hover)>=4.5,button+' 主操作对比度 '+[normal,hover].join('/'));
}
const mime = { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json',
  '.css': 'text/css', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2',
  '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };

export async function withBrowser(run) {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
  const server = createServer((req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      const file = resolve(root, pathname === '/' ? 'index.html' : '.' + pathname);
      if (!file.startsWith(resolve(root) + sep) || !mime[extname(file)]) throw new Error();
      const body = readFileSync(file);
      res.writeHead(200, { 'Content-Type': mime[extname(file)] }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port + '/';
  let browser;
  try {
    browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
      headless: true, args: ['--mute-audio'] });
    const visit = async (width, height, handler, options = {}) => {
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 900 });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      page.setDefaultTimeout(20000);
      const project = options.project || (() => readFileSync(join(root, 'feihua-content.json'), 'utf8'));
      await page.route('**/*', r => {
        const href = r.request().url();
        if (href.includes('/feihua-content.json')) return r.fulfill({ contentType: 'application/json', body: project() });
        return href.startsWith(url) ? r.continue() : r.abort();
      });
      if (!options.audio) await page.addInitScript(() => localStorage.setItem('fhq.audio.muted', '1'));
      const shot = name => process.env.QA_SCREENSHOTS
        ? page.screenshot({ path: join(process.env.QA_SCREENSHOTS, name + '-' + width + 'x' + height + '.png') })
        : Promise.resolve();
      try {
        await options.prepare?.(page);
        await page.goto(url);
        await page.locator('[data-main-start]').waitFor();
        await handler(page, shot);
        assert.deepEqual(errors, []);
      } catch (e) {
        await shot('failure');
        throw new Error(width + 'x' + height + ' ' + e.message + ' ' + errors.join(', '), {cause: e});
      } finally { await page.close(); }
    };
    await run(visit);
  } finally {
    await browser?.close();
    server.close();
  }
}

export async function matrix(visit, handler) {
  const sizes = [[320,740], [375,667], [390,844], [768,1024], [844,390], [1440,900]];
  const failures = [];
  // 默认串行，避免低内存机器同时保留三份高分辨率地图与截图。
  const parallel = Number(process.env.QA_PARALLEL || 1);
  assert.ok(Number.isInteger(parallel) && parallel >= 1 && parallel <= 3);
  for (let i = 0; i < sizes.length; i += parallel) {
    await Promise.all(sizes.slice(i, i + parallel).map(async ([w,h]) => {
      try { await visit(w,h,handler); console.log('pass', w, h); }
      catch (error) { failures.push(error); console.error('fail', error.message.slice(0, 440)); }
    }));
  }
  if (failures.length) throw failures[0];
}
