const cloud = require('wx-server-sdk');
const { createHash } = require('crypto');
cloud.init({ env:cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database({throwOnNotFound:false});

async function track(openid, channel) {
  const now = Date.now();
  const date = new Date(now + 8 * 3600000).toISOString().slice(0,10);
  const key = date + '_' + channel;
  const visitor = createHash('sha256').update(key + '/' + openid).digest('hex').slice(0,32);
  return db.runTransaction(async tx => {
    const visit = tx.collection('channelVisits').doc(visitor);
    const daily = tx.collection('channelDaily').doc(key);
    const newVisitor = !(await visit.get()).data;
    const previous = (await daily.get()).data;
    if (newVisitor) await visit.set({ data:{date,channel,at:now} });
    await daily.set({data:{date,channel,updatedAt:now,
      count:(previous?.count || 0) + 1, uv:(previous?.uv || 0) + (newVisitor ? 1 : 0)}});
    return {code:0,newVisitor};
  });
}

exports.main = async (event = {}) => {
  const openid = cloud.getWXContext().OPENID;
  if (!openid) return {code:401};
  const channel = typeof event.channel === 'string' && /^[a-zA-Z0-9_-]{1,32}$/.test(event.channel)
    ? event.channel : 'direct';
  try { return await track(openid,channel); }
  catch (err) {
    if (err.errCode === -502005 || /collection not exists/i.test(err.message || '')) {
      for (const name of ['channelDaily','channelVisits']) {
        try { await db.createCollection(name); } catch (_) {}
      }
      try { return await track(openid,channel); } catch (_) {}
    }
    return {code:500};
  }
};
