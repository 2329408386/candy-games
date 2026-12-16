// The mini program opens straight into the site's 学习首页 (pages/web is the first page). This page is kept only so
// links shared from older versions (/pages/index/index) still work: it hands over to the home page.
Page({
  onLoad() {
    wx.reLaunch({ url: '/pages/web/web' });
  },
});
