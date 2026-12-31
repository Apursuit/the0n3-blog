/**
 * Waline 管理后台主题切换
 * 支持跟随系统深浅色（auto）和手动切换，偏好保存在 waline 域名的 localStorage。
 */
(function () {
    'use strict';

    var KEY = 'waline-admin-theme';
    var root = document.documentElement;
    var media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

    function savedTheme() {
        try {
            var value = window.localStorage.getItem(KEY);
            return value === 'dark' || value === 'light' ? value : '';
        } catch (e) {
            return '';
        }
    }

    function resolve(theme) {
        if (theme === 'dark' || theme === 'light') return theme;
        return media && media.matches ? 'dark' : 'light';
    }

    function apply(theme) {
        var actual = resolve(theme);
        root.setAttribute('data-wa-theme', actual);
        root.style.colorScheme = actual;

        var button = document.getElementById('wa-theme-toggle');
        if (button) {
            button.textContent = actual === 'dark' ? '浅色主题' : '深色主题';
            button.setAttribute('aria-pressed', actual === 'dark' ? 'true' : 'false');
        }
    }

    function createToggle() {
        if (!document.body || document.getElementById('wa-theme-toggle')) return;

        var button = document.createElement('button');
        button.id = 'wa-theme-toggle';
        button.type = 'button';
        button.className = 'wa-theme-toggle';
        button.title = '切换管理后台主题';
        button.addEventListener('click', function () {
            var next = root.getAttribute('data-wa-theme') === 'dark' ? 'light' : 'dark';
            try {
                window.localStorage.setItem(KEY, next);
            } catch (e) {
                // 隐私模式等场景忽略写入失败
            }
            apply(next);
        });
        document.body.appendChild(button);
        apply(savedTheme() || 'auto');
    }

    // 尽早写入 data-wa-theme，避免首屏闪白/闪黑
    apply(savedTheme() || 'auto');

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', createToggle);
    } else {
        createToggle();
    }

    if (media) {
        var onChange = function () {
            if (!savedTheme()) apply('auto');
        };
        if (media.addEventListener) media.addEventListener('change', onChange);
        else if (media.addListener) media.addListener(onChange);
    }
})();
