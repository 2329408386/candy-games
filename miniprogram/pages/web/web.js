const { origin } = getApp().globalData;

// Only pages of our own site may be opened (the business domain is ihuixue.com.cn).
function safe(url) {
  return typeof url === 'string' && url.startsWith(origin + '/') ? url : origin + '/';
}

Page({
  data: { url: '' },
  onLoad(options) {
    this.setData({ url: safe(decodeURIComponent(options.url || '')) });
  },
  // Sharing passes the page the user is on (e.g. an online PK room ?room=123456), so a classmate lands right in it.
  onShareAppMessage({ webViewUrl }) {
    return { title: '来和我一起练习吧', path: '/pages/web/web?url=' + encodeURIComponent(safe(webViewUrl || this.data.url)) };
  },
  onShareTimeline() {
    return { title: '语文 · 数学 · 英语 一起来练习', query: 'url=' + encodeURIComponent(this.data.url) };
  },
});
