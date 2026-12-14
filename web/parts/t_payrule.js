/* ---------- 付款方式設定（v4.01） ----------
   設定「店家＋消費方式 → 付款帳戶（行動支付再加實際扣款帳戶）」，
   記一筆選了消費方式、再選店家，就自動帶入對應的付款方式；
   同一間店可以有很多種消費方式，但同一間店的同一種消費方式只能有一種付款方式（不然會不知道要用哪一種）。
   DB.acc.prules = [{id, payee, way, acct, fund}]，陣列順序就是清單順序（可拖曳）；舊版的 cat 欄位不再使用 */
const prRules = () => { if ((DB.acc.prules || []).some(x => 'cat' in x)) prMigrate(); return (DB.acc.prules = DB.acc.prules || []); };
const prKey = x => [x.payee, x.way].join('\u0001');
/* 帳戶顯示：行動支付另外標出實際扣款的帳戶 */
const prPayTxt = x => { const a = accAcct(x.acct); if (!a) return '⚠️ 帳戶已刪除'; const f = a.kind === 'pay' ? accAcct(x.fund || a.fund) : null; return a.n + (f ? ` → ${f.n}` : ''); };
/* 和其他設定打架：同一間店、同一種消費方式，付款帳戶或扣款帳戶不一樣 */
const prClash = (x, L = prRules()) => L.filter(y => y !== x && y.id !== x.id && prKey(y) === prKey(x));
const prDiff = (x, y) => x.acct !== y.acct || (x.fund || '') !== (y.fund || '');
const prBad = x => !accAcct(x.acct) || prClash(x).some(y => prDiff(x, y));
/* 店家在哪些收藏／記帳分類（主分類＋也放在的分類） */
function prStoreGroups(n) { const G = payGroups(), out = [];
  (DB.places || []).filter(p => p.name === n).forEach(p => [p.cat].concat(p.cats2 || []).forEach(id => { const g = G.find(z => z.id === id); if (g && !out.includes(g)) out.push(g); }));
  DB.acc.payees.filter(y => y.n === n).forEach(y => [y.g].concat(y.g2 || []).forEach(id => { const g = G.find(z => z.id === id); if (g && !out.includes(g)) out.push(g); }));
  return out; }
/* 記帳的類別（早餐）→ 同名的商家分類（早餐）；找不到同名就找名稱互相包含的（飲料 ↔ 飲料店） */
function payGroupForCat(type, cat) { if (!cat) return null; const f = catFind(type, cat), G = payGroups(), nm = [f.s && f.s.n, f.p && f.p.n].filter(Boolean);
  for (const n of nm) { const g = G.find(z => z.name === n); if (g) return g; }
  for (const n of nm) { if ([...n].length < 2) continue; const g = G.find(z => [...z.name].length >= 2 && (z.name.includes(n) || n.includes(z.name))); if (g) return g; }
  return null; }
const prSetAcct = (r, x) => { r.acct = x.acct; const a = accAcct(x.acct); if (a && a.kind === 'pay') r.fund = x.fund || a.fund || ''; else delete r.fund; };
function prApply(r, x) { r.way = x.way; if (r.bill) { r.bill.way = x.way; if (r.note) r.note = r.note.replace(/🛒 (購物|消費)方式：.*/, '🛒 消費方式：' + x.way); } prSetAcct(r, x); }
/* 同一間店有好幾種消費方式、這次還沒選：讓你點一下選 */
function prChoose(L, payee) { return new Promise(res => { let done = false; const sh = sheet({title: `💳 ${payee}`, onClose() { if (!done) res(null); }});
  sh.body.innerHTML = `<div class="small muted" style="margin:-.2rem 0 .7rem">這間店設定了 ${L.length} 種消費方式，這次是哪一種？</div><div class="prPick">${L.map((x, i) => `<button class="card" data-i="${i}"><span>${wayIcon(x.way)} ${esc(x.way)}</span><b>${esc(prPayTxt(x))}</b></button>`).join('')}</div>`;
  sh.body.onclick = e => { const b = e.target.closest('[data-i]'); if (!b) return; buzz(10); done = true; sh.close(); res(L[+b.dataset.i]); }; }); }
