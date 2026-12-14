const { origin } = getApp().globalData;

Page({
  data: {
    subjects: [
      { path: '/', name: '语文', emoji: '📖', note: '识字、词语、古诗、阅读' },
      { path: '/math/', name: '数学', emoji: '✏️', note: '口算、单位、图形、应用题' },
      { path: '/english/', name: '英语', emoji: '🔤', note: '听音、情景、字母、读句子' },
    ],
  },
  open(e) {
    const url = origin + e.currentTarget.dataset.path;
    wx.navigateTo({ url: '/pages/web/web?url=' + encodeURIComponent(url) });
  },
  onShareAppMessage() {
    return { title: '语文 · 数学 · 英语 一起来练习', path: '/pages/index/index' };
  },
  onShareTimeline() {
    return { title: '语文 · 数学 · 英语 一起来练习' };
  },
});
