import { eligibleTalents, talentIndex } from './talent-pool.js';

// 兼容未导出流派问心规则的旧工程。当前学校的配置优先。
const defaults = {
  bowen: { label:'穷览求心', resource:'insight', cost:8, chance:.45, desc:'消耗心得，融会所学以叩问文心。' },
  qishi: { label:'推演问心', resource:'strategy', cost:2, chance:.40, desc:'消耗构思，推演万象以觅得灵机。' },
  cizong_bi: { label:'焚稿悟心', resource:'manuscript', cost:3, chance:.50, desc:'消耗稿页，焚稿反思以淬炼文心。' }
};
const resources = { insight:'心得', strategy:'构思', manuscript:'稿页' };
const positive = (n,fallback) => Number.isSafeInteger(Number(n)) && Number(n)>0 ? Number(n) : fallback;
const counter = n => positive(n,0);
const isObject = v => !!v && typeof v==='object' && !Array.isArray(v);

export function conversionRule(school) {
  const base = Object.hasOwn(defaults,school?.id) ? defaults[school.id] : null;
  const rule = school?.schoolMechanics?.talentConversion;
  if (!base && !isObject(rule)) return null;
  return { maxAttempts:2, perPhase:1, ...base, ...(isObject(rule) ? rule : {}) };
}

export function conversionStatus(game) {
  const rule = game.schoolTalentConversion();
  const s = game.s;
  if (!rule || !s || s.over) return {enabled:false,reason:'当前流派没有可用的问心转化。'};
  const a = game.ensureAbilityState();
  const record = s.schoolState?.talentConversion;
  const attempts = counter(record?.attempts);
  const phase = s.phase || 'child';
  const phases = isObject(record?.phases) ? record.phases : {};
  const phaseUsed = counter(phases[phase]);
  const resource = Object.hasOwn(resources,rule.resource) ? rule.resource : 'insight';
  const resourceName = resources[resource];
  const amount = resource==='strategy' ? a.strategy.charges : resource==='manuscript' ? a.manuscript.pages : a.insight;
  const cost = positive(rule.cost,1);
  const maxAttempts = positive(rule.maxAttempts,2), phaseLimit = positive(rule.perPhase,1);
  const chance = Math.max(0,Math.min(1,Number(rule.chance)||0));
  // 查询不动随机序列，不记尝试次数。名胜和问心使用同一套资格筛选。
  const candidateCount = Math.min(3,eligibleTalents(game.cfg,s).length);
  let reason = '';
  if (game.turnInterrupted) reason = '请先从上一完整回合恢复';
  else if (game.turnInProgress) reason = '请先完成当前选择';
  else if (attempts>=maxAttempts) reason = `本局问心已达 ${maxAttempts} 次上限`;
  else if (phaseUsed>=phaseLimit) reason = `本阶段问心已达 ${phaseLimit} 次上限`;
  else if (!candidateCount) reason = '当前没有符合条件的文心，不扣资源';
  else if (amount<cost) reason = `${resourceName}不足（需 ${cost}）`;
  return {enabled:true,available:!reason,reason,rule,phase,record:{attempts,phases:{...phases}},
    resource,resourceName,amount,cost,maxAttempts,phaseUsed,phaseLimit,chance,candidateCount};
}

function receiptLine(r) {
  if (!isObject(r) || !Object.hasOwn(resources,r.resource) || !counter(r.cost)
    || !Number.isSafeInteger(r.turn) || r.turn<0 || ![0,1,2,3].includes(r.offered)) return '';
  const label = typeof r.label==='string' ? r.label.slice(0,18) : '问心';
  let ending;
  if (r.result==='miss' && r.offered===0) ending='未出现候选';
  else if (r.result==='pass' && r.offered) ending=`出现 ${r.offered} 枚，未收取`;
  else if (r.result==='take' && r.offered && typeof r.name==='string' && r.name)
    ending=`从 ${r.offered} 枚中选得「${r.name.slice(0,36)}」`;
  else return '';
  return `第 ${r.turn} 回合 · ${label}花费 ${r.cost} ${resources[r.resource]}，${ending}。`;
}

export function conversionLines(state) {
  const history = state?.schoolState?.talentConversion?.receipts;
  return Array.isArray(history) ? history.slice(-8).map(receiptLine).filter(Boolean) : [];
}

async function resolveChoice(game,status,candidates) {
  const {resource,resourceName,cost,chance,phase,phaseUsed,record} = status;
  const s = game.s;
  const schoolState = s.schoolState || (s.schoolState=game.createSchoolState(s.school));
  const a = game.ensureAbilityState();
  const label = String(status.rule.label||'问心转化').slice(0,18);
  const history = schoolState.talentConversion?.receipts;
  const receipts = Array.isArray(history) ? history.slice(-7) : [];
  if (resource==='strategy') a.strategy.charges -= cost;
  else if (resource==='manuscript') a.manuscript.pages -= cost;
  else a.insight -= cost;
  const attempts = record.attempts+1;
  schoolState.talentConversion={attempts,phases:{...record.phases,[phase]:phaseUsed+1},receipts};
  const hit = game.rand()<chance;
  const entry = {attempt:attempts,turn:counter(s.turn),label,resource,cost,offered:hit?candidates.length:0,result:hit?'pass':'miss'};
  let talent;
  if (hit) {
    const n = candidates.length;
    const pick = await game.ui.chooseScenicTalent(candidates,{
      title:`${label} · ${n} 枚候选`,
      intro:n===1?'仅剩这一枚符合条件，可收取或放弃。':'点选一枚，收入囊中。',
      costText:`已投入 ${cost} ${resourceName}，放弃也不退还`,cancelText:'放弃本次候选'
    });
    if (game.s!==s) throw Error('当前对局已切换');
    // 必须是明确的候选索引。取消、空值和越界均不得当成第 0 张。
    if (talentIndex(pick,candidates)>=0) {
      const t = candidates[pick];
      if (await game.grantTalent(t,{deferSave:true})) {
        talent=t;
        entry.result='take';
        entry.name=String(t.name||t.id).slice(0,36);
      }
    }
  }
  receipts.push(entry);
  const line = receiptLine(entry);
  game.push(line);
  game.ui.toast(talent?`${label}成功，得文心「${talent.name}」`:hit?'已放弃本次候选':`${label}未成`);
  game.ui.onState(s);
  return {ok:true,success:hit,chosen:!!talent,receipt:entry,line,...(talent?{talent}:{reason:line})};
}

// 复用完整回合的写盘保护。选取、替换和记账期间，切后台只能保留上次完整进度。
export async function attemptConversion(game) {
  const status=game.talentConversionStatus();
  if (!status.available) return {ok:false,reason:status.reason||'暂不可问心'};
  if (typeof game.ui.chooseScenicTalent!=='function') return {ok:false,reason:'暂时无法展示候选，未扣资源'};
  const candidates=game.scenicTalentCandidates(3);
  if (!candidates.length) return {ok:false,reason:'当前没有符合条件的文心，不扣资源'};
  game.turnInProgress=true;
  let result;
  try {
    result=await resolveChoice(game,status,candidates);
  } catch (error) {
    game.turnInterrupted=true;
    throw error;
  } finally {
    game.turnInProgress=false;
  }
  game.onForceSave?.();
  return result;
}
