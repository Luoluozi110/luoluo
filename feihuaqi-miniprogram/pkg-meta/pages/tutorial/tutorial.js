Page({
  data: {},
  onLoad() {},
  startGame() {
    wx.navigateTo({ url: '/pages/school/school' });
  },
  back() {
    wx.navigateBack();
  },
});
