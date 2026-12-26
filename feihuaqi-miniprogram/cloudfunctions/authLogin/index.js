const cloud = require('wx-server-sdk');
const { createHash } = require('crypto');
cloud.init({env:cloud.DYNAMIC_CURRENT_ENV});
const db = cloud.database({throwOnNotFound:false});

async function login(openid,channel) {
  const users = db.collection('users');
  const previous = (await users.where({openid}).limit(1).get()).data[0];
  const id = previous?._id || createHash('sha256').update(openid).digest('hex').slice(0,32);
  const now = Date.now();
  return db.runTransaction(async tx => {
    const ref = tx.collection('users').doc(id);
    const existing = (await ref.get()).data;
    if (existing) await ref.update({data:{lastActiveAt:now}});
    else await ref.set({data:{openid,channel,createdAt:now,lastActiveAt:now,bestScore:0}});
    return {code:0,openid,user:{_id:id,channel:existing?.channel || channel}};
  });
}

exports.main = async (event = {}) => {
  const openid = cloud.getWXContext().OPENID;
  if (!openid) return {code:401};
  const channel = typeof event.channel === 'string' && /^[a-zA-Z0-9_-]{1,32}$/.test(event.channel)
    ? event.channel : 'direct';
  try { return await login(openid,channel); }
  catch (err) {
    if (err.errCode === -502005 || /collection not exists/i.test(err.message || '')) {
      for (const name of ['users','runs','leaderboard','channelDaily','channelVisits']) {
        try { await db.createCollection(name); } catch (_) {}
      }
      try { return await login(openid,channel); } catch (_) {}
    }
    return {code:500,message:'登录失败'};
  }
};
