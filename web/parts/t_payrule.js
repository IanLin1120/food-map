/* ---------- 付款方式設定（v4.00） ----------
   先設定好「店家＋消費方式＋類別 → 付款帳戶（行動支付再加實際扣款帳戶）」，
   記一筆選了商家就自動帶入；同一間店可以有很多種組合，
   但同樣的「店家＋消費方式＋類別」只能有一種付款方式（不然會不知道要用哪一種）。
   DB.acc.prules = [{id, payee, way, cat, acct, fund}]，陣列順序就是清單順序（可拖曳） */
const prRules = () => (DB.acc.prules = DB.acc.prules || []);
const prKey = x => [x.payee, x.way, x.cat].join('\u0001');
/* 帳戶顯示：行動支付另外標出實際扣款的帳戶 */
const prPayTxt = x => { const a = accAcct(x.acct); if (!a) return '⚠️ 帳戶已刪除'; const f = a.kind === 'pay' ? accAcct(x.fund || a.fund) : null; return a.n + (f ? ` → ${f.n}` : ''); };
const prCatTxt = x => { const f = catFind('out', x.cat); return f.s ? f.s.n : f.p ? f.p.n : '⚠️ 類別已刪除'; };
const prCatIco = x => { const f = catFind('out', x.cat); return (f.s && f.s.i) || (f.p && f.p.i) || '🏷️'; };
/* 和其他設定打架：同樣的店家＋消費方式＋類別，付款帳戶或扣款帳戶不一樣 */
const prClash = (x, L = prRules()) => L.filter(y => y !== x && y.id !== x.id && prKey(y) === prKey(x));
const prDiff = (x, y) => x.acct !== y.acct || (x.fund || '') !== (y.fund || '');
/* 店家在哪些收藏／記帳分類（顯示在清單上，方便對照） */
function prStoreGroups(n) { const G = payGroups(), out = [];
  (DB.places || []).filter(p => p.name === n).forEach(p => [p.cat].concat(p.xcat || []).forEach(id => { const g = G.find(z => z.id === id); if (g && !out.includes(g)) out.push(g); }));
  DB.acc.payees.filter(y => y.n === n).forEach(y => [y.g].concat(y.g2 || []).forEach(id => { const g = G.find(z => z.id === id); if (g && !out.includes(g)) out.push(g); }));
  return out; }
/* 記帳的類別（早餐）→ 同名的商家分類（早餐）；找不到同名就找名稱互相包含的（飲料 ↔ 飲料店） */
function payGroupForCat(type, cat) { if (!cat) return null; const f = catFind(type, cat), G = payGroups(), nm = [f.s && f.s.n, f.p && f.p.n].filter(Boolean);
  for (const n of nm) { const g = G.find(z => z.name === n); if (g) return g; }
  for (const n of nm) { if ([...n].length < 2) continue; const g = G.find(z => [...z.name].length >= 2 && (z.name.includes(n) || n.includes(z.name))); if (g) return g; }
  return null; }
/* 記一筆：這次可以套用的設定 */
function prCands(payee, way, cat, wayOn, catOn) { let L = prRules().filter(x => x.payee === payee && accAcct(x.acct)); if (!L.length) return [];
  const by = (k, v) => { const M = L.filter(x => x[k] === v); if (M.length) L = M; };
  if (catOn && cat) by('cat', cat); if (wayOn && way) by('way', way); return L; }
function prApply(r, x) { r.way = x.way; if (r.bill) { r.bill.way = x.way; if (r.note) r.note = r.note.replace(/🛒 (購物|消費)方式：.*/, '🛒 消費方式：' + x.way); }
  if (catFind('out', x.cat).p) r.cat = x.cat; r.acct = x.acct; const a = accAcct(x.acct); if (a && a.kind === 'pay') r.fund = x.fund || a.fund || ''; else delete r.fund; }
/* 同一間店有好幾種組合、這次又看不出是哪一種：讓你點一下選 */
function prChoose(L, payee) { return new Promise(res => { let done = false; const sh = sheet({title: `💳 ${payee}`, onClose() { if (!done) res(null); }});
  sh.body.innerHTML = `<div class="small muted" style="margin:-.2rem 0 .7rem">這間店有 ${L.length} 種付款方式設定，這次是哪一種？</div><div class="prPick">${L.map((x, i) => `<button class="card" data-i="${i}"><span class="prPW">${wayIcon(x.way)} ${esc(x.way)}</span><span class="prPC">${esc(prCatIco(x))} ${esc(prCatTxt(x))}</span><b>${esc(prPayTxt(x))}</b></button>`).join('')}</div>`;
  sh.body.onclick = e => { const b = e.target.closest('[data-i]'); if (!b) return; buzz(10); done = true; sh.close(); res(L[+b.dataset.i]); }; }); }
