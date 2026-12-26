const cloud = require('wx-server-sdk');
const { createHash } = require('crypto');
const grades = require('./grades.json');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database({throwOnNotFound:false});

const idOf = text => createHash('sha256').update(text).digest('hex').slice(0,32);

async function submit(event, openid) {
  const {score, runId, duration, rounds = 0} = event;
  if (!Number.isSafeInteger(score) || score < 0 || score > 999999 ||
      !Number.isSafeInteger(rounds) || rounds < 0 || rounds > 400 ||
      !Number.isSafeInteger(duration) || duration < 30000 ||
      typeof runId !== 'string' || !/^[A-Za-z0-9_-]{1,96}$/.test(runId) ||
      event.tutorial || event.tutorialRun) {
    return {code:400,message:'对局数据不合法'};
  }
  const grade = grades.find(g => score >= g.min)?.name || '';
  const channel = typeof event.channel === 'string' && /^[a-zA-Z0-9_-]{1,32}$/.test(event.channel)
    ? event.channel : 'direct';
  // 兼容旧版随机文档 ID。新用户与新局使用稳定 ID，并发请求在同一文档上发生冲突。
  const [prior, oldRun, user] = await Promise.all([
    db.collection('leaderboard').where({openid}).limit(1).get(),
    db.collection('runs').where({openid,runId}).limit(1).get(),
    db.collection('users').where({openid}).limit(1).get(),
  ]);
  if (oldRun.data.length) return {code:0,duplicated:true};
  const boardId = prior.data[0]?._id || idOf(openid);
  const runKey = idOf(openid + '/' + runId);
  const now = Date.now();
  const result = await db.runTransaction(async tx => {
    const record = tx.collection('runs').doc(runKey);
    const board = tx.collection('leaderboard').doc(boardId);
    if ((await record.get()).data) return {code:0,duplicated:true};
    const best = (await board.get()).data;
    if (best && now - (best.lastSubmittedAt || best.updatedAt) < 10000) {
      return {code:429,message:'提交过于频繁'};
    }
    const improved = !best || score > best.score;
    await record.set({data:{openid,runId,score,grade,rounds,channel,duration,createdAt:now}});
    if (improved) {
      await board.set({data:{openid,score,grade,updatedAt:now,lastSubmittedAt:now}});
      if (user.data.length) {
        await tx.collection('users').doc(user.data[0]._id).update({data:{bestScore:score}});
      }
    } else await board.update({data:{lastSubmittedAt:now}});
    return {code:0,improved};
  });
  // 仅在运营者显式开启时镜像匿名最高成绩，外部请求不占用事务。
  if (result?.improved && process.env.SUPABASE_SYNC === '1') {
    await syncToSupabase(score).catch(() => console.warn('[submitScore] 匿名成绩同步失败'));
  }
  return result;
}

async function syncToSupabase(score) {
  const url = new URL('/rest/v1/leaderboard',process.env.SUPABASE_URL);
  const key = process.env.SUPABASE_ANON_KEY;
  if (url.protocol !== 'https:' || !key) return Promise.reject(new Error('同步配置不完整'));
  // 与仓库中的 supabase-leaderboard.sql 对齐。仅发送公开的显示名和分数。
  const body = JSON.stringify([{name:'微信书生',score}]);
  return new Promise((resolve,reject) => {
    const req = require('https').request(url,{
      method:'POST',headers:{'Content-Type':'application/json',apikey:key,Authorization:'Bearer ' + key,
        'Content-Length':Buffer.byteLength(body)},
    }, res => {
      res.resume();
      if (res.statusCode >= 200 && res.statusCode < 300) resolve();
      else reject(new Error('同步失败'));
    });
    req.setTimeout(3000, () => req.destroy(new Error('同步超时')));
    req.on('error',reject);
    req.end(body);
  });
}

exports.main = async (event = {}) => {
  const openid = cloud.getWXContext().OPENID;
  if (!openid) return {code:401};
  try {
    return await submit(event,openid);
  } catch (err) {
    if (err.errCode === -502005 || /collection not exists/i.test(err.message || '')) {
      for (const name of ['users','runs','leaderboard']) {
        try { await db.createCollection(name); } catch (_) {}
      }
      try { return await submit(event,openid); } catch (_) {}
    }
    return {code:500,message:'提交失败'};
  }
};
