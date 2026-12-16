const { origin } = getApp().globalData;

// Only pages of our own site may be opened (the business domain is ihuixue.com.cn).
function safe(url) {
  return typeof url === 'string' && url.startsWith(origin + '/') ? url : origin + '/';
}

// The first address carries ?wxcode= (a one-off wx.login code): the site exchanges it for the user's openid and signs
// in the code bound to this WeChat, or binds it when a code is activated (core/accounts.py). The site then reloads the
// page without wxcode, so shared links never carry it.
function withCode(url, code) {
  if (!code) return url;
  const [path, hash] = url.split('#');
  return path + (path.includes('?') ? '&' : '?') + 'wxcode=' + encodeURIComponent(code) + (hash ? '#' + hash : '');
}

Page({
  data: { url: '' },
  // The first page: with no ?url= it opens the 学习首页 (all three subjects, the chosen term).
  onLoad(options) {
    const target = safe(decodeURIComponent(options.url || ''));
    this.target = target;
    wx.login({
      timeout: 4000,
      success: res => this.setData({ url: withCode(target, res.code) }),
      fail: () => this.setData({ url: target }),
    });
  },
  // Sharing passes the page the user is on (e.g. an online PK room ?room=123456), so a classmate lands right in it.
  onShareAppMessage({ webViewUrl }) {
    return { title: '来和我一起练习吧', path: '/pages/web/web?url=' + encodeURIComponent(safe(webViewUrl || this.target)) };
  },
  onShareTimeline() {
    return { title: '语文 · 数学 · 英语 一起来练习', query: 'url=' + encodeURIComponent(this.target || origin + '/') };
  },
});