/* 記一筆選完商家：先選了消費方式 → 帶入那一種的付款方式；還沒選 → 只有一種就整組帶入，好幾種就讓你選 */
async function prOnPayee(r, wayOn) { if (r.type !== 'out' || !r.payee) return false; const L = prRules().filter(x => x.payee === r.payee && accAcct(x.acct)); if (!L.length) return false;
  let x = null; if (wayOn && r.way) { x = L.find(y => y.way === r.way); if (!x) return false; } else x = L.length === 1 ? L[0] : await prChoose(L, r.payee);
  if (!x) return false; prApply(r, x); toast(`💳 已帶入：${x.way}・${prPayTxt(x)}`, 2600); return true; }
/* 記一筆選好店家後才改消費方式：有設定就換成那個付款方式 */
function prOnChange(r) { if (r.type !== 'out' || !r.payee) return; const x = prRules().find(y => y.payee === r.payee && y.way === r.way && accAcct(y.acct)); if (!x || (x.acct === r.acct && (x.fund || '') === (r.fund || ''))) return;
  prSetAcct(r, x); toast(`💳 付款方式改成 ${prPayTxt(x)}`, 2200); }

/* ---------- 清單：依店家分類（早餐、午餐…）收合；每間店一個方塊，上面店名、下面每一種消費方式和付款方式 ---------- */
function prList() {
  const sh = sheet({title: '💳 付款方式設定', full: true, foot: '<button class="btn pri" data-a="new">＋ 新增付款方式設定</button>', onClose() { try { renderAcc(); } catch (e) {} }});   /* 關掉後首頁的「N 間店・N 種」跟著更新 */
  const stores = () => [...new Set(prRules().map(x => x.payee))];
  const sections = () => { const S0 = stores(), G = payGroups().concat([{id: '_', name: '未分類', icon: '📍', color: '#7d6c57'}]);
    return G.map(g => ({g, L: S0.filter(n => { const gs = prStoreGroups(n); return g.id === '_' ? !gs.length : gs.some(z => z.id === g.id); })})).filter(s => s.L.length); };
  const F = () => (S.prFold = S.prFold || {}), isOpen = id => !!F()[id];   /* 預設收合，點分類打開 */
  const draw = () => { const SC = sections(), top = sh.body.scrollTop, allOpen = SC.length && SC.every(s => isOpen(s.g.id));
    sh.body.innerHTML = `<div class="small muted" style="margin:-.2rem 0 .7rem">記一筆先選<b>消費方式</b>、再選<b>店家</b>，會自動帶入這裡設定的付款方式。同一間店可以設定好幾種消費方式（例如現場消費用現金、Foodpanda 用轉帳）。點一列可以修改或刪除，按住店名或一列可以拖曳排序。</div>
      ${SC.length ? `<div class="pyTop"><span class="small muted grow">共 ${stores().length} 間店・${prRules().length} 種付款方式</span><button class="btn sm" data-a="foldAll">${allOpen ? '⊟ 全部收合' : '⊞ 全部展開'}</button></div>
      <div class="prSecs">${SC.map(s => { const op = isOpen(s.g.id), nb = s.L.filter(n => prRules().some(x => x.payee === n && prBad(x))).length;
        return `<div class="prSec ${op ? 'open' : ''}" data-g="${s.g.id}"><button class="pyCH prSH" data-fold="${s.g.id}" style="--c:${s.g.color}"><span>${esc(s.g.icon)}</span><b>${esc(s.g.name)}</b>${nb ? '<span class="prWarn">⚠️</span>' : ''}<em>${s.L.length}</em><i class="psCv">▾</i></button>
          ${op ? `<div class="prCards">${s.L.map(n => { const R = prRules().filter(x => x.payee === n);
            return `<div class="prCard card" data-n="${esc(n)}"><div class="prCH"><b>${esc(n)}</b><button class="btn sm" data-addn="${esc(n)}">＋ 消費方式</button></div>
              <div class="prRows">${R.map(x => { const bad = prBad(x); return `<button class="prR2 ${bad ? 'bad' : ''}" data-id="${x.id}"><span class="prW">${wayIcon(x.way)} ${esc(x.way)}</span><span class="prP"><b>${esc(prPayTxt(x))}</b>${bad ? '<em>⚠️ 需要調整</em>' : ''}</span><i class="chev">›</i></button>`; }).join('')}</div></div>`; }).join('')}</div>` : ''}</div>`; }).join('')}</div>`
      : '<div class="empty"><span class="big">💳</span>還沒有付款方式設定<br><span class="small">例如：小明早午餐・現場消費 → 現金<br>　　　小明早午餐・Foodpanda → 轉帳（上海商銀）<br>按下面「＋ 新增付款方式設定」開始</span></div>'}`;
    sh.body.scrollTop = top;
    $$('.prCards', sh.body).forEach(box => {
      /* 店家方塊拖曳（按住店名）：只調整同一個分類裡的順序，其他分類裡的店相對順序不變 */
      sortable(box, {item: '.prCard', handle: '.prCH b', handleOnly: true, scroller: sh.body, onSort(f, t) { const vis = $$('.prCard', box).map(e => e.dataset.n), mv = vis.splice(f, 1)[0]; vis.splice(t, 0, mv);
        const all = stores(), pos = all.map((n, i) => vis.includes(n) ? i : -1).filter(i => i >= 0); pos.forEach((p, i) => { all[p] = vis[i]; });
        DB.acc.prules = [].concat(...all.map(n => prRules().filter(x => x.payee === n))); saveAcc(); draw(); }});
      /* 同一間店裡的消費方式拖曳（按住那一列） */
      sortable(box, {item: '.prR2', scope: '.prRows', scroller: sh.body, onSort(f, t, scope) { const n = scope.closest('.prCard').dataset.n, ids = $$('.prR2', scope).map(e => e.dataset.id), mv = ids.splice(f, 1)[0]; ids.splice(t, 0, mv);
        const all = stores(); DB.acc.prules = [].concat(...all.map(m => m === n ? ids.map(id => prRules().find(x => x.id === id)).filter(Boolean) : prRules().filter(x => x.payee === m))); saveAcc(); draw(); }}); });
  };
  draw();
  sh.body.addEventListener('click', async e => { const t = e.target.closest('button'); if (!t) return; buzz(8);
    if (t.dataset.fold) { F()[t.dataset.fold] = isOpen(t.dataset.fold) ? 0 : 1; saveS(); draw(); return; }
    if (t.dataset.a === 'foldAll') { const ids = sections().map(s => s.g.id), all = ids.every(isOpen); ids.forEach(id => { F()[id] = all ? 0 : 1; }); saveS(); draw(); return; }
    if (t.dataset.addn) { await prEdit({payee: t.dataset.addn}); draw(); return; }
    if (t.dataset.id) { const x = prRules().find(y => y.id === t.dataset.id); if (x) { await prEdit(x); draw(); } } });
  sh.foot.onclick = async e => { if (!e.target.closest('[data-a]')) return; buzz(10); const x = await prEdit({}); if (x) { prStoreGroups(x.payee).concat(prStoreGroups(x.payee).length ? [] : [{id: '_'}]).forEach(g => { F()[g.id] = 1; }); saveS(); } draw(); };
}
/* ---------- 新增／編輯一種：店家、消費方式、付款方式 ---------- */
function prEdit(x0) {
  return new Promise(res => { const isNew = !x0.id, x = Object.assign({id: 'pr' + uid(), payee: '', way: '', acct: '', fund: ''}, x0); let done = false; delete x.cat;
    const unusedWay = () => (DB.scfg.ways || SHOP_WAYS).find(w => !prRules().some(y => y.payee === x.payee && y.way === w)) || (DB.scfg.ways || SHOP_WAYS)[0] || '';
    if (isNew && !x.way) x.way = unusedWay();   /* 同一間店新增：先選還沒設定過的消費方式 */
    const sh = sheet({title: isNew ? '💳 新增付款方式設定' : '💳 修改付款方式設定', full: true, foot: `${isNew ? '' : '<button class="btn danger" data-a="del" style="flex:0 0 auto">刪除</button><button class="btn" data-a="saveAs" style="flex:0 0 auto">＋ 另存一種</button>'}<button class="btn pri" data-a="ok">儲存</button>`, onClose() { if (!done) res(null); }});
    const draw = () => { const top = sh.body.scrollTop, gs = x.payee ? prStoreGroups(x.payee) : [], others = x.payee ? prRules().filter(y => y.payee === x.payee && y.id !== x.id) : [];
      sh.body.innerHTML = `<div class="lbl">店家<span class="req">必選</span></div><button class="acPayee" data-a="payee">${x.payee ? `<b>${esc(x.payee)}</b>` : '<span class="muted">選擇店家</span>'}<i>›</i></button>${gs.length ? `<div class="prTags" style="margin:-.3rem 0 .6rem">${gs.map(z => `<i style="--c:${z.color}">${esc(z.icon)} ${esc(z.name)}</i>`).join('')}</div>` : ''}
        ${others.length ? `<div class="prOth"><small>這間店已經設定的其他消費方式</small>${others.map(y => `<span>${wayIcon(y.way)} ${esc(y.way)} → <b>${esc(prPayTxt(y))}</b></span>`).join('')}</div>` : ''}
        <div class="acWay">${wayBox(x.way)}</div>
        <div class="lbl">付款方式（付款帳戶）<span class="req">必選</span></div>${acctPickerHtml(x.acct, 'acct', x.fund)}
        ${(() => { const bad = x.payee && x.way ? prClash(x).filter(y => prDiff(x, y)) : []; return bad.length ? `<div class="blWarn">⚠️ 這間店的「${esc(x.way)}」已經設定成 ${bad.map(y => esc(prPayTxt(y))).join('、')}，同一種消費方式不能有兩種付款方式</div>` : ''; })()}`;
      sh.body.scrollTop = top; };
    draw();
    sh.body.addEventListener('click', async e => { const t = e.target.closest('button'); if (!t) return; buzz(8); const d = t.dataset, a = d.a;
      if (a === 'payee') { const p = await pickPayee('out', x.payee); if (p) { x.payee = p.n; if (isNew) x.way = unusedWay(); } draw(); return; }
      if (a === 'way') { x.way = d.w; draw(); return; }
      if (a === 'wayAdd') { const v = await wayManage(); if (WAY_REN[x.way]) x.way = WAY_REN[x.way]; if (v) x.way = v; draw(); return; }
      if (d.kind && !a) { acctPickerHtml.k.acct = d.kind; const L = DB.acc.accts.filter(z => z.kind === d.kind); x.acct = L.length === 1 ? L[0].id : (L.some(z => z.id === x.acct) ? x.acct : ''); if (!L.length) { const ac = await newAcct(d.kind); if (ac) x.acct = ac.id; } const ac2 = accAcct(x.acct); x.fund = ac2 && ac2.kind === 'pay' ? ac2.fund || '' : ''; draw(); return; }
      if (d.acct) { x.acct = d.acct; const ac = accAcct(d.acct); x.fund = ac && ac.kind === 'pay' ? ac.fund || '' : ''; draw(); return; }
      if (d.fund) { x.fund = d.fund; draw(); return; }
      if (a === 'acctMng') { const n0 = DB.acc.accts.length; await acctKindManage(d.kind); if (DB.acc.accts.length > n0 && !accAcct(x.acct)) x.acct = DB.acc.accts[DB.acc.accts.length - 1].id; if (x.acct && !accAcct(x.acct)) x.acct = ''; draw(); return; }
      if (a === 'addAcct') { const ac = await newAcct(d.kind); if (ac) { x.acct = ac.id; draw(); } } });
    sh.foot.onclick = async e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(10);
      if (b.dataset.a === 'del') { if (!await ask(`刪除「${x.payee}・${x.way} → ${prPayTxt(x)}」？`, '刪除', true)) return; DB.acc.prules = prRules().filter(y => y.id !== x.id); saveAcc(); done = true; sh.close(); res(null); return; }
      const asNew = b.dataset.a === 'saveAs', y0 = asNew ? Object.assign({}, x, {id: 'pr' + uid()}) : x;   /* 另存一種：原本那一種保留，存成新的一種 */
      if (!y0.payee) { toast('請選擇店家'); return; } if (!y0.way) { toast('請選擇消費方式'); return; }
      const ac = accAcct(y0.acct); if (!ac) { toast('請選擇付款帳戶'); return; } if (ac.kind === 'pay' && !accAcct(y0.fund)) { toast('行動支付請選「實際從哪裡扣款」'); return; } if (ac.kind !== 'pay') y0.fund = '';
      const C = prClash(y0), bad = C.filter(y => prDiff(y0, y));
      if (bad.length) { await alertBox(`「${y0.payee}」的「${y0.way}」已經設定成「${bad.map(prPayTxt).join('」「')}」，現在又設定成「${prPayTxt(y0)}」。\n\n同一間店、同一種消費方式有兩種付款方式，記帳時會不知道實際要使用哪一種付款方式，請重新調整（換一種消費方式，或回清單把舊的那一種修改或刪除）。`); return; }
      if (C.length) { await alertBox(`已經有一模一樣的設定：「${y0.payee}・${y0.way} → ${prPayTxt(y0)}」，不用再新增。`); return; }
      const L = prRules(), i = L.findIndex(y => y.id === y0.id);
      if (i >= 0) L[i] = y0; else { const j = L.map(y => y.payee).lastIndexOf(y0.payee); if (j >= 0) L.splice(j + 1, 0, y0); else L.push(y0); }   /* 新的一種放在同一間店的最後面 */
      saveAcc(); done = true; sh.close(); toast(asNew ? '💳 已另存成新的一種' : '💳 已儲存付款方式設定'); res(y0); };
  });
}
/* 舊版（v4.00）有類別欄位：拿掉類別後，同一間店同一種消費方式又一模一樣的就合併成一筆 */
function prMigrate() { const L = DB.acc && DB.acc.prules; if (!L || !L.some(x => 'cat' in x)) return; const out = [];
  L.forEach(x => { delete x.cat; if (!out.some(y => prKey(y) === prKey(x) && !prDiff(x, y))) out.push(x); }); DB.acc.prules = out; saveAcc(); }

