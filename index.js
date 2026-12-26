// 简约选择 · SillyTavern 前端扩展
// 把酒馆里那些系统自带的大下拉框（API 连接配置、模型、预设、世界书、UI 主题……）换成白色的简约选择页：顶部能搜名字，点一下就选上。
// 只换「样子」：选完还是交给酒馆原来的下拉框，和手动选一模一样。
(() => {
    const MODULE = 'simplePicker';
    const MIN = 5; // 选项少于这个数的小下拉框不管
    const ctx = () => { try { return SillyTavern.getContext(); } catch (e) { return {}; } };
    const S = () => { const all = ctx().extensionSettings || {}; if (!all[MODULE] || typeof all[MODULE] !== 'object') all[MODULE] = { on: true }; return all[MODULE]; };
    const save = () => { try { ctx().saveSettingsDebounced(); } catch (e) { } };
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

    // 哪些下拉框换掉：单选、看得见、选项够多、不在聊天消息里、不是 select2（那个自己有搜索）
    function wanted(sel) {
        if (!(sel instanceof HTMLSelectElement) || sel.multiple || sel.disabled) return false;
        if (sel.classList.contains('select2-hidden-accessible')) return false;
        if (sel.closest('#chat, #sp_root, .sp-skip')) return false;
        return sel.options.length >= MIN;
    }
    // 下拉框的名字：前面的标题 / label / title
    function labelOf(sel) {
        if (sel.id) { const l = document.querySelector(`label[for="${CSS.escape(sel.id)}"]`); if (l?.textContent.trim()) return l.textContent.trim(); }
        const t = sel.getAttribute('title') || sel.getAttribute('aria-label'); if (t) return t.trim();
        let p = sel.previousElementSibling;
        for (let i = 0; p && i < 3; i++, p = p.previousElementSibling) { const tx = p.textContent?.trim(); if (tx && tx.length < 30) return tx; }
        let up = sel.parentElement;
        for (let i = 0; up && i < 3; i++, up = up.parentElement) {
            const h = up.querySelector(':scope > h3, :scope > h4, :scope > label, :scope > .standoutHeader, :scope > span, :scope > b, :scope > small');
            const tx = h && !h.contains(sel) ? h.textContent.trim() : '';
            if (tx && tx.length < 30) return tx;
        }
        return '选择';
    }

    /* ---------- 拦住系统下拉框 ---------- */
    // 手机上系统下拉框在按下时就会弹出来，所以在按下那一刻就拦
    let lastOpen = 0;
    function intercept(e) {
        if (!S().on) return;
        const sel = e.target instanceof HTMLSelectElement ? e.target : (e.target?.tagName === 'OPTION' ? e.target.closest('select') : null);
        if (!sel || !wanted(sel)) return;
        e.preventDefault(); e.stopPropagation();
        if (e.type === 'click' || e.type === 'pointerup' || e.type === 'touchend' || e.type === 'keydown') {
            if (Date.now() - lastOpen < 400) return;
            lastOpen = Date.now(); sel.blur(); open(sel);
        }
    }
    function onKey(e) { if ((e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') && e.target?.tagName === 'SELECT') intercept(e); }

    /* ---------- 选择页 ---------- */
    let root = null, cur = null, pushed = false, openedAt = 0;
    const IC = {
        search: '<svg viewBox="0 0 24 24" width="18" height="18"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4-4"/></svg>',
        x: '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>',
        ok: '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
        clr: '<svg viewBox="0 0 24 24" width="14" height="14"><path d="M7 7l10 10M17 7L7 17"/></svg>',
    };
    function items(sel) {
        const out = [];
        for (const el of sel.children) {
            if (el.tagName === 'OPTGROUP') {
                const opts = [...el.children].filter(o => o.tagName === 'OPTION' && !o.hidden);
                if (opts.length) out.push({ group: el.label || '' });
                opts.forEach(o => out.push({ o }));
            } else if (el.tagName === 'OPTION' && !el.hidden) out.push({ o: el });
        }
        return out;
    }
    function open(sel) {
        close(true);
        cur = sel;
        root = document.createElement('div'); root.id = 'sp_root';
        root.innerHTML = `<div class="sp-mask"></div><div class="sp-sheet" role="dialog">
<div class="sp-grab"></div>
<div class="sp-hd"><div class="sp-name">${esc(labelOf(sel))}</div><div class="sp-n"></div><button type="button" class="sp-close" aria-label="关闭">${IC.x}</button></div>
<div class="sp-find">${IC.search}<input type="text" class="sp-q" placeholder="搜索名字" autocomplete="off" enterkeyhint="search"><button type="button" class="sp-clr" aria-label="清空">${IC.clr}</button></div>
<div class="sp-list"></div></div>`;
        document.body.appendChild(root);
        // 1.0.2：酒馆在 <html> 上监听 touchstart / mousedown，只要按下的地方不在打开的面板里，就把面板（API 连接、预设……）关掉。
        // 选择页挂在面板外面，所以手指一碰选择页（包括手机在打开后补发的那一下 mousedown），API 面板就被关了、退回聊天页。
        // 这里让选择页里的按下事件到此为止，不再往上传给酒馆。
        ['touchstart', 'mousedown', 'pointerdown'].forEach(t => root.addEventListener(t, e => e.stopPropagation()));
        openedAt = Date.now();
        document.documentElement.classList.add('sp-lock');
        render('');
        void root.offsetHeight; requestAnimationFrame(() => root?.classList.add('in'));
        const q = root.querySelector('.sp-q');
        q.addEventListener('input', () => { root.classList.toggle('has-q', !!q.value); render(q.value); });
        root.querySelector('.sp-clr').addEventListener('click', () => { q.value = ''; root.classList.remove('has-q'); render(''); q.focus(); });
        root.querySelector('.sp-close').addEventListener('click', () => close());
        root.querySelector('.sp-mask').addEventListener('click', () => { if (Date.now() - openedAt < 450) return; close(); });
        root.querySelector('.sp-list').addEventListener('click', e => { if (Date.now() - openedAt < 450) return; /* 打开那一下手机补发的点击不算选择 */ const r = e.target.closest('.sp-row'); if (r) pick(Number(r.dataset.i)); });
        dragClose(root.querySelector('.sp-grab'), root.querySelector('.sp-sheet'));
        // 1.0.1：不再动浏览器历史（酒馆把「返回」当成关掉面板，会把你从 API 连接等页面弹回去），也不用 scrollIntoView（会把后面的页面一起滚走）
        // 只在选择页自己的列表里滚到当前选中的那一个
        const L = root.querySelector('.sp-list'), on = root.querySelector('.sp-row.on');
        if (L && on) L.scrollTop = Math.max(0, on.offsetTop - L.offsetTop - (L.clientHeight - on.offsetHeight) / 2);
    }
    let list = [];
    function render(qs) {
        if (!root || !cur) return;
        const q = qs.trim().toLowerCase();
        const all = items(cur);
        list = all.filter(x => x.o).map(x => x.o);
        let html = '', n = 0, pendingGroup = null;
        for (const x of all) {
            if (x.group !== undefined) { pendingGroup = x.group; continue; }
            const t = (x.o.textContent || x.o.value || '').trim() || '（空）';
            if (q && !t.toLowerCase().includes(q) && !String(x.o.value).toLowerCase().includes(q)) continue;
            if (pendingGroup !== null) { if (pendingGroup) html += `<div class="sp-grp">${esc(pendingGroup)}</div>`; pendingGroup = null; }
            const i = list.indexOf(x.o); const on = x.o.selected;
            html += `<div class="sp-row${on ? ' on' : ''}${x.o.disabled ? ' off' : ''}" data-i="${i}"><span class="sp-t">${hl(t, q)}</span><span class="sp-ok">${on ? IC.ok : ''}</span></div>`;
            n++;
        }
        root.querySelector('.sp-list').innerHTML = html || '<div class="sp-empty">没有找到</div>';
        root.querySelector('.sp-n').textContent = q ? `${n} / ${list.length}` : `${list.length} 个`;
    }
    function hl(t, q) {
        if (!q) return esc(t);
        const i = t.toLowerCase().indexOf(q); if (i < 0) return esc(t);
        return esc(t.slice(0, i)) + '<mark>' + esc(t.slice(i, i + q.length)) + '</mark>' + esc(t.slice(i + q.length));
    }
    function pick(i) {
        const o = list[i]; const sel = cur; if (!o || !sel || o.disabled) return;
        close();
        if (sel.value === o.value && o.selected) return;
        sel.value = o.value; o.selected = true;
        sel.dispatchEvent(new Event('input', { bubbles: true }));
        sel.dispatchEvent(new Event('change', { bubbles: true }));
    }
    function close(silent) {
        if (!root) return;
        const r = root; root = null; cur = null;
        document.documentElement.classList.remove('sp-lock');
        r.classList.remove('in'); setTimeout(() => r.remove(), 450); /* 多留一会儿接住关闭时手机补发的按下，免得落到下面把面板关掉 */
        pushed = false;
    }
    window.addEventListener('popstate', () => { if (root) close(true); });
    document.addEventListener('keydown', e => { if (root && e.key === 'Escape') close(); }, true);
    // 按住顶部小横条往下拖关闭
    function dragClose(h, sheet) {
        let y0 = null;
        h.addEventListener('touchstart', e => { y0 = e.touches[0].clientY; }, { passive: true });
        h.addEventListener('touchmove', e => { if (y0 === null) return; const d = Math.max(0, e.touches[0].clientY - y0); sheet.style.transform = `translateY(${d}px)`; }, { passive: true });
        h.addEventListener('touchend', e => { if (y0 === null) return; const d = e.changedTouches[0].clientY - y0; y0 = null; sheet.style.transform = ''; if (d > 90) close(); });
    }

    /* ---------- 扩展面板里的开关 ---------- */
    function panel() {
        if (document.getElementById('sp-settings')) return;
        const host = document.getElementById('extensions_settings2') || document.getElementById('extensions_settings'); if (!host) return;
        const el = document.createElement('div'); el.id = 'sp-settings';
        el.innerHTML = `<div class="inline-drawer"><div class="inline-drawer-toggle inline-drawer-header"><b>简约选择</b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div>
<div class="inline-drawer-content"><label class="checkbox_label"><input type="checkbox" id="sp-on"><span>把大下拉框换成简约选择页（API、模型、预设、世界书、主题……）</span></label>
<small>只换样子，选完还是酒馆原来的下拉框在生效。少于 ${MIN} 个选项的小下拉框不管。</small></div></div>`;
        host.appendChild(el);
        const cb = el.querySelector('#sp-on'); cb.checked = S().on !== false;
        cb.addEventListener('change', () => { S().on = cb.checked; save(); });
    }

    function init() {
        S();
        // 手机：按下就会弹系统框，所以 pointerdown / touchstart / mousedown 都先拦；抬起时打开
        ['pointerdown', 'mousedown', 'touchstart'].forEach(t => document.addEventListener(t, intercept, { capture: true, passive: false }));
        ['click', 'touchend'].forEach(t => document.addEventListener(t, intercept, { capture: true, passive: false }));
        document.addEventListener('keydown', onKey, true);
        panel();
        let n = 0; const t = setInterval(() => { panel(); if (document.getElementById('sp-settings') || ++n > 30) clearInterval(t); }, 1000);
        window.SimplePicker = { open, close };
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
