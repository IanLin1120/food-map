/* ============================================================
   日常 → 購物清單：選店家、日期，列出要買的東西；勾選＝買到了（移到「已買」，可以復原）
   DB.lists = {'2026-11-21': [list]}
   list = {id, place, pname, items:[{id, n, note, q, up}], bought:[{id, n, note, q, up, price, at}], t}
   q 數量、up 單價；小計＝數量×單價（已買的小計存在 price）
   ============================================================ */
const saveLists = debounce(() => { if (DB.lists) IDB.put('kv', 'lists', DB.lists).catch(saveErr); }, 200);
const dayLists = k => (DB.lists || {})[k] || [];
const listStore = l => { const P = (DB.places || []).find(x => x.id === l.place); return P ? P.name : storeAlias(l.pname || ''); };
const listKey = l => Object.keys(DB.lists).find(k => DB.lists[k].includes(l)) || '';
function listsChanged() { Object.keys(DB.lists).forEach(k => { if (!DB.lists[k].length) delete DB.lists[k]; }); saveLists(); }
const r2l = v => Math.round(v * 100) / 100;
const liQ = x => +x.q > 0 ? +x.q : 1;
const liSub = x => x.up != null && x.up !== '' ? r2l(liQ(x) * x.up) : x.price != null ? +x.price : null;   /* 小計 */
const liMeta = x => [liQ(x) !== 1 ? '×' + liQ(x) : '', x.up != null && x.up !== '' ? '單價 ' + money(x.up) : ''].filter(Boolean).join('・');
const listPlan = l => r2l((l.items || []).reduce((t, x) => t + (liSub(x) || 0), 0));   /* 還要買的（有填單價的）預估 */
const listPaid = l => Math.round((l.bought || []).reduce((t, x) => t + (+x.price || 0), 0) * 100) / 100;
const listAccRec = l => (DB.acc && DB.acc.recs || []).find(r => r.src && r.src.list === l.id);
/* 品項的數量、單價、小計（小計＝數量×單價；直接改小計會反算單價）
   mode：buy 勾選買到了／edit 還要買的品項／bought 已買的品項 */
function liEdit(x, mode) {
  return new Promise(res => { let done = false, q = liQ(x), up = x.up != null && x.up !== '' ? +x.up : x.price != null ? r2l(x.price / liQ(x)) : null;
    const sh = sheet({title: mode === 'buy' ? '✅ 買到「' + x.n + '」' : '✏️ ' + x.n, foot: mode === 'buy' ? '<button class="btn" data-a="skip">略過</button><button class="btn pri" data-a="ok">記下金額</button>' : `${mode === 'bought' && x.price != null ? '<button class="btn" data-a="clr">清除金額</button>' : ''}<button class="btn pri" data-a="ok">儲存</button>`, onClose() { if (!done) res(undefined); }});
    const calc = v => { v = String(v || '').replace(/[^\d.+\-*/()]/g, ''); if (!v) return null; let n; try { n = Function('return (' + v + ')')(); } catch (er) { n = NaN; } return isFinite(n) && n >= 0 ? r2l(n) : NaN; };
    sh.body.innerHTML = `${mode !== 'buy' ? `<div class="lbl">品項</div><input id="liN" value="${esc(x.n)}" maxlength="40" autocomplete="off"><div class="lbl">備註</div><input id="liNo" value="${esc(x.note || '')}" placeholder="例如 低脂、大罐" autocomplete="off">` : ''}
      <div class="liG"><div><div class="lbl">數量</div><div class="liQ"><button data-a="m">−</button><input id="liQv" inputmode="decimal" value="${q}" autocomplete="off"><button data-a="p">＋</button></div></div>
        <div><div class="lbl">單價</div><div class="prIn"><span>NT$</span><input id="liU" inputmode="decimal" placeholder="0" value="${up != null ? up : ''}" autocomplete="off"></div></div></div>
      <div class="liSubR"><span>小計<small>數量 × 單價（也可以直接輸入小計）</small></span><div class="prIn"><span>NT$</span><input id="liS" inputmode="decimal" placeholder="0" value="${up != null ? r2l(q * up) : ''}" autocomplete="off"></div></div>
      <div class="small muted" style="margin-top:.5rem">金額可以輸入算式，例如 45*2</div>`;
    const iq = $('#liQv', sh.body), iu = $('#liU', sh.body), is = $('#liS', sh.body);
    const qv = () => { const v = calc(iq.value); return v && v > 0 ? v : 1; };
    const sync = () => { const u = calc(iu.value); is.value = u != null && !isNaN(u) ? r2l(qv() * u) : ''; };
    iq.oninput = sync; iu.oninput = sync; is.oninput = () => { const t = calc(is.value); iu.value = t != null && !isNaN(t) ? r2l(t / qv()) : ''; };
    sh.body.onclick = e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(8); let v = qv(); v = b.dataset.a === 'p' ? v + 1 : Math.max(1, v - 1); iq.value = v; sync(); };
    if (mode === 'buy') setTimeout(() => { iu.focus(); iu.select(); }, 250);
    const ok = () => { const qq = calc(iq.value), u = calc(iu.value); if (qq == null || isNaN(qq) || qq <= 0) { toast('數量格式不正確'); return; } if (isNaN(u)) { toast('單價格式不正確'); return; }
      const n = mode !== 'buy' ? $('#liN', sh.body).value.trim().slice(0, 40) : x.n, note = mode !== 'buy' ? $('#liNo', sh.body).value.trim() : x.note || '';
      buzz(15); done = true; sh.close(); res({n, note, q: qq, up: u}); };
    [iq, iu, is].forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ok(); } }));
    sh.foot.onclick = e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(10); if (b.dataset.a === 'ok') ok(); else if (b.dataset.a === 'clr') { done = true; sh.close(); res({n: x.n, note: x.note || '', q: liQ(x), up: null}); } else { done = true; sh.close(); res(null); } }; });
}
/* 把 liEdit 的結果套到品項：已買的小計存在 price */
function liApply(x, v, bought) { x.n = v.n || x.n; x.note = v.note || ''; if (v.q && v.q !== 1) x.q = v.q; else delete x.q; if (v.up != null) x.up = v.up; else delete x.up;
  if (bought) { if (v.up != null) x.price = r2l(liQ(x) * v.up); else delete x.price; } }
