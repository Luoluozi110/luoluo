import {routePreview} from '../engine/route-preview.js';

// 路线预览放在掷骰旁。仅用户主动展开，确认掷骰时关闭；展开点选时可联动棋盘格子高亮。
export class RoutePreview {
  constructor(root) {
    this.root = root;
    this.onSelect = null;
    root.innerHTML = `
      <button class="route-summary" aria-expanded="false" aria-controls="routeOptions" type="button">
        <span class="route-turn"></span><strong></strong><span class="route-toggle"></span>
      </button>
      <div id="routeOptions" hidden>
        <div class="route-options" role="group" aria-label="按骰子点数查看落点"></div>
        <div class="route-detail" role="status"></div>
      </div>`;
    this.button = root.querySelector('.route-summary');
    this.panel = root.querySelector('#routeOptions');
    this.options = root.querySelector('.route-options');
    this.detail = root.querySelector('.route-detail');
    this.toggleLabel = root.querySelector('.route-toggle');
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

  _syncToggleText() {
    if (!this.toggleLabel) return;
    if (!this.panel.hidden) {
      this.toggleLabel.textContent = '收起路线';
      return;
    }
    const planned = this.preview?.planned;
    this.toggleLabel.textContent = planned ? `已定 ${planned} 格` : '前方六格';
  }

  expand(on) {
    this.panel.hidden = !on;
    this.button.setAttribute('aria-expanded', String(on));
    this.root.classList.toggle('expanded', on);
    this._syncToggleText();
    if (on && this.preview) this.show(this.active || this.preview.choices[0].steps);
    else this.onSelect?.(null);
  }

  show(steps) {
    if (!this.preview) return;
    const item = this.preview.choices.find(x => x.steps === steps);
    if (!item) return;
    this.active = steps;
    for (const b of this.options.children) b.setAttribute('aria-pressed', String(+b.dataset.steps === steps));
    this.detail.textContent = `掷出 ${item.steps} 点 → ${item.name}（${item.hint}）`;
    if (!this.panel.hidden) this.onSelect?.(item);
  }

  update(board, state) {
    const data = routePreview(board, state);
    this.root.hidden = !data;
    if (!data) { this.preview = null; this.expand(false); return; }
    this.preview = data;
    const {next, planned, choices, turn} = data;
    this.root.querySelector('.route-turn').textContent = '第 ' + turn + ' 回';
    const text = next ? `距${next.exam} ${next.steps} 步` : '行棋中';
    const label = this.root.querySelector('strong');
    label.textContent = text;
    label.title = next ? `${next.name}（${next.exam}）还有 ${next.steps} 步` : text;
    this._syncToggleText();
    this.button.setAttribute('aria-label', '第 ' + turn + ' 回合，' + label.title + '，点击查看前方 1 到 6 步落点');
    this.options.replaceChildren(...choices.map(item => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.steps = String(item.steps);
      b.dataset.kind = item.type;
      b.textContent = item.symbol;
      const number = document.createElement('small');
      number.textContent = item.steps + '步';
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
