<?php

return [
    'title' => 'the0n3',
    'author' => 'the0n3',
    # Sitemap 使用此域名作为站点根地址
    'url' => 'https://the0n3.top',
    'description' => 'the0n3 的个人博客：专注 Linux安全、 Web 安全、CTF 赛题解析与工程实践，基于 Markdown 的极简静态站点。',
    'canonical' => 'https://the0n3.top',
    'og_image' => 'https://the0n3.top/images/og-default.png',
    'og_locale' => 'zh_CN',
    'nav' => [
        ['label' => '首页', 'url' => '/', 'order' => 10],
        ['label' => '归档', 'url' => '/archives/', 'order' => 20],
        ['label' => '分类', 'url' => '/categories/', 'order' => 30],
        ['label' => '标签', 'url' => '/tags/', 'order' => 40],
        ['label' => '开往', 'url' => 'https://www.travellings.cn/go.html', 'order' => 70],
    ],
    # Waline 评论系统（客户端自托管在 assets/vendor/waline/）
    # 评论审核、反垃圾和频率限制由服务端环境变量控制：
    # 更多配置在 assets/features/waline/script
    'waline' => [
        'enabled' => true,
        # Worker 根地址
        'server_url' => 'https://waline.the0n3.top',
        'lang' => 'zh-CN',
        # 匿名评论：'enable' 显示可选登录入口但仍允许匿名；'disable' 完全隐藏登录；不要设为 'force'
        'login' => 'enable',
        # 可选：Cloudflare Turnstile 前端 Site Key，需与服务端 TURNSTILE_KEY 一致；留空则不启用前端人机验证
        'turnstile_key' => '0x4AAAAAAHKsRP0PukMC7yO0',
    ],
];
