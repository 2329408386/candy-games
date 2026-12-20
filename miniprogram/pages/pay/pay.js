// The web page cannot pay by itself (a web-view has no wx.requestPayment): core/templates/buy.html places the order
// and opens this page with wx.requestPayment's arguments; the web page sees the result when it is shown again.
// ?copy=<text> instead puts text on the clipboard (the iOS notice's 复制网址), which a web-view cannot do reliably.
const back = () => setTimeout(() => wx.navigateBack({ fail: () => wx.reLaunch({ url: '/pages/web/web' }) }), 600);

Page({
  data: { text: '正在打开微信支付…' },
  onLoad(o) {
    const get = k => decodeURIComponent(o[k] || '');
    if (o.copy) {
      wx.setClipboardData({ data: get('copy'), complete: back });
      return;
    }
    wx.requestPayment({
      timeStamp: get('timeStamp'),
      nonceStr: get('nonceStr'),
      package: get('package'),
      signType: get('signType') || 'RSA',
      paySign: get('paySign'),
      success: () => { this.setData({ text: '支付成功，正在开通…' }); back(); },
      fail: e => {
        const cancel = /cancel/.test((e && e.errMsg) || '');
        this.setData({ text: cancel ? '已取消支付' : '支付没有完成，请稍后再试' });
        back();
      },
    });
  },
});
