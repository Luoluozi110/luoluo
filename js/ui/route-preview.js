import {routePreview} from '../engine/route-preview.js';

// 路线预览放在掷骰旁。仅用户主动展开，确认掷骰时关闭。
export class RoutePreview {
  constructor(root) {
    this.root = root;
    root.innerHTML = `
      <button class="route-summary" aria-expanded="false" aria-controls="routeOptions" type="button">
        <span class="route-turn"></span><strong></strong><span class="route-toggle"></span>
      </button>
      <div id="routeOptions" hidden>
        <div class="route-options" role="group" aria-label="按骰面查看落点"></div>
        <div class="route-detail" role="status"></div>
      </div>`;
    this.button = root.querySelector('.route-summary');
    this.panel = root.querySelector('#routeOptions');
    this.options = root.querySelector('.route-options');
    this.detail = root.querySelector('.route-detail');
    this.button.addEventListener('click', () => this.expand(this.panel.hidden));
    root.addEventListener('keydown', e => {
      if (e.key !== 'Escape' || this.panel.hidden) return;
      e.preventDefault();
      this.expand(false);
      this.button.focus();
    });
    this.options.addEventListener('click', e => {
      const button = e.target.closest('[data-steps]');
      if (button) this.show(Number(button.dataset.steps));
    });
  }

  expand(on) {
    this.panel.hidden = !on;
    this.button.setAttribute('aria-expanded', String(on));
    this.root.classList.toggle('expanded',on);
    if (on) this.show(this.active || this.preview.choices[0].steps);
  }

  show(steps) {
    const item = this.preview.choices.find(x => x.steps === steps);
    if (!item) return;
    this.active = steps;
    for (const b of this.options.children) b.setAttribute('aria-pressed',String(+b.dataset.steps === steps));
    this.detail.textContent = item.name + ' · ' + item.hint;
  }

  update(board,state) {
    const data = routePreview(board,state);
    this.root.hidden = !data;
    if (!data) { this.preview = null; this.expand(false); return; }
    this.preview = data;
    const {next,planned,choices,turn} = data;
    this.root.querySelector('.route-turn').textContent = '第 ' + turn + ' 回';
    const text = next ? next.name + ' ' + next.steps + ' 步' : '行路中';
    const label = this.root.querySelector('strong');
    label.textContent = text;
    label.title = next ? next.exam + ' · ' + text : text;
    this.root.querySelector('.route-toggle').textContent = planned ? '定策 ' + planned + ' 格' : '前方六格';
    this.button.setAttribute('aria-label', '第 ' + turn + ' 回合，' + label.title + '，查看可达落点');
    this.options.replaceChildren(...choices.map(item => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.steps = String(item.steps);
      b.dataset.kind = item.type;
      b.textContent = item.symbol;
      const number = document.createElement('small');
      number.textContent = item.steps;
      b.append(number);
      b.setAttribute('aria-label', item.steps + ' 步，' + item.name + '，' + item.hint);
      return b;
    }));
    this.active = planned || choices[0].steps;
    this.show(this.active);
  }

  enable(enabled) {
    this.button.disabled = !enabled;
    if (!enabled) this.expand(false);
  }
}
