/* 随心记：每个页面顶栏的两个按钮。笔记只存在这台浏览器的 localStorage。 */
(function () {
  const KEY = 'ask.jots';
  const PEN = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"></path><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4z"></path></svg>';
  const CLOCK = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8"></circle><path d="M12 8v4l2.5 1.5"></path></svg>';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function read() {
    try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
  }
  function write(list) {
    try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, 40))); } catch (e) {}
  }
  function clock(ts) {
    const d = new Date(ts);
    return [d.getHours(), d.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':');
  }
  function bucket(ts) {
    const d = new Date(ts), now = new Date();
    const start = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = (start(now) - start(d)) / 86400000;
    if (diff < 1) return '今天';
    if (diff < 2) return '昨天';
    if (diff < 7) return '7天内';
    return '更早';
  }
  function when(ts) {
    const g = bucket(ts);
    const hm = clock(ts);
    if (g === '今天' || g === '昨天') return g + ' ' + hm;
    const d = new Date(ts);
    return (d.getMonth() + 1) + '-' + String(d.getDate()).padStart(2, '0') + ' ' + hm;
  }
  function stamp(ts, g) {
    const d = new Date(ts);
    const hm = clock(ts);
    if (g === '今天' || g === '昨天') return hm;
    return String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + ' ' + hm;
  }
  function parseTags(raw) {
    const seen = {};
    const out = [];
    String(raw || '').split(/[\s,，、]+/).forEach((bit) => {
      const tag = bit.replace(/^#/, '').trim();
      if (!tag || tag.length > 12 || seen[tag]) return;
      seen[tag] = 1;
      if (out.length < 6) out.push(tag);
    });
    return out;
  }
  function knownTags() {
    const seen = {};
    const out = [];
    read().forEach((it) => (it.tags || []).forEach((tag) => { if (tag && !seen[tag]) { seen[tag] = 1; out.push(tag); } }));
    return out;
  }
  function pills(tags) {
    return (tags || []).length ? '<span class="jot-pills">' + tags.map((tag) => '<span class="jot-pill">' + esc(tag) + '</span>').join('') + '</span>' : '';
  }
  function $(id) { return document.getElementById(id); }

  function css() {
    if (document.getElementById('jotStyle')) return;
    const el = document.createElement('style');
    el.id = 'jotStyle';
    el.textContent = [
      '.head-pills{flex:none;display:flex;align-items:center;gap:8px}',
      '.head-pill,.head-pill *{cursor:pointer !important}',
      '.head-pill{height:28px;padding:0 10px;border:1px solid var(--line-strong);border-radius:8px;background:var(--bg-card);color:var(--text-2);font:inherit;font-size:12px;display:inline-flex;align-items:center;gap:5px;white-space:nowrap}',
      '.head-pill:hover{border-color:var(--text-1);color:var(--text-1);background:var(--bg-subtle)}',
      '.jot-modal{position:fixed;inset:0;z-index:75;display:flex;align-items:center;justify-content:center;padding:28px;background:rgba(20,23,31,.38);backdrop-filter:blur(3px)}',
      '.jot-modal[hidden]{display:none}',
      '.jot-card{width:min(720px,100%);max-height:min(88vh,820px);display:flex;flex-direction:column;background:var(--bg-card);border:1px solid var(--line);border-radius:16px;box-shadow:0 24px 64px rgba(20,23,31,.16);overflow:hidden}',
      '#jotView .jot-card{width:min(680px,100%);min-height:min(72vh,680px)}',
      '#jotConfirm .jot-card{width:min(400px,100%);min-height:0;max-height:none}',
      '.jot-top{flex:none;display:flex;align-items:flex-start;gap:12px;padding:22px 28px 0}',
      '.jot-mark{flex:none;width:22px;height:22px;margin-top:2px;color:var(--text-3);display:grid;place-items:center}',
      '.jot-mark svg{width:18px;height:18px}',
      '#jotConfirm .jot-bar{border-top:none;margin:0 22px;padding-bottom:20px}',
      '.jot-top b{display:block;font-size:18px;font-weight:650;letter-spacing:-.02em;line-height:1.3;color:var(--text-1)}',
      '.jot-top span{display:block;margin-top:3px;font-size:13px;color:var(--text-4);line-height:1.45}',
      '.jot-x{margin-left:auto;flex:none;width:32px;height:32px;border:none;border-radius:8px;background:transparent;color:var(--text-4);font:inherit;font-size:18px;cursor:pointer}',
      '.jot-x:hover{background:var(--bg-muted);color:var(--text-1)}',
      '.jot-paper{flex:none;margin:18px 28px 0;padding:8px 4px 12px;background:var(--bg-card);border:none;border-radius:0}',
      '.jot-paper textarea{width:100%;min-height:280px;max-height:42vh;border:none;outline:none;resize:none;background:transparent;font:inherit;font-size:18px;line-height:1.85;color:var(--text-1);padding:8px 0}',
      '.jot-paper textarea::placeholder{color:var(--text-5)}',
      '.jot-bar{flex:none;display:flex;align-items:center;gap:12px;margin:0 28px;padding:14px 0 22px;border-top:1px solid var(--bg-muted)}',
      '.jot-count{font-size:12px;color:var(--text-4);font-variant-numeric:tabular-nums}',
      '.jot-save{margin-left:auto;height:36px;padding:0 18px;border:1px solid var(--pill-bg);border-radius:10px;background:var(--pill-bg);color:var(--pill-fg);font:inherit;font-size:14px;font-weight:600;cursor:pointer}',
      '.jot-save:hover{background:var(--panel-deep)}',
      '.jot-save:disabled{background:var(--bg-muted);border-color:var(--bg-muted);color:var(--text-4);cursor:default}',
      '.jot-ghost{height:34px;padding:0 16px;border:1px solid var(--line);border-radius:999px;background:var(--bg-card);color:var(--text-2);font:inherit;font-size:13px;font-weight:600;cursor:pointer}',
      '.jot-ghost:hover{background:var(--bg-subtle)}',
      '.jot-danger{margin-left:auto;height:34px;padding:0 16px;border:none;border-radius:999px;background:var(--up);color:var(--ink-inverse);font:inherit;font-size:13px;font-weight:600;cursor:pointer}',
      '.jot-danger:hover{background:#c13b33}',
      '.jot-tags{flex:none;display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:4px 28px 0;min-height:32px}',
      '.jot-chip{display:inline-flex;align-items:center;gap:2px;height:26px;padding:0 6px 0 10px;border-radius:999px;background:var(--bg-muted);color:var(--text-2);font-size:13px}',
      '.jot-chip button{border:none;background:transparent;color:var(--text-4);font:inherit;font-size:14px;line-height:1;cursor:pointer;padding:0 4px}',
      '.jot-chip button:hover{color:var(--text-1)}',
      '.jot-tags input{flex:1;min-width:140px;height:32px;border:none;background:transparent;font:inherit;font-size:14px;color:var(--text-1);outline:none}',
      '.jot-tags input::placeholder{color:var(--text-5)}',
      '.jot-suggest{flex:none;display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;margin:2px 28px 8px;color:var(--text-4);font-size:13px}',
      '.jot-suggest:empty{display:none}',
      '.jot-suggest button{border:none;background:transparent;padding:0;color:var(--text-4);font:inherit;font-size:12px;cursor:pointer}',
      '.jot-suggest button:hover{color:var(--text-1)}',
      '.jot-pick{height:26px;padding:0 10px;border:1px solid var(--line);border-radius:999px;background:var(--bg-card);color:var(--text-3);font:inherit;font-size:12px;cursor:pointer}',
      '.jot-pick.on,.jot-pick:hover{border-color:var(--text-1);color:var(--text-1)}',
      '.jot-pick.on{background:var(--pill-bg);color:var(--pill-fg)}',
      '.jot-empty{padding:8px 2px 4px;font-size:12px;color:var(--text-4)}',
      '.jot-pills{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}',
      '.jot-pill{display:inline-flex;align-items:center;height:18px;padding:0 7px;border-radius:999px;background:var(--bg-muted);color:var(--text-3);font-size:11px;font-weight:600}',
      '.jot-del{flex:none;width:22px;height:22px;border:none;border-radius:6px;background:transparent;color:var(--text-4);font:inherit;cursor:pointer;line-height:1}',
      '.jot-del:hover{background:var(--bg-subtle);color:var(--up)}',
      '.jot-filters{flex:none;display:flex;flex-wrap:wrap;gap:6px;padding:16px 28px 0}',
      '.jot-days{flex:1;min-height:360px;overflow:auto;padding:8px 16px 24px}',
      '.jot-day{display:flex;align-items:baseline;gap:8px;padding:20px 12px 8px}',
      '.jot-day b{font-size:13px;letter-spacing:.08em;color:var(--text-1)}',
      '.jot-day i{font-style:normal;font-size:12px;color:var(--text-4)}',
      '.jot-tl{position:relative;margin:0 16px 8px 28px}',
      '.jot-tl::before{content:"";position:absolute;left:4px;top:8px;bottom:8px;width:1px;background:var(--bg-subtle)}',
      '.jot-note{position:relative;display:grid;grid-template-columns:14px 92px minmax(0,1fr) 22px;gap:10px;align-items:start;padding:10px 8px 18px 0}',
      '.jot-node{width:9px;height:9px;margin:6px 0 0 0;border-radius:50%;background:var(--bg-card);border:2px solid var(--text-5);box-shadow:0 0 0 4px var(--ink-inverse);z-index:1}',
      '.jot-note time{font-size:13px;font-weight:650;color:var(--text-1);font-variant-numeric:tabular-nums;letter-spacing:.01em;padding-top:1px}',
      '.jot-note p{margin:0;font-size:15px;line-height:1.7;color:var(--text-2);white-space:pre-wrap}',
      '#jotConfirm{z-index:90}',
      '#jotConfirm .jot-card{width:min(380px,100%);max-height:none}',
      '.jot-toast{position:fixed;left:50%;bottom:44px;transform:translateX(-50%);z-index:95;padding:9px 16px;border-radius:8px;background:var(--pill-bg);color:var(--pill-fg);font-size:13px;opacity:0;pointer-events:none;transition:opacity .2s}',
      '.jot-toast.show{opacity:1}',
      '#jotPick{position:fixed;z-index:80;min-width:132px;padding:4px;background:var(--bg-card);border:1px solid var(--line);border-radius:10px;box-shadow:0 12px 32px rgba(20,23,31,.12)}',
      '#jotPick button{display:flex;align-items:center;gap:8px;width:100%;height:32px;padding:0 10px;border:none;border-radius:7px;background:transparent;color:var(--text-1);font:inherit;font-size:13px;cursor:pointer;text-align:left}',
      '#jotPick button:hover{background:var(--bg-muted)}',
      '#jotPick svg{width:14px;height:14px}'
    ].join('');
    document.head.appendChild(el);
  }

  function ensureHeader() {
    if (document.querySelector('[data-jot="write"]')) return;
    const header = document.querySelector('header');
    if (!header) return;
    const icon = (svg) => svg.replace('width="15" height="15"', 'width="14" height="14"');
    const html =
      '<button type="button" class="head-pill" data-jot="view">' + icon(CLOCK) + '查看随心记</button>' +
      '<button type="button" class="head-pill" data-jot="write">' + icon(PEN) + '随心记</button>';
    const pills = header.querySelector('.head-pills');
    if (pills) { pills.insertAdjacentHTML('afterbegin', html); return; }
    const box = document.createElement('div');
    box.className = 'head-pills';
    box.innerHTML = html;
    const session = header.querySelector('#session');
    const parent = session && session.parentNode;
    if (parent) parent.insertBefore(box, session);
    else header.appendChild(box);
  }

  function mount() {
    ensureHeader();
    if (!document.querySelector('[data-jot="write"]')) return;
    css();
    if ($('jotModal')) return;
    const root = document.createElement('div');
    root.innerHTML =
      '<div class="jot-modal" id="jotModal" hidden>' +
        '<div class="jot-card" role="dialog" aria-modal="true" aria-labelledby="jotTitle">' +
          '<div class="jot-top"><span class="jot-mark" aria-hidden="true">' + PEN + '</span>' +
            '<div><b id="jotTitle">随心记</b><span>想到就写。只留在这台电脑上，不发给分析师。</span></div>' +
            '<button type="button" class="jot-x" id="jotClose" aria-label="关闭">×</button></div>' +
          '<div class="jot-paper"><textarea id="jotInput" rows="10" maxlength="2000" placeholder="盘中一句、一个念头、还没想清楚的判断…"></textarea></div>' +
          '<div class="jot-tags"><span id="jotTagOn"></span><input id="jotTagInput" maxlength="12" placeholder="加标签，回车确认" autocomplete="off"></div>' +
          '<div class="jot-suggest" id="jotTagPicks"></div>' +
          '<div class="jot-bar"><span class="jot-count" id="jotCount">0 / 2000</span><button type="button" class="jot-save" id="jotSave" disabled>记下</button></div>' +
        '</div></div>' +
      '<div class="jot-modal" id="jotView" hidden>' +
        '<div class="jot-card" role="dialog" aria-modal="true" aria-labelledby="jotViewTitle">' +
          '<div class="jot-top"><span class="jot-mark" aria-hidden="true">' + CLOCK + '</span>' +
            '<div><b id="jotViewTitle">查看随心记</b><span>按写下的时间排。今天、昨天、7 天内，更早的放在后面。</span></div>' +
            '<button type="button" class="jot-x" id="jotViewClose" aria-label="关闭">×</button></div>' +
          '<div class="jot-filters" id="jotFilters"></div>' +
          '<div class="jot-days" id="jotDays"></div>' +
        '</div></div>' +
      '<div class="jot-modal" id="jotConfirm" hidden>' +
        '<div class="jot-card" role="dialog" aria-modal="true" aria-labelledby="jotConfirmTitle">' +
          '<div class="jot-top"><div><b id="jotConfirmTitle">删掉这条随心记</b><span id="jotConfirmBody"></span></div></div>' +
          '<div class="jot-bar" style="padding-bottom:18px"><button type="button" class="jot-ghost" id="jotConfirmCancel">取消</button><button type="button" class="jot-danger" id="jotConfirmOk">删除</button></div>' +
        '</div></div>' +
      '<div class="jot-toast" id="jotToast"></div>';
    document.body.appendChild(root);
    bind();
  }

  let filter = '';
  let toastTimer = 0;
  function toast(text) {
    const el = $('jotToast');
    if (!el) return;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 1600);
  }
  let draftTags = [];
  function renderTags() {
    $('jotTagOn').innerHTML = draftTags.map((tag) => '<span class="jot-chip">' + esc(tag) + '<button type="button" data-untag="' + esc(tag) + '" aria-label="去掉标签">×</button></span>').join('');
    const known = knownTags().filter((tag) => draftTags.indexOf(tag) < 0).slice(0, 8);
    $('jotTagPicks').innerHTML = known.length ? '<span>用过的</span>' + known.map((tag) => '<button type="button" data-tag="' + esc(tag) + '">' + esc(tag) + '</button>').join('') : '';
  }
  function addDraft(tags) {
    const seen = {};
    draftTags.forEach((tag) => { seen[tag] = 1; });
    tags.forEach((tag) => {
      if (!tag || seen[tag] || draftTags.length >= 6) return;
      seen[tag] = 1;
      draftTags.push(tag);
    });
    renderTags();
  }
  function commitDraftInput() {
    const more = parseTags($('jotTagInput').value);
    if (!more.length) return;
    $('jotTagInput').value = '';
    addDraft(more);
  }
  function syncJot() {
    const n = ($('jotInput').value || '').trim().length;
    $('jotCount').textContent = ($('jotInput').value || '').length + ' / 2000';
    $('jotSave').disabled = n === 0;
  }
  function openWrite() {
    $('jotView').hidden = true;
    $('jotModal').hidden = false;
    renderTags();
    syncJot();
    $('jotInput').focus();
  }
  function closeWrite() { $('jotModal').hidden = true; }
  function renderDays() {
    const all = read().slice().sort((a, b) => (b.at || 0) - (a.at || 0));
    const tags = knownTags();
    if (filter && tags.indexOf(filter) < 0) filter = '';
    $('jotFilters').innerHTML = tags.length ? '<button type="button" class="jot-pick' + (filter ? '' : ' on') + '" data-jfilter="">全部</button>' + tags.map((tag) => '<button type="button" class="jot-pick' + (filter === tag ? ' on' : '') + '" data-jfilter="' + esc(tag) + '">' + esc(tag) + '</button>').join('') : '';
    const list = filter ? all.filter((it) => (it.tags || []).indexOf(filter) >= 0) : all;
    const box = $('jotDays');
    if (!list.length) { box.innerHTML = '<div class="jot-empty" style="padding:18px 14px">' + (all.length ? '这个标签下还没有随心记。' : '还没有记下的话。') + '</div>'; return; }
    const groups = {};
    list.forEach((it) => { const g = bucket(it.at); (groups[g] = groups[g] || []).push(it); });
    box.innerHTML = ['今天', '昨天', '7天内', '更早'].filter((g) => groups[g]).map((g) =>
      '<div class="jot-day"><b>' + g + '</b><i>' + groups[g].length + ' 条</i></div><div class="jot-tl">' + groups[g].map((it) =>
        '<article class="jot-note"><span class="jot-node" aria-hidden="true"></span><time>' + esc(stamp(it.at, g)) + '</time><div><p>' + esc(it.text) + '</p>' + pills(it.tags) + '</div><button type="button" class="jot-del" data-jot="' + esc(it.id) + '" aria-label="删掉这条">×</button></article>'
      ).join('') + '</div>'
    ).join('');
  }
  function openView() {
    closeWrite();
    $('jotView').hidden = false;
    renderDays();
  }
  function closeView() { $('jotView').hidden = true; }
  function confirmDrop(preview) {
    return new Promise((resolve) => {
      const modal = $('jotConfirm');
      $('jotConfirmBody').textContent = '「' + preview + '」删掉之后找不回来。';
      modal.hidden = false;
      const finish = (ok) => {
        modal.hidden = true;
        document.removeEventListener('keydown', onKey, true);
        $('jotConfirmOk').onclick = null;
        $('jotConfirmCancel').onclick = null;
        resolve(ok);
      };
      const onKey = (e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        finish(false);
      };
      document.addEventListener('keydown', onKey, true);
      $('jotConfirmOk').onclick = () => finish(true);
      $('jotConfirmCancel').onclick = () => finish(false);
      $('jotConfirmCancel').focus();
    });
  }
  async function drop(id) {
    const it = read().find((x) => x.id === id);
    const preview = it && it.text ? (it.text.length > 42 ? it.text.slice(0, 42) + '…' : it.text) : '这条随心记';
    const ok = await confirmDrop(preview);
    if (!ok) return;
    write(read().filter((x) => x.id !== id));
    if (!$('jotView').hidden) renderDays();
    renderTags();
  }
  let pickEl = null;
  function closePick() {
    if (pickEl) { pickEl.remove(); pickEl = null; }
  }
  function threadSelection() {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return '';
    const node = sel.anchorNode;
    const el = node && (node.nodeType === 1 ? node : node.parentElement);
    if (!el || !el.closest || !el.closest('#thread')) return '';
    if (el.closest('textarea, input, [contenteditable="true"]')) return '';
    return String(sel.toString() || '').replace(/[ \t]+\n/g, '\n').trim().slice(0, 2000);
  }
  function openPick(x, y, text) {
    closePick();
    const el = document.createElement('div');
    el.id = 'jotPick';
    el.setAttribute('role', 'menu');
    el.innerHTML = '<button type="button" role="menuitem">' + PEN + '随心记</button>';
    document.body.appendChild(el);
    el.style.left = Math.max(8, Math.min(x, window.innerWidth - el.offsetWidth - 8)) + 'px';
    el.style.top = Math.max(8, Math.min(y, window.innerHeight - el.offsetHeight - 8)) + 'px';
    pickEl = el;
    el.querySelector('button').addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const list = read();
      list.unshift({ id: String(Date.now()), text: text, tags: [], at: Date.now() });
      write(list);
      closePick();
      toast('已记到随心记');
    });
  }
  function bind() {
    document.addEventListener('click', (e) => {
      const open = e.target.closest && e.target.closest('[data-jot="write"]');
      const view = e.target.closest && e.target.closest('[data-jot="view"]');
      if (open) { e.preventDefault(); openWrite(); }
      else if (view) { e.preventDefault(); openView(); }
    });
    $('jotClose').addEventListener('click', closeWrite);
    $('jotModal').addEventListener('click', (e) => { if (e.target === $('jotModal')) closeWrite(); });
    $('jotViewClose').addEventListener('click', closeView);
    $('jotView').addEventListener('click', (e) => { if (e.target === $('jotView')) closeView(); });
    $('jotInput').addEventListener('input', syncJot);
    $('jotTagInput').addEventListener('input', renderTags);
    $('jotTagInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ',' || e.key === '，') {
        e.preventDefault();
        commitDraftInput();
        return;
      }
      if (e.key === 'Backspace' && !$('jotTagInput').value && draftTags.length) {
        draftTags.pop();
        renderTags();
      }
    });
    $('jotTagOn').addEventListener('click', (e) => {
      const b = e.target.closest('[data-untag]');
      if (!b) return;
      draftTags = draftTags.filter((tag) => tag !== b.dataset.untag);
      renderTags();
    });
    $('jotTagPicks').addEventListener('click', (e) => {
      const b = e.target.closest('[data-tag]');
      if (!b) return;
      addDraft([b.dataset.tag]);
      $('jotTagInput').focus();
    });
    $('jotInput').addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); $('jotSave').click(); }
    });
    $('jotSave').addEventListener('click', () => {
      const text = $('jotInput').value.trim();
      if (!text) return;
      commitDraftInput();
      const list = read();
      list.unshift({ id: String(Date.now()), text: text, tags: draftTags.slice(), at: Date.now() });
      write(list);
      $('jotInput').value = '';
      $('jotTagInput').value = '';
      draftTags = [];
      syncJot();
      renderTags();
      toast('已记下');
      closeWrite();
    });
    $('jotDays').addEventListener('click', (e) => {
      const b = e.target.closest('[data-jot]');
      if (!b || !b.dataset.jot) return;
      drop(b.dataset.jot);
    });
    $('jotFilters').addEventListener('click', (e) => {
      const b = e.target.closest('[data-jfilter]');
      if (!b) return;
      filter = b.dataset.jfilter || '';
      renderDays();
    });
    $('jotConfirm').addEventListener('click', (e) => { if (e.target === $('jotConfirm')) $('jotConfirmCancel').click(); });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (pickEl) { closePick(); return; }
      if ($('jotConfirm') && !$('jotConfirm').hidden) return;
      if ($('jotView') && !$('jotView').hidden) { e.stopPropagation(); closeView(); return; }
      if ($('jotModal') && !$('jotModal').hidden) { e.stopPropagation(); closeWrite(); }
    }, true);
    document.addEventListener('contextmenu', (e) => {
      const text = threadSelection();
      if (!text || !e.target.closest || !e.target.closest('#thread')) { closePick(); return; }
      e.preventDefault();
      openPick(e.clientX, e.clientY, text);
    });
    document.addEventListener('mousedown', (e) => {
      if (pickEl && !(e.target.closest && e.target.closest('#jotPick'))) closePick();
    }, true);
    const thread = $('thread');
    if (thread) thread.addEventListener('scroll', closePick);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
