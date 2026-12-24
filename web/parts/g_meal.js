/* ============================================================
   點餐：月曆 + 每天吃什麼（餐別 → 店家 → 誰吃什麼、單價、數量、小計）
   DB.mcfg = {types:[{id,name,icon}], people:[{id,name,icon}], custom:[{id,place,pname,n,p}]}
   DB.days = {'2026-11-18': [{id, type, place, pname, items:[{id, who, n, s, p, q}]}]}
   ============================================================ */
const MEAL_DEF_TYPES = [['早餐', '🍳'], ['午餐', '🍱'], ['晚餐', '🍽️'], ['宵夜', '🌙'], ['點心', '🍰'], ['飲料', '🧋']];
const PERSON_EMOJI = '🙂 😀 😎 🤓 🥰 😺 🐶 🐻 🐼 🐰 👨 👩 👦 👧 👴 👵 🧑 👶 🧔 👱 🧑‍💼 🧑‍🍳 👨‍👩‍👧 ⭐ ❤️ 💙 💚 💛'.split(' ');
const MWD = ['日', '一', '二', '三', '四', '五', '六'];
const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const ymdDate = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const money = v => { const n = Math.round((+v || 0) * 100) / 100; return (n < 0 ? '-$' : '$') + Math.abs(n).toLocaleString('en-US'); };
const numP = v => { const n = parseFloat(String(v == null ? '' : v).replace(/[^\d.]/g, '')); return isNaN(n) ? 0 : n; };
const saveMcfg = debounce(() => { if (DB.mcfg) IDB.put('kv', 'mcfg', DB.mcfg).catch(saveErr); }, 200);
const saveDays = debounce(() => { if (DB.days) IDB.put('kv', 'days', DB.days).catch(saveErr); }, 200);
async function loadMeal() {
  DB.mcfg = await IDB.get('kv', 'mcfg').catch(() => null) || {types: MEAL_DEF_TYPES.map(([name, icon], i) => ({id: 't' + i + uid(), name, icon})), people: [{id: 'u' + uid(), name: '我', icon: '🙂'}], custom: []};
  DB.mcfg.custom = DB.mcfg.custom || []; DB.days = await IDB.get('kv', 'days').catch(() => null) || {}; DB.lists = await IDB.get('kv', 'lists').catch(() => null) || {};
}
const mType = id => DB.mcfg.types.find(t => t.id === id) || (id === '__acc' ? {id, name: '明細', icon: '🧾'} : {id, name: '（已刪除的餐別）', icon: '🍴'});
const FP = () => DB.side ? DB.side.food.places : DB.places;
const mWho = id => DB.mcfg.people.find(u => u.id === id) || (id === '_' ? {id, name: '未指定', icon: '👤'} : {id, name: '（已刪除）', icon: '👤'});
/* 一起吃：x.who = '*'、x.share = [人id…]，金額平均分攤 */
const SHARE = '*';
const isShare = x => x.who === SHARE && Array.isArray(x.share) && x.share.length > 1;
const pOrd = id => { const i = DB.mcfg.people.findIndex(u => u.id === id); return i < 0 ? 999 : i; };
const sortIds = ids => [...new Set(ids)].sort((a, b) => pOrd(a) - pOrd(b));
const wkey = x => isShare(x) ? 'S:' + sortIds(x.share).join(',') : x.who;
const keyIds = k => String(k || '').startsWith('S:') ? k.slice(2).split(',') : [k];
const shareNames = ids => ids.map(id => mWho(id).name).join('、');
const xAmt = x => numP(x.p) * (x.q || 0);
/* 一起吃可以自訂每個人付多少：m.shw = {群組key: {人id: 金額}}，品項變動時照比例分 */
const shKey = ids => 'S:' + sortIds(ids).join(',');
const shCustom = (m, ids) => { const w = (m.shw || {})[shKey(ids)]; return w && ids.reduce((s, id) => s + (+w[id] || 0), 0) > 0 ? w : null; };
const shFrac = (m, ids) => { const w = shCustom(m, ids), sw = w ? ids.reduce((s, id) => s + (+w[id] || 0), 0) : 0; return id => sw ? (+w[id] || 0) / sw : 1 / ids.length; };
function perOf(m) { const per = {}; (m.items || []).forEach(x => { const t = xAmt(x); if (isShare(x)) { const f = shFrac(m, x.share); x.share.forEach(id => { per[id] = (per[id] || 0) + t * f(id); }); } else per[x.who] = (per[x.who] || 0) + t; }); return per; }
function shareOf(m) { const per = {}; (m.items || []).filter(isShare).forEach(x => { const f = shFrac(m, x.share); x.share.forEach(id => { per[id] = (per[id] || 0) + xAmt(x) * f(id); }); }); return per; }
/* 一起吃這組每個人分到多少（文字） */
const shSplitTxt = (m, ids, st, fm) => { fm = fm || money; const f = shFrac(m, ids); return shCustom(m, ids) ? ids.map(id => `${mWho(id).name} ${fm(st * f(id))}`).join('・') : `每人 ${fm(st / ids.length)}`; };
function shareSplitEdit(m, ids) {
  const st = (m.items || []).filter(x => isShare(x) && shKey(x.share) === shKey(ids)).reduce((a, x) => a + xAmt(x), 0), w0 = shCustom(m, ids), f = shFrac(m, ids);
  let mode = w0 ? 'c' : 'e'; const v = {}; ids.forEach(id => { v[id] = Math.round(st * f(id) * 100) / 100; });
  const sh = sheet({title: '👥 一起吃・怎麼分', foot: '<div class="grow ordTot" id="ssT"></div><button class="btn pri" data-a="ok" style="flex:0 0 auto">儲存</button>'});
  const sum = () => ids.reduce((s, id) => s + (+v[id] || 0), 0);
  const tot = () => { const d = Math.round((st - sum()) * 100) / 100; $('#ssT', sh.foot).innerHTML = mode === 'e' ? `共 <b>${money(st)}</b>・每人 ${money(st / ids.length)}` : d ? `<span style="color:var(--danger)">${d > 0 ? '還差' : '多了'} ${money(Math.abs(d))}</span>` : `✅ 合計 ${money(st)}`; };
  const draw = () => { sh.body.innerHTML = `<div class="small muted" style="margin-bottom:.6rem">${esc(shareNames(ids))} 一起吃的品項共 <b>${money(st)}</b></div>
    <div class="seg two" style="margin-bottom:.8rem"><button data-md="e" class="${mode === 'e' ? 'on' : ''}">平均分攤</button><button data-md="c" class="${mode === 'c' ? 'on' : ''}">自訂金額</button></div>
    ${mode === 'c' ? `<div class="ssL">${ids.map((id, i) => `<label class="ssR"><span class="ssI">${esc(mWho(id).icon)}</span><b class="grow">${esc(mWho(id).name)}</b><input type="number" inputmode="decimal" data-id="${id}" value="${v[id]}"></label>`).join('')}</div>
      <div class="small muted" style="margin-top:.5rem">改一人金額，最後一位自動補齊。</div>` : `<div class="ssL">${ids.map(id => `<div class="ssR"><span class="ssI">${esc(mWho(id).icon)}</span><b class="grow">${esc(mWho(id).name)}</b><span>${money(st / ids.length)}</span></div>`).join('')}</div>`}`; tot(); };
  draw();
  sh.body.addEventListener('click', e => { const b = e.target.closest('[data-md]'); if (!b) return; buzz(8); mode = b.dataset.md; if (mode === 'c' && !w0) ids.forEach(id => { v[id] = Math.round(st / ids.length * 100) / 100; }); draw(); });
  sh.body.addEventListener('input', e => { const i = e.target.closest('input[data-id]'); if (!i) return; v[i.dataset.id] = numP(i.value); const last = ids[ids.length - 1];
    if (i.dataset.id !== last && ids.length > 1) { const rest = Math.round((st - ids.slice(0, -1).reduce((s, id) => s + (+v[id] || 0), 0)) * 100) / 100; v[last] = Math.max(0, rest); const li = $(`input[data-id="${last}"]`, sh.body); if (li) li.value = v[last]; } tot(); });
  sh.foot.onclick = e => { if (!e.target.closest('[data-a="ok"]')) return; buzz(15); m.shw = m.shw || {};
    if (mode === 'e') delete m.shw[shKey(ids)]; else { if (Math.abs(sum() - st) > .01) { toast('每個人的金額加起來要等於 ' + money(st)); return; } m.shw[shKey(ids)] = Object.assign({}, v); }
    if (!Object.keys(m.shw).length) delete m.shw; sh.close(); mealChanged(); toast(mode === 'e' ? '已改回平均分攤' : '✅ 已儲存每個人要付的金額'); };
}
const ownIds = m => sortIds((m.items || []).filter(x => !isShare(x)).map(x => x.who));
const allIds = m => sortIds((m.items || []).flatMap(x => isShare(x) ? x.share : [x.who]));
function shareSets(m) { const L = []; (m.items || []).filter(isShare).forEach(x => { const k = wkey(x); let g = L.find(y => y.key === k); if (!g) L.push(g = {key: k, ids: keyIds(k), xs: []}); g.xs.push(x); }); return L; }
const mealTotal = m => (m.items || []).reduce((s, x) => s + numP(x.p) * (x.q || 0), 0);
/* 一餐有品項折扣、整單折扣・優惠券、費用時，用分帳的算法算出實付和每個人要付的 */
const mealAdj = m => !!((m.disc || []).length || (m.odisc || []).length || (m.fees || []).length);
const mealCalc = m => { const b = mealAdj(m) && mealBillObj(m); return b ? billCalc(b) : null; };
const mealNet = m => { const c = mealCalc(m); return c ? c.computed : mealTotal(m); };
const perNet = m => { const c = mealCalc(m); return c ? c.per : perOf(m); };
const dayTotal = k => (DB.days[k] || []).reduce((s, m) => s + mealNet(m), 0);

const Meal = {sel: ymd(new Date()), ym: null};

/* ---------- 主畫面 ---------- */
/* 舊版點餐的選項可能跟品項本身的份量矛盾（例如「特製涼麵 (特大量)」卻記著「一般量」）：份量以品項為準，把矛盾的份量選項拿掉 */
function itemSize(x) { if (x.s) return x.s; const m = String(x.n || '').match(/[（(]([^()（）]+)[)）]\s*$/); return m && isSizeWord(m[1].trim()) ? m[1].trim() : ''; }
function fixOptSize(x) { const z = itemSize(x); if (!z || !x.o) return false; const sz = w => isSizeWord(w) || /^(麵|飯|份)?量?加大$|^加大/.test(w);
  const a = String(x.o).split(/[，,]/).map(w => w.trim()).filter(Boolean), b = a.filter(w => !sz(w) || w === z); if (b.length === a.length) return false; if (b.length) x.o = b.join('，'); else delete x.o; return true; }
function fixAllOptSize() { if (fixAllOptSize.done) return; fixAllOptSize.done = 1; let n = 0; Object.values(DB.days || {}).forEach(L => (L || []).forEach(m => (m.items || []).forEach(x => { if (fixOptSize(x)) n++; }))); if (n) saveDays(); }
function renderMeal() { fixAllOptSize();
  const box = $('#mealBody'); if (!box) return; const sel = ymdDate(Meal.sel); if (!Meal.ym) Meal.ym = [sel.getFullYear(), sel.getMonth()];
  const [Y, Mo] = Meal.ym, first = new Date(Y, Mo, 1), nd = new Date(Y, Mo + 1, 0).getDate(), today = ymd(new Date()), yNow = new Date().getFullYear();
  const yrs = []; for (let y = Math.min(yNow - 5, Y); y <= Math.max(yNow + 2, Y); y++) yrs.push(y);
  let cells = ''; for (let i = 0; i < first.getDay(); i++) cells += '<span class="cd emp"></span>';
  for (let d = 1; d <= nd; d++) { const k = ymd(new Date(Y, Mo, d)), ms = DB.days[k] || [], t = dayTotal(k), dow = (first.getDay() + d - 1) % 7;
    cells += `<button class="cd ${k === Meal.sel ? 'sel' : ''} ${k === today ? 'tdy' : ''} ${dow === 0 || dow === 6 ? 'we' : ''}" data-d="${k}"><b>${d}</b>${ms.length || dayLists(k).length ? `<span class="dots">${ms.length ? '<em class="dot"></em>' : ''}${dayLists(k).length ? '<em class="dot ls"></em>' : ''}</span>` : ''}</button>`; }
  const ms = DB.days[Meal.sel] || [];
  updMealSub();
  /* 每個人今天的總金額 */
  const per = {}; ms.forEach(m => { const pm = perNet(m); Object.keys(pm).forEach(id => { per[id] = (per[id] || 0) + pm[id]; }); });
  const order = DB.mcfg.people.map(u => u.id).concat(Object.keys(per).filter(id => !DB.mcfg.people.some(u => u.id === id))).filter(id => per[id] != null);
  box.innerHTML = `<div class="cal card">
      ${calHead(Y, Mo)}
      <div class="calWd">${MWD.map((w, i) => `<span class="${i === 0 || i === 6 ? 'we' : ''}">${w}</span>`).join('')}</div>
      <div class="calG">${cells}</div></div>
    <div class="dayHead"><b class="dhD">${sel.getMonth() + 1}月${sel.getDate()}日 星期${MWD[sel.getDay()]}</b><span class="grow"></span>${ms.length ? `<span class="dayTot">${money(dayTotal(Meal.sel))}</span><button class="btn sm" data-a="export">📤 匯出</button>` : ''}</div>
    ${ms.length ? `<div class="secT">🍱 餐點（${ms.length}）</div>` : ''}${ms.map(mealCard).join('')}
    ${dayLists(Meal.sel).length ? `<div class="secT">🛒 購物清單（${dayLists(Meal.sel).length}）</div>${dayLists(Meal.sel).map(listCard).join('')}` : ''}
    ${!ms.length && !dayLists(Meal.sel).length ? '<div class="empty mealEmpty"><span class="big">📒</span>這天還沒有安排<br><span class="small">按上面的「🍱 記一餐」記錄吃什麼、誰付多少，<br>或「🛒 購物清單」列出要買的東西</span></div>' : ''}
    ${order.length ? `<div class="perSum card"><div class="psH">👥 每個人這天的總金額</div>${order.map(id => { const u = mWho(id); return `<div class="psR"><span class="psI">${esc(u.icon)}</span><b class="grow">${esc(u.name)}</b><span>${money(per[id])}</span></div>`; }).join('')}<div class="psR tot"><b class="grow">合計</b><span>${money(dayTotal(Meal.sel))}</span></div></div>` : ''}`;
  $$('.slist', box).forEach(bindListSort);
}
function updMealSub() { const sel = ymdDate(Meal.sel), ms = DB.days[Meal.sel] || [], ls = dayLists(Meal.sel), left = ls.reduce((t, l) => t + (l.items || []).length, 0);
  $('#mealSub').textContent = `${sel.getMonth() + 1}月${sel.getDate()}日（${MWD[sel.getDay()]}）${ms.length ? ' · ' + ms.length + ' 餐' : ''}${ls.length ? ` · 🛒 ${left ? '待買 ' + left : '已買齊'}` : ''}`; }
function mealCard(m) {
  const T = mType(m.type), P = FP().find(x => x.id === m.place), groups = ownIds(m), shs = shareSets(m), per = perOf(m), sha = shareOf(m), any = (m.items || []).length, W = webOf(m), waiting = !any && W && webOpen(W);
  const tbl = xs => `<table class="mlT"><tr><th class="n">品項</th><th>單價</th><th>數量</th><th>小計</th></tr>${xs.map(x => `<tr data-i="${x.id}"><td class="n" data-a="editItem">${esc(x.n)}${xTags(x)}</td><td class="r">${money(x.p)}</td><td class="qc"><span class="q"><button data-a="qm">−</button><b>${x.q}</b><button data-a="qp">＋</button></span></td><td class="r b">${money(xAmt(x))}</td></tr>`).join('')}</table>`;
  return `<div class="meal card" data-m="${m.id}">
    <div class="mlH"><div class="grow"><b>${esc(T.name)}</b><div class="mlS" data-a="store">${m.place || m.pname ? '🏪 ' + esc(P ? P.name : m.pname || '') : '<span class="muted">未選店家</span>'}</div>${m.at ? `<div class="mlW" data-a="mWhen">🕒 ${esc(whenTxt(m.at))} 點餐</div>` : ''}</div>${m.place || m.pname ? `<button class="ic mlTel ${mealPhone(m) ? '' : 'none'}" data-a="tel" aria-label="打電話">📞</button>` : ''}<button class="btn sm pri" data-a="order">＋ 點餐</button><button class="ic" data-a="mMore" aria-label="更多">⋯</button></div>
    ${any ? groups.map(id => { const u = mWho(id), xs = m.items.filter(x => !isShare(x) && x.who === id);
      return `<div class="mlP"><div class="mlPH"><span>${esc(u.icon)}</span><b class="grow">${esc(u.name)}</b><span class="mlPT">${money(per[id])}${sha[id] ? `<small>含一起吃 ${money(sha[id])}</small>` : ''}</span></div>${tbl(xs)}</div>`; }).join('')
      + shs.map(g => { const st = g.xs.reduce((a, x) => a + xAmt(x), 0);
        return `<div class="mlP share"><div class="mlPH"><span>👥</span><b class="grow">一起吃・${esc(shareNames(g.ids))}</b><button class="mlPT mlShB" data-a="shSplit" data-k="${g.key}">${money(st)}<small>${shCustom(m, g.ids) ? '自訂 ✎' : '每人 ' + money(st / g.ids.length) + ' ✎'}</small></button></div>${tbl(g.xs)}${shCustom(m, g.ids) ? `<div class="mlShN">${esc(shSplitTxt(m, g.ids, st))}</div>` : ''}${g.ids.filter(id => !groups.includes(id)).length ? `<div class="mlShN">${g.ids.filter(id => !groups.includes(id)).map(id => `${esc(mWho(id).name)} 這餐 ${money(per[id])}`).join('・')}</div>` : ''}</div>`; }).join('')
      : waiting ? `<div class="mlNone mlWait" data-a="webP">📡 線上點餐中，按這裡看大家送出了沒</div>` : `<div class="mlNone">還沒有點餐，按「＋ 點餐」選誰要吃什麼</div>`}
    ${any ? `${mealAdj(m) ? mealAdjHtml(m) : ''}<div class="mlF"><span class="grow">${esc(T.name)}${mealAdj(m) ? '應付' : '合計'} · ${m.items.reduce((s, x) => s + (x.q || 0), 0)} 份</span><b>${money(mealNet(m))}</b></div><div class="mlBtns"><button class="mlAccB sub" data-a="mDisc">🏷️ 折扣・費用</button><button class="mlAccB ${mealAccRec(m) ? 'done' : ''}" data-a="mAcc">${mealAccRec(m) ? (mealAccRec(m).pool ? '✓ 已記合資' : '✓ 已記帳') : '📒 記成一筆帳'}</button></div>` : ''}</div>`;
}
const curMeal = id => (DB.days[Meal.sel] || []).find(m => m.id === id);
function mealChanged() { const L = DB.days[Meal.sel]; if (L && !L.length) delete DB.days[Meal.sel]; saveDays(); renderMeal(); }