/* 已買的品項 → 記成一筆帳 */
async function listToAcc(l) {
  const old = listAccRec(l); if (old) { if (await AccLock.need()) accEdit(old); return; }
  if (!await AccLock.need()) return; const k = listKey(l) || ymd(new Date()), B = (l.bought || []).filter(x => x.price != null);
  const note = [`🛒 ${listStore(l) || '購物清單'}`].concat(B.map(x => `${x.n}${x.note ? ' ' + x.note : ''}${liQ(x) !== 1 ? ' ×' + liQ(x) : ''}${x.up != null ? ' @' + money(x.up) : ''}  ${money(x.price)}`)).concat([`合計：${money(listPaid(l))}`]).join('\n');
  const py = DB.acc.payees.find(y => y.n === listStore(l));
  const r = await accEdit(null, {d: k, type: 'out', amt: listPaid(l), payee: listStore(l) || '', note, cat: py && py.cat || '', items: B.map(x => ({n: x.n, amt: x.price, q: liQ(x), ppl: []})), src: {list: l.id}});
  if (r) { toast('✅ 已記成一筆帳'); redrawList(l); }
}
/* 以前買過的東西（給建議用）：同一家店的優先 */
function listHistory(place) {
  const cnt = {}, own = {}; Object.values(DB.lists || {}).forEach(L => L.forEach(l => (l.items || []).concat(l.bought || []).forEach(x => { cnt[x.n] = (cnt[x.n] || 0) + 1; if (place && l.place === place) own[x.n] = (own[x.n] || 0) + 1; })));
  return Object.keys(cnt).sort((a, b) => (own[b] || 0) - (own[a] || 0) || cnt[b] - cnt[a]);
}
function listCard(l) {
  const its = l.items || [], bt = l.bought || [], hist = listHistory(l.place).filter(n => !its.some(x => x.n === n));
  return `<div class="slist card" data-l="${l.id}">
    <div class="slH"><span class="slIc">🛒</span><div class="grow" data-a="lStore"><b>${esc(listStore(l) || '購物清單')}</b><small>${its.length ? `還要買 ${its.length} 項` : bt.length ? '✅ 買齊了' : '還沒有品項'}${its.length && bt.length ? `・已買 ${bt.length}` : ''}${listPlan(l) + listPaid(l) ? `・合計 ${money(r2l(listPlan(l) + listPaid(l)))}` : ''}</small></div><button class="ic" data-a="lMore" aria-label="更多">⋯</button></div>
    <div class="slItems">${its.map(x => `<div class="slR swp" data-i="${x.id}"><button class="slDel" data-a="lDel">🗑 刪除</button><div class="slRi"><button class="slCk" data-a="lCheck" aria-label="買到了"></button><span class="slN" data-a="lEdit">${esc(x.n)}${x.note ? `<small>${esc(x.note)}</small>` : ''}${liMeta(x) ? `<em class="slMeta">${esc(liMeta(x))}</em>` : ''}</span><button class="slP ${liSub(x) != null ? '' : 'none'}" data-a="lEdit">${liSub(x) != null ? money(liSub(x)) : '＋ 單價'}</button><span class="grip" aria-label="拖曳排序"></span></div></div>`).join('') }</div>
    <div class="slAdd"><span class="slPlus" aria-hidden="true"></span><input class="slIn" placeholder="新增要買的東西" enterkeyhint="done"><button class="btn sm pri" data-a="lAdd">加入</button></div>
    ${its.length ? '<div class="slHint">← 品項往左滑可以刪除</div>' : ''}
    ${bt.length ? `<details class="slDone"><summary><span>✅ 已買 ${bt.length} 項</span>${listPaid(l) ? `<b class="slSumT">合計 ${money(listPaid(l))}</b>` : ''}</summary>${bt.map(x => `<div class="slR done swp" data-b="${x.id}"><button class="slDel" data-a="lDel">🗑 刪除</button><div class="slRi"><span class="slCk on"></span><span class="slN">${esc(x.n)}${x.note ? `<small>${esc(x.note)}</small>` : ''}${liMeta(x) ? `<em class="slMeta">${esc(liMeta(x))}</em>` : ''}</span><button class="slP ${x.price != null ? '' : 'none'}" data-a="lPrice">${x.price != null ? money(x.price) : '＋ 金額'}</button><button class="btn sm" data-a="lUndo">放回</button></div></div>`).join('')}
      <div class="slSum"><span>已買合計<small>${bt.filter(x => x.price != null).length}／${bt.length} 項有填金額</small></span><b>${money(listPaid(l))}</b></div>${listPaid(l) ? `<div class="slSumA"><button class="btn block" data-a="lAcc">📒 ${listAccRec(l) ? '打開這次購物的記帳' : '把已買的記成一筆帳'}</button></div>` : ''}</details>` : ''}
    ${listPlan(l) || listPaid(l) ? `<div class="slTot"><span>全部品項合計<small>${its.length ? `還要買 ${money(listPlan(l))}（${its.filter(x => liSub(x) != null).length}／${its.length} 項有單價）` : ''}${its.length && bt.length ? '＋' : ''}${bt.length ? `已買 ${money(listPaid(l))}` : ''}</small></span><b>${money(r2l(listPlan(l) + listPaid(l)))}</b></div>` : ''}
  </div>`;
}
function curList(id) { for (const k of Object.keys(DB.lists || {})) { const l = DB.lists[k].find(x => x.id === id); if (l) return l; } return null; }
function redrawList(l) { const el = $(`.slist[data-l="${l.id}"]`); if (!el) { renderMeal(); return; } const open = el.querySelector('.slDone') && el.querySelector('.slDone').open; el.outerHTML = listCard(l); const n = $(`.slist[data-l="${l.id}"]`); if (open && n.querySelector('.slDone')) n.querySelector('.slDone').open = true; bindListSort(n); updMealSub(); }
function bindListSort(el) { const root = el.querySelector('.slItems'); if (!root || root.dataset.sb) return; root.dataset.sb = 1; const l = curList(el.dataset.l);
  sortable(root, {item: '.slR', handle: '.grip', scroller: $('#pgMeal .pgBody'), onSort(from, to) { moveItem(l.items, from, to); listsChanged(); redrawList(l); }}); }
