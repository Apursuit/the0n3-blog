(function () {
  // 尊重 DNT / GPC：用户明确表示不要被追踪，则完全不上报
  if (
    navigator.doNotTrack === '1' ||
    window.doNotTrack === '1' ||
    navigator.globalPrivacyControl === true
  ) {
    return;
  }

  var ENDPOINT = atob('aHR0cHM6Ly9ibG9nLXN0YXRzLnRoZTBuMy50b3AvYXBpL3B2');
  var COOKIE = 'bs_vid';
  var THIRTY_DAYS = 2592000;

  function getCookie(name) {
    var m = document.cookie.match('(?:^|; )' + name + '=([^;]*)');
    if (!m) return '';
    try { return decodeURIComponent(m[1]); } catch (e) { return ''; }
  }
  var vid = getCookie(COOKIE);
  if (!vid) {
    vid = 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }
  document.cookie = COOKIE + '=' + encodeURIComponent(vid) +
    '; max-age=' + THIRTY_DAYS + '; path=/; SameSite=Lax' +
    (location.protocol === 'https:' ? '; Secure' : '');

  var refHost = '';
  if (document.referrer) {
    try { refHost = new URL(document.referrer).hostname; } catch (e) { refHost = ''; }
  }

  var tz = '';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { tz = ''; }

  var data = {
    vid: vid,
    path: location.pathname,
    title: document.title,
    refHost: refHost,
    lang: navigator.language || '',
    tz: tz
  };

  var payload = new Blob([JSON.stringify(data)], { type: 'text/plain;charset=UTF-8' });
  var sent = false;
  if (navigator.sendBeacon) {
    try { sent = navigator.sendBeacon(ENDPOINT, payload); } catch (e) { sent = false; }
  }
  if (!sent && window.fetch) {
    fetch(ENDPOINT, { method: 'POST', body: payload, mode: 'cors', keepalive: true });
  }
})();