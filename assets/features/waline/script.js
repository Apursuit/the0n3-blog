/**
 * Waline 评论区加载与初始化
 *
 * - 只在文章页出现 [data-waline-root] 时启用，其他页面不加载客户端资源；
 * - 客户端 JS/CSS 自托管在 /assets/vendor/waline/3.18.0/，不依赖外部 CDN；
 * - 评论区进入视口附近后再动态加载客户端（约 100KB gzip），加载失败时在容器内提示；
 * - 主题通过 dark: 'html[data-theme="dark"]' 交给 Waline 注入的 CSS 选择器跟随站点；
 * - 匿名评论：login=enable 时无需登录即可评论，requiredMeta 仅要求昵称（邮箱可选填）；
 * - 评论审核、反垃圾与频率限制由服务端环境变量控制，前端只负责透传 Turnstile Site Key。
 */
(function () {
    'use strict';

    // 升级客户端时同步修改此处版本号，并替换 assets/vendor/waline/<版本>/ 下的文件
    var VERSION = '3.18.0';
    var VENDOR_BASE = '/assets/vendor/waline/' + VERSION + '/';
    var STYLE_HREF = VENDOR_BASE + 'waline.css';
    var SCRIPT_HREF = VENDOR_BASE + 'waline.js';
    var TURNSTILE_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js';
    var booted = false;

    // Waline 3.18 每次提交都会对同一个容器重新调用 turnstile.render，但不移除旧组件，
    // 导致第二次评论时 Turnstile 无法渲染并在 10 秒后超时。这里在每次 render 前移除旧 widget。
    function patchTurnstileRender() {
        var api = window.turnstile;
        if (!api || typeof api.render !== 'function' || api.__walineResetPatch) return;

        var originalRender = api.render;
        var widgets = new WeakMap();

        try {
            api.render = function (container, options) {
                if (container && typeof container === 'object' && widgets.has(container)) {
                    try {
                        api.remove(widgets.get(container));
                    } catch (e) {
                        // 旧 widget 已失效时忽略
                    }
                    widgets.delete(container);
                }

                var widgetId = originalRender.call(api, container, options);
                if (container && typeof container === 'object') {
                    widgets.set(container, widgetId);
                }
                return widgetId;
            };
            api.__walineResetPatch = true;
        } catch (e) {
            // 无法改写时保持原行为
        }
    }

    function ensureTurnstilePatch() {
        if (window.turnstile) {
            patchTurnstileRender();
            return;
        }
        if (document.querySelector('script[data-waline-turnstile]')) return;

        var script = document.createElement('script');
        script.src = TURNSTILE_SRC;
        // Turnstile 要求 api.js 不能带 async/defer，否则 turnstile.ready() 会报错
        script.async = false;
        script.setAttribute('data-waline-turnstile', '');
        script.addEventListener('load', patchTurnstileRender);
        document.head.appendChild(script);
    }

    function ensureStylesheet() {
        if (document.querySelector('link[data-waline-style]')) return;

        var link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = STYLE_HREF;
        link.setAttribute('data-waline-style', '');
        document.head.appendChild(link);
    }

    function showLoadError() {
        var target = document.getElementById('waline');
        if (target && !target.childElementCount) {
            target.textContent = '评论加载失败，请刷新页面重试。';
        }
    }

    function load(root) {
        if (booted) return;
        booted = true;

        var serverURL = (root.dataset.serverUrl || '').replace(/\/+$/, '');
        if (!serverURL) return;

        var lang = root.dataset.lang || 'zh-CN';
        var login = root.dataset.login || 'enable';
        var turnstileKey = root.dataset.turnstileKey || '';

        ensureStylesheet();

        // waline.js 是 ESM 构建，用动态 import 按需加载，避免阻塞首屏
        import(SCRIPT_HREF)
            .then(function (mod) {
                if (!mod || typeof mod.init !== 'function') {
                    throw new Error('Waline init 未找到');
                }

                var options = {
                    el: '#waline',
                    serverURL: serverURL,
                    path: window.location.pathname,
                    lang: lang,
                    dark: 'html[data-theme="dark"]',
                    login: login,
                    meta: ['nick', 'mail', 'link'],
                    // 邮箱不强制：访客可匿名只填昵称；填邮箱才会生成对应头像/用于通知
                    requiredMeta: ['nick'],
                    pageSize: 10,
                    commentSorting: 'latest',
                    // v3.18 的 init 默认不渲染评论/不统计浏览量，这里显式只开启评论列表
                    comment: true,
                    pageview: false,
                    // 自托管 QQ、哔哩哔哩表情预设（来源 @waline/emojis@1.4.0），避免请求 unpkg
                    emoji: [
                        '/assets/vendor/waline-emojis/1.4.0/qq',
                        '/assets/vendor/waline-emojis/1.4.0/bilibili'
                    ]
                };

                if (turnstileKey) {
                    options.turnstileKey = turnstileKey;
                }

                mod.init(options);

                // 提前加载 Turnstile 并打补丁，避免连续评论时旧 widget 未移除导致超时
                if (turnstileKey) {
                    ensureTurnstilePatch();
                }
            })
            .catch(function (error) {
                booted = false;
                if (window.console && console.error) {
                    console.error('[waline] 加载失败', error);
                }
                showLoadError();
            });
    }

    function start(root) {
        if ('IntersectionObserver' in window) {
            var observer = new IntersectionObserver(function (entries) {
                entries.forEach(function (entry) {
                    if (!entry.isIntersecting) return;
                    observer.disconnect();
                    load(root);
                });
            }, { rootMargin: '300px 0px' });
            observer.observe(root);
        } else {
            load(root);
        }
    }

    function init() {
        var root = document.querySelector('[data-waline-root]');
        if (!root || root.dataset.walineReady === '1') return;
        root.dataset.walineReady = '1';
        start(root);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
