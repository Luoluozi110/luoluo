import { getAlbumView, toggleLoadout, chooseBranch } from './album-state.js';
import { confirmAction } from './navigation.js';

export const cardPicker = {
  refresh() {
    const view = getAlbumView();
    this.setData({ ...view, cards: view.cards.sort((a,b) => Number(b.unlocked) - Number(a.unlocked)) });
  },
  toggleCard(e) {
    const id = e.currentTarget.dataset.id;
    const card = this.data.cards.find(c => c.id === id);
    if (!card?.unlocked) return this.toggleDetail(e);
    const res = toggleLoadout(id);
    if (!res.ok) return wx.showToast({title:res.reason, icon:'none'});
    this.setData({ expandedId:res.selected.includes(id) ? id : '' });
    this.refresh();
  },
  toggleDetail(e) {
    const id = e.currentTarget.dataset.id;
    this.setData({ expandedId: this.data.expandedId === id ? '' : id });
  },
  pickBranch(e) {
    const { id, branch } = e.currentTarget.dataset;
    const card = this.data.cards.find(c => c.id === id);
    const path = card?.branches.find(b => b.id === branch);
    if (!card?.unlocked || !path || card.branchLocked || !path.reachable) return;
    confirmAction('确定成长路线？', '「' + card.name + '」将沿「' + path.name + '」成长。选定后不能更换。', '确定路线', () => {
      const res = chooseBranch(id, branch);
      if (!res.ok) wx.showToast({title:res.reason,icon:'none'});
      this.refresh();
    });
  },
};
