import { JSDOM } from './fixtures/environment.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const editorRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const common = readFileSync(join(editorRoot, 'assets/js/common.js'), 'utf8');
const index = readFileSync(join(editorRoot, 'index.html'), 'utf8');

assert.ok(common.includes('const expectedProject = global.CloudSync.buildProject();'),
  '发布前固定完整工程快照，保证回读比较的是本次编辑内容');
assert.ok(common.includes('if (hasStaleStorage())'),
  '检测到旧 localStorage 时必须阻止直接发布');
assert.ok(common.includes('global.CloudSync.fetchProject'),
  '发布前必须读取云端当前版本');
assert.ok(common.includes('低于云端版本'),
  '本地工程版本低于云端时给出明确阻止提示');
assert.ok(common.includes('const fetched = await fetchCloudText(pinned, published.verifyUrl || published.url);'),
  '发布后优先从不可变 revision 地址回读，并绕过缓存');
assert.ok(common.includes('const init = { cache: "no-store" };'),
  '发布后回读使用 no-store');
assert.ok(common.includes('const diff = projectDiffKeys(expectedProject, remoteProject);'),
  '发布后逐模块校验完整工程，而非只检查传世名篇');
assert.ok(common.includes('markCurrentDataVersion(remoteProject._version);'),
  '发布成功后记录最新云端修订号，保证连续发布不会被旧版本护栏误拦截');
assert.ok(common.includes('const applied = buildProject(incoming._version, { exactVersion: true });'),
  '云端拉取回读必须严格采用远端修订号，不得被更高的本地版本游标改写');
assert.ok(common.includes('markCurrentDataVersion(applied._version);'),
  '云端工程应用成功后必须推进本地版本游标，保证拉取后继续编辑可发布');
assert.ok(common.includes('const result = applyCloudProject(data);'),
  '云端拉取使用可回滚的完整替换入口');
assert.equal(common.includes('拉取模式：'), false, '云端同步不再提供容易造成跨入口分叉的合并模式');
for (const asset of ['common.js','talent.js','synergy.js']) {
  const entry=index.split('src="assets/js/'+asset+'?v=')[1];
  assert.ok(entry&&/^[a-z0-9.-]+"/i.test(entry),asset+' 必须带独立的缓存版本');
}
assert.ok(common.includes('await verifyPublishedProject(s, published, expectedProject)'));
// 所有通道均由本地响应模拟，不向 GitHub、API 或 CDN 发出真实请求。
const dom = new JSDOM('<html></html>', {url:'https://editor.local/', runScripts:'outside-only'});
try {
  const w=dom.window;
  w.eval(common);
  const settings={owner:'test',repo:'local',branch:'main',mode:'repo',path:'feihua-content.json'};
  const revision='a'.repeat(40);
  const published={revision,verifyUrl:'https://raw.githubusercontent.com/test/local/'+revision+'/feihua-content.json',url:'https://raw.githubusercontent.com/test/local/main/feihua-content.json'};
  const project={_type:'feihua-content',_version:28,numericVersion:3,questions:[{id:'1'}],attrs:{scale:10}};
  const verify=()=>w.Common.verifyPublishedProject(settings,published,project);
  for(const attempt of [1,2,3]){
    const calls=[];
    w.fetch=async(url,init)=>{
      calls.push(new URL(url));
      assert.equal(init.cache,'no-store');
      if(calls.length<attempt)throw new Error('offline');
      return {ok:true,text:async()=>JSON.stringify(project)};
    };
    const {remoteProject}=await verify();
    assert.equal(calls.length,attempt);
    assert.equal(JSON.stringify(remoteProject),JSON.stringify(project));
    for(const url of calls){
      assert.ok(url.searchParams.has('_wb'));
      assert.ok(url.href.includes(revision));
      assert.ok(!url.href.includes('/main/'));
    }
  }
  assert.equal(settings.branch,'main');
  for(const [text,issue] of [
    ['{',/合法 JSON/],['{}',/有效工程/],
    [JSON.stringify({...project,questions:[]}),/题库/],
    [JSON.stringify({...project,numericVersion:2}),/numericVersion/],
    [JSON.stringify({...project,attrs:{scale:1}}),/attrs/],
    [JSON.stringify({...project,newField:1}),/newField/]
  ]){
    w.fetch=async()=>({ok:true,text:async()=>text});
    await assert.rejects(verify(),issue);
  }
  w.fetch=async()=>{throw Error('unreachable')};
  await assert.rejects(verify(),error=>error.isNetworkError===true);
  w.fetch=async()=>({ok:false,status:404});
  await assert.rejects(verify(),error=>error.status===404&&!error.isNetworkError);
} finally { dom.window.close(); }
console.log('cloud-publish-verification.test.mjs: 发布完整回读与拉取原子替换校验已接入');