/* ---------- 商家／對象管理：收藏店家可以設定放在哪些分類 ----------
   主分類：地圖、收藏頁用的那一個（只能一個）；也出現在：記帳選商家時多放在其他分類（可多選，例如午餐、晚餐都放） */
function placeCatEdit(pl) {
  return new Promise(res => { let main = pl.cat || '', xs = (pl.cats2 || []).slice(), done = false;
    const sh = sheet({title: `🏪 ${pl.name}`, full: true, foot: '<button class="btn" data-a="map" style="flex:0 0 auto">📍 地圖</button><button class="btn pri" data-a="ok">儲存</button>', onClose() { if (!done) res(false); }});
    const draw = () => { const G = payGroups(), shopG = G.filter(g => g.shop);
      sh.body.innerHTML = `<div class="lbl">主分類<small class="muted">（地圖、收藏頁顯示在這個分類）</small></div><div class="pgPick">${shopG.map(g => `<button data-main="${g.id}" class="${g.id === main ? 'on' : ''}" style="--c:${g.color}">${esc(g.icon)} ${esc(g.name)}</button>`).join('')}</div>
        <div class="lbl" style="margin-top:.9rem">也放在這些分類<small class="muted">（可以多選，記帳選商家時這些分類裡也看得到）</small></div><div class="pgPick">${G.filter(g => g.id !== main).map(g => `<button data-x="${g.id}" class="${xs.includes(g.id) ? 'on' : ''}" style="--c:${g.color}">${esc(g.icon)} ${esc(g.name)}${g.shop ? '' : '<small>記帳</small>'}</button>`).join('')}<button data-a="newG" class="add">＋ 新分類</button></div>
        <div class="small muted" style="margin-top:.8rem">例如「小明麵店」主分類放「午餐」，再勾「晚餐」：記帳先選「晚餐」再選商家時，也會看到這間店。</div>`; };
    draw();
    sh.body.addEventListener('click', async e => { const t = e.target.closest('button'); if (!t) return; buzz(8);
      if (t.dataset.main) { main = t.dataset.main; xs = xs.filter(id => id !== main); draw(); }
      else if (t.dataset.x) { const i = xs.indexOf(t.dataset.x); if (i >= 0) xs.splice(i, 1); else xs.push(t.dataset.x); draw(); }
      else if (t.dataset.a === 'newG') { const id = await newPayGroup(); if (id) { if (isShopG(id) && !main) main = id; else xs.push(id); } draw(); } });
    sh.foot.onclick = async e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(10);
      if (b.dataset.a === 'map') { done = true; sh.close(); res(false); accMapFocus(pl.name); return; }
      const ch = true; pl.cat = main; xs = xs.filter(id => id !== main && payGroups().some(g => g.id === id)); if (xs.length) pl.cats2 = xs; else delete pl.cats2; delete pl.xcat; await savePlace(pl);
      done = true; sh.close(); if (ch) { try { renderFav(); } catch (er) {} } toast('✅ 已更新分類'); res(true); };
  });
}
/* ---------- 店家分類設定（記一餐選店家時的「店家分類」） ----------
   依收藏分類列出所有店家，點一間店設定主分類和「也放在這些分類」 */