function initMeal() {
  const box = $('#mealBody');
  $('#mealToday').onclick = () => { const d = new Date(); Meal.sel = ymd(d); Meal.ym = [d.getFullYear(), d.getMonth()]; renderMeal(); };
  $('#mealSet').onclick = () => openMealSettings(); $('#mealFind').onclick = () => openMealSearch();
  $('#mealRec').onclick = () => { buzz(12); webRecords(); }; setTimeout(() => { webBadge(); webSyncAll(); }, 2500); document.addEventListener('visibilitychange', () => { if (!document.hidden) webSyncAll(); });
  box.addEventListener('fm:addMeal', async () => { const t = await pickMealType(); if (!t) return; const st = await pickStore('', t); if (st === undefined) return;
    const nm = {id: 'm' + uid(), type: t.id, place: st ? st.id || '' : '', pname: st ? st.name : '', items: []}; (DB.days[Meal.sel] = DB.days[Meal.sel] || []).push(nm); mealChanged(); openOrder(nm, {dropEmpty: true}); });
  initLists();
  box.addEventListener('change', e => { if (e.target.id === 'calY') Meal.ym[0] = +e.target.value; else if (e.target.id === 'calM') Meal.ym[1] = +e.target.value; else return;
    const nd = new Date(Meal.ym[0], Meal.ym[1] + 1, 0).getDate(), d = Math.min(ymdDate(Meal.sel).getDate(), nd); Meal.sel = ymd(new Date(Meal.ym[0], Meal.ym[1], d)); renderMeal(); });
  box.addEventListener('click', async e => { const b = e.target.closest('[data-a],[data-d]'); if (!b) return;
    if (b.dataset.d) { Meal.sel = b.dataset.d; renderMeal(); return; }
    const a = b.dataset.a, card = b.closest('.meal'), m = card && curMeal(card.dataset.m);
    if (a === 'ymY' || a === 'ymM') { const r = await ymPick(Meal.ym[0], Meal.ym[1], a === 'ymY' ? 'y' : 'm'); if (!r) return; Meal.ym = r; const nd = new Date(r[0], r[1] + 1, 0).getDate(); Meal.sel = ymd(new Date(r[0], r[1], Math.min(ymdDate(Meal.sel).getDate(), nd))); renderMeal(); return; }
    if (a === 'pm' || a === 'nm') { const d = new Date(Meal.ym[0], Meal.ym[1] + (a === 'pm' ? -1 : 1), 1); Meal.ym = [d.getFullYear(), d.getMonth()]; const nd = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); Meal.sel = ymd(new Date(d.getFullYear(), d.getMonth(), Math.min(ymdDate(Meal.sel).getDate(), nd))); renderMeal(); }
    else if (a === 'addMeal') { const t = await pickMealType(); if (!t) return; const st = await pickStore('', t); if (st === undefined) return;
      const nm = {id: 'm' + uid(), type: t.id, place: st ? st.id || '' : '', pname: st ? st.name : '', items: []}; (DB.days[Meal.sel] = DB.days[Meal.sel] || []).push(nm); mealChanged(); openOrder(nm); }
    else if (a === 'export') openExport(Meal.sel);
    else if (!m) return;
    else if (a === 'order') openOrder(m);
    else if (a === 'mWhen') mealWhenEdit(m);
    else if (a === 'webP') { const r = webOf(m); if (r) { buzz(12); webOrderPanel(r); } }
    else if (a === 'store') { const st = await pickStore(m.place); if (st === undefined) return; m.place = st ? st.id || '' : ''; m.pname = st ? st.name : ''; mealChanged(); }
    else if (a === 'mMore') mealMore(m);
    else if (a === 'mAcc') mealToAcc(m, Meal.sel);
    else if (a === 'mDisc') mealDiscEdit(m);
    else if (a === 'shSplit') shareSplitEdit(m, keyIds(b.dataset.k));
    else if (a === 'tel') { let ph = mealPhone(m);
      if (!ph) { const v = ((await askText(`「${storeName(m)}」還沒有電話，輸入後會記住`, '', '例如 037-590111')) || '').trim(); if (!v) return; const P = FP().find(x => x.id === m.place); if (P) { P.phone = v; savePlace(P); } else m.phone = v; saveDays(); ph = v; renderMeal(); }
      openUrl('tel:' + ph.replace(/[^\d+]/g, '')); }
    else if (a === 'qm' || a === 'qp') { const x = m.items.find(i => i.id === b.closest('tr').dataset.i); if (!x) return; buzz(10);
      if (a === 'qp') x.q++; else if (x.q > 1) x.q--; else { if (!await ask(`要刪除「${x.n}」嗎？`, '刪除', true)) return; m.items.splice(m.items.indexOf(x), 1); } mealChanged(); }
    else if (a === 'editItem') { const x = m.items.find(i => i.id === b.closest('tr').dataset.i); if (x) editMealItem(m, x); } });
}
/* 點餐 → 記成一筆帳：一起吃的品項分給那幾個人，自己的品項給自己，直接變成記帳（含分帳） */
/* 點餐卡上的折扣・費用摘要 */
function mealAdjHtml(m) { const c = mealCalc(m); if (!c) return '';
  return `<div class="mlAdj">${c.sumDisc ? `<div><span class="grow">🏷️ 品項折扣</span><b class="dscT">-${money(c.sumDisc)}</b></div>` : ''}${c.sumOd ? `<div><span class="grow">🎟️ 整單折扣・優惠券</span><b class="dscT">-${money(c.sumOd)}</b></div>` : ''}${c.sumFee ? `<div><span class="grow">🛵 費用</span><b>+${money(c.sumFee)}</b></div>` : ''}<div class="mlAdjP">${pOrder(Object.keys(c.per)).map(id => `<span>${esc(mWho(id).icon)}${esc(mWho(id).name)} <b>${money(c.per[id])}</b></span>`).join('')}</div></div>`; }
/* 記一餐的折扣・費用：和記帳明細一樣有品項折扣、整單折扣・優惠券、費用，記成一筆帳時一起帶過去 */
function mealDiscEdit(m) {
  m.disc = m.disc || []; m.odisc = m.odisc || []; m.fees = m.fees || [];
  const bx = () => { const b = mealBillObj(m) || {items: []}; b.disc = m.disc; b.odisc = m.odisc; b.fees = m.fees; return b; };
  const sh = sheet({title: '🏷️ 折扣・費用・' + mType(m.type).name, full: true, foot: '<div class="grow ordTot" id="mdT"></div><button class="btn pri" data-a="done" style="flex:0 0 auto">完成</button>', onClose() { saveDays(); renderMeal(); }});
  const draw = () => { const b = bx(); discSync(b); const c = billCalc(b), ids = pOrder(Object.keys(c.per)), top = sh.body.scrollTop;
    sh.body.innerHTML = `<div class="ebSec"><div class="msH"><b class="grow">🛍️ 品項（${b.items.length}）</b></div>
        ${b.items.map(x => { const dsc = c.itemDisc[x.id] || 0; return `<div class="ebR ro"><div class="grow"><b>${esc(x.n)}</b><small>${x.q > 1 ? `${money(x.p)} × ${x.q}・` : ''}${dsc ? `${money(x.amt)} <span class="dscT">折 -${money(dsc)}</span> → <b>${money(x.amt - dsc)}</b>` : money(x.amt)}</small></div><span class="pplC">${(x.ppl || []).map(id => `<i>${esc(mWho(id).icon)}${esc(mWho(id).name)}</i>`).join('')}</span></div>`; }).join('')}</div>
      <div class="ebSec"><div class="msH"><b class="grow">🏷️ 品項折扣（${m.disc.length}）</b><button class="btn sm" data-a="addDisc">＋ 折扣</button></div><div class="small muted" style="margin:-.2rem 0 .4rem">折扣金額、組合價或打折，勾選套用的品項</div>
        ${m.disc.map(d => `<div class="ebR ${(d.items || []).length ? '' : 'warn'}" data-d="${d.id}"><div class="grow" data-a="editDisc"><b>${esc(d.n)}</b><small class="dscT">${d.kind && d.kind !== 'amt' ? esc(discLabel(d)) + '・' : ''}-${money(d.amt)}</small></div><button class="pplBtn" data-a="discItems"><span class="pplC ${(d.items || []).length ? '' : 'none'}">${(d.items || []).length ? (d.items || []).map(id => { const x = b.items.find(y => y.id === id); return x ? `<i>${esc(x.n.slice(0, 8))}</i>` : ''; }).join('') : '選品項'}</span></button></div>`).join('')}</div>
      <div class="ebSec"><div class="msH"><b class="grow">🎟️ 整單折扣・優惠券（${m.odisc.length}）</b><button class="btn sm" data-a="addOd">＋</button></div>
        ${m.odisc.map(d => `<div class="ebR ${(d.ppl || []).length ? '' : 'warn'}" data-o="${d.id}"><div class="grow" data-a="editOd"><b>${esc(d.n)}</b><small class="dscT">-${money(d.amt)}${(d.ppl || []).length > 1 ? `（每人 ${money(d.amt / d.ppl.length)}）` : ''}</small></div><button class="pplBtn" data-a="odWho"><span class="pplC ${(d.ppl || []).length ? '' : 'none'}">${(d.ppl || []).length ? d.ppl.map(id => `<i>${esc(mWho(id).icon)}${esc(mWho(id).name)}</i>`).join('') : '選誰分'}</span></button></div>`).join('')}</div>
      <div class="ebSec"><div class="msH"><b class="grow">🛵 費用（${m.fees.length}）</b><button class="btn sm" data-a="addFee">＋</button></div><div class="small muted" style="margin:-.2rem 0 .4rem">外送費、平台費、包材費…</div>
        ${m.fees.map(d => `<div class="ebR ${(d.ppl || []).length ? '' : 'warn'}" data-f="${d.id}"><div class="grow" data-a="editFee"><b>${esc(d.n)}</b><small>${money(d.amt)}${(d.ppl || []).length > 1 ? `（每人 ${money(d.amt / d.ppl.length)}）` : ''}</small></div><button class="pplBtn" data-a="feeWho"><span class="pplC ${(d.ppl || []).length ? '' : 'none'}">${(d.ppl || []).length ? d.ppl.map(id => `<i>${esc(mWho(id).icon)}${esc(mWho(id).name)}</i>`).join('') : '選誰分'}</span></button></div>`).join('')}</div>
      <div class="ebSum card"><div class="psR"><span class="grow">品項合計</span><span>${money(c.sumItems)}</span></div>${c.sumDisc ? `<div class="psR"><span class="grow">品項折扣</span><span class="dscT">-${money(c.sumDisc)}</span></div>` : ''}${c.sumOd ? `<div class="psR"><span class="grow">整單折扣</span><span class="dscT">-${money(c.sumOd)}</span></div>` : ''}${c.sumFee ? `<div class="psR"><span class="grow">費用</span><span>+${money(c.sumFee)}</span></div>` : ''}
        <div class="psR tot"><b class="grow">應付合計</b><span>${money(c.computed)}</span></div>
        ${ids.map(id => `<div class="psR"><span class="psI">${esc(mWho(id).icon)}</span><b class="grow">${esc(mWho(id).name)}</b><span>${money(c.per[id])}</span></div>`).join('')}</div>`;
    $('#mdT', sh.foot).innerHTML = billWarn(c).length ? `<span style="color:var(--danger)">⚠️ ${esc(billWarn(c)[0])}</span>` : `應付 <b>${money(c.computed)}</b>`; sh.body.scrollTop = top; };
  draw();
  sh.body.addEventListener('click', async e => { const t = e.target.closest('[data-a]'); if (!t) return; const a = t.dataset.a, row = t.closest('.ebR'), b = bx(); buzz(8);
    const D = row && row.dataset.d && m.disc.find(d => d.id === row.dataset.d), O = row && row.dataset.o && m.odisc.find(d => d.id === row.dataset.o), F = row && row.dataset.f && m.fees.find(d => d.id === row.dataset.f);
    const allIds = [...new Set(b.items.flatMap(x => x.ppl || []))];
    if (a === 'addDisc' || (a === 'editDisc' && D)) await invDiscEdit(b, D ? m.disc.indexOf(D) : -1, '品項折扣');
    else if (a === 'discItems' && D) { const L = await pickItems(b, D); if (L) { D.items = L; D.auto = false; } }
    else if (a === 'addOd' || (a === 'editOd' && O)) { const n0 = m.odisc.length; await editAmtRow(b, 'odisc', O); if (m.odisc.length > n0) { const d = m.odisc[m.odisc.length - 1]; if (!(d.ppl || []).length) d.ppl = allIds; } }
    else if (a === 'addFee' || (a === 'editFee' && F)) { const n0 = m.fees.length; await editAmtRow(b, 'fees', F); if (m.fees.length > n0) { const d = m.fees[m.fees.length - 1]; if (!(d.ppl || []).length) d.ppl = allIds; } }
    else if (a === 'odWho' && O) { const L = await pickPeople(O.ppl, `「${O.n}」由誰均攤？`); if (L) O.ppl = L; }
    else if (a === 'feeWho' && F) { const L = await pickPeople(F.ppl, `「${F.n}」由誰均攤？`); if (L) F.ppl = L; }
    else return; saveDays(); draw(); });
  sh.foot.addEventListener('click', e => { if (e.target.closest('[data-a="done"]')) sh.close(); });
}
/* 只把選到的人記進帳：自己點的照算；一起吃的只算選到的人那幾份；費用、整單折扣照人數比例 */
function billOnly(b, inc) { if (!inc) return b; const S = new Set(inc), r2 = n => Math.round(n * 100) / 100, old = {};
  b.items = b.items.filter(x => { old[x.id] = numP(x.amt); const ids = x.ppl || []; if (!ids.length) return true; const keep = ids.filter(id => S.has(id)); if (!keep.length) return false; if (keep.length === ids.length) return true;
    const f = keep.reduce((s, id) => s + pFrac(x, id), 0); x.amt = r2(numP(x.amt) * f); x.q = Math.round((x.q || 1) * f * 100) / 100; x.p = x.q ? r2(x.amt / x.q) : x.amt; if (x.pw) { const w = {}; keep.forEach(id => { w[id] = x.pw[id]; }); x.pw = w; } x.ppl = keep; return true; });
  b.disc = (b.disc || []).map(d => { const its = (d.items || []).filter(id => b.items.some(x => x.id === id)); if (!its.length) return null; const o = its.reduce((s, id) => s + old[id], 0), nw = its.reduce((s, id) => s + numP(b.items.find(x => x.id === id).amt), 0); if (Math.abs(o - nw) < .01) return Object.assign(d, {items: its}); return Object.assign(d, {items: its, kind: 'amt', amt: r2(numP(d.amt) * (o ? nw / o : 0))}); }).filter(Boolean);
  ['odisc', 'fees'].forEach(k => { b[k] = (b[k] || []).map(d => { const ids = d.ppl || []; if (!ids.length) return d; const keep = ids.filter(id => S.has(id)); if (!keep.length) return null; return Object.assign(d, {ppl: keep, amt: r2(numP(d.amt) * keep.length / ids.length), kind: keep.length === ids.length ? d.kind : 'amt'}); }).filter(Boolean); });
  return b; }
/* 記成一筆帳前：選要記哪些人（預設全部） */
function mealWhoPick(m, cur) { const ids = allIds(m); if (ids.length < 2) return Promise.resolve(ids);
  return new Promise(res => { let done = false; const sel = new Set(cur && cur.length ? cur.filter(id => ids.includes(id)) : ids), per = perNet(m);
    const sh = sheet({title: '📒 要把哪些人記進帳？', foot: '<div class="grow ordTot" id="mwT"></div><button class="btn pri" data-a="ok" style="flex:0 0 auto">下一步</button>', onClose() { if (!done) res(null); }});
    const draw = () => { sh.body.innerHTML = `<div class="small muted" style="margin-bottom:.6rem">沒勾的人不記進這筆帳。</div>
      <div class="mwL">${ids.map(id => `<button class="mwR ${sel.has(id) ? 'on' : ''}" data-id="${id}"><span class="ihCk ${sel.has(id) ? 'on' : ''}"></span><span class="mwI">${esc(mWho(id).icon)}</span><b class="grow">${esc(mWho(id).name)}</b><span class="mwA">${money(per[id] || 0)}</span></button>`).join('')}</div>
      <div class="row" style="gap:.45rem;margin-top:.6rem"><button class="btn sm" data-a="all">全選</button></div>`;
      let t = ids.filter(id => sel.has(id)).reduce((s, id) => s + (per[id] || 0), 0); try { const b0 = mealBillObj(m), b1 = b0 && billOnly(b0, sel.size < ids.length ? ids.filter(id => sel.has(id)) : null); if (b1) t = billCalc(b1).computed; } catch (e) {}   /* 和記進帳的金額一樣（不會差 1 分錢） */ $('#mwT', sh.foot).innerHTML = sel.size ? `${sel.size} 人・<b>${money(t)}</b>` : '<span style="color:var(--danger)">至少選 1 個人</span>'; };
    draw();
    sh.body.onclick = e => { const b = e.target.closest('[data-id],[data-a]'); if (!b) return; buzz(8); if (b.dataset.a === 'all') ids.forEach(id => sel.add(id)); else { const id = b.dataset.id; sel.has(id) ? sel.delete(id) : sel.add(id); } draw(); };
    sh.foot.onclick = e => { if (!e.target.closest('[data-a="ok"]')) return; if (!sel.size) { toast('至少選 1 個人'); return; } buzz(12); done = true; sh.close(); res(ids.filter(id => sel.has(id))); }; }); }
