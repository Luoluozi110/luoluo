const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const PAGE_SIZE = 20;

async function rankOf(score) {
  const higher = await db.collection('leaderboard').where({score:db.command.gt(score)}).count();
  return higher.total + 1;
}

async function readRank(page, openid) {
  const offset = (page - 1) * PAGE_SIZE;
  const board = db.collection('leaderboard');
  const [rows, own] = await Promise.all([
    board.orderBy('score','desc').orderBy('_id','asc').skip(offset).limit(PAGE_SIZE).get(),
    board.where({openid}).limit(1).get(),
  ]);
  // 分页首行可能延续前一页的并列名次。
  let rank = offset && rows.data.length ? await rankOf(rows.data[0].score) : 1;
  const list = rows.data.map((row,i) => {
    const position = offset + i + 1;
    if (i && rows.data[i-1].score !== row.score) rank = position;
    return {position,rank,isMe:row.openid === openid,score:row.score,
      nickname:'书生 ' + position, grade:row.grade || ''};
  });
  const mine = own.data[0];
  const me = mine ? {rank:list.find(row => row.isMe)?.rank || await rankOf(mine.score),score:mine.score} : null;
  return {code:0,list,me};
}

exports.main = async (event = {}) => {
  const openid = cloud.getWXContext().OPENID;
  if (!openid) return {code:401};
  const page = event.page === undefined ? 1 : event.page;
  if (!Number.isSafeInteger(page) || page < 1 || page > 5000) return {code:400};
  try {
    return await readRank(page,openid);
  } catch (err) {
    if (err.errCode === -502005 || /collection not exists/i.test(err.message || '')) {
      try { await db.createCollection('leaderboard'); } catch (_) {}
      try { return await readRank(page,openid); } catch (_) {}
    }
    return {code:500,message:'榜单读取失败',list:[]};
  }
};
