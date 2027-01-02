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
    var MAX_IMAGE_EDGE = 1600;
    var MAX_UPLOAD_BYTES = 1024 * 1024;
    var booted = false;
    var turnstileLoadPromise = null;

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

    function loadTurnstile() {
        if (window.turnstile) {
            patchTurnstileRender();
            return Promise.resolve(window.turnstile);
        }
        if (!turnstileLoadPromise) {
            turnstileLoadPromise = new Promise(function (resolve) {
                var settled = false;
                function finish() {
                    if (settled) return;
                    settled = true;
                    patchTurnstileRender();
                    resolve(window.turnstile || null);
                }

                var existing = document.querySelector('script[data-waline-turnstile]');
                if (existing) {
                    existing.addEventListener('load', finish);
                    existing.addEventListener('error', finish);
                    if (window.turnstile) finish();
                    return;
                }

                var script = document.createElement('script');
                script.src = TURNSTILE_SRC;
                // Turnstile 要求 api.js 不能带 async/defer，否则 turnstile.ready() 会报错
                script.async = false;
                script.setAttribute('data-waline-turnstile', '');
                script.addEventListener('load', finish);
                script.addEventListener('error', finish);
                document.head.appendChild(script);
            });
        }
        return turnstileLoadPromise;
    }

    function findUploadCaptchaTarget(file) {
        var editors = document.querySelectorAll('#waline textarea.wl-editor');
        if (file && file.name) {
            for (var i = 0; i < editors.length; i += 1) {
                if ((editors[i].value || '').indexOf(file.name) !== -1) {
                    var panel = editors[i].closest ? editors[i].closest('.wl-panel') : null;
                    if (panel) return panel;
                }
            }
        }
        var firstPanel = document.querySelector('#waline .wl-comment .wl-panel');
        if (firstPanel) return firstPanel;
        return document.getElementById('waline') || document.body;
    }

    // 上传接口和评论提交是两个独立请求：Turnstile token 单次有效不能复用，
    // 因此每次图片上传都会额外获取一个 action=upload 的 token 并在 Worker 侧校验。
    function getUploadTurnstileToken(sitekey, file) {
        if (!sitekey) return Promise.resolve('');
        return loadTurnstile().then(function (api) {
            if (!api || typeof api.render !== 'function') {
                throw new Error('Cloudflare Turnstile 未加载，请刷新页面重试');
            }
            return new Promise(function (resolve, reject) {
                // Turnstile 需要渲染到可见容器，并放在当前评论输入框面板内，避免悬浮在页面角落显得突兀
                var container = document.createElement('div');
                container.className = 'waline-upload-captcha';

                var label = document.createElement('div');
                label.className = 'waline-upload-captcha__label';
                label.textContent = 'Cloudflare Turnstile 校验中…';
                container.appendChild(label);

                var mount = document.createElement('div');
                mount.className = 'waline-upload-captcha__widget';
                container.appendChild(mount);
                findUploadCaptchaTarget(file).appendChild(container);

                var widgetId;
                var settled = false;
                var timer = setTimeout(function () {
                    fail(new Error('Cloudflare Turnstile 校验超时，请重试'));
                }, 30000);

                function cleanup() {
                    clearTimeout(timer);
                    if (widgetId !== undefined) {
                        try {
                            api.remove(widgetId);
                        } catch (e) {
                            // 忽略移除失败
                        }
                    }
                    if (container.parentNode) container.parentNode.removeChild(container);
                }

                function succeed(token) {
                    if (settled) return;
                    settled = true;
                    cleanup();
                    resolve(token);
                }

                function fail(error) {
                    if (settled) return;
                    settled = true;
                    cleanup();
                    reject(error);
                }

                try {
                    widgetId = api.render(mount, {
                        sitekey: sitekey,
                        action: 'upload',
                        size: 'compact',
                        callback: function (token) {
                            succeed(token);
                        },
                        'error-callback': function () {
                            fail(new Error('Cloudflare Turnstile 校验失败，请重试'));
                        },
                        'timeout-callback': function () {
                            fail(new Error('Cloudflare Turnstile 校验超时，请重试'));
                        }
                    });
                    if (settled && widgetId !== undefined) {
                        try {
                            api.remove(widgetId);
                        } catch (e) {
                            // 忽略移除失败
                        }
                    }
                } catch (e) {
                    fail(e instanceof Error ? e : new Error('人机验证渲染失败'));
                }
            });
        });
    }

    function loadImageElement(file) {
        return new Promise(function (resolve, reject) {
            var objectUrl = URL.createObjectURL(file);
            var image = new Image();
            image.onload = function () {
                URL.revokeObjectURL(objectUrl);
                resolve(image);
            };
            image.onerror = function () {
                URL.revokeObjectURL(objectUrl);
                reject(new Error('图片读取失败，请换一张图片'));
            };
            image.src = objectUrl;
        });
    }

    // 浏览器端压缩为 WebP：同时限制尺寸、去掉 EXIF，控制 KV 占用与单图体积
    function compressImage(file) {
        if (!file || !file.type || file.type.indexOf('image/') !== 0) {
            return Promise.reject(new Error('仅支持图片文件'));
        }
        if (file.size > 20 * 1024 * 1024) {
            return Promise.reject(new Error('图片过大，请选择 20MB 以内的图片'));
        }
        if (file.type === 'image/gif') {
            if (file.size > MAX_UPLOAD_BYTES) {
                return Promise.reject(new Error('GIF 图片不能超过 1MB'));
            }
            return Promise.resolve(file);
        }

        return loadImageElement(file).then(function (image) {
            var width = image.naturalWidth || image.width;
            var height = image.naturalHeight || image.height;
            if (!width || !height) throw new Error('图片读取失败，请换一张图片');

            var scale = Math.min(1, MAX_IMAGE_EDGE / width, MAX_IMAGE_EDGE / height);
            var canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(width * scale));
            canvas.height = Math.max(1, Math.round(height * scale));
            var context = canvas.getContext('2d');
            if (!context) throw new Error('图片压缩失败');
            context.drawImage(image, 0, 0, canvas.width, canvas.height);

            return new Promise(function (resolve, reject) {
                canvas.toBlob(function (blob) {
                    if (!blob) {
                        reject(new Error('图片压缩失败'));
                        return;
                    }
                    if (blob.size > MAX_UPLOAD_BYTES) {
                        reject(new Error('图片压缩后仍超过 1MB，请换一张小一点的图片'));
                        return;
                    }
                    resolve(blob);
                }, 'image/webp', 0.82);
            });
        });
    }

    // 评论正文图片点击放大（不含表情图片）；事件委托兼容动态渲染的评论和回复
    function setupCommentImageLightbox() {
        var root = document.getElementById('waline');
        if (!root || root.dataset.walineLightbox === '1') return;
        root.dataset.walineLightbox = '1';

        var overlay = null;
        var overlayImg = null;

        function onKeydown(event) {
            if (event.key === 'Escape') close();
        }

        function close() {
            if (!overlay) return;
            overlay.classList.remove('is-open');
            document.body.classList.remove('waline-lightbox-open');
            document.removeEventListener('keydown', onKeydown);
        }

        function open(src, alt) {
            if (!overlay) {
                overlay = document.createElement('div');
                overlay.className = 'waline-image-lightbox';
                overlay.setAttribute('role', 'dialog');
                overlay.setAttribute('aria-modal', 'true');
                overlay.setAttribute('aria-label', '查看大图');
                overlay.tabIndex = -1;

                overlayImg = document.createElement('img');
                overlayImg.className = 'waline-image-lightbox__img';
                overlayImg.alt = '';
                overlay.appendChild(overlayImg);

                overlay.addEventListener('click', function (event) {
                    if (event.target === overlay) close();
                });
                document.body.appendChild(overlay);
            }
            overlayImg.src = src;
            overlayImg.alt = alt || '';
            overlay.classList.add('is-open');
            document.body.classList.add('waline-lightbox-open');
            document.addEventListener('keydown', onKeydown);
            try {
                overlay.focus({ preventScroll: true });
            } catch (e) {
                // 忽略旧浏览器 focus 参数不支持
            }
        }

        root.addEventListener('click', function (event) {
            var target = event.target;
            if (!target || target.tagName !== 'IMG') return;
            if (!target.closest || !target.closest('.wl-content')) return;

            var src = target.getAttribute('src') || '';
            if (!src || src.indexOf('/assets/vendor/waline-emojis/') !== -1) return;
            if (target.closest('a')) return;

            event.preventDefault();
            open(target.currentSrc || target.src || src, target.alt);
        });
    }

    function createImageUploader(serverURL, turnstileKey) {
        return function (file) {
            return compressImage(file).then(function (blob) {
                return getUploadTurnstileToken(turnstileKey, file).then(function (token) {
                    var headers = { 'Content-Type': blob.type || 'application/octet-stream' };
                    if (token) headers['X-Turnstile-Token'] = token;
                    return fetch(serverURL + '/upload', {
                        method: 'POST',
                        headers: headers,
                        body: blob
                    }).then(function (response) {
                        return response.json().catch(function () {
                            return null;
                        }).then(function (data) {
                            if (!response.ok || !data || !data.url) {
                                throw new Error((data && data.error) || '图片上传失败，请稍后重试');
                            }
                            return data.url;
                        });
                    });
                });
            });
        };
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
                    ],
                    // 上传期间编辑框占位文案不写“上传中”，明确提示正在做 Turnstile 校验
                    locale: {
                        uploading: 'Cloudflare Turnstile 校验中'
                    },
                    // 评论发图上传到 Worker /upload（KV 存储），返回图片 URL；不再写 base64 到 D1
                    imageUploader: createImageUploader(serverURL, turnstileKey)
                };

                if (turnstileKey) {
                    options.turnstileKey = turnstileKey;
                }

                mod.init(options);
                setupCommentImageLightbox();

                // 提前加载 Turnstile 并打补丁，避免连续评论时旧 widget 未移除导致超时
                if (turnstileKey) {
                    loadTurnstile();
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