function mealBillObj(m) {
  const T = mType(m.type);
  const items = (m.items || []).filter(x => xAmt(x) || x.n).map(x => Object.assign({id: x.id || 'i' + uid(), n: x.n, o: [x.s, x.o].filter(Boolean).join('，'), p: numP(x.p), q: x.q || 1, amt: Math.round(xAmt(x) * 100) / 100, ppl: isShare(x) ? sortIds(x.share) : x.who && x.who !== SHARE ? [x.who] : []}, isShare(x) && shCustom(m, x.share) ? {pw: Object.assign({}, shCustom(m, x.share))} : {}));
  if (!items.length) return null; const P = FP().find(p => p.id === m.place);
  return {id: 'x' + uid(), place: m.place || '', pname: P ? '' : (m.pname || T.name), way: '', time: m.t || '', items, fees: JSON.parse(JSON.stringify(m.fees || [])), disc: JSON.parse(JSON.stringify(m.disc || [])), odisc: JSON.parse(JSON.stringify(m.odisc || [])), total: '', imgs: [], meal: m.id, note: T.name};
}
const mealAccRec = m => (DB.acc && DB.acc.recs || []).find(r => r.src && r.src.meal === m.id);
/* 一餐 → 記帳的共用內容：日期、時間（卡片上的「點餐」時間）、店家、類別、品項都自動帶入 */
function mealRec(m, b, k) {
  const x = billToAccRec(b, k), T = mType(m.type); if (m.at) x.t = hm2(new Date(m.at)); x.bill = b; x.note = x.note.replace(/\n🛒 (購物|消費)方式：.*\n\n?/, '\n');
  let pc = ''; (DB.acc.cats.out || []).forEach(p => (p.subs || []).forEach(c => { if (!pc && c.n === T.name) pc = c.id; })); if (!pc) { const py = DB.acc.payees.find(y => y.n === x.payee); if (py && py.cat) pc = py.cat; } if (pc) x.cat = pc;
  return x; }
const mealPoolNote = b => poolNote(b).replace(/\n🛒 (購物|消費)方式：.*\n\n?/, '\n');
/* 第一次記帳：選一般記帳或合資記帳 */
function mealKindPick(m, x) { return new Promise(res => { let done = false;
  const sh = sheet({title: '📒 記成哪一種帳？', html: `<div class="small muted mlKind">${esc([x.payee, x.d.slice(5).replace('-', '/') + (x.t ? ' ' + x.t : '')].filter(Boolean).join('・'))}・合計 <b>${money(x.amt)}</b></div><div class="optCards">
    <button class="optCard" data-o="one"><span class="ocI">📒</span><span class="ocT"><b>一般記帳</b><small>照每個人點的分帳</small></span><span class="chev">›</span></button>
    <button class="optCard" data-o="pool"><span class="ocI">👛</span><span class="ocT"><b>合資記帳</b><small>大家湊錢，只記我出的部分</small></span><span class="chev">›</span></button></div>`, onClose() { if (!done) res(null); }});
  sh.body.onclick = e => { const b = e.target.closest('[data-o]'); if (!b) return; buzz(12); done = true; sh.close(); res(b.dataset.o); }; }); }
/* 合資：總金額＝整餐，「我出」留給自己填；點餐的人先列為一起合資（金額選填） */
async function mealToPool(m, k) {
  const b = mealBillObj(m), x = mealRec(m, b, k), me = accMe(), ppl = [...new Set((b.items || []).flatMap(i => i.ppl || []).map(accPid))].filter(id => id !== me && id !== '_');
  x.src = {meal: m.id};
  Object.assign(x, {pool: {total: x.amt, mode: 'other', mem: ppl.map(p => ({p, amt: ''}))}, amt: 0, split: [], note: mealPoolNote(b)});
  setTimeout(() => toast('上面輸入你自己負擔多少錢', 3000), 350);
  const r = await accEdit(null, x); if (r) { toast('✅ 已記成合資消費', 2500); renderMeal(); } }
async function mealToAcc(m, k) {
  if (!await AccLock.need()) return; if (!mealBillObj(m)) { toast('這一餐還沒有點任何東西'); return; }
  const old = mealAccRec(m);
  if (old && old.pool) { buzz(15); if (!await ask('這一餐已經記成合資消費。要用目前的點餐內容更新品項和總金額嗎？\n（你出的金額不變；取消＝只打開）', '更新')) { accEdit(old); return; }
    const b = mealBillObj(m), x = mealRec(m, b, k), r = JSON.parse(JSON.stringify(old)); Object.assign(r, {d: x.d, t: x.t || r.t, items: x.items, bill: b, note: mealPoolNote(b)}); r.pool.total = x.amt; const sv = await accEdit(r); if (sv) renderMeal(); return; }
  if (!old) { const kind = await mealKindPick(m, mealRec(m, mealBillObj(m), k)); if (!kind) return; if (kind === 'pool') return mealToPool(m, k); }
  const inc = await mealWhoPick(m, old && old.src && old.src.inc); if (!inc) return; const part = inc.length < allIds(m).length;
  const b = billOnly(mealBillObj(m), part ? inc : null), x = mealRec(m, b, k); x.src = part ? {meal: m.id, inc} : {meal: m.id};
  if (old) { buzz(15); const up = await ask('這一餐已經記過帳了。要用目前的點餐內容更新那筆記帳嗎？\n（取消＝只打開）', '用點餐內容更新');
    if (!up) { accEdit(old); return; }
    const r = JSON.parse(JSON.stringify(old)); Object.assign(r, {d: x.d, t: x.t || r.t, amt: x.amt, split: x.split, items: x.items, note: x.note, bill: b, src: x.src}); const sv = await accEdit(r); if (sv) renderMeal(); return; }
  buzz(20); const r = await accEdit(null, x); if (r) { toast('✅ 已記成一筆帳，每個人分到的金額也帶進去了', 2500); renderMeal(); }
}
async function mealMore(m) {
  const T = mType(m.type), sh = sheet({title: T.icon + ' ' + T.name, html: `<div class="actList">
    <button data-a="type">🔁 改成其他餐別</button><button data-a="store">🏪 更換店家</button>${FP().some(p => p.id === m.place) ? '<button data-a="open">📋 打開店家與菜單</button>' : ''}
    <button data-a="toAcc">📒 ${mealAccRec(m) ? '打開／更新這一餐的記帳' : '記成一筆帳（一般或合資）'}</button><button data-a="exp">📤 匯出這一餐（文字／Excel）</button><button data-a="copy">📅 複製到其他日期</button><button data-a="del" class="dng">🗑 刪除這一餐</button></div>`});
  sh.body.onclick = async e => { const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a; sh.close();
    if (a === 'type') { const t = await pickMealType(m.type); if (t) { m.type = t.id; mealChanged(); } }
    else if (a === 'store') { const st = await pickStore(m.place); if (st !== undefined) { m.place = st ? st.id || '' : ''; m.pname = st ? st.name : ''; mealChanged(); } }
    else if (a === 'open') openPlace(m.place, true);
    else if (a === 'exp') openExport(Meal.sel, m.id);
    else if (a === 'copy') { const v = await askText('複製到哪一天？（年-月-日）', ymd(new Date(ymdDate(Meal.sel).getTime() + 864e5)), '例如 2026-11-20'); if (!v) return; const k = v.trim().replace(/[/.]/g, '-'); const d = new Date(k + 'T00:00');
      if (isNaN(d)) { toast('日期格式不正確'); return; } const c = JSON.parse(JSON.stringify(m)); c.id = 'm' + uid(); c.items.forEach(x => { x.id = 'i' + uid(); }); if (c.at) { const t = new Date(c.at); t.setFullYear(d.getFullYear(), d.getMonth(), d.getDate()); c.at = t.getTime(); } (DB.days[ymd(d)] = DB.days[ymd(d)] || []).push(c); saveDays(); renderMeal(); toast(`已複製到 ${ymd(d)}`); }
    else if (a === 'toAcc') mealToAcc(m, Meal.sel);
    else if (a === 'del') { if (!await ask(`確定要刪除這一餐（${T.name}${m.pname ? '・' + m.pname : ''}）嗎？`, '刪除', true)) return; const L = DB.days[Meal.sel]; L.splice(L.indexOf(m), 1); mealChanged(); } };
}


/* ---------- ⭐ 美食評論：從日常點餐帶出那天點了什麼，每道菜給星星、寫評論（只存在店家裡，不顯示在記一餐） ----------
   p.rv = {'餐id:品項id': {s: 星星 1-5, t: 評論, d: 日期, n: 品名, who: [人id]}} */
const rvKey = (m, x) => m.id + ':' + x.id;
const rvName = n => String(n || '').replace(/\s*[（(][^()（）]*[)）]\s*$/, '').replace(/\s+/g, '');
/* 這間店每道菜的平均星星（點餐時參考） */
function rvStats(p) { const by = {}; Object.values((p && p.rv) || {}).forEach(r => { if (!r.s && !r.t) return; const k = rvName(r.n); const o = by[k] = by[k] || {n: r.n, s: 0, c: 0, t: [], last: ''}; if (r.s) { o.s += r.s; o.c++; } if (r.t) o.t.push({t: r.t, d: r.d}); if ((r.d || '') > o.last) o.last = r.d || ''; });
  return Object.values(by).map(o => Object.assign(o, {avg: o.c ? Math.round(o.s / o.c * 10) / 10 : 0})).sort((a, b) => b.avg - a.avg || b.c - a.c); }
/* 一餐依人分組：同一個人（含「同一個人，不同綽號」連在一起的）一組，一起吃的另外一組 */
function rvGroups(m) { const G = [], by = {}, pid = id => typeof accPid === 'function' ? accPid(id) : id;
  (m.items || []).forEach(x => { if (isShare(x)) { const k = 'S:' + sortIds(x.share).join(','); (by[k] = by[k] || {k, share: x.share, xs: [], ids: x.share.slice()}).xs.push(x); } else { const k = 'P:' + pid(x.who); const g = by[k] = by[k] || {k, xs: [], ids: []}; g.xs.push(x); if (!g.ids.includes(x.who)) g.ids.push(x.who); } });
  Object.values(by).forEach(g => { if (g.share) { g.icons = ''; g.label = '👥 一起吃・' + esc(shareNames(g.share)); }
    else { const ids = sortIds(g.ids), acc = g.k.slice(2), names = ids.map(id => mWho(id).name), an = typeof aWho === 'function' && acc !== ids[0] ? aWho(acc).name : '';
      const L = ids.map(id => `${esc(mWho(id).icon)} ${esc(mWho(id).name)}`); if (an && !names.includes(an)) L.push(`${esc(aWho(acc).icon || '')} ${esc(an)}`);
      g.icons = ''; g.label = L.join('<span class="rvEq">＝</span>'); }
    G.push(g); });
  return G.sort((a, b) => (a.share ? 1 : 0) - (b.share ? 1 : 0) || pOrd(a.ids[0]) - pOrd(b.ids[0])); }
const rvStars = (v, sz) => `<span class="rvSt ${sz || ''}">${[1, 2, 3, 4, 5].map(i => `<i class="${v >= i ? 'on' : v >= i - .5 ? 'half' : ''}">★</i>`).join('')}</span>`;
function openReviews(pid, opt) { opt = opt || {}; const p = FP().find(x => x.id === pid); if (!p) return;
  let tab = opt.tab || 'day', open = null; const gOpen = new Set(); const save = debounce(() => savePlace(p), 500);
  const sh = sheet({title: '⭐ 美食評論・' + p.name, full: true});
  const days = () => { const L = []; Object.keys(DB.days || {}).sort().reverse().forEach(k => (DB.days[k] || []).forEach(m => { if (m.place === p.id && (m.items || []).length) L.push({k, m}); })); return L; };
  const draw = () => { const top = sh.body.scrollTop, D = days(), S = rvStats(p), nR = Object.values(p.rv || {}).filter(r => r.s || r.t).length;
    sh.body.innerHTML = `<div class="rvTabs seg two"><button data-tab="day" class="${tab === 'day' ? 'on' : ''}">📅 依日期評論</button><button data-tab="sum" class="${tab === 'sum' ? 'on' : ''}">📊 每道菜評分</button></div>` + (tab === 'sum'
      ? (S.length ? `<div class="small muted rvTip">每道菜的平均星星和評論。</div>` + S.map(o => `<div class="rvSum card"><div class="rvSumH"><b class="grow">${esc(o.n)}</b>${o.c ? `${rvStars(o.avg)}<em>${o.avg.toFixed(1)}</em>` : '<em class="muted">沒有星星</em>'}</div><div class="rvSumM">${o.c} 次評分・最近 ${esc((o.last || '').slice(5).replace('-', '/'))}</div>${o.t.slice(-3).reverse().map(c => `<div class="rvQ">「${esc(c.t)}」<small>${esc((c.d || '').slice(5).replace('-', '/'))}</small></div>`).join('')}</div>`).join('') : '<div class="empty mealEmpty"><span class="big">⭐</span>還沒有評論<br><span class="small">切到「依日期評論」幫吃過的餐點打星星</span></div>')
      : (D.length ? `<div class="small muted rvTip">點星星評分、寫評論。${nR ? `已評 ${nR} 道` : ''}</div>` + D.map(({k, m}, di) => { const T = mType(m.type), its = m.items, done = its.filter(x => { const r = (p.rv || {})[rvKey(m, x)]; return r && (r.s || r.t); }).length, isO = open == null ? di === 0 : open === m.id;
          return `<div class="rvDay card ${isO ? 'on' : ''}"><button class="rvDayH" data-day="${m.id}"><span class="rvDate"><b>${+k.slice(5, 7)}/${+k.slice(8, 10)}</b><small>${'日一二三四五六'[ymdDate(k).getDay()]}</small></span><span class="grow"><b>${esc(T.icon + ' ' + T.name)}</b><small>${its.length} 道・已評 ${done} 道</small></span></button>
            ${isO ? `<div class="rvItems">${rvGroups(m).map(g => { const gk = m.id + '|' + g.k, on = gOpen.has(gk) || rvGroups(m).length === 1, nd = g.xs.filter(x => { const r = (p.rv || {})[rvKey(m, x)]; return r && (r.s || r.t); }).length, ss = g.xs.map(x => ((p.rv || {})[rvKey(m, x)] || {}).s).filter(Boolean), av = ss.length ? ss.reduce((a, b) => a + b, 0) / ss.length : 0;
              return `<div class="rvG ${on ? 'on' : ''}"><button class="rvGH" data-g="${gk}"><span class="rvGI">${g.icons}</span><span class="grow"><b>${g.label}</b><small>${g.xs.length} 道・已評 ${nd} 道</small></span>${av ? `${rvStars(av, 'sm')}` : ''}</button>
                ${on ? `<div class="rvGL">${g.xs.map(x => { const r = (p.rv || {})[rvKey(m, x)] || {};
                  return `<div class="rvIt" data-k="${rvKey(m, x)}" data-m="${m.id}" data-x="${x.id}"><div class="rvItH"><b class="grow">${esc(x.n)}${xTags(x)}</b></div>
                    <div class="rvStarBtn">${[1, 2, 3, 4, 5].map(i => `<button data-star="${i}" class="${(r.s || 0) >= i ? 'on' : ''}" aria-label="${i} 顆星">★</button>`).join('')}<span class="rvSV">${r.s ? r.s + ' / 5' : '還沒評分'}</span></div>
                    <textarea class="rvTx" rows="2" placeholder="寫下這道菜的評論，例如 份量、口味、會不會再點">${esc(r.t || '')}</textarea></div>`; }).join('')}</div>` : ''}</div>`; }).join('')}</div>` : ''}</div>`; }).join('')
        : '<div class="empty mealEmpty"><span class="big">🍽️</span>這間店還沒有點餐紀錄<br><span class="small">在「記一餐」點過這間店，這裡才有紀錄</span></div>'));
    sh.body.scrollTop = top; };
  const upd = (it, f) => { const m = Object.values(DB.days || {}).flat().find(y => y.id === it.dataset.m), x = m && m.items.find(y => y.id === it.dataset.x); if (!x) return; const k = it.dataset.k, k2 = Object.keys(DB.days).find(d => (DB.days[d] || []).includes(m));
    p.rv = p.rv || {}; const r = p.rv[k] = Object.assign(p.rv[k] || {}, {n: x.n, d: k2, who: isShare(x) ? x.share.slice() : [x.who]}); f(r); if (!r.s && !r.t) delete p.rv[k]; save(); };
  const done = (m, xs) => xs.filter(x => { const r = (p.rv || {})[rvKey(m, x)]; return r && (r.s || r.t); }).length;
  const cnt = it => { const m = Object.values(DB.days || {}).flat().find(y => y.id === it.dataset.m); if (!m) return; const card = it.closest('.rvDay'), sm = $('.rvDayH .grow small', card); if (sm) sm.textContent = `${m.items.length} 道・已評 ${done(m, m.items)} 道`;
    const gEl = it.closest('.rvG'), gk = gEl && $('.rvGH', gEl).dataset.g.split('|')[1], g = gk && rvGroups(m).find(z => z.k === gk), gs = gEl && $('.rvGH .grow small', gEl); if (g && gs) gs.textContent = `${g.xs.length} 道・已評 ${done(m, g.xs)} 道`; };
  draw();
  sh.body.addEventListener('click', e => { const b = e.target.closest('[data-tab],[data-day],[data-star],[data-g]'); if (!b) return; buzz(8);
    if (b.dataset.g) { gOpen.has(b.dataset.g) ? gOpen.delete(b.dataset.g) : gOpen.add(b.dataset.g); draw(); return; }
    if (b.dataset.tab) { tab = b.dataset.tab; draw(); return; }
    if (b.dataset.day) { const cur = open == null ? (days()[0] || {m: {}}).m.id : open; open = cur === b.dataset.day ? '' : b.dataset.day; draw(); return; }
    const it = b.closest('.rvIt'), v = +b.dataset.star; upd(it, r => { r.s = r.s === v ? 0 : v; }); const s = ((p.rv || {})[it.dataset.k] || {}).s || 0;
    $$('[data-star]', it).forEach(x => x.classList.toggle('on', +x.dataset.star <= s)); $('.rvSV', it).textContent = s ? s + ' / 5' : '還沒評分'; cnt(it); buzz(12); });
  sh.body.addEventListener('input', e => { const t = e.target.closest('.rvTx'); if (!t) return; upd(t.closest('.rvIt'), r => { r.t = t.value.trim(); }); cnt(t); });
}

