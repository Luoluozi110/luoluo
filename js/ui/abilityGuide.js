/** 修习面板操作说明与定位：只移动视线和焦点，不代替玩家选择或消费。 */
export function mountAbilityGuide(box) {
  const doc = box.ownerDocument;
  if (!doc.querySelector('[data-ability-guide-style]')) {
    const link = doc.createElement('link');
    link.rel = 'stylesheet';
    link.href = new URL('../../css/ability-guide.css', import.meta.url).href;
    link.dataset.abilityGuideStyle = '';
    doc.head.append(link);
  }
  box.querySelector('.ability-guide')?.remove();
  const body = box.querySelector('.ability-body') || box;
  const sections = [
    {
      selector: '[data-focus]', title: '研修方向 · 下阶段生效',
      text: '点选方向后自动保存，进入下一阶段才开始切换，当前阶段已有进度不会清零。最少保留 1 项，最多选满研修位上限。'
    },
    {
      selector: '[data-insight]', title: '分配心得 · 立即加属性',
      text: '点想提升的属性，会立即扣除心得并把属性 +1。按钮变灰说明心得还不够，打完论战攒够再来点。'
    },
    {
      selector: '[data-strategy-plan]', title: '行文章法 · 下阶段自动发动',
      text: '选好下阶段要用的章法后自动保存。进入下阶段后，满足条件且构思足够时会自动触发，不用在论战里手动点。'
    },
    {
      selector: '[data-manuscript]', title: '使用稿页 · 点击即生效',
      text: '成稿进度攒满会自动变成稿页：润色可减免首枚追加骰灵感，刊行立即回灵感，定卷加终局总评。变灰时可在按钮下方查看原因。'
    },
    {
      selector: '[data-talent-conversion]', title: '流派问心 · 看清花费与概率',
      text: '花流派专属资源抽取一次文心三选一机会，并非每次必出（未抽中也会扣资源），本局与每阶段都有次数限制。'
    }
  ].filter(item => box.querySelector(item.selector));
  if (!sections.length) return;
  const guide = doc.createElement('details');
  guide.className = 'ability-guide';
  guide.open = box.dataset.abilityGuideOpen !== 'false';
  const summary = doc.createElement('summary');
  summary.textContent = '本页怎么操作（点此收起或展开）';
  guide.append(summary);
  guide.addEventListener('toggle', () => { if (guide.isConnected) box.dataset.abilityGuideOpen = String(guide.open); });
  for (const item of sections) {
    const row = doc.createElement('section');
    const title = doc.createElement('b');
    title.textContent = item.title;
    const text = doc.createElement('p');
    text.textContent = item.text;
    const jump = doc.createElement('button');
    jump.type = 'button';
    jump.className = 'ability-guide-jump';
    jump.textContent = '↓ 跳到对应操作区';
    jump.setAttribute('aria-label', `定位：${item.title}`);
    jump.addEventListener('click', () => {
      box.querySelectorAll('.ability-guide-target').forEach(el => el.classList.remove('ability-guide-target'));
      box.querySelectorAll('.ability-guide-arrow').forEach(el => el.remove());
      const targets = [...box.querySelectorAll(item.selector)];
      const target = targets.find(el => !el.disabled) || targets[0];
      const arrow = doc.createElement('p');
      arrow.className = 'ability-guide-arrow';
      arrow.textContent = target.disabled ? '↓ 操作区在此；当前不可用，请先看按钮上的资源或次数要求。' : '↓ 操作区在此；请按需要点击，定位不会替你扣费。';
      arrow.setAttribute('role', 'status');
      arrow.tabIndex = -1;
      target.before(arrow);
      target.classList.add('ability-guide-target');
      arrow.scrollIntoView?.({ block: 'center', behavior: 'instant' });
      arrow.focus({ preventScroll: true });
    });
    row.append(title, text, jump);
    guide.append(row);
  }
  body.prepend(guide);
}