function storeCatManage() {
  return new Promise(res => { let q = ''; const open = new Set(); const sh = sheet({title: '🏪 店家分類', full: true, onClose() { res(); }});
    sh.body.innerHTML = `<div class="small muted" style="margin:-.2rem 0 .7rem">點店家設定它放在哪些分類。一間店可以同時放在好幾個分類（例如午餐、晚餐都放），記一餐選餐別後就會在那些分類看到它。</div><div class="searchBox" style="margin-bottom:.7rem"><input id="scQ" type="search" placeholder="搜尋店家…"></div><div id="scL"></div>`;
    const tags = p => [p.cat].concat(p.cats2 || []).map((id, i) => { const c = DB.cats.find(x => x.id === id) || payGroups().find(g => g.id === id); return c ? `<i style="--c:${c.color}">${i ? '' : '★ '}${esc(c.icon)} ${esc(c.name)}</i>` : ''; }).join('');
    const draw = () => { const hit = p => !q || (p.name + ' ' + (p.addr || '')).toLowerCase().includes(q), secs = DB.cats.concat([UNCAT]).map(c => ({c, ps: placesIn(c.id).filter(hit)})).filter(x => x.ps.length);
      $('#scL', sh.body).innerHTML = secs.map(({c, ps}) => { const on = q || open.has(c.id || ''); return `<div class="psSec ${on ? 'open' : ''}" style="--c:${c.color}"><button class="psSH" data-cat="${c.id || ''}"><span>${esc(c.icon)}</span><b>${esc(c.name)}</b><em>${ps.length}</em></button>${on ? `<div class="psPL">${ps.map(p => `<button class="psP" data-id="${p.id}"><b>${esc(p.name)}</b><span class="prTags" style="margin-top:.3rem">${tags(p)}</span></button>`).join('')}</div>` : ''}</div>`; }).join('') || '<div class="empty">找不到符合的店家</div>'; };
    draw(); $('#scQ', sh.body).oninput = e => { q = e.target.value.trim().toLowerCase(); draw(); };
    sh.body.addEventListener('click', async e => { const b = e.target.closest('button'); if (!b) return; buzz(8);
      if (b.dataset.cat != null) { if (q) return; const k = b.dataset.cat; if (open.has(k)) open.delete(k); else open.add(k); draw(); return; }
      if (b.dataset.id) { const p = FP().find(x => x.id === b.dataset.id); if (p) { await placeCatEdit(p); [p.cat].concat(p.cats2 || []).forEach(id => open.add(id || '')); draw(); } } }); });
}