function addListItems(l, txt) {
  const L = String(txt || '').split(/[\n,，、]+/).map(s => s.trim()).filter(Boolean); if (!L.length) return 0;
  L.forEach(s => { const m = s.match(/^(.+?)\s*[x×*]\s*(\d+(?:\.\d+)?)$/i), it = {id: 'i' + uid(), n: (m ? m[1] : s).slice(0, 40), note: ''}; if (m && +m[2] > 1) it.q = +m[2]; l.items.push(it); });   /* 「雞蛋 ×2」→ 數量 2 */
  listsChanged(); return L.length;
}
async function newList() {
  const st = await pickShopStore(); if (st === undefined) return;
  const l = {id: 'l' + uid(), place: st && st.id || '', pname: st ? st.name : '', items: [], bought: [], t: Date.now()};
  (DB.lists[Meal.sel] = DB.lists[Meal.sel] || []).push(l); listsChanged(); renderMeal(); buzz(20);
  setTimeout(() => { const el = $(`.slist[data-l="${l.id}"]`); if (el) { el.scrollIntoView({behavior: 'smooth', block: 'center'}); const i = el.querySelector('.slIn'); if (i) i.focus(); } }, 120);
}
function listText(l) { const k = listKey(l); return [`🛒 ${listStore(l) || '購物清單'}${k ? '（' + dayLabel(k) + '）' : ''}`].concat((l.items || []).map(x => '☐ ' + x.n + (x.note ? ' ' + x.note : '') + (liQ(x) !== 1 ? ' ×' + liQ(x) : '') + (liSub(x) != null ? '  ' + money(liSub(x)) : ''))).concat((l.bought || []).length ? ['', '已買：'].concat(l.bought.map(x => '☑ ' + x.n + (liQ(x) !== 1 ? ' ×' + liQ(x) : '') + (x.price != null ? '  ' + money(x.price) : ''))).concat(listPaid(l) ? ['已買合計：' + money(listPaid(l))] : []) : []).concat(listPlan(l) + listPaid(l) ? ['全部品項合計：' + money(r2l(listPlan(l) + listPaid(l)))] : []).join('\n'); }
function listMore(l) {
  const sh = sheet({title: '🛒 ' + (listStore(l) || '購物清單'), html: `<div class="actList"><button data-a="store">🏪 更換店家</button><button data-a="date">📅 改到其他日期</button><button data-a="copy">📋 複製清單文字（貼到 LINE）</button>${listPaid(l) ? `<button data-a="acc">📒 ${listAccRec(l) ? '打開這次購物的記帳' : '把已買的記成一筆帳（' + money(listPaid(l)) + '）'}</button>` : ''}${(l.bought || []).length ? '<button data-a="clr">🧹 清除已買的項目</button>' : ''}<button data-a="dup">📄 複製成新的清單（今天）</button><button data-a="del" class="dng">🗑 刪除這個清單</button></div>`});
  sh.body.onclick = async e => { const t = e.target.closest('[data-a]'); if (!t) return; buzz(10); const a = t.dataset.a; sh.close();
    if (a === 'store') { const st = await pickShopStore(l.place); if (st === undefined) return; l.place = st && st.id || ''; l.pname = st ? st.name : ''; listsChanged(); redrawList(l); }
    else if (a === 'date') { const from = listKey(l), k = await datePick(from || Meal.sel); if (!k || k === from) return; DB.lists[from].splice(DB.lists[from].indexOf(l), 1); (DB.lists[k] = DB.lists[k] || []).push(l); listsChanged(); const d = ymdDate(k); Meal.sel = k; Meal.ym = [d.getFullYear(), d.getMonth()]; renderMeal(); toast('已移到 ' + dayLabel(k)); }
    else if (a === 'copy') copyText(listText(l));
    else if (a === 'acc') listToAcc(l);
    else if (a === 'clr') { l.bought = []; listsChanged(); redrawList(l); }
    else if (a === 'dup') { const k = ymd(new Date()), n = {id: 'l' + uid(), place: l.place, pname: l.pname, items: (l.items || []).concat(l.bought || []).map(x => Object.assign({id: 'i' + uid(), n: x.n, note: x.note || ''}, liQ(x) !== 1 ? {q: liQ(x)} : {}, x.up != null ? {up: x.up} : {})), bought: [], t: Date.now()}; (DB.lists[k] = DB.lists[k] || []).push(n); listsChanged(); const d = new Date(); Meal.sel = k; Meal.ym = [d.getFullYear(), d.getMonth()]; renderMeal(); toast('已建立今天的清單'); }
    else if (a === 'del') { if (!await ask('確定要刪除這個購物清單嗎？', '刪除', true)) return; const k = listKey(l); DB.lists[k].splice(DB.lists[k].indexOf(l), 1); listsChanged(); renderMeal(); } };
}
/* 常買：用清單選，可以一次勾很多個 */
function pickListHistory(l) {
  return new Promise(res => { let done = false; const hist = listHistory(l.place).filter(n => !(l.items || []).some(x => x.n === n)), sel = new Set(); let q = '';
    const sh = sheet({title: '⭐ 常買', full: true, foot: '<button class="btn pri" data-a="ok">加入勾選的</button>', onClose() { if (!done) res(null); }});
    const draw = () => { const V = hist.filter(n => !q || n.toLowerCase().includes(q));
      sh.body.innerHTML = `<div class="searchBox" style="margin-bottom:.6rem"><input id="lhQ" type="search" placeholder="搜尋以前買過的東西" value="${esc(q)}"></div><div class="small muted" style="margin-bottom:.5rem">同一家店買過的排在前面</div>
        <div class="lhL">${V.map(n => `<button class="lhR ${sel.has(n) ? 'on' : ''}" data-n="${esc(n)}"><span class="lhCk"></span><span class="grow">${esc(n)}</span></button>`).join('') || '<div class="empty">沒有符合的</div>'}</div>`;
      sh.foot.querySelector('[data-a=ok]').textContent = sel.size ? `加入勾選的 ${sel.size} 項` : '加入勾選的';
      const i = $('#lhQ', sh.body); i.oninput = debounce(() => { q = i.value.trim().toLowerCase(); draw(); const n = $('#lhQ', sh.body); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 250); };
    draw();
    sh.body.onclick = e => { const t = e.target.closest('[data-n]'); if (!t) return; buzz(8); const n = t.dataset.n; if (sel.has(n)) sel.delete(n); else sel.add(n); t.classList.toggle('on', sel.has(n)); sh.foot.querySelector('[data-a=ok]').textContent = sel.size ? `加入勾選的 ${sel.size} 項` : '加入勾選的'; };
    sh.foot.onclick = () => { if (!sel.size) { toast('請先勾選要加的東西'); return; } buzz(10); done = true; sh.close(); res([...sel]); }; });
}
/* 品項往左滑：露出「刪除」 */
function bindListSwipe(box) {
  let st = null; const closeAll = ex => $$('.slR.swp.open', box).forEach(r => { if (r !== ex) { r.classList.remove('open'); } });
  box.addEventListener('touchstart', e => { const ri = e.target.closest('.slR.swp .slRi'); if (!ri || e.target.closest('.grip')) { if (!e.target.closest('.slDel')) closeAll(); return; } const t = e.touches[0]; st = {ri, r: ri.parentElement, x: t.clientX, y: t.clientY, dx: 0, h: null, base: 0}; closeAll(st.r); }, {passive: true});
  box.addEventListener('touchmove', e => { if (!st) return; const t = e.touches[0], dx = t.clientX - st.x, dy = t.clientY - st.y; if (st.h == null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) st.h = Math.abs(dx) > Math.abs(dy);
    if (!st.h) return; st.dx = dx; st.ri.style.transition = 'none'; st.ri.style.transform = `translateX(${Math.max(-110, Math.min(0, st.base + dx))}px)`; }, {passive: true});
  box.addEventListener('touchend', () => { if (!st) return; const {ri, r, h, dx, base} = st; st = null; ri.style.transition = ''; if (!h) return;
    const open = base + dx < -44; r.classList.toggle('open', open); ri.style.transform = ''; if (open) buzz(15);
    r.dataset.sw = '1'; setTimeout(() => delete r.dataset.sw, 300); });
  box.addEventListener('click', e => { const r = e.target.closest('.slR.swp'); if (r && r.dataset.sw && !e.target.closest('.slDel')) { e.stopPropagation(); e.preventDefault(); } }, true);
}
/* v4.0.4：以前數量寫在備註（×2）→ 搬到數量欄位 */
function listQtyMig() { let n = 0; Object.values(DB.lists || {}).forEach(L => L.forEach(l => (l.items || []).concat(l.bought || []).forEach(x => { const m = String(x.note || '').match(/^×(\d+(?:\.\d+)?)$/); if (m && !x.q) { if (+m[1] > 1) x.q = +m[1]; x.note = ''; n++; } }))); if (n) saveLists(); }
function initLists() { try { listQtyMig(); } catch (e) {}
  const box = $('#mealBody'); bindListSwipe(box);
  box.addEventListener('click', async e => { const card = e.target.closest('.slist'); if (!card) return; const t = e.target.closest('[data-a]'); if (!t) return; e.stopPropagation();
    const l = curList(card.dataset.l); if (!l) return; const a = t.dataset.a, row = t.closest('.slR'), x = row && row.dataset.i && l.items.find(y => y.id === row.dataset.i);
    if (a === 'lCheck' && x) { buzz(25); row.classList.add('checking'); setTimeout(() => { const i = l.items.indexOf(x); if (i < 0) return; l.items.splice(i, 1); const nb = Object.assign({}, x, {at: Date.now()}); (l.bought = l.bought || []).unshift(nb); listsChanged(); redrawList(l);
        liEdit(nb, 'buy').then(v => { if (v) { liApply(nb, v, true); listsChanged(); } const el = $(`.slist[data-l="${l.id}"]`); redrawList(l); const d = $(`.slist[data-l="${l.id}"] .slDone`); if (d && v && v.up != null) d.open = true; if (!l.items.length && l.bought.length) toast('🎉 清單全部買齊了' + (listPaid(l) ? '，合計 ' + money(listPaid(l)) : '')); }); }, 380); }
    else if (a === 'lPrice') { const b = (l.bought || []).find(y => y.id === t.closest('.slR').dataset.b); if (!b) return; buzz(10); const v = await liEdit(b, 'bought'); if (!v) return; liApply(b, v, true); listsChanged(); redrawList(l); }
    else if (a === 'lAcc') { buzz(12); listToAcc(l); }
    else if (a === 'lUndo') { const b = (l.bought || []).find(y => y.id === t.closest('.slR').dataset.b); if (!b) return; buzz(10); l.bought.splice(l.bought.indexOf(b), 1); delete b.at; delete b.price; l.items.push(b);   /* 數量、單價留著 */ listsChanged(); redrawList(l); }
    else if (a === 'lAdd') { const inp = card.querySelector('.slIn'); if (addListItems(l, inp.value)) { buzz(10); redrawList(l); const n = $(`.slist[data-l="${l.id}"] .slIn`); if (n) n.focus(); } }
    else if (a === 'lSug') { buzz(10); addListItems(l, t.dataset.n); redrawList(l); }
    else if (a === 'lSugs') { const picked = await pickListHistory(l); if (picked && picked.length) { addListItems(l, picked.join('\n')); buzz(20); redrawList(l); toast(`已加入 ${picked.length} 項`); } }
    else if (a === 'lDel') { const r = t.closest('.slR'), arr = r.dataset.i ? l.items : (l.bought || []), it = arr.find(y => y.id === (r.dataset.i || r.dataset.b)); if (!it) return; buzz(25);
      const i = arr.indexOf(it); arr.splice(i, 1); listsChanged(); redrawList(l);
      toastUndo(`已刪除「${it.n}」`, () => { arr.splice(Math.min(i, arr.length), 0, it); listsChanged(); redrawList(l); }); }
    else if (a === 'lEdit' && x) { const v = await liEdit(x, 'edit'); if (!v) return; if (!v.n) l.items.splice(l.items.indexOf(x), 1); else liApply(x, v, false); listsChanged(); redrawList(l); }
    else if (a === 'lStore') { buzz(10); const st = await pickShopStore(l.place); if (st === undefined) return; l.place = st && st.id || ''; l.pname = st ? st.name : ''; listsChanged(); redrawList(l); }
    else if (a === 'lMore') { buzz(10); listMore(l); } }, true);
  box.addEventListener('focusin', e => { if (e.target.classList && e.target.classList.contains('slIn')) nameSuggest(e.target); });   /* 打字時建議以前買過的品項 */
  box.addEventListener('keydown', e => { if (e.key !== 'Enter' || !e.target.classList.contains('slIn')) return; e.preventDefault(); const card = e.target.closest('.slist'), l = curList(card.dataset.l); if (l && addListItems(l, e.target.value)) { buzz(10); redrawList(l); const n = $(`.slist[data-l="${l.id}"] .slIn`); if (n) n.focus(); } });
  box.addEventListener('paste', e => { if (!e.target.classList.contains('slIn')) return; const t = (e.clipboardData || window.clipboardData).getData('text'); if (!/\n/.test(t)) return; e.preventDefault(); const card = e.target.closest('.slist'), l = curList(card.dataset.l); if (l) { const n = addListItems(l, t); redrawList(l); toast(`已加入 ${n} 項`); } });
}
