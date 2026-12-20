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
  // Scanning the code on a computer's 微信扫码登录 page (core/wxlogin.py) opens this page with ?scene=l<token>.
  onLoad(options) {
    const scene = /^l([\w-]{16,40})$/.exec(decodeURIComponent(options.scene || ''));
    const target = scene ? origin + '/wxlogin/scan?t=' + scene[1] : safe(decodeURIComponent(options.url || ''));
    this.target = target;
    wx.login({
      timeout: 4000,
      success: res => this.setData({ url: withCode(target, res.code) }),
      fail: () => this.setData({ url: target }),
    });
  },
  // An online PK room tells us its link and a title (shared-static/pk/pk-core.js shareInMiniProgram). WeChat hands
  // such messages over only when the page is shared (or left), so a share may have to wait a moment for it.
  onMessage(e) {
    const list = (e.detail && e.detail.data) || [];
    const last = list[list.length - 1];
    if (last && typeof last.url === 'string') {
      this.room = { url: safe(last.url), title: String(last.title || '来和我联网PK') };
      if (this.waiting) this.waiting(this.card(this.room.url, this.room.title));
    }
  },
  card(url, title) {
    return { title, path: '/pages/web/web?url=' + encodeURIComponent(url) };
  },
  // Sharing passes the page the user is on (e.g. an online PK room ?room=123456), so a friend lands right in it.
  onShareAppMessage({ webViewUrl }) {
    const url = safe(webViewUrl || this.target);
    const code = /[?&]room=(\d{6})/.exec(url);
    if (this.room && (!code || this.room.url.includes('room=' + code[1]))) return this.card(this.room.url, this.room.title);
    const fallback = this.card(url, code ? `来和我联网PK，房间号 ${code[1]}` : '来和我一起练习吧');
    // The room's message may arrive just after this call: then it fills in the card (WeChat waits up to 3 s).
    return Object.assign(fallback, { promise: new Promise(resolve => (this.waiting = resolve)) });
  },
  onShareTimeline() {
    return { title: '语文 · 数学 · 英语 一起来练习', query: 'url=' + encodeURIComponent(this.target || origin + '/') };
  },
});