/* ---------- 選餐別、選店家 ---------- */
function pickMealType(cur) {
  return new Promise(res => { let done = false; const sh = sheet({title: '選擇餐別', onClose() { if (!done) res(null); }});
    const draw = () => { sh.body.innerHTML = `<div class="typeGrid">${DB.mcfg.types.map(t => `<button data-id="${t.id}" class="${t.id === cur ? 'on' : ''}"><span>${esc(t.icon)}</span>${esc(t.name)}</button>`).join('')}<button data-a="new" class="add mng"><span>⚙️</span>新增・編輯</button></div>`; };
    draw();
    sh.body.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.a === 'new') { listManage({title: '🍽️ 餐別・新增・編輯', items: () => DB.mcfg.types, icon: t => esc(t.icon), name: t => t.name, onEdit: t => new Promise(r => editMealCfg('types', t, () => r())), onAdd: () => new Promise(r => editMealCfg('types', null, () => r())), onSort: (f, t) => { moveItem(DB.mcfg.types, f, t); saveMcfg(); }, addLabel: '＋ 新增餐別'}).then(draw); return; } done = true; sh.close(); res(DB.mcfg.types.find(t => t.id === b.dataset.id)); }; });
}
/* 回傳 place 物件、{name} 自填店名、null 不指定；undefined = 取消 */
/* 餐別（早餐、飲料…）→ 同名的收藏分類；找不到同名就找名稱互相包含的（飲料 ↔ 飲料店） */
function mealCatFor(t) { if (!t || !t.name) return null; const n = t.name; let c = DB.cats.find(x => x.name === n); if (c) return c;
  if ([...n].length >= 2) c = DB.cats.find(x => [...x.name].length >= 2 && (x.name.includes(n) || n.includes(x.name))); return c || null; }
function pickStore(cur, type) {
  const TC = mealCatFor(type), tcOk = TC && placesIn(TC.id).length;
  return new Promise(res => { let done = false, q = '', only = tcOk ? TC.id : ''; const sh = sheet({title: '選擇店家', full: true, onClose() { if (!done) res(undefined); }});
    const fin = v => { done = true; sh.close(); res(v); };
    const curP = FP().find(p => p.id === cur), open = new Set(); if (curP) open.add(curP.cat || '');
    const draw = () => { const hit = p => !q || (p.name + ' ' + (p.addr || '')).toLowerCase().includes(q), cats = DB.cats.concat([UNCAT]);
      const all = cats.map(c => ({c, ps: placesIn(c.id).filter(hit)})).filter(x => x.ps.length), secs = all.filter(x => !only || (x.c.id || '_') === only);
      const anyOpen = secs.some(x => open.has(x.c.id || ''));
      $('#psBar', sh.body).innerHTML = `<div class="psChips">${[['', '🗺️ 全部', FP().filter(hit).length]].concat(all.map(x => [x.c.id || '_', `${x.c.icon} ${x.c.name}`, x.ps.length, x.c.color])).map(([k, t, n, col]) => `<button class="chip ${only === k ? 'on' : ''}" data-only="${k}" ${col ? `style="--c:${col}"` : ''}>${esc(t)} <span class="n">${n}</span></button>`).join('')}</div>
        ${(() => { const fa = $('#psFA', sh.body); if (fa) { fa.textContent = anyOpen ? '全部收合' : '全部展開'; fa.disabled = !(secs.length > 1 && !q); fa.style.opacity = fa.disabled ? '.45' : '';   /* 不能用時變淡，按鈕位置不空掉 */ } return ''; })()}`;
      const ob = $('#psOnly', sh.body); if (ob) ob.innerHTML = tcOk && !q ? `<div class="pyOnlyBar ${only === TC.id ? 'on' : ''}"><span class="grow">${only === TC.id ? `${esc(TC.icon)} 只顯示「<b>${esc(TC.name)}</b>」分類的店家` : only ? '' : '顯示全部分類的店家'}</span><button class="btn sm" data-a="onlyTog">${only === TC.id ? '顯示全部' : `只看${esc(TC.name)}`}</button></div>` : '';
      $('#psL', sh.body).innerHTML = secs.map(({c, ps}) => { const on = q || only || open.has(c.id || ''); return `<div class="psSec ${on ? 'open' : ''}" style="--c:${c.color}"><button class="psSH" data-cat="${c.id || ''}"><span>${esc(c.icon)}</span><b>${esc(c.name)}</b><em>${ps.length}</em></button>${on ? `<div class="psPL">${ps.map(p => `<button class="psP ${p.id === cur ? 'on' : ''}" data-id="${p.id}"><b>${esc(p.name)}</b><small>${(p.menu || []).length ? '📋 ' + p.menu.length + ' 個品項' : '<span class="muted">沒有菜單表格</span>'}${p.addr ? '・' + esc(p.addr) : ''}</small></button>`).join('')}</div>` : ''}</div>`; }).join('')
        || `<div class="empty">${FP().length ? '找不到符合的收藏地點' : '還沒有收藏地點<br><span class="small">可以先在地圖頁收藏，或用上面的「自己輸入店名」</span>'}</div>`; };
    sh.body.innerHTML = `<div class="searchBox" style="margin-bottom:.7rem"><input id="psQ" type="search" placeholder="搜尋收藏的地點…"></div><div class="psBtns"><button class="btn sm" data-a="free">自填店名</button><button class="btn sm" data-a="none">不選店家</button><button class="btn sm" data-a="foldAll" id="psFA">全部展開</button><button class="btn sm" data-a="catMng">店家分類</button></div><div id="psOnly"></div><div id="psBar"></div><div id="psL"></div>`;
    draw(); $('#psQ', sh.body).oninput = e => { q = e.target.value.trim().toLowerCase(); draw(); };
    sh.body.addEventListener('click', async e => { const b = e.target.closest('button'); if (!b) return; buzz(8);
      if (b.dataset.only != null) { only = b.dataset.only; draw(); return; }
      if (b.dataset.a === 'onlyTog') { only = only === TC.id ? '' : TC.id; draw(); $('#psL', sh.body).scrollIntoView({block: 'nearest'}); return; }
      if (b.dataset.a === 'catMng') { await storeCatManage(); draw(); return; }
      if (b.dataset.a === 'foldAll') { const ks = [...$$('.psSH', sh.body)].map(x => x.dataset.cat), any = ks.some(k => open.has(k)); ks.forEach(k => any ? open.delete(k) : open.add(k)); draw(); return; }
      if (b.dataset.cat != null) { if (only || q) return; const k = b.dataset.cat; if (open.has(k)) open.delete(k); else open.add(k); draw(); if (open.has(k)) { const el = $(`.psSH[data-cat="${k}"]`, sh.body); if (el) el.scrollIntoView({behavior: 'smooth', block: 'nearest'}); } return; }
      if (b.dataset.id) fin(FP().find(p => p.id === b.dataset.id));
      else if (b.dataset.a === 'none') fin(null);
      else if (b.dataset.a === 'free') { const v = ((await askText('店名', '', '例如：巷口早餐店')) || '').trim(); if (v) fin({id: '', name: v.slice(0, 30)}); } }); });
}