/* 記一筆選完商家：有設定就帶入 */
async function prOnPayee(r, wayOn, catOn) { if (r.type !== 'out' || !r.payee) return false; const L = prCands(r.payee, r.way, r.cat, wayOn, catOn); if (!L.length) return false;
  const ex = L.find(x => x.way === r.way && x.cat === r.cat), x = L.length === 1 ? L[0] : ex || await prChoose(L, r.payee); if (!x) return false;
  prApply(r, x); toast(`💳 已帶入：${x.way}・${prCatTxt(x)}・${prPayTxt(x)}`, 2600); return true; }
/* 記一筆改了消費方式或類別：剛好有一樣的組合就換成那個付款帳戶 */
function prOnChange(r) { if (r.type !== 'out' || !r.payee) return; const x = prRules().find(y => y.payee === r.payee && y.way === r.way && y.cat === r.cat && accAcct(y.acct)); if (!x || (x.acct === r.acct && (x.fund || '') === (r.fund || ''))) return;
  r.acct = x.acct; const a = accAcct(x.acct); if (a && a.kind === 'pay') r.fund = x.fund || a.fund || ''; else delete r.fund; toast(`💳 付款帳戶改成 ${prPayTxt(x)}`, 2200); }

/* ---------- 清單：店家在最左邊，右邊是每一種組合（消費方式・類別・付款方式）；按住拖曳排序 ---------- */
function prList() {
  const sh = sheet({title: '💳 付款方式設定', full: true, foot: '<button class="btn pri" data-a="new">＋ 新增付款方式設定</button>'});
  const groups = () => { const G = []; prRules().forEach(x => { let g = G.find(z => z.n === x.payee); if (!g) G.push(g = {n: x.payee, L: []}); g.L.push(x); }); return G; };
  const draw = () => { const G = groups(), top = sh.body.scrollTop;
    sh.body.innerHTML = `<div class="small muted" style="margin:-.2rem 0 .7rem">記一筆選了商家，會自動帶入這裡設定的消費方式、類別和付款帳戶。同一間店可以設定好幾種組合，但同樣的「店家＋消費方式＋類別」只能有一種付款方式。按住店名或一列拖曳排序。</div>
      ${G.length ? `<div class="prHd"><span>店家</span><span class="prHdR"><span>消費方式</span><span>類別</span><span>付款方式</span></span></div><div class="prL">${G.map(g => { const gs = prStoreGroups(g.n);
        return `<div class="prG card" data-n="${esc(g.n)}"><div class="prS"><b>${esc(g.n)}</b>${gs.length ? `<span class="prTags">${gs.map(z => `<i style="--c:${z.color}">${esc(z.icon)} ${esc(z.name)}</i>`).join('')}</span>` : ''}<button class="prAdd" data-addn="${esc(g.n)}">＋ 組合</button></div>
          <div class="prRows">${g.L.map(x => { const bad = prClash(x).some(y => prDiff(x, y)) || !accAcct(x.acct) || !catFind('out', x.cat).p; return `<button class="prR ${bad ? 'bad' : ''}" data-id="${x.id}"><span>${esc(x.way)}</span><span>${esc(prCatTxt(x))}</span><span><b>${esc(prPayTxt(x))}</b>${bad ? '<em>⚠️ 需要調整</em>' : ''}</span></button>`; }).join('')}</div></div>`; }).join('')}</div>`
      : '<div class="empty"><span class="big">💳</span>還沒有付款方式設定<br><span class="small">例如：大全聯・現場消費・早餐 → 現金<br>按下面「＋ 新增付款方式設定」開始</span></div>'}`;
    sh.body.scrollTop = top;
    const L = $('.prL', sh.body); if (!L) return;
    /* 店家整組拖曳（按住左邊店名）；同一間店裡的組合拖曳（按住那一列） */
    sortable(L, {item: '.prG', handle: '.prS', handleOnly: true, scroller: sh.body, onSort(f, t) { const G2 = groups(), mv = G2.splice(f, 1)[0]; G2.splice(t, 0, mv); DB.acc.prules = [].concat(...G2.map(g => g.L)); saveAcc(); draw(); }});
    sortable(L, {item: '.prR', scope: '.prRows', scroller: sh.body, onSort(f, t, scope) { const n = scope.closest('.prG').dataset.n, G2 = groups(), g = G2.find(z => z.n === n); if (!g) return; const mv = g.L.splice(f, 1)[0]; g.L.splice(t, 0, mv); DB.acc.prules = [].concat(...G2.map(z => z.L)); saveAcc(); draw(); }});
  };
  draw();
  sh.body.addEventListener('click', async e => { const t = e.target.closest('button'); if (!t) return; buzz(8);
    if (t.dataset.addn) { await prEdit({payee: t.dataset.addn}); draw(); return; }
    if (t.dataset.id) { const x = prRules().find(y => y.id === t.dataset.id); if (x) { await prEdit(x); draw(); } } });
  sh.foot.onclick = async e => { if (!e.target.closest('[data-a]')) return; buzz(10); await prEdit({}); draw(); };
}
/* ---------- 新增／編輯一種組合 ---------- */
function prEdit(x0) {
  return new Promise(res => { const isNew = !x0.id, x = Object.assign({id: 'pr' + uid(), payee: '', way: '', cat: '', acct: '', fund: ''}, x0); let openP = '', done = false;
    if (isNew && !x.way) x.way = (DB.scfg.ways || SHOP_WAYS)[0] || '';
    if (isNew && x.payee) { const last = prRules().filter(y => y.payee === x.payee).pop(); if (last) { x.acct = last.acct; x.fund = last.fund || ''; } }   /* 同一間店通常付款方式一樣，先帶上一組的 */
    const sh = sheet({title: isNew ? '💳 新增付款方式設定' : '💳 編輯付款方式設定', full: true, foot: `${isNew ? '' : '<button class="btn danger" data-a="del" style="flex:0 0 auto">刪除</button>'}<button class="btn pri" data-a="ok">儲存</button>`, onClose() { if (!done) res(null); }});
    const draw = () => { const top = sh.body.scrollTop, gs = x.payee ? prStoreGroups(x.payee) : [];
      sh.body.innerHTML = `<div class="lbl">商家<span class="req">必選</span></div><button class="acPayee" data-a="payee">${x.payee ? `<b>${esc(x.payee)}</b>` : '<span class="muted">選擇店家</span>'}<i>›</i></button>${gs.length ? `<div class="prTags" style="margin:.35rem 0 0">${gs.map(z => `<i style="--c:${z.color}">${esc(z.icon)} ${esc(z.name)}</i>`).join('')}</div>` : ''}
        <div class="acWay" style="margin-top:.8rem">${wayBox(x.way)}</div>
        <div class="lbl">類別<span class="req">必選</span></div>${catPickerHtml('out', x.cat, openP)}
        <div class="lbl">付款方式（付款帳戶）<span class="req">必選</span></div>${acctPickerHtml(x.acct, 'acct', x.fund)}
        ${(() => { const C = x.payee && x.way && x.cat ? prClash(x) : [], bad = C.filter(y => prDiff(x, y)); return bad.length ? `<div class="blWarn">⚠️ 這間店「${esc(x.way)}・${esc(prCatTxt(x))}」已經設定成 ${bad.map(y => esc(prPayTxt(y))).join('、')}，同樣的組合不能有兩種付款方式</div>` : ''; })()}`;
      sh.body.scrollTop = top; };
    draw();
    sh.body.addEventListener('click', async e => { const t = e.target.closest('button'); if (!t) return; buzz(8); const d = t.dataset, a = d.a;
      if (a === 'payee') { const p = await pickPayee('out', x.payee, x.cat); if (p) { x.payee = p.n; if (isNew && !x.acct) { const last = prRules().filter(y => y.payee === x.payee).pop(); if (last) { x.acct = last.acct; x.fund = last.fund || ''; } } if (!x.cat && p.cat && catFind('out', p.cat).p) x.cat = p.cat; } draw(); return; }
      if (a === 'way') { x.way = d.w; draw(); return; }
      if (a === 'wayAdd') { const v = await wayManage(); if (WAY_REN[x.way]) x.way = WAY_REN[x.way]; if (v) x.way = v; draw(); return; }
      if (d.par) { openP = d.par; const P = DB.acc.cats.out.find(p => p.id === d.par); if (P && !(P.subs || []).length) x.cat = P.id; draw(); return; }
      if (d.cat) { x.cat = d.cat; draw(); return; }
      if (a === 'parMng') { await catParManage('out'); if (!DB.acc.cats.out.some(p => p.id === openP)) openP = ''; draw(); return; }
      if (a === 'catMng') { await catSubManage('out', d.p); openP = d.p; draw(); return; }
      if (d.kind && !a) { acctPickerHtml.k.acct = d.kind; const L = DB.acc.accts.filter(z => z.kind === d.kind); x.acct = L.length === 1 ? L[0].id : (L.some(z => z.id === x.acct) ? x.acct : ''); if (!L.length) { const ac = await newAcct(d.kind); if (ac) x.acct = ac.id; } const ac2 = accAcct(x.acct); x.fund = ac2 && ac2.kind === 'pay' ? ac2.fund || '' : ''; draw(); return; }
      if (d.acct) { x.acct = d.acct; const ac = accAcct(d.acct); x.fund = ac && ac.kind === 'pay' ? ac.fund || '' : ''; draw(); return; }
      if (d.fund) { x.fund = d.fund; draw(); return; }
      if (a === 'acctMng') { const n0 = DB.acc.accts.length; await acctKindManage(d.kind); if (DB.acc.accts.length > n0 && !accAcct(x.acct)) x.acct = DB.acc.accts[DB.acc.accts.length - 1].id; if (x.acct && !accAcct(x.acct)) x.acct = ''; draw(); return; }
      if (a === 'addAcct') { const ac = await newAcct(d.kind); if (ac) { x.acct = ac.id; draw(); } } });
    sh.foot.onclick = async e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(10);
      if (b.dataset.a === 'del') { if (!await ask(`刪除「${x.payee}・${x.way}・${prCatTxt(x)}」這個付款方式設定？`, '刪除', true)) return; DB.acc.prules = prRules().filter(y => y.id !== x.id); saveAcc(); done = true; sh.close(); res(null); return; }
      if (!x.payee) { toast('請選擇商家'); return; } if (!x.way) { toast('請選擇消費方式'); return; } if (!catFind('out', x.cat).p) { toast('請選擇類別'); return; }
      const ac = accAcct(x.acct); if (!ac) { toast('請選擇付款帳戶'); return; } if (ac.kind === 'pay' && !accAcct(x.fund)) { toast('行動支付請選「實際從哪裡扣款」'); return; } if (ac.kind !== 'pay') x.fund = '';
      const C = prClash(x), bad = C.filter(y => prDiff(x, y));
      if (bad.length) { await alertBox(`「${x.payee}・${x.way}・${prCatTxt(x)}」已經設定成「${bad.map(prPayTxt).join('」「')}」，現在又設定成「${prPayTxt(x)}」。\n\n同樣的店家、消費方式、類別有兩種付款方式，記帳時會不知道實際要使用哪一種付款方式，請重新調整（改消費方式或類別，或把舊的那一組刪掉）。`); return; }
      if (C.length) { await alertBox(`已經有一模一樣的設定：「${x.payee}・${x.way}・${prCatTxt(x)} → ${prPayTxt(x)}」，不用再新增。`); return; }
      const L = prRules(), i = L.findIndex(y => y.id === x.id);
      if (i >= 0) L[i] = x; else { const j = L.map(y => y.payee).lastIndexOf(x.payee); if (j >= 0) L.splice(j + 1, 0, x); else L.push(x); }   /* 新組合放在同一間店的最後面 */
      saveAcc(); done = true; sh.close(); toast('💳 已儲存付款方式設定'); res(x); };
  });
}

/* ---------- 商家／對象管理：收藏店家可以設定放在哪些分類 ----------
   主分類：地圖、收藏頁用的那一個（只能一個）；也出現在：記帳選商家時多放在其他分類（可多選，例如午餐、晚餐都放） */
function placeCatEdit(pl) {
  return new Promise(res => { let main = pl.cat || '', xs = (pl.xcat || []).slice(), done = false;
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
      const ch = pl.cat !== main; pl.cat = main; xs = xs.filter(id => id !== main && payGroups().some(g => g.id === id)); if (xs.length) pl.xcat = xs; else delete pl.xcat; await savePlace(pl);
      done = true; sh.close(); if (ch) { try { renderFav(); } catch (er) {} } toast('✅ 已更新分類'); res(true); };
  });
}
