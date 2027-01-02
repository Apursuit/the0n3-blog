document.addEventListener('DOMContentLoaded', () => {
    const backToTop = document.getElementById('backToTop');
    if (!backToTop) return;

    const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const isPostPage = !!document.querySelector('main.markdown-body article');
    if (!isPostPage) {
        backToTop.classList.remove('is-visible');
        return;
    }

    const tocContainer = document.querySelector('.post-toc .toc-list');
    const tocRoot = document.querySelector('.post-toc');
    const article = document.querySelector('article.post-content');
    if (tocContainer && tocRoot && article) {
        const headings = article.querySelectorAll('h2, h3');
        const used = new Map();

        const slugify = (text) => {
            return text
                .trim()
                .toLowerCase()
                .replace(/[^\w\u4e00-\u9fa5]+/g, '-')
                .replace(/^-+|-+$/g, '');
        };

        const items = [];
        headings.forEach((heading) => {
            if (!heading.id) {
                const baseText = heading.textContent || 'section';
                const base = slugify(baseText) || 'section';
                const count = (used.get(base) || 0) + 1;
                used.set(base, count);
                heading.id = count === 1 ? base : `${base}-${count}`;
            }

            const link = document.createElement('a');
            link.href = `#${heading.id}`;
            link.textContent = heading.textContent || '';
            link.className = heading.tagName.toLowerCase() === 'h3' ? 'toc-link toc-link-sub' : 'toc-link';
            items.push(link);
        });

        tocContainer.textContent = '';
        if (items.length === 0) {
            tocRoot.classList.add('is-empty');
        } else {
            items.forEach((link) => tocContainer.appendChild(link));
        }

        tocContainer.addEventListener('click', (event) => {
            const target = event.target;
            if (target && target.tagName === 'A' && target.hash) {
                // .hash 返回 URL 编码片段（中文 id 如 %E6%B5%81...），需解码后定位元素
                let id = target.hash.slice(1);
                try {
                    id = decodeURIComponent(id);
                } catch (e) {
                    id = target.hash.slice(1);
                }
                const el = document.getElementById(id);
                if (el) {
                    event.preventDefault();
                    try {
                        el.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' });
                    } catch (e) {
                        el.scrollIntoView(true);
                    }
                    history.pushState(null, '', target.hash);
                }
            }
        });

        // 给正文 h2 补一个原生锚点：只负责 #id 跳转，不涉及点击复制。
        // 放在目录构造之后，避免锚点内容影响已生成的目录文本；选择器限定 .post-body，
        // 与 site.css 的样式作用域保持一致，不影响文章页以外的 h2。
        article.querySelectorAll('.post-body h2').forEach((heading) => {
            if (!heading.id) return;

            const anchor = document.createElement('a');
            anchor.className = 'heading-anchor';
            anchor.href = `#${heading.id}`;
            anchor.setAttribute('aria-label', `跳转到「${(heading.textContent || '').trim()}」`);
            heading.appendChild(anchor);
        });
    }

    const threshold = 360;
    let ticking = false;
    let lastVisible = false;

    function update() {
        ticking = false;
        const shouldShow = window.scrollY > threshold;
        if (shouldShow !== lastVisible) {
            backToTop.classList.toggle('is-visible', shouldShow);
            lastVisible = shouldShow;
        }
    }

    window.addEventListener('scroll', () => {
        if (ticking) return;
        ticking = true;
        window.requestAnimationFrame(update);
    }, { passive: true });

    update();

    backToTop.addEventListener('click', () => {
        try {
            window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
        } catch (e) {
            window.scrollTo(0, 0);
        }
    });
});