/* ---------- 點餐：選人 → 從菜單點品項 ---------- */
function menuChoices(p, rg) {
  const all = p.menu || [], regs = [...new Set(all.map(r => r.g).filter(Boolean))]; const cur = regs.includes(rg) ? rg : regs.includes(p.rgSel) ? p.rgSel : regs[0] || '';
  const inR = r => !cur || r.g === cur || (!r.g && !all.some(y => y.g === cur && (y.t || 'item') === (r.t || 'item') && baseName(y.n) === baseName(r.n)));
  const R = all.filter(inR), ogs = optGroups(R.filter(r => r.t === 'opt'), R), isCol = colLabels(R.filter(r => (r.t || 'item') !== 'opt' && r.t !== 'note'));
  const out = [], idx = {}, owned = new Set();
  R.forEach(r => { const t = r.t || 'item'; if (t === 'opt' || t === 'note') return;
    const T = labelOf(r.n), z = T.z, b = T.n, k = t + '|' + r.c + '|' + b;
    if (idx[k] == null) { idx[k] = out.length; out.push({t, rc: r.c, c: t === 'add' ? '➕ ' + (r.c || '加購') : r.c || '其他', n: b, full: t === 'item' ? fullName(r.c, b) : b, v: [], og: [], temps: new Set()}); }
    const o = out[idx[k]]; if (T.t) o.temps.add(T.t); if (!o.v.some(x => x.s === z && x.p === r.p) && !(T.t && !z && o.v.some(x => x.p === r.p))) o.v.push({s: z, p: r.p}); });
  /* 同一個品名出現在好幾個系列（好呷系列、帕瑪森系列都有「德式香腸」）：紀錄的品名加上系列，才分得出來 */
  const nm = {}; out.forEach(o => { if (o.t === 'item') (nm[o.n] = nm[o.n] || new Set()).add(o.rc); });
  out.forEach(o => { if (o.t === 'item' && nm[o.n].size > 1 && o.full === o.n) { const core = String(o.rc || '').replace(/[（(].*?[)）]/g, '').replace(/(系列|類|區|專區)$/, '').trim(); if (core && !o.full.includes(core)) o.full = core + o.full; } });
  /* 每個品項只拿「系列共用」和「專屬自己」的選項群組 */
  const cn = {}; out.forEach(o => { if (o.t === 'item') (cn[o.rc] = cn[o.rc] || []).push(o.n); });
  out.forEach(o => { if (o.t !== 'item') return; const seen = new Set(); o.og = groupsFor(o.rc, o.n, cn[o.rc], ogs).filter(g => { const k = (/溫度/.test(g.label) ? '溫度' : g.label) + '|' + g.L.map(r => r.n + r.p).join(','); if (seen.has(k)) return false; seen.add(k); return true; }); o.og.forEach(g => owned.add(g.c)); });
  /* 整個分類裡有一欄完全沒價格（例如「法式麵包｜可頌」只有法式麵包有價格）＝同價可選 → 一個價格＋「選擇」選項 */
  const labs = {}; out.forEach(o => o.v.forEach(v => { if (v.s && isCol(o.rc, v.s)) { const L = labs[o.rc] = labs[o.rc] || {}; L[v.s] = L[v.s] || (v.p !== '' && v.p != null); } }));
  out.forEach(o => { const L = labs[o.rc]; if (!L) return; const all = Object.keys(L), empty = all.filter(z => !L[z]); if (!empty.length || empty.length === all.length) return;
    const pv = o.v.filter(v => v.p !== '' && v.p != null); if (!pv.length) return; o.v = [{s: '', p: pv[0].p}]; o.og = o.og.concat([{label: '選擇', tag: '選一', L: all.map(n => ({n, p: ''}))}]); });
  /* 品名裡的「(辣/原)」→ 點餐時選口味 */
  /* 「水餃（高麗菜・韭菜）」「酸辣湯餃(高麗菜、韭菜)」這種用「・、」隔開的短名稱也一樣（「附湯・飲料」「含蛋」這種不算） */
  out.forEach(o => { if (o.t !== 'item') return; let fromSz = false; if (o.v.length === 1 && o.v[0].s && /[\/／・·‧、，,]/.test(o.v[0].s) && !/[（(]/.test(o.n)) { o.n = o.n + ' (' + o.v[0].s + ')'; fromSz = true; }   /* 括號被當成尺寸讀進來了 → 先接回品名 */
    let m = o.n.match(/\s*[（(]([^()（）]+[\/／][^()（）]+)[)）]\s*$/), L = m ? m[1].split(/[\/／]/) : null;
    if (!m) { m = o.n.match(/\s*[（(]([^()（）]+[・·‧、，,][^()（）]+)[)）]\s*$/); if (m) { L = m[1].split(/[・·‧、，,]/).map(x => x.trim()); if (/^(附|含|加|送|內用|外帶|限|需|不)/.test(m[1]) || L.some(x => !x || x.length > 5 || /\d|元|\$/.test(x)) || L.length > 6) { m = null; L = null; } } }
    if (!m) { if (fromSz) o.n = o.n.replace(/\s*\([^()]*\)$/, ''); return; } const base = o.n.slice(0, m.index).trim(); if (fromSz) { o.n = base; o.v[0].s = ''; } if (o.og.some(g => /口味|餡|內餡/.test(g.label))) return;
    o.full = fullName(o.rc, base); o.og = o.og.concat([{label: /餃|包|餛飩|抄手/.test(base) ? '內餡' : '口味', tag: '選一', L: L.map(n => ({n: n.trim(), p: ''})).filter(x => x.n)}]); });
  /* 沒有歸屬到系列、但有價格的選項，當成一般品項 */
  const GLOB_RE = /^(飲料|飲品|全店|全部|全品項|所有飲料|飲料類|飲料共用)$/; ogs.forEach(g => { if (GLOB_RE.test(g.owner || '') && !out.some(o => normCat(o.rc) === normCat(g.owner))) owned.add(g.c); });   /* 整店圖例：下面套用到每杯飲料，不當成品項 */
  ogs.filter(g => !owned.has(g.c)).forEach(g => g.L.forEach(r => { if (r.p) out.push({t: 'opt', rc: g.c, c: '🧩 ' + (g.owner ? g.owner + '・' + g.label : g.label), n: r.n, full: r.n, v: [{s: '', p: r.p}], og: [], temps: new Set()}); }));
  const csz = {}; out.forEach(o => o.v.forEach(v => { if (v.s && isCol(o.rc, v.s)) (csz[o.rc] = csz[o.rc] || new Set()).add(v.s); }));
  /* 有分欄的品項裡沒標尺寸的價格：放進剛好缺的那一欄，否則叫「一般」 */
  out.forEach(o => { if (!o.v.some(v => v.s && isCol(o.rc, v.s))) return; o.v.forEach(v => { if (v.s) return; const miss = [...(csz[o.rc] || [])].filter(z => !o.v.some(y => y.s === z)); v.s = miss.length === 1 ? miss[0] : '一般'; }); });
  /* 飲料加料：菜單的加購區裡像配料的分類（珍珠、椰果、Q凍、粉粿、仙草…）→ 點飲料時直接選，可以複選 */
  const TOP = /料|口感|珍珠|波霸|椰果|凍|粉粿|粉條|仙草|芋圓|布丁|蘆薈|奶蓋|奶霜|芝芝|蒟蒻|愛玉|綠豆|紅豆|小芋|QQ|寒天|西米|晶球/, tc = {};
  R.filter(r => r.t === 'add').forEach(r => { const c = String(r.c || '加料').replace(/^(加購|加價|加點)[・·\s]*/, '') || '加料'; (tc[c] = tc[c] || []).push(r); });
  const topG = Object.keys(tc).filter(c => TOP.test(c) || tc[c].some(r => TOP.test(r.n))).map(c => ({label: c, tag: '可複選', multi: 1, top: 1, L: tc[c].map(r => ({n: r.n, p: r.p}))}));
  let usedTop = false; const ct = {}; out.forEach(o => o.temps.forEach(t => (ct[o.rc] = ct[o.rc] || new Set()).add(t)));
  /* 飲料：每一杯都可以選溫度（去冰、溫、熱）和甜度（正常糖、微糖、無糖）；不選就是店家預設 */
  const DRINK_C = /飲|茶|咖啡|拿鐵|果汁|奶昔|冰沙|可可|鮮奶|豆漿|汽水|氣泡|調飲|特調/, DRINK_N = /茶|咖啡|拿鐵|美式|果汁|奶昔|冰沙|可可|鮮奶|豆漿|歐蕾|多多|養樂多|汽水|可樂|氣泡|檸檬|冬瓜|烏龍|紅茶|綠茶|青茶|奶茶|牛奶|豆奶|梅|蜜|飲/, NOT_D = /吐司|麵包|蛋糕|餅|麵|飯|鍋|湯|堡|捲|派|酥|布丁|凍|雞|豬|牛排|魚|蝦|丸|粥|塔|鬆|蛋$/;
  /* 飲料店（店家分類是飲料，或大部分品項是飲料）：「仙草嫩凍」「奶茶嫩凍」這種名稱有「凍」的也是飲料，甜點、禮盒才不是 */
  /* 名稱最後是飲料（「布丁奶茶」「鍋煮奶茶」「嫩仙草凍奶」「酸梅湯」）就算有「布丁、鍋、凍」也是飲料 */
  const END_D = /(茶|拿鐵|咖啡|美式|可可|奶昔|冰沙|歐蕾|鮮奶|牛奶|豆漿|豆奶|多多|果汁|[^麵]汁|飲|奶綠|奶青|烏龍|鐵觀音|凍奶|奶蓋|酸梅湯|冬瓜露|檸檬)\s*$/;
  const isD0 = o => DRINK_C.test(o.rc || '') ? !/湯|麵|飯|鍋/.test(o.n) || END_D.test(o.n) : (DRINK_N.test(o.n) && (!NOT_D.test(o.n) || END_D.test(o.n))), its = out.filter(o => o.t === 'item'), pcat = ((DB.cats || []).find(c => c.id === p.cat) || {}).name || '';
  const shopD = its.length > 0 && (/飲|茶|咖啡|手搖/.test(pcat) || its.filter(isD0).length >= its.length * 0.5), NOT_DC = /甜點|點心|小點|禮盒|輕食|小吃|蛋糕|鬆餅|吐司|麵包|零食|周邊|商品|套餐|便當|主食/;
  /* 某一區大部分品項名稱像飲料（「冬瓜拿鐵嫩凍」「阿薩姆奶茶嫩凍」）＝飲料區，同區的「招牌仙草嫩凍」「嫩仙草凍奶」也是飲料 */
  const dCat = {}; its.forEach(o => { const k = o.rc || ''; const x = dCat[k] = dCat[k] || [0, 0]; x[1]++; if (DRINK_N.test(o.n) && !/吐司|麵包|蛋糕|餅|麵|飯|鍋|湯|堡/.test(o.n)) x[0]++; });
  const isDrink = o => isD0(o) || (!NOT_DC.test(o.rc || '') && dCat[o.rc || ''] && dCat[o.rc || ''][1] >= 2 && dCat[o.rc || ''][0] * 2 >= dCat[o.rc || ''][1] && !/禮盒|\d+\s*入|盒裝/.test(o.n)) || (shopD && !NOT_DC.test(o.rc || '') && !/禮盒|\d+\s*入|盒裝|吐司|麵包|蛋糕|餅|麵|飯|鍋|湯|堡/.test(o.n));
  const isHot = o => /熱飲|熱飲品|^熱|冬季熱/.test(o.rc || '') || /^熱/.test(o.n);
  /* 店家自己的冰量、甜度、加料（菜單上只寫在某一區、或寫在角落的圖例）→ 同一家店其他沒寫的飲料也用同一套，不用通用的「去冰／溫／熱」 */
  const common = re => { const m = new Map(); its.forEach(o => o.og.filter(g => re.test(g.label) && !g.drink).forEach(g => { const k = g.label + '|' + g.L.map(r => r.n + r.p).join(','); const x = m.get(k) || {g, n: 0}; x.n++; m.set(k, x); })); return [...m.values()].sort((a, b) => b.n - a.n || b.g.L.length - a.g.L.length).map(x => x.g)[0]; };
  /* 菜單角落的整店圖例（AI 寫成「飲料・冰塊（選一）」「飲料・甜度（選一）」）：沒有叫「飲料」的分類時，套用到全部飲料 */
  const glob = ogs.filter(g => GLOB_RE.test(g.owner || '') && !its.some(o => normCat(o.rc) === normCat(g.owner))).map(g => Object.assign({}, g, {label: g.label}));
  const gl = re => glob.find(g => re.test(g.label));
  const shopT = gl(/溫度|冰/) || common(/溫度|冰/), shopS = gl(/甜度|糖/) || common(/甜度|糖/), shopTop = gl(/口感|加料|配料|珍珠/) || common(/口感|加料|配料|加購|珍珠|配餡/), cp = g => { owned.add(g.c); return Object.assign({}, g, {L: g.L.slice()}); };
  /* 飲料店沒有寫冰量甜度時，用手搖飲常見的完整選擇 */
  const DEF_T = shopD ? ['正常冰', '少冰', '微冰', '去冰', '溫', '熱'] : ['去冰', '溫', '熱'], DEF_S = shopD ? ['正常糖', '少糖', '半糖', '微糖', '無糖'] : ['正常糖', '微糖', '無糖'];
  out.forEach(o => { if (o.t !== 'item') return; const isD = isDrink(o); if (!isD || o.og.some(g => /杯|飲料/.test(g.label))) return; const bottled = /可樂|雪碧|汽水|沙士|蘋果西打|罐裝|瓶裝|鋁罐|寶特瓶|\d+\s*ml/i.test(o.n) && !/調|特調/.test(o.n); if (bottled) return;   /* 罐裝、瓶裝飲料不能調冰塊甜度 */
    if (!o.og.some(g => /溫度|冰|熱/.test(g.label))) { if (!isHot(o)) o.og = o.og.concat([shopT ? cp(shopT) : {label: '溫度', tag: '選一', L: DEF_T.map(n => ({n, p: ''})), drink: 1}]); }
    if (!/無糖/.test(o.n) && !o.og.some(g => /糖|甜/.test(g.label))) o.og = o.og.concat([shopS ? cp(shopS) : {label: '甜度', tag: '選一', L: DEF_S.map(n => ({n, p: ''})), drink: 1}]);
    if (shopTop && !topG.length && !o.og.some(g => g.multi && /口感|加料|配料|加購|珍珠|配餡/.test(g.label))) o.og = o.og.concat([cp(shopTop)]);
    if (topG.length) { o.og = o.og.concat(topG.map(g => Object.assign({}, g, {L: g.L.slice()}))); o.pid = p.id; usedTop = true; } });
  /* 套餐配的飲料可以換，補差價：「脆薯+紅茶 $59」換奶茶（奶茶 $30－紅茶 $25）＝「脆薯+奶茶 $64」 */
  { const DR_C = /飲|茶|咖啡|果汁|奶昔|豆漿|飲料/, SET_C = /套餐|組合|套組|超值|特餐|全餐/, pOf = o => { const v = o.v.filter(x => x.p !== '' && x.p != null).sort((a, b) => szRank(a.s) - szRank(b.s))[0]; return v ? numP(v.p) : null; };
    const drinks = out.filter(o => o.t === 'item' && DR_C.test(o.rc || '') && !SET_C.test(o.rc || '') && !/[+＋]/.test(o.n) && pOf(o) != null && o.n.length >= 2);
    if (drinks.length > 1) out.forEach(o => { if (o.t !== 'item' || !(SET_C.test(o.rc || '') || /[+＋]/.test(o.n) && SET_C.test(o.n)) || o.og.some(g => g.swap)) return;
      const base = drinks.filter(d => o.n.includes(d.n)).sort((a, b) => b.n.length - a.n.length)[0]; if (!base) return; const bp = pOf(base);
      const L = drinks.filter(d => d.n !== base.n && !o.n.includes(d.n)).map(d => ({n: d.n, p: Math.max(0, pOf(d) - bp) || ''})).sort((a, b) => numP(a.p) - numP(b.p)); if (!L.length) return;
      o.og = [{label: '換飲料（補差價）', tag: '選一', L, swap: base.n}].concat(o.og); }); }
  /* 有荷包蛋、太陽蛋、煎蛋的餐點：可以選蛋的熟度 */
  out.forEach(o => { if (o.t === 'item' && /荷包蛋|太陽蛋|煎蛋|半熟蛋|溏心蛋/.test(o.n + ' ' + (o.rc || '')) && !o.og.some(g => /熟/.test(g.label + g.L.map(r => r.n).join('')))) o.og = o.og.concat([{label: '蛋的熟度', tag: '選一', L: ['全熟', '半熟'].map(n => ({n, p: ''}))}]); });
  const fin = []; out.forEach(o => { const tp = ct[o.rc]; if (tp && tp.size > 1 && o.t === 'item' && !o.og.some(g => /溫度/.test(g.label))) o.og = o.og.concat([{label: '溫度', tag: '選一', L: [...tp].map(n => ({n, p: ''}))}]);
    const keep = o.v.filter(v => !v.s || v.s === '一般' || isCol(o.rc, v.s));
    if (keep.length) fin.push(Object.assign({}, o, {v: keep.sort((a, b) => szRank(a.s) - szRank(b.s))}));
    o.v.filter(v => v.s && v.s !== '一般' && !isCol(o.rc, v.s)).forEach(v => { const n = o.n + ' (' + v.s + ')'; fin.push(Object.assign({}, o, {n, full: o.t === 'item' ? fullName(o.rc, n) : n, v: [{s: '', p: v.p}]})); }); });
  const tcs = new Set(topG.map(g => g.label));   /* 加料已經放進飲料的選項裡，清單不用再列一次 */
  return {list: usedTop ? fin.filter(o => !(o.t === 'add' && tcs.has(String(o.rc || '加料').replace(/^(加購|加價|加點)[・·\s]*/, '') || '加料'))) : fin, regs: rgSorted(regs), cur};
}
/* 點的品項有系列選項（麵包、醬料、冰／熱）時，先選選項，加價會算進單價 */
/* 加料規則（每間店自己設）：最多加幾份、前幾份免費、哪些加料可以免費；沒設定時「分類名有免費」＝第 1 份免費 */
function topRule(o) { const P = o.pid && FP().find(p => p.id === o.pid), T = o.og.filter(g => g.top), r = P && P.top || {};
  const notes = ((P && P.menu) || []).filter(x => x.t === 'note').map(x => (x.c || '') + ' ' + (x.n || '')).join(' ');   /* 菜單說明裡寫的規則：「第一份免費」「最多加3份」 */
  const nFree = /(第一份|1份|一份)\s*免費|免費加(一|1)份/.test(notes) ? 1 : /(前兩份|2份|兩份)\s*免費/.test(notes) ? 2 : 0, nMax = (notes.match(/最多(?:加)?\s*(\d)\s*(?:份|種|樣)/) || [])[1];
  let fc = r.freeCats || T.filter(g => /免費/.test(g.label)).map(g => g.label); if (!r.freeCats && !fc.length && nFree) fc = T.map(g => g.label);
  return {max: r.max != null ? +r.max : +(nMax || 0), free: r.free != null ? +r.free : (nFree || (fc.length ? 1 : 0)), freeCats: fc, P}; }
/* 這杯飲料能不能加料：店家設定優先；沒設定時，品名已經有配料（珍珠奶茶、3Q凍…）或菜單說明寫「不可加料」的不能加 */
const TOP_IN = /珍珠|波霸|波波|粉圓|Q凍|3Q|粉粿|椰果|仙草|布丁|芋圓|蒟蒻|愛玉|粉條|寒天|晶球|西米/;
function topAuto(P, o) { const notes = ((P && P.menu) || []).filter(x => x.t === 'note' && /不可加料|不能加料|無法加料|不提供加料/.test(x.n || ''));
  if (notes.some(x => String(x.n).includes(o.n) || (x.c && x.c === o.rc && !/[:：]/.test(x.n)))) return false; return !TOP_IN.test(o.n); }
function topAllowed(o) { const P = o.pid && FP().find(p => p.id === o.pid), t = P && P.top || {}, k = (o.rc || '') + '|' + o.n;
  if ((t.on || []).includes(k)) return true; if ((t.off || []).includes(k)) return false; if ((t.offCats || []).includes(o.rc || '')) return false; return topAuto(P, o); }
function topRuleEdit(o) {
  return new Promise(res => { const R0 = topRule(o), T = o.og.filter(g => g.top); let max = R0.max, free = R0.free; const fc = new Set(R0.freeCats);
    const P = R0.P, t0 = P && P.top || {}, on = new Set(t0.on || []), off = new Set(t0.off || []), offC = new Set(t0.offCats || []);
    const D = P ? menuChoices(P).list.filter(x => x.og.some(g => g.top)) : [], cats = [...new Set(D.map(x => x.rc || ''))];
    const okOf = x => { const k = (x.rc || '') + '|' + x.n; if (on.has(k)) return true; if (off.has(k)) return false; if (offC.has(x.rc || '')) return false; return topAuto(P, x); };
    const sh = sheet({title: '🧋 加料規則', full: true, foot: '<button class="btn pri block" data-a="ok">儲存</button>', onClose() { res(); }});
    const draw = () => { sh.body.innerHTML = `<div class="small muted" style="margin-bottom:.7rem">${esc(R0.P ? R0.P.name : '')}・每杯飲料的加料規則</div>
      <div class="lbl">每杯最多加幾份</div><div class="seg">${[[0, '不限'], [1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5']].map(([v, t]) => `<button data-mx="${v}" class="${max === v ? 'on' : ''}">${t}</button>`).join('')}</div>
      <div class="lbl">前幾份免費</div><div class="seg">${[[0, '都要錢'], [1, '1 份'], [2, '2 份'], [3, '3 份']].map(([v, t]) => `<button data-fr="${v}" class="${free === v ? 'on' : ''}">${t}</button>`).join('')}</div>
      ${free ? `<div class="lbl">哪些加料可以免費</div><div class="whoRow">${T.map(g => `<button data-fc="${esc(g.label)}" class="${fc.has(g.label) ? 'on' : ''}">${esc(g.label)}</button>`).join('')}</div><div class="small muted" style="margin-top:.4rem">例：「珍珠免費加」→ 免費 1 份、只勾珍珠類</div>` : ''}
      ${D.length ? `<div class="lbl">哪些飲料可以加料</div><div class="small muted" style="margin:-.1rem 0 .5rem">點系列整組開關；本來就有配料的不能加</div>${cats.map(c => { const L = D.filter(x => (x.rc || '') === c), n = L.filter(okOf).length;
        return `<div class="tpCat"><button class="tpCH ${n ? (n === L.length ? 'on' : 'part') : ''}" data-tc="${esc(c)}"><b>${esc(c || '其他')}</b><small>${n}／${L.length} 可加</small></button><div class="whoRow">${L.map(x => `<button data-ti="${esc((x.rc || '') + '|' + x.n)}" class="${okOf(x) ? 'on' : ''}">${esc(x.n)}</button>`).join('')}</div></div>`; }).join('')}` : ''}`; };
    draw();
    sh.body.onclick = e => { const b = e.target.closest('button'); if (!b) return; buzz(8); if (b.dataset.mx != null) max = +b.dataset.mx; else if (b.dataset.fr != null) free = +b.dataset.fr; else if (b.dataset.fc != null) { const k = b.dataset.fc; fc.has(k) ? fc.delete(k) : fc.add(k); }
      else if (b.dataset.ti != null) { const k = b.dataset.ti, x = D.find(y => (y.rc || '') + '|' + y.n === k), cur = okOf(x); on.delete(k); off.delete(k); const auto = offC.has(x.rc || '') ? false : topAuto(P, x); if (cur === auto) (cur ? off : on).add(k); }
      else if (b.dataset.tc != null) { const c = b.dataset.tc, L = D.filter(x => (x.rc || '') === c), all = L.every(okOf); L.forEach(x => { const k = (x.rc || '') + '|' + x.n; on.delete(k); off.delete(k); }); if (all) offC.add(c); else { offC.delete(c); L.forEach(x => { if (!topAuto(P, x)) on.add((x.rc || '') + '|' + x.n); }); } }
      draw(); };
    sh.foot.onclick = e => { if (!e.target.closest('[data-a="ok"]')) return; buzz(15); if (R0.P) { R0.P.top = {max, free, freeCats: [...fc], on: [...on], off: [...off], offCats: [...offC]}; savePlace(R0.P); } toast('✅ 已儲存加料規則'); sh.close(); }; });
}
/* 點的品項有系列選項（麵包、醬料、冰／熱、加料）時，先選選項，加價會算進單價 */
/* 「加荷包蛋才選」的熟度：前面選了「加荷包蛋」才出現，而且一定要選 */
function depOn(og, ch, gi) { const d = og[gi].dep; if (!d) return true;
  return og.some((h, hi) => hi !== gi && !h.dep && (ch[hi] || []).some(i => i >= 0 && h.L[i] && (String(h.L[i].n).includes(d) || (String(h.label || h.l || '').includes(d) && !/^(不|無|免|沒)/.test(h.L[i].n))))); }
/* 熟度接在「加荷包蛋」後面：加荷包蛋（半熟） */
function depNames(og, ch) { const out = []; og.forEach((g, gi) => { if (g.top || g.swap || g.dep) return; (ch[gi] || []).filter(i => i >= 0).forEach(i => out.push({gi, n: g.L[i].n})); });
  og.forEach((g, gi) => { if (!g.dep || !depOn(og, ch, gi)) return; const sel = (ch[gi] || []).filter(i => i >= 0).map(i => g.L[i].n); if (!sel.length) return;
    const host = out.find(x => x.n.includes(g.dep)) || out.find(x => String(og[x.gi].label || og[x.gi].l || '').includes(g.dep)); if (host) host.n += '（' + sel.join('、') + '）'; else out.push({gi, n: sel.join('、')}); });
  return out.map(x => x.n); }
function pickOpts(o, v) {
  return new Promise(res => { let done = false; const ch = o.og.map(g => g.multi ? [] : [-1]); let tsel = [];   /* tsel＝加料點選的順序（決定哪幾份免費） */
    const sh = sheet({title: o.full + (v.s ? ` (${v.s})` : ''), foot: '<div class="grow ordTot" id="poT"></div><button class="btn pri" data-a="ok" style="flex:0 0 auto">加入</button>', onClose() { if (!done) res(null); }});
    const hasTop = o.og.some(g => g.top); let topOK = hasTop && topAllowed(o);
    const tPrice = () => { const R = topRule(o), m = {}; let f = R.free; tsel.forEach(([gi, i]) => { const g = o.og[gi], p = numP(g.L[i].p); if (f > 0 && R.freeCats.includes(g.label)) { m[gi + ':' + i] = 0; f--; } else m[gi + ':' + i] = p; }); return m; };
    const calc = () => { let add = 0, swap = null; const tp = tPrice(); o.og.forEach((g, gi) => { if (g.top || !depOn(o.og, ch, gi)) return; ch[gi].filter(i => i >= 0).forEach(i => { add += numP(g.L[i].p); if (g.swap) swap = {from: g.swap, to: g.L[i].n}; }); });
      const names = depNames(o.og, ch);
      tsel.forEach(([gi, i]) => { const p = tp[gi + ':' + i]; add += p; names.push(o.og[gi].L[i].n + (p === 0 && numP(o.og[gi].L[i].p) ? '(免費)' : '')); }); return {add, names, swap}; };
    const draw = () => { const R = hasTop ? topRule(o) : null, tp = tPrice(); let firstTop = true;
      sh.body.innerHTML = o.og.map((g, gi) => { let head = '';
        if (g.top && firstTop) { firstTop = false; head = `<div class="poTopH"><b>🧋 加料</b><span class="grow small muted">${topOK ? [R.free ? `前 ${R.free} 份免費` : '', R.max ? `最多 ${R.max} 份` : '可加多份', tsel.length ? `已加 ${tsel.length}` : ''].filter(Boolean).join('・') : '這杯不能加料'}</span><button class="btn sm" data-a="topRule">⚙️ 規則</button></div>`; }
        if (g.top && !topOK) return head;
        if (g.dep && !depOn(o.og, ch, gi)) { ch[gi] = g.multi ? [] : [-1]; return head; }
        const multi = g.multi || g.top, nSel = g.top ? tsel.filter(([a]) => a === gi).length : ch[gi].filter(x => x >= 0).length;
        const chips = [g.tag ? `<span class="poTag">${esc(g.tag)}</span>` : '', g.dep ? '<span class="poTag req">必選</span>' : '', multi && nSel ? `<span class="poTag sel">已選 ${nSel}</span>` : ''].join('');
        const tile = (i, name, price, on, cls) => `<button data-g="${gi}" data-i="${i}" class="poC ${multi ? 'm' : ''} ${on ? 'on' : ''} ${cls || ''}"><span class="poN">${esc(name)}${price}</span></button>`;
        return head + `<section class="poG ${g.top ? 'top' : ''} ${g.dep ? 'dep' : ''}"><header class="poH"><b>${esc(g.label)}</b><span class="poTags">${chips}</span></header><div class="poCh">${multi || g.dep ? '' : tile(-1, g.swap ? '不換（' + g.swap + '）' : '不選', '', ch[gi][0] === -1, 'none')}${g.L.map((r, i) => { const on = g.top ? tsel.some(([a, b]) => a === gi && b === i) : ch[gi].includes(i), pp = g.top && on ? tp[gi + ':' + i] : numP(r.p); return tile(i, r.n, g.top && on && pp === 0 && numP(r.p) ? '<em class="poP free">免費</em>' : numP(r.p) ? `<em class="poP">+$${pp}</em>` : '', on); }).join('')}</div></section>`; }).join('');
      const c = calc(); $('#poT', sh.foot).innerHTML = `${c.swap ? esc(o.n.replace(c.swap.from, c.swap.to)) + ' · ' : ''}單價 <b>${money(numP(v.p) + c.add)}</b>${c.names.length ? ' · ' + esc(c.names.join('，')) : ''}`; };
    draw();
    sh.body.onclick = async e => { if (e.target.closest('[data-a="topRule"]')) { buzz(10); await topRuleEdit(o); topOK = topAllowed(o); if (!topOK) tsel = []; draw(); return; }
      const b = e.target.closest('[data-g]'); if (!b) return; const gi = +b.dataset.g, i = +b.dataset.i, g = o.og[gi]; buzz(8);
      if (g.top) { const k = tsel.findIndex(([a, c]) => a === gi && c === i); if (k >= 0) tsel.splice(k, 1); else { const R = topRule(o); if (R.max && tsel.length >= R.max) { buzz([20, 40, 20]); toast(`這間店每杯最多加 ${R.max} 份料`); return; } tsel.push([gi, i]); } draw(); return; }
      if (g.multi) { const k = ch[gi].indexOf(i); if (k >= 0) ch[gi].splice(k, 1); else if (g.max && ch[gi].length >= g.max) { buzz([20, 40, 20]); toast(`${g.label}最多選 ${g.max} 種，先取消一個再選`); return; } else ch[gi].push(i); } else ch[gi] = [i]; draw(); };
    sh.foot.onclick = e => { if (!e.target.closest('[data-a="ok"]')) return;
      const miss = o.og.find((g, gi) => g.dep && depOn(o.og, ch, gi) && !ch[gi].some(i => i >= 0)); if (miss) { buzz([20, 40, 20]); toast(`請選擇${miss.label}`); return; }
      const c = calc(); done = true; sh.close(); res({o: c.names.join('，'), add: c.add, swap: c.swap}); }; });
}
const xTags = x => `${x.s ? ` <span class="szT">${esc(x.s)}</span>` : ''}${x.o ? ` <span class="opT">${esc(x.o)}</span>` : ''}`;
const xParen = x => { const a = [x.s, x.o].filter(Boolean); return a.length ? '(' + a.join('，') + ')' : ''; };
function openOrder(m, opt = {}) {
  const P = FP().find(x => x.id === m.place), T = mType(m.type);
  let who = m.lastWho && keyIds(m.lastWho).every(id => DB.mcfg.people.some(u => u.id === id)) ? m.lastWho : (DB.mcfg.people[0] || {}).id, q = '', cat = '', rg = P ? P.rgSel : '';
  const sh = sheet({title: `${T.icon} ${T.name}${P || m.pname ? ' · ' + (P ? P.name : m.pname) : ''}`, full: true, foot: '<div class="grow ordTot" id="oTot"></div><button class="btn pri" data-a="done" style="flex:0 0 auto">完成</button>', onClose() {
    /* 新增後沒點任何東西就返回：不要留下空的一餐 */
    const W = webOf(m); if (opt.dropEmpty && !(m.items || []).length && !(m.imgs || []).length && !(W && webOpen(W))) { Object.keys(DB.days).forEach(k => { const i = (DB.days[k] || []).indexOf(m); if (i >= 0) DB.days[k].splice(i, 1); if (DB.days[k] && !DB.days[k].length) delete DB.days[k]; }); mealChanged(); }
    renderMeal(); }});
  if (P && P.menuSrc && P.menuSrc.kind === 'chain' && Date.now() - (P.chainChk || 0) > 7 * 864e5) setTimeout(() => chainCheck(P, true), 1500);
  let LIST = [];
  const cnt = (n, s) => m.items.filter(x => wkey(x) === who && x.n === n && (x.s || '') === (s || '')).reduce((a, x) => a + x.q, 0);
  const add = (n, s, p, o) => { if (!who) { toast('請先新增要點餐的人'); return; } const pv = numP(p), x = m.items.find(i => wkey(i) === who && i.n === n && (i.s || '') === (s || '') && (i.o || '') === (o || '') && numP(i.p) === pv);
    const sh0 = who.startsWith('S:') ? {who: SHARE, share: keyIds(who)} : {who};
    if (x) x.q++; else { const it = Object.assign({id: 'i' + uid(), n, s: s || '', p: pv, q: 1}, sh0, o ? {o} : {}); fixOptSize(it); m.items.push(it); } m.lastWho = who; buzz(12); saveDays(); draw(); };
  const draw = () => { const ox = ($('.ordCats', sh.body) || {}).scrollLeft || 0; draw0(); const oc = $('.ordCats', sh.body); if (oc) oc.scrollLeft = ox; };   /* 重畫時分類列不要跳回最前面 */
  const draw0 = () => { const C = P ? menuChoices(P, rg) : {list: [], regs: [], cur: ''}; rg = C.cur;
    const cus = DB.mcfg.custom.filter(c => (m.place ? c.place === m.place : c.pname === m.pname)).map(c => ({t: 'cus', c: '⭐ 自訂品項', n: c.n, full: c.n, og: [], v: [{s: '', p: c.p}], cid: c.id}));
    const all = cus.concat(C.list), cats = [...new Set(all.map(o => o.c))], hit = o => (!q || o.n.toLowerCase().includes(q)) && (!cat || o.c === cat);
    const L = all.filter(hit); LIST = L; const mine = m.items.filter(x => wkey(x) === who), tot = mealTotal(m), isS = who.startsWith('S:'), sIds = keyIds(who), mt = mine.reduce((s, x) => s + xAmt(x), 0);
    const sets = shareSets(m).map(g => g.key); if (isS && !sets.includes(who)) sets.push(who);
    const RS = P ? rvStats(P) : [], rvN = RS.reduce((a, o) => a + o.c, 0), rvA = rvN ? Math.round(RS.reduce((a, o) => a + o.s, 0) / rvN * 10) / 10 : 0;
    const CH = P && chainOf(P), chNoMenu = CH && !(P.menu || []).length;
    sh.body.innerHTML = `${chNoMenu ? `<button class="chHint card" data-a="chain"><span>🍔</span><div><b>${(CH.menu || []).length ? `套用${esc(CH.name)}菜單` : `從${esc(CH.name)}官網讀取菜單`}</b><small>${(CH.menu || []).length ? '主餐→單點或套餐→配餐飲料，換飲料補差價都算好' : 'App 在背景讀官網，AI 整理成菜單（要 Gemini 金鑰）'}</small></div><i>›</i></button>` : ''}<button class="ordWhen card" data-a="when"><span class="owI">🕒</span><div class="grow"><small>點餐時間</small><b>${m.at ? esc(whenTxt(m.at)) : '現在（沒有指定）'}</b></div><em>${m.at ? '改時間' : '設定'}</em><i>›</i></button>${P && (P.menu || []).length ? `<div class="ordShare"><button class="btn" data-a="web">📡 線上點餐${(() => { const r = webOf(m); return r && !r.end ? '<small>進行中</small>' : ''; })()}</button><button class="btn" data-a="mshare">📜 分享菜單</button></div>` : ''}${P ? `<button class="ordRv" data-a="rv"><span class="ordRvI">⭐</span><span class="grow"><b>過往評價</b><small>${RS.length ? `${RS.length} 道菜評過・平均 ${rvA.toFixed(1)} 顆星` : '還沒有評價，吃完可以幫餐點打星星'}</small></span>${RS.length ? rvStars(rvA, 'sm') : ''}<i class="ordRvC">›</i></button>` : ''}<div class="ordWho"><span class="lbl">誰要吃</span><div class="whoRow pplGrid">${DB.mcfg.people.map(u => { const n = m.items.filter(x => !isShare(x) && x.who === u.id).reduce((a, x) => a + x.q, 0); return `<button data-who="${u.id}" class="${u.id === who ? 'on' : ''}"><span>${esc(u.icon)}</span>${esc(u.name)}${n ? `<i>${n}</i>` : ''}</button>`; }).join('')}<button data-a="newWho" class="add mng">新增・編輯</button></div>
      <div class="whoRow shareRow">${sets.map(k => { const n = m.items.filter(x => wkey(x) === k).reduce((a, x) => a + x.q, 0); return `<button data-who="${esc(k)}" class="share ${k === who ? 'on' : ''}"><span>👥</span>${esc(shareNames(keyIds(k)))}${n ? `<i>${n}</i>` : ''}</button>`; }).join('')}<button data-a="share" class="add">👥 一起吃（分攤）</button></div></div>
      ${isS ? `<div class="shareHint">現在點的品項由 <b>${esc(shareNames(sIds))}</b> ${sIds.length} 人一起吃，金額平均分攤</div>` : ''}
      ${mine.length ? `<div class="ordMine"><div class="omH">${isS ? `👥 一起吃・${esc(shareNames(sIds))} 已點 <b>${money(mt)}</b>（每人 ${money(mt / sIds.length)}）` : `${esc(mWho(who).icon)} ${esc(mWho(who).name)} 已點 <b>${money(mt)}</b>`}</div>${mine.map(x => `<div class="omR" data-i="${x.id}"><span class="grow">${esc(x.n)}${xTags(x)}</span><span class="muted">${money(x.p)}</span><span class="q"><button data-a="om">−</button><b>${x.q}</b><button data-a="op">＋</button></span></div>`).join('')}</div>` : ''}
      ${C.regs.length > 1 ? `<div class="regBar"><span>📍 區域</span><div class="seg">${C.regs.map(r => `<button data-rg="${esc(r)}" class="${r === rg ? 'on' : ''}">${esc(r)}</button>`).join('')}</div></div>` : ''}
      ${all.length ? `<div class="searchBox" style="margin:.2rem 0 .5rem"><input id="oQ" type="search" placeholder="搜尋品項…" value="${esc(q)}"></div>${cats.length > 1 ? `<div class="chipRow ordCats"><button class="chip ${cat ? '' : 'on'}" data-cat="">全部</button>${cats.map(c => `<button class="chip ${c === cat ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}` : ''}
      <div class="ordList">${L.length ? (() => { let lc = ''; return L.map(o => { const h = o.c !== lc ? `<div class="olC">${esc(o.c)}</div>` : ''; lc = o.c;
          const oi = L.indexOf(o), st = RS.find(r => rvName(r.n) === rvName(o.n) || rvName(r.n) === rvName(o.full)); return h + `<div class="olR"><div class="grow olN">${esc(o.n)}${st && st.c ? `<span class="olRv">★ ${st.avg.toFixed(1)}</span>` : ''}${o.og && o.og.length ? `<small class="olO">可選：${esc(o.og.filter(g => !g.dep).map(g => g.label).join('、'))}</small>` : ''}${(() => { const pr = o.t === 'cus' ? [] : promoOf(P, o); return pr.length ? `<small class="olP">🎟️ ${esc(pr.join('；'))}</small>` : ''; })()}</div><div class="olV">${o.v.map((v, vi) => { const k = cnt(o.full || o.n, v.s); return `<button data-oi="${oi}" data-vi="${vi}" class="${k ? 'on' : ''}">${v.s ? `<small>${esc(v.s)}</small>` : ''}${o.t === 'add' ? '+' : ''}${numP(v.p) || v.p === '0' ? money(v.p) : esc(v.p || '價格?')}${k ? `<i>${k}</i>` : ''}</button>`; }).join('')}</div></div>`; }).join(''); })()
        : `<div class="empty" style="padding:1.2rem">${!P ? (m.pname ? '這家店不在收藏裡，可以用下面的「自訂品項」輸入' : '還沒有選店家，可以用下面的「自訂品項」輸入') : !(P.menu || []).length ? '這家店還沒有菜單表格<br><span class="small">到收藏打開店家，用「✨ Gemini 辨識」或「🤖 Claude 辨識」建立菜單；或用下面的「自訂品項」</span>' : '找不到符合的品項'}</div>`}</div>
      <div class="ordCus"><div class="lbl">自訂品項（菜單沒有的，會記住下次可以直接點）</div><div class="row" style="gap:.4rem"><input id="cN" placeholder="品名" maxlength="30" class="grow"><input id="cP" placeholder="單價" inputmode="decimal" style="width:5.5rem"><button class="btn sm pri" data-a="cusAdd">加入</button></div></div>`;
    $('#oTot', sh.foot).innerHTML = `這餐 ${m.items.reduce((s, x) => s + x.q, 0)} 份 · <b>${money(tot)}</b>`;
    nameSuggest($('#cN', sh.body), o => { const pi = $('#cP', sh.body); if (o.p && pi && !pi.value) pi.value = o.p; });
    const qi = $('#oQ', sh.body); if (qi) qi.oninput = debounce(e => { q = e.target.value.trim().toLowerCase(); const pos = qi.selectionStart; draw(); const n = $('#oQ', sh.body); n.focus(); try { n.setSelectionRange(pos, pos); } catch (er) {} }, 250); };
  draw();
  sh.body.addEventListener('click', async e => { const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.a === 'when') { buzz(10); if (await mealWhenEdit(m)) draw(); return; }
    if (b.dataset.who) { who = b.dataset.who; draw(); }
    else if (b.dataset.rg != null) { rg = b.dataset.rg; draw(); }
    else if (b.dataset.cat != null) { const ox = ($('.ordCats', sh.body) || {}).scrollLeft || 0; cat = b.dataset.cat; draw(); const oc = $('.ordCats', sh.body); if (oc) { oc.scrollLeft = ox; const on = $('.chip.on', oc); if (on && (on.offsetLeft < oc.scrollLeft || on.offsetLeft + on.offsetWidth > oc.scrollLeft + oc.clientWidth)) oc.scrollLeft = on.offsetLeft - oc.clientWidth / 2 + on.offsetWidth / 2; } }   /* 分類列保持原本捲動位置 */
    else if (b.dataset.oi != null) { const o = LIST[+b.dataset.oi], v = o && o.v[+b.dataset.vi]; if (!v) return;
      { const pr = o.t === 'cus' ? [] : promoOf(P, o); if (promoOne(pr)) { const k = promoKey(o.full || o.n), had = m.items.filter(x => promoKey(x.n) === k).reduce((a, x) => a + x.q, 0);
        if (had && !(await ask(`🎟️ 這個優惠限用一張券，這餐已經點了 ${had} 份。\n\n${pr.join('\n')}\n\n確定還要再點一份？（第二份通常要用原價）`, '還是要點'))) return; } }
      if (o.og && o.og.length) { const r = await pickOpts(o, v); if (!r) return; add(r.swap ? (o.full || o.n).replace(r.swap.from, r.swap.to) : o.full || o.n, v.s, numP(v.p) + r.add, r.o); } else add(o.full || o.n, v.s, v.p); }
    else if (b.dataset.a === 'newWho') { await mealPeopleManage(); if (!DB.mcfg.people.some(u => u.id === who) && !String(who).startsWith('S:')) who = (DB.mcfg.people[0] || {}).id; draw(); }
    else if (b.dataset.a === 'rv') { buzz(10); openReviews(P.id, {tab: 'sum'}); }
    else if (b.dataset.a === 'chain') { buzz(10); const CH = chainOf(P); if (CH && await chainApply(P, CH)) draw(); }
    else if (b.dataset.a === 'web') { buzz(10); webOrderStart(m); }
    else if (b.dataset.a === 'mshare') { buzz(10); menuShare(P, rg); }
    else if (b.dataset.a === 'share') { const ids = await pickShare(who.startsWith('S:') ? keyIds(who) : [who].filter(Boolean)); if (ids) { who = 'S:' + sortIds(ids).join(','); draw(); } }
    else if (b.dataset.a === 'om' || b.dataset.a === 'op') { const x = m.items.find(i => i.id === b.closest('.omR').dataset.i); if (!x) return; buzz(10);
      if (b.dataset.a === 'op') { const pr = promoOf(P, {n: x.n}); if (promoOne(pr) && !(await ask(`🎟️ 這個優惠限用一張券，這餐已經點了 ${m.items.filter(y => promoKey(y.n) === promoKey(x.n)).reduce((a, y) => a + y.q, 0)} 份。\n\n${pr.join('\n')}\n\n確定還要再加一份？（第二份通常要用原價）`, '還是要加'))) return; }
      if (b.dataset.a === 'op') x.q++; else if (--x.q <= 0) m.items.splice(m.items.indexOf(x), 1); saveDays(); draw(); }
    else if (b.dataset.a === 'cusAdd') { const n = $('#cN', sh.body).value.trim(), p = numP($('#cP', sh.body).value); if (!n) { toast('請輸入品名'); return; }
      if (!DB.mcfg.custom.some(c => c.n === n && (m.place ? c.place === m.place : c.pname === m.pname))) { DB.mcfg.custom.push({id: 'k' + uid(), place: m.place || '', pname: m.pname || (P ? P.name : ''), n, p}); saveMcfg(); }
      else { const c = DB.mcfg.custom.find(c => c.n === n && (m.place ? c.place === m.place : c.pname === m.pname)); c.p = p; saveMcfg(); }
      add(n, '', p); } });
  sh.foot.addEventListener('click', e => { if (e.target.closest('[data-a="done"]')) sh.close(); });
}
/* 菜單上的優惠說明（買一送一、需用券、限用一張）：找出屬於這個品項的那幾行 */
const PROMO_RE = /優惠|買一送一|買1送1|送一|第二杯|第2杯|半價|券|限用|限購|限量|好友日|會員日/;
const promoKey = n => itemKey(String(n || '').replace(SZ, '').replace(/[（(][^()（）]*(?:送|半價|[2２兩]杯)[^()（）]*[)）]/g, ''));
const PROMO_NM = /[（(][^()（）]*(?:送|半價|[2２兩]杯)[^()（）]*[)）]/;
function promoOf(P, o) { if (!P || !(P.menu || []).length) return []; const k = promoKey(o.n), c = normCat(o.rc || o.c || ''), out = [];
  /* 同一個飲料有「優惠版」和「原價版」時，優惠說明只放在優惠版 */
  if (!PROMO_NM.test(o.n) && P.menu.some(x => (x.t || 'item') === 'item' && PROMO_NM.test(x.n || '') && promoKey(x.n) === k)) return [];
  P.menu.forEach(x => { if (x.t !== 'note' || !PROMO_RE.test(x.n || '')) return; const t = String(x.n || ''), m = t.match(/^([^：:]{1,30})[：:]\s*(.+)$/);
    if (m) { if (k && promoKey(m[1]) === k) out.push(m[2].trim()); }
    else if (c && normCat(x.c) === c) out.push(t.trim()); });
  if (!out.length && /買一送一|買1送1|第二杯|半價/.test(o.n)) out.push((o.n.match(/[（(]([^()（）]*(?:送|半價)[^()（）]*)[)）]/) || [])[1] || '優惠品項');
  return [...new Set(out)]; }
const promoOne = L => L.some(t => /限(?:用)?\s*[一1]\s*張|每(?:人|單|次|筆)?限(?:用|點|購)?\s*[一1]|限一份|限購一/.test(t));
/* 選誰跟誰一起吃（至少 2 人） */
function pickShare(cur) {
  return new Promise(res => { let done = false; const sel = new Set(cur || []);
    const sh = sheet({title: '👥 一起吃：選要分攤的人', foot: '<div class="grow ordTot" id="psT"></div><button class="btn pri" data-a="ok" style="flex:0 0 auto">確定</button>', onClose() { if (!done) res(null); }});
    const draw = () => { sh.body.innerHTML = `<div class="small muted" style="margin-bottom:.7rem">選 2 個人以上，之後點的品項金額會平均分給這些人</div><div class="whoRow">${DB.mcfg.people.map(u => `<button data-id="${u.id}" class="${sel.has(u.id) ? 'on' : ''}"><span>${esc(u.icon)}</span>${esc(u.name)}</button>`).join('')}</div>`;
      $('#psT', sh.foot).innerHTML = sel.size ? `${sel.size} 人：${esc(shareNames(sortIds([...sel])))}` : '還沒選人'; };
    draw(); sh.body.onclick = e => { const b = e.target.closest('[data-id]'); if (!b) return; buzz(8); if (sel.has(b.dataset.id)) sel.delete(b.dataset.id); else sel.add(b.dataset.id); draw(); };
    sh.foot.onclick = e => { if (!e.target.closest('[data-a="ok"]')) return; if (sel.size < 2) { toast('一起吃要選 2 個人以上'); return; } done = true; sh.close(); res(sortIds([...sel])); }; });
}
function editMealItem(m, x) {
  const sh = sheet({title: '編輯品項', foot: '<button class="btn danger" data-a="del" style="flex:0 0 auto">刪除</button><button class="btn pri" data-a="ok">儲存</button>'});
  sh.body.innerHTML = `<div class="field"><label>品名</label><input id="eN" value="${esc(x.n)}" maxlength="40"></div>
    <div class="row" style="gap:.6rem"><div class="field grow"><label>尺寸／備註</label><input id="eS" value="${esc(x.s || '')}" maxlength="12" placeholder="例如 L、大碗、去冰"></div><div class="field" style="width:6rem"><label>單價</label><input id="eP" value="${esc(x.p)}" inputmode="decimal"></div><div class="field" style="width:5rem"><label>數量</label><input id="eQ" value="${x.q}" inputmode="numeric"></div></div>
    <div class="field"><label>選項／備註<span class="muted small">（一行一個）</span></label><div class="oList">${oRowsHtml(x.o)}</div></div>
    <div class="field"><label>誰要吃（選 2 人以上＝一起吃，金額平均分攤）</label><div class="whoRow pplGrid">${DB.mcfg.people.map(u => `<button data-who="${u.id}" class="${(isShare(x) ? x.share.includes(u.id) : u.id === x.who) ? 'on' : ''}"><span>${esc(u.icon)}</span>${esc(u.name)}</button>`).join('')}</div></div>`;
  nameSuggest($('#eN', sh.body)); oListBind(sh.body);
  const ws = new Set(isShare(x) ? x.share : [x.who]); sh.body.onclick = e => { const b = e.target.closest('[data-who]'); if (!b) return; buzz(8); const id = b.dataset.who; if (ws.has(id)) { if (ws.size > 1) ws.delete(id); } else ws.add(id); $$('[data-who]', sh.body).forEach(k => k.classList.toggle('on', ws.has(k.dataset.who))); };
  sh.foot.onclick = async e => { const b = e.target.closest('[data-a]'); if (!b) return;
    if (b.dataset.a === 'del') { if (!await ask(`要刪除「${x.n}」嗎？`, '刪除', true)) return; m.items.splice(m.items.indexOf(x), 1); }
    else { const n = $('#eN', sh.body).value.trim(); if (!n) { toast('請輸入品名'); return; } const ov = oRead(sh.body); if (ov) x.o = ov; else delete x.o; Object.assign(x, {n, s: $('#eS', sh.body).value.trim(), p: numP($('#eP', sh.body).value), q: Math.max(1, parseInt($('#eQ', sh.body).value) || 1)}); const ids = sortIds([...ws]); if (ids.length > 1) { x.who = SHARE; x.share = ids; } else { x.who = ids[0]; delete x.share; } }
    sh.close(); mealChanged(); };
}

/* ---------- 設定：餐別、人名、自訂品項（全部可改、可拖曳排序） ---------- */
const MK = {types: {title: '餐別', unit: '個', emoji: CAT_EMOJI, ph: '例如：早餐、下午茶、宵夜', def: '🍴', used: id => Object.values(DB.days).some(L => L.some(m => m.type === id))},
  people: {title: '人名', unit: '位', emoji: PERSON_EMOJI, ph: '例如：我、老婆、小明', def: '🙂', used: id => Object.values(DB.days).some(L => L.some(m => m.items.some(x => x.who === id || (isShare(x) && x.share.includes(id)))))}};
function openMealSettings(after) {
  const sh = sheet({title: '⚙️ 日常設定', full: true, onClose() { renderMeal(); after && after(); }});
  const draw = () => { const cus = {}; DB.mcfg.custom.forEach(c => { const k = c.place && FP().find(p => p.id === c.place) ? FP().find(p => p.id === c.place).name : c.pname || '未指定店家'; (cus[k] = cus[k] || []).push(c); });
    const days = Object.keys(DB.days).length;
    sh.body.innerHTML = ['types', 'people'].map(k => `<div class="msSec"><div class="msH"><b class="grow">${MK[k].title}</b><button class="btn sm" data-a="add" data-k="${k}">＋ 新增</button></div><div class="small muted" style="margin:-.2rem 0 .5rem">按住 ☰ 拖曳調整順序</div>
        <div class="msL" data-k="${k}">${DB.mcfg[k].map(t => `<div class="msR" data-id="${t.id}"><span class="grip"></span><span class="msI">${esc(t.icon)}</span><b class="grow">${esc(t.name)}</b><button class="btn sm" data-a="edit">✎ 編輯</button></div>`).join('') || '<div class="empty" style="padding:.8rem">還沒有' + MK[k].title + '</div>'}</div></div>`).join('')
      + (DB.acc ? `<div class="msSec"><div class="msH"><b class="grow">🔗 同一個人，不同綽號</b></div><div class="small muted" style="margin:-.2rem 0 .5rem">同一人兩邊名字不同時，在這裡對起來</div>
        ${(() => { const L = Object.keys(accSame()).filter(k => mealWho(k)); return L.length ? `<div class="sameL">${L.map(k => { const a = mealWho(k), m = aWho(k); return `<div class="sameR"><span>${esc(a.icon)} ${esc(a.name)}<small>日常</small></span><b>＝</b><span>${esc(m.icon)} ${esc(m.name)}<small>記帳</small></span><button class="ic" data-a="mUnlink" data-k="${esc(k)}" aria-label="取消">✕</button></div>`; }).join('')}</div>` : ''; })()}
        <button class="btn block" data-a="mLink">🔗 設定同一個人</button></div>` : '')
      + `<div class="msSec"><div class="msH"><b class="grow">自訂品項</b></div><div class="small muted" style="margin:-.2rem 0 .5rem">點餐時自己輸入的品項，會依店家記住</div>${Object.keys(cus).map(k => `<div class="msG">🏪 ${esc(k)}</div>${cus[k].map(c => `<div class="msR" data-cid="${c.id}"><b class="grow">${esc(c.n)}</b><span class="muted">${money(c.p)}</span><button class="btn sm" data-a="cEdit">✎</button><button class="ic" data-a="cDel" style="color:var(--danger)" aria-label="刪除">🗑</button></div>`).join('')}`).join('') || '<div class="empty" style="padding:.8rem">還沒有自訂品項</div>'}</div>
      <div class="msSec"><div class="msH"><b class="grow">點餐紀錄</b></div><div class="small muted">共有 ${days} 天的紀錄。紀錄會一起放進「設定 → 匯出備份」。</div>${days ? '<button class="btn sm danger" data-a="wipeDays" style="margin-top:.6rem">清除所有點餐紀錄</button>' : ''}</div>`;
    $$('.msL', sh.body).forEach(l => sortable(l, {item: '.msR', handle: '.grip', scroller: sh.body, onSort(from, to) { moveItem(DB.mcfg[l.dataset.k], from, to); saveMcfg(); draw(); }})); };
  draw();
  sh.body.addEventListener('click', async e => { const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a;
    if (a === 'mLink') { buzz(10); if (!await AccLock.need()) return; if (await accLinkAskMeal()) draw(); return; }
    if (a === 'mUnlink') { const k = b.dataset.k, u = mealWho(k); if (!await ask(`取消「${u ? u.name : ''}」＝「${aWho(k).name}」？\n之後從分帳匯入記帳時就會分開算。`, '取消連結', true)) return; buzz(15); accUnlink(k); draw(); return; }
    if (a === 'add') editMealCfg(b.dataset.k, null, draw);
    else if (a === 'edit') { const k = b.closest('.msL').dataset.k; editMealCfg(k, DB.mcfg[k].find(t => t.id === b.closest('.msR').dataset.id), draw); }
    else if (a === 'cEdit' || a === 'cDel') { const c = DB.mcfg.custom.find(x => x.id === b.closest('.msR').dataset.cid); if (!c) return;
      if (a === 'cDel') { if (!await ask(`要刪除自訂品項「${c.n}」嗎？\n（已經點過的紀錄不會被刪除）`, '刪除', true)) return; DB.mcfg.custom.splice(DB.mcfg.custom.indexOf(c), 1); }
      else { const n = ((await askText('品名', c.n)) || '').trim(); if (!n) return; const p = await askText('單價', String(c.p)); if (p == null) return; c.n = n; c.p = numP(p); }
      saveMcfg(); draw(); }
    else if (a === 'wipeDays') { if (!await ask('確定要清除「所有日期」的點餐紀錄嗎？這個動作無法復原。', '全部清除', true)) return; DB.days = {}; saveDays(); draw(); } });
}
/* 日常點餐的人：⚙️ 新增・編輯 */
function mealPeopleManage() { return listManage({title: '👥 點餐的人・新增・編輯', items: () => DB.mcfg.people, icon: u => esc(u.icon), name: u => u.name, tip: '點名字可改或刪；拖 ☰ 排序。只用在點餐。',
  onEdit: u => new Promise(r => editMealCfg('people', u, () => r())), onAdd: () => new Promise(r => editMealCfg('people', null, () => r())), onSort: (f, t) => { moveItem(DB.mcfg.people, f, t); saveMcfg(); }, addLabel: '＋ 新增人名'}); }
function editMealCfg(k, it, done) {
  const K = MK[k], L = DB.mcfg[k], isNew = !it, d = it ? Object.assign({}, it) : {id: '', name: '', icon: K.def};
  const sh = sheet({title: (isNew ? '新增' : '編輯') + K.title, full: true, foot: `${isNew ? '' : '<button class="btn danger" data-a="del" style="flex:0 0 auto">刪除</button>'}<button class="btn pri" data-a="ok">${isNew ? '新增' : '儲存'}</button>`});
  sh.body.innerHTML = `<div class="row" style="justify-content:center;margin:.3rem 0 1.2rem"><span class="chip on" id="eChip"></span></div>
    <div class="field"><label>名稱</label><input id="eN" value="${esc(d.name)}" placeholder="${K.ph}" maxlength="12"></div>
    <div class="field"><label>圖示</label><div class="${K.emoji === CAT_EMOJI ? 'emoGs' : 'emoGrid'}" id="eE">${K.emoji === CAT_EMOJI ? emoGroupsHtml(CAT_EMOJI_G) : K.emoji.map(x => `<button data-e="${x}">${x}</button>`).join('')}</div><div class="row" style="margin-top:.5rem"><span class="small muted" style="white-space:nowrap">或自己輸入：</span><input id="eI" value="${esc(d.icon)}" maxlength="8" style="width:5rem;text-align:center;font-size:1.2rem"></div></div>`;
  const upd = () => { $('#eChip', sh.body).textContent = d.icon + ' ' + (d.name || '名稱'); $$('#eE button', sh.body).forEach(b => b.classList.toggle('on', b.dataset.e === d.icon)); }; upd();
  $('#eN', sh.body).oninput = e => { d.name = e.target.value.trim(); upd(); }; $('#eI', sh.body).oninput = e => { d.icon = e.target.value.trim() || K.def; upd(); };
  $('#eE', sh.body).onclick = e => { const b = e.target.closest('button'); if (!b) return; d.icon = b.dataset.e; $('#eI', sh.body).value = d.icon; upd(); };
  sh.foot.onclick = async e => { const b = e.target.closest('[data-a]'); if (!b) return;
    if (b.dataset.a === 'del') { if (!await ask(`確定要刪除${K.title}「${it.name}」嗎？${K.used(it.id) ? '\n已經有紀錄用到它，紀錄會保留，但會顯示成「已刪除」。' : ''}`, '刪除', true)) return; L.splice(L.indexOf(it), 1); saveMcfg(); sh.close(); done && done(null); return; }
    if (!d.name) { toast('請輸入名稱'); $('#eN', sh.body).focus(); return; }
    let out; if (isNew) { d.id = (k === 'types' ? 't' : 'u') + uid(); L.push(d); out = d; } else { Object.assign(it, d); out = it; } saveMcfg(); sh.close(); done && done(out); };
}

/* 月曆頁首：◀ 〔2026 年 ▾〕〔11 月 ▾〕 ▶ （點餐、分帳、日期選擇共用） */
const TRI_L = '<svg viewBox="0 0 12 14" aria-hidden="true"><path d="M9.5 1.8v10.4a.8.8 0 0 1-1.25.66L1.9 7.66a.8.8 0 0 1 0-1.32l6.35-5.2A.8.8 0 0 1 9.5 1.8z" fill="currentColor"/></svg>';
const TRI_R = '<svg viewBox="0 0 12 14" aria-hidden="true"><path d="M2.5 1.8v10.4a.8.8 0 0 0 1.25.66l6.35-5.2a.8.8 0 0 0 0-1.32L3.75 1.14A.8.8 0 0 0 2.5 1.8z" fill="currentColor"/></svg>';
const TRI_D = '<svg viewBox="0 0 12 8" aria-hidden="true"><path d="M1.8 1.2h8.4a.7.7 0 0 1 .55 1.13L6.55 7.1a.7.7 0 0 1-1.1 0L1.25 2.33A.7.7 0 0 1 1.8 1.2z" fill="currentColor"/></svg>';
const calHead = (Y, Mo) => `<div class="calTop"><button class="calNav" data-a="pm" aria-label="上個月">${TRI_L}</button><button class="calYM" data-a="ymY" aria-label="選擇年份"><span class="v"><b>${Y}</b><em>年</em></span><i class="dd">${TRI_D}</i></button><button class="calYM" data-a="ymM" aria-label="選擇月份"><span class="v"><b>${Mo + 1}</b><em>月</em></span><i class="dd">${TRI_D}</i></button><button class="calNav" data-a="nm" aria-label="下個月">${TRI_R}</button></div>`;
/* 年／月選擇器（點餐、分帳共用）：kind = 'y' 選年、'm' 選月 */
function ymPick(Y, M, kind) {
  return new Promise(res => { const now = new Date(), isY = kind === 'y'; let base = Y - 4, done = false;
    const sh = sheet({title: isY ? '選擇年份' : `選擇月份（${Y} 年）`, onClose() { if (!done) res(null); }});
    const fin = v => { done = true; sh.close(); res(v); };
    const draw = () => { sh.body.innerHTML = isY
      ? `<div class="ymP"><div class="ymY"><button class="calNav" data-p="-12" aria-label="更早">${TRI_L}</button><b>${base} – ${base + 11}</b><button class="calNav" data-p="12" aria-label="更晚">${TRI_R}</button></div>
        <div class="ymG">${Array.from({length: 12}, (_, i) => base + i).map(y => `<button data-y="${y}" class="${y === Y ? 'on' : ''} ${y === now.getFullYear() ? 'tdy' : ''}"><b>${y}</b></button>`).join('')}</div>
        <button class="btn block ymNow" data-now="1">📅 回到今年</button></div>`
      : `<div class="ymP"><div class="ymG">${Array.from({length: 12}, (_, i) => `<button data-m="${i}" class="${i === M ? 'on' : ''} ${Y === now.getFullYear() && i === now.getMonth() ? 'tdy' : ''}"><b>${i + 1}</b><small>月</small></button>`).join('')}</div>
        <button class="btn block ymNow" data-now="1">📅 回到這個月</button></div>`; };
    draw(); sh.body.addEventListener('click', e => { const t = e.target.closest('button'); if (!t) return; buzz(8);
      if (t.dataset.p) { base += +t.dataset.p; draw(); return; }
      if (t.dataset.now) fin(isY ? [now.getFullYear(), M] : [now.getFullYear(), now.getMonth()]);
      else if (t.dataset.y) fin([+t.dataset.y, M]); else if (t.dataset.m) fin([Y, +t.dataset.m]); }); });
}
/* ---------- 搜尋：吃過哪家店、哪幾天、吃了什麼、多少錢 ---------- */
const mealPhone = m => { const P = FP().find(x => x.id === m.place); return (P ? P.phone : m.phone) || ''; };
const storeName = m => { const P = FP().find(x => x.id === m.place); return P ? P.name : m.pname || ''; };
const dayLabel = k => { const d = ymdDate(k); return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}(${MWD[d.getDay()]})`; };
/* 匯出用：括號一律半形、括號前不留空白「招牌牛肉麵 (中辣)」→「招牌牛肉麵(中辣)」 */
const tn = n => String(n || '').replace(/\s*[（(]\s*/g, '(').replace(/\s*[）)]/g, ')');
const itemTxt = x => `${tn(x.n)}${xParen(x)}×${x.q}`;
/* 模板三：每個品項的總數（不分人），方便跟店家點餐 */
function itemTotals(m, amt, fm) { const agg = []; (m.items || []).forEach(x => { const t = tn(x.n) + xParen(x), k = t + (amt ? '|' + numP(x.p) : ''); let a = agg.find(y => y.k === k); if (!a) agg.push(a = {k, t, p: numP(x.p), q: 0}); a.q += x.q || 0; });
  const out = agg.map(a => amt ? `${a.t}[${fm(a.p)}]×${a.q}` : `${a.t}×${a.q}`); out.push(`共 ${agg.reduce((s, a) => s + a.q, 0)} 份`); return out; }
/* 模板一：一人一行；一起吃的放最下面；加金額時每個人的總額＝自己的＋一起吃的分攤 */
function personLines(m, amt, fm) { fm = fm || money; const per = perOf(m), sha = shareOf(m), own = ownIds(m), out = [];
  (amt ? allIds(m) : own).forEach(id => { const xs = m.items.filter(x => !isShare(x) && x.who === id); out.push(xs.length ? `${mWho(id).name}：${xs.map(itemTxt).join('、')}${amt ? `（${fm(per[id])}${sha[id] ? '，含一起吃 ' + fm(sha[id]) : ''}）` : ''}` : `${mWho(id).name}：一起吃分攤 ${fm(per[id])}`); });
  shareSets(m).forEach(g => { const st = g.xs.reduce((a, x) => a + xAmt(x), 0); out.push(`一起吃(${shareNames(g.ids)})：${g.xs.map(itemTxt).join('、')}${amt ? `（共 ${fm(st)}，${shSplitTxt(m, g.ids, st, fm)}）` : ''}`); });
  return out; }
/* 模板二：人名一行，下面每個品項一行「品名[NT$ 單價]×數量」，人和人之間空一行 */
const ntd = v => { const n = Math.round((+v || 0) * 100) / 100; return (n < 0 ? '-NT$ ' : 'NT$ ') + Math.abs(n).toLocaleString('en-US'); };
/* 模板二：每個人列自己點的＋一起吃的（數量＝份數÷一起吃的人數，例如 ×0.5），沒有一起吃的人不列分攤的品項 */
const fq = v => String(Math.round(v * 100) / 100);
function personBlock(m, amt) { const per = perOf(m), out = [];
  allIds(m).forEach(id => { const xs = m.items.filter(x => !isShare(x) && x.who === id), ss = m.items.filter(x => isShare(x) && x.share.includes(id)); out.push(mWho(id).name + '：');
    xs.forEach(x => out.push(`${tn(x.n)}${xParen(x)}[${ntd(x.p)}]×${x.q}`)); ss.forEach(x => out.push(`${tn(x.n)}${xParen(x)}[${ntd(x.p)}]×${fq(x.q * shFrac(m, x.share)(id))}`));
    if (amt) out.push(`小計：${ntd(per[id])}`); });
  return out; }
function openMealSearch() {
  let q = '', tab = 'meal'; const sh = sheet({title: '🔍 搜尋日常紀錄', full: true});
  sh.body.innerHTML = `<div class="searchBox" style="margin-bottom:.6rem"><input id="msQ" type="search" placeholder="搜尋店名或品項"></div><div class="dkSeg" style="grid-template-columns:1fr 1fr"><button data-t="meal" class="on">🍱 餐點</button><button data-t="list">🛒 購物清單</button></div><div id="msR"></div>`;
  sh.body.addEventListener('click', e => { const t = e.target.closest('[data-t]'); if (!t) return; buzz(8); tab = t.dataset.t; $$('[data-t]', sh.body).forEach(b => b.classList.toggle('on', b === t)); draw(); });
  const draw = () => { const by = {};
    if (tab === 'list') { const R = []; Object.keys(DB.lists).sort().reverse().forEach(k => DB.lists[k].forEach(l => { const nm = listStore(l) || '購物清單', all = (l.items || []).concat(l.bought || []), hits = q ? all.filter(x => x.n.toLowerCase().includes(q)) : all; if (q && !nm.toLowerCase().includes(q) && !hits.length) return; R.push({k, l, nm, hits}); }));
      $('#msR', sh.body).innerHTML = R.length ? R.map(r => `<button class="srD" data-k="${r.k}"><div class="row"><b class="grow">${dayLabel(r.k)} 🛒 ${esc(r.nm)}</b><span class="srA">${(r.l.items || []).length ? '待買 ' + r.l.items.length : '已買齊'}</span></div><div class="srL">${esc((q ? r.hits : (r.l.items || []).concat(r.l.bought || [])).slice(0, 8).map(x => ((r.l.bought || []).includes(x) ? '☑ ' : '☐ ') + x.n).join('　'))}</div></button>`).join('') : `<div class="empty">${Object.keys(DB.lists).length ? '找不到符合的清單或品項' : '還沒有購物清單'}</div>`; return; }
    Object.keys(DB.days).sort().reverse().forEach(k => DB.days[k].forEach(m => { const nm = storeName(m) || '未選店家', hit = !q || nm.toLowerCase().includes(q) || m.items.some(x => x.n.toLowerCase().includes(q)); if (!hit) return;
      const key = m.place || 'n:' + nm; (by[key] = by[key] || {nm, place: m.place, rows: []}).rows.push({k, m}); }));
    const G = Object.values(by);
    $('#msR', sh.body).innerHTML = G.length ? `<div class="small muted" style="margin-bottom:.6rem">${q ? '找到' : '吃過'} ${G.length} 家店</div>` + G.map(g => { const tot = g.rows.reduce((s, r) => s + mealTotal(r.m), 0);
      return `<div class="srS"><div class="srH"><b class="grow">🏪 ${esc(g.nm)}</b><span class="muted">${new Set(g.rows.map(r => r.k)).size} 天 · ${money(tot)}</span></div>${g.rows.map(r => { const T = mType(r.m.type);
        return `<button class="srD" data-k="${r.k}"><div class="row"><b class="grow">${dayLabel(r.k)} ${esc(T.icon)} ${esc(T.name)}</b><span class="srA">${money(mealTotal(r.m))}</span></div>${r.m.items.length ? personLines(r.m, true).map(t => `<div class="srL">${esc(t)}</div>`).join('') : '<div class="srL muted">（沒有點餐內容）</div>'}</button>`; }).join('')}</div>`; }).join('')
      : `<div class="empty">${Object.keys(DB.days).length ? '找不到符合的店家或品項' : '還沒有任何點餐紀錄'}</div>`; };
  draw(); $('#msQ', sh.body).oninput = debounce(e => { q = e.target.value.trim().toLowerCase(); draw(); }, 200);
  sh.body.addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (!b) return; const d = ymdDate(b.dataset.k); Meal.sel = b.dataset.k; Meal.ym = [d.getFullYear(), d.getMonth()]; sh.close(); renderMeal(); $('#pgMeal .pgBody').scrollTop = 0; });
}

/* ---------- 匯出：統整文字（可複製）或 Excel，選一餐或整天 ---------- */
function openExport(k, mid) {
  const ms = DB.days[k] || []; if (!ms.length) { toast('這天沒有點餐紀錄'); return; }
  let sel = mid || 'all', amt = false, tpl = [1, 2, 3].includes(S.exTpl) ? S.exTpl : 1; const sh = sheet({title: '📤 匯出點餐', full: true, foot: '<button class="btn" data-a="xlsx">📊 匯出 Excel</button><button class="btn pri" data-a="copy">📋 複製文字</button>'});
  const pick = () => sel === 'all' ? ms : ms.filter(m => m.id === sel);
  const text = () => { const fm = tpl === 1 ? money : ntd; const L = pick(), out = [dayLabel(k)];
    L.forEach((m, i) => { const T = mType(m.type), nm = storeName(m); out.push(nm ? `${T.name}：${nm}` : T.name); out.push(...(m.items.length ? (tpl === 3 ? itemTotals(m, amt, fm) : tpl === 2 ? personBlock(m, amt) : personLines(m, amt, fm)) : ['(沒有點餐內容)'])); if (amt) out.push(`${T.name}合計：${fm(mealTotal(m))}`); if (i < L.length - 1) out.push(''); });
    if (amt && L.length > 1) { const per = {}; L.forEach(m => { const pm = perOf(m); Object.keys(pm).forEach(id => { per[id] = (per[id] || 0) + pm[id]; }); }); if (tpl !== 3) out.push('', '每人總計：', ...Object.keys(per).sort((x, y) => DB.mcfg.people.findIndex(u => u.id === x) - DB.mcfg.people.findIndex(u => u.id === y)).map(id => `${mWho(id).name}：${fm(per[id])}`)); else out.push(''); out.push(`全部合計：${fm(L.reduce((s, m) => s + mealTotal(m), 0))}`); }
    return out.join('\n').replace(/（/g, '(').replace(/）/g, ')'); };
  const draw = () => { sh.body.innerHTML = `<div class="lbl">要匯出哪一餐</div><div class="whoRow exSel" style="margin-bottom:.7rem"><button data-s="all" class="${sel === 'all' ? 'on' : ''}">📅 整天全部</button>${ms.map(m => { const T = mType(m.type); return `<button data-s="${m.id}" class="${sel === m.id ? 'on' : ''}"><span>${esc(T.icon)}</span>${esc(T.name)}${storeName(m) ? '・' + esc(storeName(m)) : ''}</button>`; }).join('')}</div>
      <div class="lbl">格式</div><div class="tplRow">${[['模板一', '一人一行'], ['模板二', '逐項含價格'], ['模板三', '品項總數']].map(([a, b], i) => `<button data-tpl="${i + 1}" class="${tpl === i + 1 ? 'on' : ''}"><b>${a}</b><small>${b}</small></button>`).join('')}</div>
      <label class="chk"><input type="checkbox" id="exAmt" ${amt ? 'checked' : ''}> 加上金額（每人小計、合計）</label>
      <div class="lbl" style="margin-top:.7rem">統整文字（可以直接複製貼到 LINE）</div><textarea id="exT" class="exT" rows="12">${esc(text())}</textarea>`;
    $('#exAmt', sh.body).onchange = e => { amt = e.target.checked; draw(); }; };
  draw();
  sh.body.addEventListener('click', e => { const b = e.target.closest('[data-s],[data-tpl]'); if (!b) return; if (b.dataset.tpl) { tpl = +b.dataset.tpl; S.exTpl = tpl; saveS(); } else sel = b.dataset.s; draw(); });
  sh.foot.addEventListener('click', async e => { const b = e.target.closest('[data-a]'); if (!b) return;
    if (b.dataset.a === 'copy') copyText($('#exT', sh.body).value);
    else { try { const L = pick(), d = ymdDate(k), nm = `點餐_${k.replace(/-/g, '')}${sel === 'all' ? '' : '_' + mType(L[0].type).name}.xlsx`; const p = await saveFile(nm, mealXlsx(k, L)); toast(IS_APP ? '已匯出到「下載」資料夾：' + p : '已下載 ' + nm, 4000); void d; } catch (er) { toast('❌ 匯出失敗：' + er.message, 4000); } } });
}
/* 產生 .xlsx（不用外部程式庫：手寫 OOXML + 不壓縮的 zip） */
function mealXlsx(k, L) {
  const rows = [[{v: '日日帳本 點餐紀錄　' + dayLabel(k), s: 2}], [], ['日期', '餐別', '店家', '人名', '品項', '尺寸／選項', '單價', '數量', '小計'].map(v => ({v, s: 1}))];
  const per = {};
  L.forEach(m => { const T = mType(m.type), nm = storeName(m); personLines(m, false);
    ownIds(m).forEach(id => m.items.filter(x => !isShare(x) && x.who === id).forEach(x => rows.push([k, T.name, nm, mWho(id).name, x.n, [x.s, x.o].filter(Boolean).join('、'), numP(x.p), x.q, xAmt(x)])));
    shareSets(m).forEach(g => g.xs.forEach(x => rows.push([k, T.name, nm, `${shareNames(g.ids)}（一起吃，${shSplitTxt(m, g.ids, xAmt(x), v => Math.round(v * 100) / 100)}）`, x.n, [x.s, x.o].filter(Boolean).join('、'), numP(x.p), x.q, xAmt(x)])));
    const pm = perOf(m); Object.keys(pm).forEach(id => { per[id] = (per[id] || 0) + pm[id]; });
    rows.push(['', '', '', '', {v: T.name + '合計', s: 1}, '', '', m.items.reduce((s, x) => s + x.q, 0), {v: mealTotal(m), s: 1}]); });
  rows.push([], [{v: '每人總計', s: 1}]); Object.keys(per).sort((x, y) => DB.mcfg.people.findIndex(u => u.id === x) - DB.mcfg.people.findIndex(u => u.id === y)).forEach(id => rows.push([mWho(id).name, per[id]])); rows.push([{v: '全部合計', s: 1}, {v: L.reduce((s, m) => s + mealTotal(m), 0), s: 1}]);
  rows.push([], [{v: '統整文字', s: 1}]); L.forEach(m => { rows.push([storeName(m) ? `${mType(m.type).name}：${storeName(m)}` : mType(m.type).name]); personLines(m, false).forEach(t => rows.push([t.replace(/（/g, '(').replace(/）/g, ')')])); });
  const X = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const col = i => String.fromCharCode(65 + i);
  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols><col min="1" max="1" width="12" customWidth="1"/><col min="2" max="2" width="8" customWidth="1"/><col min="3" max="3" width="22" customWidth="1"/><col min="4" max="4" width="10" customWidth="1"/><col min="5" max="5" width="22" customWidth="1"/><col min="6" max="9" width="8" customWidth="1"/></cols><sheetData>${rows.map((r, i) => `<row r="${i + 1}">${r.map((c, j) => { const o = c && typeof c === 'object' ? c : {v: c}, ref = col(j) + (i + 1), st = o.s ? ` s="${o.s}"` : '';
      return o.v === '' || o.v == null ? '' : typeof o.v === 'number' ? `<c r="${ref}"${st}><v>${o.v}</v></c>` : `<c r="${ref}" t="inlineStr"${st}><is><t xml:space="preserve">${X(o.v)}</t></is></c>`; }).join('')}</row>`).join('')}</sheetData></worksheet>`;
  return zipStore([
    {name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'},
    {name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'},
    {name: 'xl/workbook.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="點餐" sheetId="1" r:id="rId1"/></sheets></workbook>'},
    {name: 'xl/_rels/workbook.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'},
    {name: 'xl/styles.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="3"><font><sz val="11"/><name val="Microsoft JhengHei"/></font><font><b/><sz val="11"/><name val="Microsoft JhengHei"/></font><font><b/><sz val="14"/><name val="Microsoft JhengHei"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEBDFC8"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'},
    {name: 'xl/worksheets/sheet1.xml', data: sheetXml}]);
}
function crc32(u) { const t = crc32.t || (crc32.t = Array.from({length: 256}, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; })); let c = -1; for (let i = 0; i < u.length; i++) c = (c >>> 8) ^ t[(c ^ u[i]) & 255]; return (c ^ -1) >>> 0; }
function zipStore(files) {
  const enc = new TextEncoder(), parts = [], cen = []; let off = 0;
  files.forEach(f => { const nm = enc.encode(f.name), d = f.data instanceof Uint8Array ? f.data : enc.encode(f.data), crc = crc32(d), h = new DataView(new ArrayBuffer(30)), c = new DataView(new ArrayBuffer(46));
    [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x0800, 2], [8, 0, 2], [10, 0, 2], [12, 0x21, 2], [14, crc, 4], [18, d.length, 4], [22, d.length, 4], [26, nm.length, 2], [28, 0, 2]].forEach(([o, v, n]) => n === 4 ? h.setUint32(o, v, true) : h.setUint16(o, v, true));
    [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x0800, 2], [10, 0, 2], [12, 0, 2], [14, 0x21, 2], [16, crc, 4], [20, d.length, 4], [24, d.length, 4], [28, nm.length, 2], [30, 0, 2], [32, 0, 2], [34, 0, 2], [36, 0, 2], [38, 0, 4], [42, off, 4]].forEach(([o, v, n]) => n === 4 ? c.setUint32(o, v, true) : c.setUint16(o, v, true));
    parts.push(h.buffer, nm, d); cen.push(c.buffer, nm); off += 30 + nm.length + d.length; });
  const cs = cen.reduce((s, b) => s + b.byteLength, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cs, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...cen, e.buffer], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
