import test from 'node:test';
import assert from 'node:assert/strict';
import {setup} from './mini-host.mjs';
import {createMockCloud,loadCloudFunction} from './cloud-mock.mjs';
import {call,ensureEnv} from '../utils/cloud.js';
import {sendBest, pendingBest} from '../utils/ranking.js';

const {app, open, memory, entryChannel, actions} = await setup();
const sdk = createMockCloud();
const handlers = {};
for (const name of ['authLogin','trackChannel','getRank','submitScore']) {
  handlers[name] = await loadCloudFunction(sdk,'../cloudfunctions/'+name+'/index.js');
}
const calls=[];
const service = async ({name,data}) => {
  calls.push({name,data});
  return {result:await handlers[name].main(data)};
};

test('新账号只用本机存储，用户主动开启文榜后再建档，并处理渠道和热启动',async()=>{
  assert.equal(ensureEnv(),false);
  assert.equal(entryChannel({scene:1047,query:{ch:'share_card'}}),'share_card');
  assert.equal(entryChannel({scene:1007}),'share');
  assert.equal(entryChannel({scene:1048}),'qr');
  assert.equal(entryChannel({scene:1001,query:{ch:'bad/id'}}),'direct');
  wx.cloud = {init(){},callFunction:service};
  app.onShow({scene:1001,query:{ch:'card'}});
  const index=await open('pages/index/index');
  const rank=await open('pages/rank/rank');
  assert.equal(calls.length,0);
  rank.enable();
  actions.at(-1).modal.success({confirm:false});
  assert.equal(calls.length,0);
  rank.enable();
  actions.at(-1).modal.success({confirm:true});
  await app.connect();
  await rank.load(1);
  assert.equal(calls.filter(c=>c.name==='authLogin').length,1);
  assert.equal(calls.filter(c=>c.name==='trackChannel').length,1);
  assert.equal(calls[0].data.channel,'card');
  assert.ok(index.data.cloudReady);
  assert.equal(rank.data.errorText,'');
  assert.ok(!memory.has('fhq_openid'));
  rank.onUnload();index.onHide();
  assert.equal(app.listeners.size,0);
});

test('断网保留最佳待交成绩，重连后按微信身份补交，关闭后清掉待交数据',async()=>{
  const owner=app.globalData.openid;
  const score={runId:'test1',duration:60000,score:3388,rounds:50};
  wx.network({isConnected:false});
  wx.cloud.callFunction=()=>Promise.reject(new Error('断开'));
  assert.equal(await app.submitBest(score),'pending');
  assert.equal(await app.submitBest({...score,runId:'low',score:2000}),'pending');
  assert.equal(pendingBest(owner).runId,'test1');
  assert.equal(pendingBest('someoneElse'),null);
  assert.equal(await sendBest('someoneElse',null,()=>true),'empty');
  wx.cloud.callFunction=service;
  wx.network({isConnected:true});
  await app.connect();
  assert.equal(pendingBest(owner),null);
  const page=await open('pages/rank/rank');
  await page.load(1);
  assert.equal(page.data.list[0].score,3388);
  assert.equal(page.data.list[0].isMe,true);
  assert.equal(page.data.me.rank,1);
  assert.ok(!JSON.stringify(page.data).includes(owner));
  wx.cloud.callFunction=()=>{throw new Error('调用失败');};
  await page.onPullDownRefresh();
  assert.match(page.data.errorText,/保留/);
  assert.equal(page.data.loading,false);
  assert.equal(page.data.list.length,1);
  await app.submitBest({...score,runId:'test2'});
  assert.ok(pendingBest(owner));
  await app.setOnline(false);
  assert.equal(pendingBest(owner),null);
  assert.equal(app.globalData.openid,'');
  page.onUnload();
});

test('云请求超时可重试，关闭后的迟到登录结果不能恢复在线状态',async()=>{
  let respond;
  wx.cloud.callFunction=()=>new Promise(resolve=>{respond=resolve;});
  await assert.rejects(call('getRank',{}, {timeout:15}),{code:'TIMEOUT'});
  const login=app.setOnline(true);
  await app.setOnline(false);
  respond({result:{code:0,openid:'late'}});
  await login;
  assert.equal(app.globalData.cloudReady,false);
  assert.equal(app.globalData.openid,'');
  assert.equal(app.globalData.online,false);
});

test('存储不足时开启失败保持单机，关闭可回退到删除设置；不补交旧授权的成绩',async()=>{
  const save=wx.setStorageSync, remove=wx.removeStorageSync;
  wx.cloud.callFunction=service;
  const count=calls.length;
  try {
    wx.setStorageSync=()=>{ throw new Error('quota'); };
    assert.equal(await app.setOnline(true),false);
    assert.equal(app.globalData.online,false);
    assert.equal(calls.length,count);
    wx.setStorageSync=save;
    memory.set('fhq_pendingBest',JSON.stringify({owner:'old',score:{runId:'old'}}));
    await app.setOnline(true);
    assert.equal(pendingBest('old'),null);
    assert.equal(memory.get('fhq_onlineRank'),'1');
    wx.setStorageSync=()=>{ throw new Error('quota'); };
    await app.setOnline(false);
    assert.equal(memory.has('fhq_onlineRank'),false);
    assert.equal(app.globalData.online,false);
    assert.equal(app.globalData.openid,'');
    wx.setStorageSync=save;
    await app.setOnline(true);
    wx.removeStorageSync=()=>{ throw new Error('remove'); };
    await app.setOnline(false);
    assert.equal(memory.get('fhq_onlineRank'),'0');
    assert.equal(app.globalData.online,false);
    wx.setStorageSync=()=>{ throw new Error('quota'); };
    memory.set('fhq_onlineRank','1');
    await app.setOnline(false);
    const retry=actions.at(-1).modal;
    assert.equal(retry.confirmText,'重新清理');
    assert.equal(app.globalData.online,false);
    wx.removeStorageSync=remove;
    retry.success({confirm:true});
    assert.equal(memory.has('fhq_onlineRank'), false);
  } finally {
    wx.setStorageSync=save;
    wx.removeStorageSync=remove;
  }
});

test('新版本就绪不会强制打断棋局，只有确认后才更新',()=>{
  let ready,applied=0;
  wx.getUpdateManager=()=>({onUpdateReady(fn){ready=fn;},onUpdateFailed(){},applyUpdate(){applied++;}});
  app.onLaunch({});
  ready();
  assert.equal(app.status().updateReady,true);
  assert.equal(applied,0);
  app.applyUpdate();
  actions.at(-1).modal.success({confirm:false});
  assert.equal(applied,0);
  app.applyUpdate();
  actions.at(-1).modal.success({confirm:true});
  assert.equal(applied,1);
});
