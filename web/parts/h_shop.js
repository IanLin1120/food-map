/* 分帳連結的發票號碼（從發票拿去分帳的） */
const billInvNo = b => { const v = Object.values(DB.invs || {}).find(x => x.bill && x.bill.id === b.id); return v ? v.no : (b.inv && (DB.invs || {})[b.inv] ? b.inv : ''); };
/* ============================================================
   購物分帳：量販店／超商／外送的明細 → 誰買的、誰一起分 → 每個人要付多少
   DB.bills = {'2026-11-08': [bill]}
   bill = {id, place, pname, time, total(明細上的實付金額), imgs:[圖片id],
           items:[{id, n, q, amt(這一行金額), o(規格), ppl:[人id…]}],
           disc:[{id, n, amt, items:[品項id…], auto}],   ← 品項折扣（平均分到勾選的品項）
           odisc:[{id, n, amt, ppl:[人id…]}],             ← 整單折扣、優惠券（選誰均攤）
           fees:[{id, n, amt, ppl:[人id…]}]}              ← 平台費、外送費、包材費（選誰均攤）
   DB.scfg = {fees:['平台費',…], odisc:['優惠券',…]}
   ============================================================ */
const SHOP_WAYS = ['現場消費', 'Foodpanda', 'Uber Eats', '店家外送'], SHOP_FEES = ['平台費', '外送服務費', '包材費', '小費', '運費'], SHOP_OD = ['福利扣點', '優惠券', '整單折扣', '滿額折抵'];
const saveBills = debounce(() => { if (DB.bills) IDB.put('kv', 'bills', DB.bills).catch(saveErr); }, 200);
const saveScfg = debounce(() => { if (DB.scfg) IDB.put('kv', 'scfg', DB.scfg).catch(saveErr); }, 200);
async function loadShop() {
  DB.bills = await IDB.get('kv', 'bills').catch(() => null) || {}; Object.values(DB.bills).forEach(L => L.forEach(b => { delete b.aiBusy; delete b.aiMsg; if (b.src === 'ai') (b.items || []).forEach(x => { x.n = rcName(x.n); }); }));
  DB.scfg = await IDB.get('kv', 'scfg').catch(() => null) || {fees: SHOP_FEES.slice(), odisc: SHOP_OD.slice()};
  try { let fx = 0; Object.values(DB.bills).forEach(L => L.forEach(b => { if ((b.odisc || []).some(d => /福利|點數|扣點/.test(d.n)) && ptFix(b, 0, true)) fx++; })); if (fx) IDB.put('kv', 'bills', DB.bills).catch(() => {}); } catch (e) { console.error(e); }
  if (!DB.scfg.ways) DB.scfg.ways = SHOP_WAYS.slice();
  if (!DB.scfg.v2) { if (!DB.scfg.odisc.includes('福利扣點')) DB.scfg.odisc.unshift('福利扣點'); DB.scfg.v2 = 1; IDB.put('kv', 'scfg', DB.scfg).catch(() => {}); }
  await loadInv();
}
const Shop = {sel: ymd(new Date()), ym: null};
const shopPlaces = () => DB.side ? DB.side.shop.places : [];
const billStore = b => { const P = shopPlaces().find(x => x.id === b.place); return P ? P.name : storeAlias(b.pname || ''); };
const pplNames = ids => (ids || []).map(id => mWho(id).name).join('、');
const pOrder = ids => [...new Set(ids || [])].sort((a, b) => pOrd(a) - pOrd(b));

/* ---------- 計算 ---------- */
function billCalc(b) {
  const items = b.items || [], itemDisc = {}, per = {}, add = (id, v) => { per[id] = (per[id] || 0) + v; };
  (b.disc || []).forEach(d => { const ids = (d.items || []).filter(id => items.some(x => x.id === id)); if (!ids.length) return; ids.forEach(id => { itemDisc[id] = (itemDisc[id] || 0) + numP(d.amt) / ids.length; }); });
  let unassigned = 0;
  items.forEach(x => { const net = numP(x.amt) - (itemDisc[x.id] || 0), ids = x.ppl || [], W = x.pw, sw = W ? ids.reduce((s, id) => s + (+W[id] || 0), 0) : 0; if (!ids.length) unassigned += net; else ids.forEach(id => add(id, sw ? net * (+W[id] || 0) / sw : net / ids.length)); });
  (b.odisc || []).forEach(d => { const ids = d.ppl || []; if (!ids.length) unassigned -= numP(d.amt); else ids.forEach(id => add(id, -numP(d.amt) / ids.length)); });
  (b.fees || []).forEach(d => { const ids = d.ppl || []; if (!ids.length) unassigned += numP(d.amt); else ids.forEach(id => add(id, numP(d.amt) / ids.length)); });
  const S1 = L => (L || []).reduce((s, x) => s + numP(x.amt), 0), sumItems = S1(items), sumDisc = S1(b.disc), sumOd = S1(b.odisc), sumFee = S1(b.fees);
  const computed = sumItems - sumDisc - sumOd + sumFee, total = b.total === '' || b.total == null ? null : numP(b.total);
  /* 每個人的小數點處理（分帳設定裡每人各自選）：無條件進位／無條件捨去／四捨五入／保留小數 */
  const per0 = Object.assign({}, per), RD = (DB.scfg && DB.scfg.round) || {}; let rdiff = 0;
  /* 先四捨五入到分，再把差的幾分錢補給小數部分最大的人，讓每個人加起來剛好等於總額（100 元三人分：33.34／33.33／33.33） */
  const K = Object.keys(per), cent = {}; K.forEach(id => { cent[id] = Math.round(per[id] * 100); });
  let dc = Math.round(K.reduce((s, id) => s + per[id], 0) * 100) - K.reduce((s, id) => s + cent[id], 0);
  let me0 = ''; try { me0 = accMe(); } catch (e) {} const rem = id => Math.round((per[id] * 100 - cent[id]) * 1e4) / 1e4;   /* 一樣多時先給自己 */
  K.slice().sort((x, y) => (dc > 0 ? 1 : -1) * (rem(y) - rem(x)) || (x === me0 ? -1 : y === me0 ? 1 : 0)).forEach(id => { if (dc > 0) { cent[id]++; dc--; } else if (dc < 0) { cent[id]--; dc++; } });
  Object.keys(per).forEach(id => { const v = cent[id] / 100, m = RD[id]; per[id] = m === 'up' ? Math.ceil(v) : m === 'down' ? Math.floor(v) : m === 'round' ? Math.round(v) : v; rdiff += per[id] - v; });
  rdiff = Math.round(rdiff * 100) / 100;
  return {per, per0, rdiff, itemDisc, unassigned, computed, sumItems, sumDisc, sumOd, sumFee, total, diff: total == null ? 0 : Math.round((computed - total) * 100) / 100,
    noWho: items.filter(x => !(x.ppl || []).length).length, unlinked: (b.disc || []).filter(d => !(d.items || []).length).length,
    noShare: (b.odisc || []).concat(b.fees || []).filter(d => !(d.ppl || []).length).length};
}
const dayBills = k => DB.bills[k] || [];
const billWarn = c => [c.noWho ? `${c.noWho} 項還沒選誰買的` : '', c.unlinked ? `${c.unlinked} 個折扣還沒勾品項` : '', c.noShare ? `${c.noShare} 筆費用／折扣還沒選誰分攤` : '', c.diff ? `和明細金額差 ${money(Math.abs(c.diff))}` : ''].filter(Boolean);

/* ---------- 主畫面：月曆＋這天的明細 ---------- */
function renderShop() { if (!$('#pgShop')) return;
  const box = $('#shopBody'); if (!box) return; const sel = ymdDate(Shop.sel); if (!Shop.ym) Shop.ym = [sel.getFullYear(), sel.getMonth()];
  const [Y, Mo] = Shop.ym, first = new Date(Y, Mo, 1), nd = new Date(Y, Mo + 1, 0).getDate(), today = ymd(new Date()), yNow = new Date().getFullYear();
  const yrs = []; for (let y = Math.min(yNow - 5, Y); y <= Math.max(yNow + 2, Y); y++) yrs.push(y);
  let cells = ''; for (let i = 0; i < first.getDay(); i++) cells += '<span class="cd emp"></span>';
  for (let d = 1; d <= nd; d++) { const k = ymd(new Date(Y, Mo, d)), dow = (first.getDay() + d - 1) % 7; cells += `<button class="cd ${k === Shop.sel ? 'sel' : ''} ${k === today ? 'tdy' : ''} ${dow === 0 || dow === 6 ? 'we' : ''}" data-d="${k}"><b>${d}</b>${dayBills(k).length ? '<em class="dot"></em>' : ''}</button>`; }
  const bs = dayBills(Shop.sel), per = {}; let dayTot = 0;
  bs.forEach(b => { const c = billCalc(b); dayTot += c.computed; Object.keys(c.per).forEach(id => { per[id] = (per[id] || 0) + c.per[id]; }); });
  $('#shopSub').textContent = `${sel.getMonth() + 1}月${sel.getDate()}日（${MWD[sel.getDay()]}）${bs.length ? ' · ' + bs.length + ' 筆' : ''}`;
  const order = pOrder(Object.keys(per));
  box.innerHTML = `<div class="cal card">
      ${calHead(Y, Mo)}
      <div class="calWd">${MWD.map((w, i) => `<span class="${i === 0 || i === 6 ? 'we' : ''}">${w}</span>`).join('')}</div><div class="calG">${cells}</div></div>
    <div class="dayHead"><b class="dhD">${sel.getMonth() + 1}月${sel.getDate()}日 星期${MWD[sel.getDay()]}</b><span class="grow"></span>${bs.length ? `<span class="dayTot">${money(dayTot)}</span><button class="btn sm" data-a="exportDay">📤 匯出</button>` : ''}</div>
    ${bs.map(billCard).join('') || '<div class="empty mealEmpty"><span class="big">🧾</span>這天還沒有消費明細<br><span class="small">按上面的「上傳明細」拍照或選截圖，或「手動輸入」<br>也可以在 Foodpanda、相簿裡按「分享」傳給日日帳本</span></div>'}
    
    ${order.length ? `<div class="perSum card"><div class="psH">👥 每個人這天要付</div>${order.map(id => { const u = mWho(id); return `<div class="psR"><span class="psI">${esc(u.icon)}</span><b class="grow">${esc(u.name)}</b><span>${money(per[id])}</span></div>`; }).join('')}<div class="psR tot"><b class="grow">合計</b><span>${money(dayTot)}</span></div>${(() => { const d = Math.round((order.reduce((t, id) => t + per[id], 0) - dayTot) * 100) / 100; return d ? `<div class="blRd" style="margin-top:.5rem">🔢 小數點處理後每人加總 ${money(dayTot + d)}（${d > 0 ? '多' : '少'} ${money(Math.abs(d))}）</div>` : ''; })()}</div>` : ''}`;
}
function billCard(b) {
  const c = billCalc(b), w = billWarn(c), ids = pOrder(Object.keys(c.per)), nm = billStore(b);
  return `<div class="meal card bill" data-b="${b.id}">
    <div class="blH"><div class="blT"><b>${esc(nm || '未選店家')}</b><button class="ic" data-a="bMore" aria-label="更多">⋯</button></div><div class="blB"><div class="mlS grow">${b.way ? `<span class="wayTag">${wayIcon(b.way)} ${esc(b.way)}</span>` : ''}${b.aiBusy ? `<span class="spin"></span> <span class="rcMsg" data-b="${b.id}">${esc(b.aiMsg || 'AI 辨識中')}</span>・` : ''}${b.time ? '🕒 ' + esc(b.time) + '・' : ''}${b.items.length} 項${(b.imgs || []).length ? '・🖼️ ' + b.imgs.length : ''}</div><span class="blTot">${money(c.computed)}</span><button class="btn sm pri" data-a="edit">編輯</button></div></div>
    ${ids.length ? `<div class="blPer">${ids.map(id => `<span><i>${esc(mWho(id).icon)}</i>${esc(mWho(id).name)} <b>${money(c.per[id])}</b></span>`).join('')}</div>` : ''}
    ${w.length ? `<div class="blWarn">⚠️ ${w.map(esc).join('・')}</div>` : c.total != null ? '<div class="blOk">✅ 金額和明細一致</div>' : ''}
    ${c.rdiff ? `<div class="blRd">🔢 小數點處理後每人合計 ${money(c.computed + c.rdiff)}，比實付${c.rdiff > 0 ? '多' : '少'} ${money(Math.abs(c.rdiff))}</div>` : ''}
    ${b.items.length ? `<div class="blItems">${b.items.slice(0, 6).map(x => `<div><span class="grow">${esc(x.n)}${x.q > 1 ? ' ×' + x.q : ''}</span><span class="muted">${esc(pplNames(x.ppl)) || '—'}</span><b>${money(numP(x.amt) - (c.itemDisc[x.id] || 0))}</b></div>`).join('')}${b.items.length > 6 ? `<div class="muted small">…還有 ${b.items.length - 6} 項</div>` : ''}</div>` : ''}</div>`;
}
/* 時間選擇器：大地色系，上面大字顯示，下面選「時」「分」 */
function timePick(cur) {
  return new Promise(res => { let done = false; const m0 = String(cur || '').match(/(\d{1,2}):(\d{2})/), now = new Date();
    let H = m0 ? +m0[1] : now.getHours(), Mi = m0 ? +m0[2] : now.getMinutes(), part = 'h';
    const sh = sheet({title: '選擇時間', foot: '<button class="btn" data-a="clr" style="flex:0 0 auto">清除</button><button class="btn" data-a="now" style="flex:0 0 auto">現在</button><button class="btn pri" data-a="ok">確定</button>', onClose() { if (!done) res(null); }});
    const p2 = n => String(n).padStart(2, '0'), fin = v => { done = true; sh.close(); res(v); };
    const draw = () => { sh.body.innerHTML = `<div class="tpBig"><button class="${part === 'h' ? 'on' : ''}" data-part="h">${p2(H)}</button><i>:</i><button class="${part === 'm' ? 'on' : ''}" data-part="m">${p2(Mi)}</button></div>
      <div class="tpLbl">${part === 'h' ? '選擇「時」' : '選擇「分」'}<span>${H < 12 ? '上午' : '下午'} ${H % 12 || 12}:${p2(Mi)}</span></div>
      ${part === 'h' ? `<div class="tpG h">${Array.from({length: 24}, (_, i) => `<button data-h="${i}" class="${i === H ? 'on' : ''}">${p2(i)}</button>`).join('')}</div>`
        : `<div class="tpG m">${Array.from({length: 12}, (_, i) => i * 5).map(v => `<button data-m="${v}" class="${v === Mi ? 'on' : ''}">${p2(v)}</button>`).join('')}</div><div class="tpFine"><button data-d="-1">－1 分</button><span>${p2(H)}:${p2(Mi)}</span><button data-d="1">＋1 分</button></div>`}`; };
    draw();
    sh.body.addEventListener('click', e => { const t = e.target.closest('button'); if (!t) return; buzz(8);
      if (t.dataset.part) part = t.dataset.part; else if (t.dataset.h) { H = +t.dataset.h; part = 'm'; } else if (t.dataset.m) Mi = +t.dataset.m; else if (t.dataset.d) Mi = (Mi + +t.dataset.d + 60) % 60; draw(); });
    sh.foot.addEventListener('click', e => { const t = e.target.closest('[data-a]'); if (!t) return; const a = t.dataset.a;
      if (a === 'clr') fin(''); else if (a === 'now') { const d = new Date(); H = d.getHours(); Mi = d.getMinutes(); draw(); } else fin(p2(H) + ':' + p2(Mi)); }); });
}
/* 辨識中的明細：固定顯示在頁首，不用切到那一天也看得到進度 */
function renderJobs() {
  const box = $('#shopJobs'); if (!box) return; const L = [];
  Object.keys(DB.bills).forEach(k => DB.bills[k].forEach(b => { if (b.aiBusy) L.push({k, b}); }));
  box.hidden = !L.length; if (!L.length) { box.innerHTML = ''; return; }
  box.innerHTML = L.map(({k, b}) => `<button class="sjR" data-k="${k}" data-id="${b.id}"><span class="spin"></span><span class="sjT"><b>🤖 AI 辨識中・${esc((dayLabel(k) || '').slice(5))}${billStore(b) ? '・' + esc(billStore(b)) : ''}</b><small class="rcMsg" data-b="${b.id}">${esc(b.aiMsg || '準備中…')}</small></span><span class="sjGo">查看 ›</span><i class="sjBar"></i></button>`).join('');
}
/* 購物方式：實體店購物、Foodpanda、Uber Eats、店家外送…（可自訂） */
const wayIcon = w => { const c = (DB.scfg.wayIcons || {})[w]; if (c) return typeof icoHtml === 'function' ? icoHtml(c) : esc(c); return /panda/i.test(w) ? '🐼' : /uber/i.test(w) ? '🛵' : /外送/.test(w) ? '🛵' : /實體|店面|門市|現場/.test(w) ? '🏬' : /網購|線上/.test(w) ? '🛒' : '🧾'; };
const wayBox = cur => `<div class="ebF ebWay"><small>消費方式</small><div class="wayG">${(DB.scfg.ways || SHOP_WAYS).map(w => `<button class="${w === cur ? 'on' : ''}" data-a="way" data-w="${esc(w)}"><i>${wayIcon(w)}</i><span>${esc(w)}</span></button>`).join('')}<button class="add" data-a="wayAdd"><i>⚙️</i><span>新增・編輯</span></button></div></div>`;
/* 消費方式改名：所有明細、記帳備註、發票裡用到的名稱一起改 */
const WAY_REN = {};
function renameWay(a, b) { if (!a || !b || a === b) return; WAY_REN[a] = b; Object.keys(WAY_REN).forEach(k => { if (WAY_REN[k] === a) WAY_REN[k] = b; }); const L = DB.scfg.ways = DB.scfg.ways || SHOP_WAYS.slice(), i = L.indexOf(a); if (i >= 0) { if (L.includes(b)) L.splice(i, 1); else L[i] = b; }
  const ic = DB.scfg.wayIcons || {}; if (ic[a]) { ic[b] = ic[b] || ic[a]; delete ic[a]; }
  const fix = x => { if (x && x.way === a) x.way = b; }; Object.values(DB.bills || {}).forEach(B => B.forEach(fix));
  const re = new RegExp('🛒 (購物|消費)方式：' + a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=\\n|$)', 'g');
  (DB.acc && DB.acc.recs || []).forEach(r => { fix(r.bill); if (r.note && re.test(r.note)) { re.lastIndex = 0; r.note = r.note.replace(re, '🛒 消費方式：' + b); } re.lastIndex = 0; });
  Object.values(DB.invs || {}).forEach(fix); saveScfg(); saveBills(); saveAcc(); if (typeof saveInvs === 'function') saveInvs(); }
/* 消費方式：新增、改名、換圖示、刪除、拖曳排序（回傳新增的名稱） */
function wayManage() {
  return new Promise(res => { let added = ''; DB.scfg.ways = DB.scfg.ways || SHOP_WAYS.slice(); DB.scfg.wayIcons = DB.scfg.wayIcons || {};
    const sh = sheet({title: '🛒 消費方式', full: true, foot: '<button class="btn pri block" data-a="add">＋ 新增消費方式</button>', onClose() { res(added); }});
    const draw = () => { sh.body.innerHTML = `<div class="small muted" style="margin-bottom:.6rem">點圖示或名稱修改（舊紀錄一起改）；拖 ☰ 排序</div><div class="msL wyL">${DB.scfg.ways.map((w, i) => `<div class="msR" data-i="${i}"><span class="grip"></span><button class="wyI" data-a="ico">${wayIcon(w)}</button><button class="wyN grow" data-a="ren">${esc(w)}</button><button class="ic" data-a="del" style="color:var(--danger)">✕</button></div>`).join('')}</div>`;
      sortable($('.wyL', sh.body), {item: '.msR', handle: '.grip', scroller: sh.body, onSort(from, to) { moveItem(DB.scfg.ways, from, to); saveScfg(); draw(); }}); };
    draw();
    sh.body.addEventListener('click', async e => { const t = e.target.closest('[data-a]'); if (!t) return; buzz(10); const i = +t.closest('.msR').dataset.i, w = DB.scfg.ways[i], a = t.dataset.a;
      if (a === 'ico') { const v = await iconPick(DB.scfg.wayIcons[w] || '', 'cat'); if (v) { DB.scfg.wayIcons[w] = v; saveScfg(); } }
      else if (a === 'ren') { const v = ((await askText('改名', w, '例如：現場消費、看診')) || '').trim().slice(0, 16); if (v && v !== w) { renameWay(w, v); toast('✅ 已改名，用到的明細也一起改了'); } }
      else if (a === 'del') { if (DB.scfg.ways.length <= 1) return; if (!await ask(`刪除「${w}」？（已經用到的明細不會改）`, '刪除', true)) return; DB.scfg.ways.splice(i, 1); saveScfg(); }
      draw(); });
    sh.foot.onclick = async e => { if (!e.target.closest('[data-a="add"]')) return; buzz(10); const v = ((await askText('消費方式名稱', '', '例如：看診、蝦皮、全聯線上購')) || '').trim().slice(0, 16); if (!v) return; if (!DB.scfg.ways.includes(v)) { DB.scfg.ways.push(v); saveScfg(); } added = v; draw(); }; });
}
async function addWay() { return wayManage(); }
/* v3.49：「實體店購物」改名「現場消費」（看診、餐廳、店裡消費都適用），舊資料一起改 */
function wayMigrate() { if (DB.scfg.wayMig49) return; DB.scfg.wayMig49 = 1; const L = DB.scfg.ways; if (L && L.includes('實體店購物')) renameWay('實體店購物', '現場消費'); else { const fix = x => { if (x && x.way === '實體店購物') x.way = '現場消費'; }; Object.values(DB.bills || {}).forEach(B => B.forEach(fix)); (DB.acc && DB.acc.recs || []).forEach(r => { fix(r.bill); if (r.note) r.note = r.note.replace(/🛒 購物方式：實體店購物/g, '🛒 消費方式：現場消費'); }); saveBills(); saveAcc(); } saveScfg(); }
const billKey = b => Object.keys(DB.bills).find(k => DB.bills[k].includes(b)) || '';
/* 日期選擇器：和月曆同樣的外觀，點一天就選好 */
/* 選日期：月曆上的紅點＝那天有記帳紀錄（可以傳 dot(k) 自訂，例如對帳只標和那個人有關的） */
function datePick(k0, dot) { const accDays = new Set(); if (!dot) (DB.acc && DB.acc.recs || []).forEach(r => { if (r.type !== 'tr') accDays.add(r.d); }); dot = dot || (k => accDays.has(k));
  return new Promise(res => { let done = false, sel = k0, d0 = ymdDate(k0), Y = d0.getFullYear(), Mo = d0.getMonth();
    const sh = sheet({title: '選擇日期', onClose() { if (!done) res(null); }}), today = ymd(new Date());
    const draw = () => { const first = new Date(Y, Mo, 1), nd = new Date(Y, Mo + 1, 0).getDate(); let cells = '';
      for (let i = 0; i < first.getDay(); i++) cells += '<span class="cd emp"></span>';
      for (let d = 1; d <= nd; d++) { const k = ymd(new Date(Y, Mo, d)), dow = (first.getDay() + d - 1) % 7; cells += `<button class="cd ${k === sel ? 'sel' : ''} ${k === today ? 'tdy' : ''} ${dow === 0 || dow === 6 ? 'we' : ''}" data-d="${k}"><b>${d}</b>${dot(k) ? '<em class="dot"></em>' : ''}</button>`; }
      sh.body.innerHTML = `<div class="cal dpCal">${calHead(Y, Mo)}<div class="calWd">${MWD.map((w, i) => `<span class="${i === 0 || i === 6 ? 'we' : ''}">${w}</span>`).join('')}</div><div class="calG">${cells}</div></div><button class="btn block ymNow" data-a="today">📅 今天</button>`; };
    draw(); sh.body.addEventListener('click', async e => { const t = e.target.closest('[data-a],[data-d]'); if (!t) return; buzz(8);
      const fin = v => { done = true; sh.close(); res(v); };
      if (t.dataset.d) { fin(t.dataset.d); return; } const a = t.dataset.a;
      if (a === 'today') fin(today);
      else if (a === 'pm' || a === 'nm') { const d = new Date(Y, Mo + (a === 'pm' ? -1 : 1), 1); Y = d.getFullYear(); Mo = d.getMonth(); draw(); }
      else if (a === 'ymY' || a === 'ymM') { const r = await ymPick(Y, Mo, a === 'ymY' ? 'y' : 'm'); if (r) { [Y, Mo] = r; draw(); } } }); });
}
const curBill = id => dayBills(Shop.sel).find(b => b.id === id);
function shopChanged() { Object.keys(DB.bills).forEach(k => { if (!DB.bills[k].length) delete DB.bills[k]; }); saveBills(); if (curTab === 'Shop') renderShop(); document.dispatchEvent(new Event('fm:shop')); }
/* 以前的分帳明細：記過帳就打開那筆記帳，還沒記過就直接變成一筆記帳 */
async function gotoBill(k, id) { if (curTab === 'Shop') { const d = ymdDate(k); Shop.sel = k; Shop.ym = [d.getFullYear(), d.getMonth()]; renderShop(); const bb = curBill(id); if (bb) editBill(bb); return; }   /* 在以前的分帳介面裡：照舊打開明細 */
  const b = (DB.bills[k] || []).find(x => x.id === id) || Object.values(DB.bills).flat().find(x => x.id === id); if (!b) { toast('找不到這筆明細'); return; }
  if (!await AccLock.need()) return; const r = DB.acc.recs.find(x => (x.src && x.src.bill === b.id) || x.id === b.acc); if (r) { accEdit(r); return; } billToAcc(b); }
function shopPlaceHtml(p) {
  const L = []; Object.keys(DB.bills).sort().reverse().forEach(k => DB.bills[k].forEach(b => { if (b.place === p.id) L.push({k, b}); }));
  const tot = L.reduce((s, r) => s + billCalc(r.b).computed, 0);
  return `<div class="h3 pTabH"><span class="grow">🧾 消費紀錄 <span class="muted small" style="font-weight:600">${L.length ? L.length + ' 筆・' + money(tot) : ''}</span></span></div>
    <div class="mBtns"><button class="btn pri" data-a="sbNew">＋ 新增這家店的明細</button></div>
    ${L.length ? L.slice(0, 30).map(r => `<button class="srD" data-a="sbGo" data-k="${r.k}" data-id="${r.b.id}"><div class="row"><b class="grow">${dayLabel(r.k)}${r.b.time ? ' ' + esc(r.b.time) : ''}</b><span class="srA">${money(billCalc(r.b).computed)}</span></div><div class="srL">${esc(r.b.items.slice(0, 4).map(x => x.n).join('、'))}${r.b.items.length > 4 ? '…' : ''}</div></button>`).join('') : '<div class="empty" style="padding:1rem">這家店還沒有消費紀錄</div>'}`;
}

function initShop() { if (!$('#pgShop')) return;   /* 購物分帳介面已移除（v3.42），只保留明細編輯器給記帳用 */
  const box = $('#shopBody');
  $('#shopToday').onclick = () => { const d = new Date(); Shop.sel = ymd(d); Shop.ym = [d.getFullYear(), d.getMonth()]; renderShop(); };
  document.addEventListener('fm:shop', renderJobs); $('#shopJobs').onclick = e => { const t = e.target.closest('.sjR'); if (!t) return; buzz(10); gotoBill(t.dataset.k, t.dataset.id); };
  $('#shopBack').onclick = () => { buzz(10); showTab('Set'); };
  $('#shopNewImg').onclick = () => newBillImg(); $('#shopNewMan').onclick = () => newBillManual();
  $('#shopSet').onclick = () => openShopSettings(); $('#shopFind').onclick = () => openShopSearch();
  box.addEventListener('change', e => { if (e.target.id === 'sCalY') Shop.ym[0] = +e.target.value; else if (e.target.id === 'sCalM') Shop.ym[1] = +e.target.value; else return;
    const nd = new Date(Shop.ym[0], Shop.ym[1] + 1, 0).getDate(); Shop.sel = ymd(new Date(Shop.ym[0], Shop.ym[1], Math.min(ymdDate(Shop.sel).getDate(), nd))); renderShop(); });
  box.addEventListener('click', async e => { const t = e.target.closest('[data-a],[data-d]'); if (!t) return;
    if (t.dataset.d) { Shop.sel = t.dataset.d; renderShop(); return; }
    const a = t.dataset.a, card = t.closest('.bill'), b = card && curBill(card.dataset.b);
    if (a === 'ymY' || a === 'ymM') { const r = await ymPick(Shop.ym[0], Shop.ym[1], a === 'ymY' ? 'y' : 'm'); if (!r) return; Shop.ym = r; const nd = new Date(r[0], r[1] + 1, 0).getDate(); Shop.sel = ymd(new Date(r[0], r[1], Math.min(ymdDate(Shop.sel).getDate(), nd))); renderShop(); return; }
    if (a === 'pm' || a === 'nm') { const d = new Date(Shop.ym[0], Shop.ym[1] + (a === 'pm' ? -1 : 1), 1); Shop.ym = [d.getFullYear(), d.getMonth()]; const nd = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); Shop.sel = ymd(new Date(d.getFullYear(), d.getMonth(), Math.min(ymdDate(Shop.sel).getDate(), nd))); renderShop(); }
    else if (a === 'newImg') newBillImg(); else if (a === 'newMan') newBillManual();
    else if (a === 'exportDay') openShopExport(Shop.sel);
    else if (b && a === 'edit') editBill(b); else if (b && a === 'bMore') billMore(b); });
  box.addEventListener('click', e => { const card = e.target.closest('.bill'); if (card && !e.target.closest('button')) { const b = curBill(card.dataset.b); if (b) editBill(b); } });
}
function billMore(b) {
  const sh = sheet({title: '🧾 ' + (billStore(b) || '消費明細'), html: `<div class="actList"><button data-a="exp">📤 匯出這筆（文字／Excel）</button>${billInvNo(b) ? '<button data-a="invQr">🔳 發票證明聯・QR Code</button>' : ''}${(b.imgs || []).length ? '<button data-a="imgs">🖼️ 看明細圖片</button>' : ''}${shopPlaces().some(p => p.id === b.place) ? '<button data-a="open">🏪 打開店家</button>' : ''}<button data-a="toAcc">📒 匯入記帳（帶入每個人分到的金額）</button><button data-a="toInv">🧾 套用到發票（取代品項和折扣）</button><button data-a="move">📅 改到其他日期</button><button data-a="del" class="dng">🗑 刪除這筆</button></div>`});
  sh.body.onclick = async e => { const t = e.target.closest('[data-a]'); if (!t) return; const a = t.dataset.a; sh.close();
    if (a === 'exp') openShopExport(Shop.sel, b.id);
    else if (a === 'toInv') billToInv(b); else if (a === 'toAcc') { if (await enterAcc()) billToAcc(b); }
    else if (a === 'invQr') invQrCard(billInvNo(b));
    else if (a === 'imgs') Viewer.open(b.imgs.map((id, i) => ({id, label: `明細圖片 ${i + 1}/${b.imgs.length}`})), 0, billStore(b));
    else if (a === 'open') openPlace(b.place);
    else if (a === 'move') { const v = await askText('改到哪一天？（年-月-日）', Shop.sel); if (!v) return; const k = v.trim().replace(/[/.]/g, '-'), d = new Date(k + 'T00:00'); if (isNaN(d)) { toast('日期格式不正確'); return; }
      const L = dayBills(Shop.sel); L.splice(L.indexOf(b), 1); (DB.bills[ymd(d)] = DB.bills[ymd(d)] || []).push(b); shopChanged(); toast('已移到 ' + ymd(d)); }
    else if (a === 'del') { if (!await ask('確定要刪除這筆消費明細嗎？', '刪除', true)) return; const L = dayBills(Shop.sel); L.splice(L.indexOf(b), 1); for (const id of b.imgs || []) await imgDel(id); shopChanged(); } };
}

/* ---------- 新增：手動或上傳圖片 ---------- */
function newBill(p) { if (curTab === 'Shop') return newBillOld(p); accEdit(null, {payee: p ? p.name : ''}); }
function newBillOld(p) { const sh = sheet({title: '新增「' + p.name + '」的明細', html: `<div class="actList"><button data-a="img">📷 上傳明細照片／截圖（AI 辨識）</button><button data-a="man">✏️ 手動輸入</button></div>`});
  sh.body.onclick = e => { const t = e.target.closest('[data-a]'); if (!t) return; sh.close(); if (t.dataset.a === 'img') newBillImg(p); else newBillManual(p); }; }
async function newBillManual(p) {
  if (!p) { const st = await pickShopStore(); if (st === undefined) return; p = st; }
  const b = {id: 'b' + uid(), place: p && p.id || '', pname: p ? p.name : '', time: '', total: '', imgs: [], items: [], disc: [], odisc: [], fees: [], src: 'manual'};
  (DB.bills[Shop.sel] = DB.bills[Shop.sel] || []).push(b); shopChanged(); editBill(b, {dropEmpty: true});
}
async function newBillImg(p) { const fs = await pickImages(true); if (!fs.length) return; shopFromBlobs(fs, p); }
async function shopFromBlobs(fs, p) { return curTab === 'Shop' ? shopFromBlobsOld(fs, p) : accUpload(fs, p); }
async function shopFromBlobsOld(fs, p) {
  busy('存入圖片中…'); const imgs = []; try { for (const f of fs) imgs.push(await imgStore(f, 2600)); } catch (er) { busy(false); toast('❌ ' + er.message, 4000); return; } busy(false);
  const b = {id: 'b' + uid(), place: p && p.id || '', pname: p ? p.name : '', time: '', total: '', imgs, items: [], disc: [], odisc: [], fees: [], src: 'ai', aiBusy: true};
  (DB.bills[Shop.sel] = DB.bills[Shop.sel] || []).push(b); shopChanged();
  toast('🤖 AI 辨識中，通常 10～30 秒，完成後會自動帶入', 3000);
  try { const j = await runReceipt(b); buzz(40); toast(`✅ 讀到 ${b.items.length} 項${j.store ? '・' + j.store : ''}，請確認每一項是誰付的`, 3500); } catch (er) { if (!er.cancel) toast('❌ 明細辨識失敗：' + aiErrText(er), 6000); }
  shopChanged();
  const k = Object.keys(DB.bills).find(d => DB.bills[d].includes(b)); if (k && k !== Shop.sel) { const d = ymdDate(k); Shop.sel = k; Shop.ym = [d.getFullYear(), d.getMonth()]; renderShop(); }
  if (curTab === 'Shop') editBill(b);
}

/* ---------- AI 辨識明細 ---------- */
async function runReceipt(b) {
  b.aiBusy = true; const t0 = Date.now(); let base = '準備中…';
  const tick = () => { b.aiMsg = `${base}（${Math.round((Date.now() - t0) / 1000)} 秒）`; $$(`.rcMsg[data-b="${b.id}"]`).forEach(e => { e.textContent = b.aiMsg; }); };
  tick(); document.dispatchEvent(new Event('fm:shop')); const iv = setInterval(tick, 1000);
  try { let j;
    /* 明細辨識：Gemini（雲端）→ 失敗時選離線 AI 或 Claude App；也可以在設定固定用離線 AI 或 Claude */
    const say = t => { busy(t); base = t; };
    const local = async () => { try { return await rcLocal(b, say); } catch (e) { busy(false); const o = await rcFallback('離線 AI：' + e.message); if (o === 'claude') return rcClaude(b); if (o === 'local') return rcLocal(b, say); throw Object.assign(e, {cancel: !o}); } };
    if (S.rcEng === 'claude') j = await rcClaude(b);
    else if (S.rcEng === 'local' && LLM.ready()) j = await local();
    else if (!S.aikey) j = LLM.ready() ? await local() : await rcClaude(b);
    else { try { j = await receiptAI(b, t => { base = t; tick(); }); }
      catch (e) { if (e.fatalImg) throw e; busy(false); clearInterval(iv);
        const o = await rcFallback(`Gemini 辨識失敗：${aiErrText(e)}`); if (!o) throw Object.assign(e, {cancel: true});
        j = o === 'local' ? await local() : await rcClaude(b); } }
    busy(false);
    applyReceipt(b, j); return j; }
  finally { clearInterval(iv); delete b.aiBusy; delete b.aiMsg; if (S.rcEng === 'local' || LLM.ready()) busy(false); }
}
/* ---------- 明細：用 Claude App 分享辨識（v4.0.8） ----------
   把明細圖片／PDF 和同一份辨識指令傳到 Claude App → 複製 Claude 的回覆 → 回來自動貼上 → 用同一套規則讀成品項 */
const rcClaudePrompt = () => RC_PROMPT + '\n\n如果有好幾張圖片，它們是同一筆明細的不同片段：合併成一份，重疊的品項只寫一次。\n請把全部結果放在「同一個」程式碼區塊（```）裡，區塊外面不要寫任何其他文字，方便我整段複製。';
function rcClaude(b) {
  return new Promise(async (res, rej) => { busy(false); let sent = false, done = false, extra = '';
    const blobs = []; for (const id of b.imgs || []) { const bl = await imgBlob(id); if (bl) blobs.push(bl); }
    const files = []; for (const f of b.docs || []) { const bl = await imgBlob(f.id); if (!bl) continue; if (docKind(f) === 'pdf') files.push(new Blob([bl], {type: 'application/pdf'})); else { const tx = await docText(new Blob([bl], {type: f.type}), f.name); if (tx.trim()) extra += `\n\n檔案「${f.name}」的內容：\n${tx.slice(0, 30000)}`; } }
    const all = blobs.concat(files), prompt = rcClaudePrompt() + extra;
    if (!all.length && !extra) { rej(new Error('找不到明細圖片或檔案')); return; }
    const cnt = t => { const j = rcParse(t); return {n: j.items.length, j}; };
    const sh = sheet({title: '🤖 用 Claude 辨識明細', full: true, foot: '<button class="btn pri" data-a="put">帶入品項</button>', onClose() { document.removeEventListener('visibilitychange', onVis); if (!done) rej(Object.assign(new Error('已取消 Claude 辨識'), {cancel: true})); }});
    const render = () => { const v = ($('#rcT', sh.body) || {}).value || '';
      sh.body.innerHTML = `<div class="small muted" style="margin-bottom:.6rem">在 <b>Claude 官方 App</b> 裡辨識，免費版或付費方案都可以，不需要金鑰。分兩步：</div>
        <div class="clStep"><b>①</b><div class="grow"><b>傳給 Claude</b><small>傳 ${all.length ? all.length + ' 份明細' : '明細文字'}過去，按送出（輸入框空的就長按貼上）。</small>
          <button class="btn olive block" data-a="send">${sent ? '↻ 再傳一次' : '📤 傳到 Claude App'}</button><button class="btn sm block" data-a="cp" style="margin-top:.4rem">📋 只複製辨識指令</button></div></div>
        <div class="clStep"><b>②</b><div class="grow"><b>貼回結果</b><small>回覆完按程式碼區塊的「複製」，回來自動貼上。</small>
          <textarea id="rcT" rows="7" placeholder="店|…&#10;品|品名|數量|金額">${esc(v)}</textarea><button class="btn sm block" data-a="paste" style="margin-top:.4rem">📋 貼上</button><div id="rcN" class="small muted" style="margin-top:.4rem"></div></div></div>
        ${LLM.can() ? `<div class="clStep"><b>📱</b><div class="grow"><b>沒有網路？用離線 AI</b><small>${LLM.ready() ? '在手機上直接辨識，結果會填進上面的框' : '要先到「設定 → 離線 AI」下載模型'}</small><button class="btn block" data-a="local" ${LLM.ready() ? '' : 'disabled'}>📱 用離線 AI 辨識</button></div></div>` : ''}
        <label class="rcEng"><input type="checkbox" id="rcAlways" ${S.rcEng === 'claude' ? 'checked' : ''}> 以後明細辨識都直接用 Claude${S.aikey ? '（不勾＝先用 Gemini，失敗再問）' : ''}</label>`;
      count(); };
    const count = () => { const t = $('#rcT', sh.body).value, c = t.trim() ? cnt(t) : null, el = $('#rcN', sh.body);
      el.textContent = c ? (c.n || c.j.sal || c.j.util ? `讀到 ${c.j.sal ? '薪資單' : c.j.util ? c.j.util.kind + '帳單' : c.n + ' 項'}${c.j.store ? '・' + c.j.store : ''}` : '看不出明細格式，請確認複製的是 Claude 回覆的程式碼區塊') : ''; $('[data-a="put"]', sh.foot).disabled = !(c && (c.n || c.j.sal || c.j.util)); };
    const readClip = async () => { try { return String((IS_APP && NB.paste ? NB.paste() : await navigator.clipboard.readText()) || ''); } catch (e) { return ''; } };
    const onVis = async () => { if (document.hidden || !sent || !document.body.contains(sh.body)) return; const ta = $('#rcT', sh.body); if (!ta || ta.value.trim()) return;
      const t = await readClip(); if (t.trim() !== prompt.trim() && /^\s*(品|薪資|帳單)[|｜]/m.test(t)) { ta.value = t; count(); buzz(30); toast('已自動貼上 Claude 的結果，確認後按「帶入品項」'); } };
    document.addEventListener('visibilitychange', onVis);
    render();
    sh.body.addEventListener('input', e => { if (e.target.id === 'rcT') count(); });
    sh.body.addEventListener('change', e => { if (e.target.id === 'rcAlways') { S.rcEng = e.target.checked ? 'claude' : ''; saveS(); buzz(10); } });
    sh.body.addEventListener('click', async e => { const bt = e.target.closest('[data-a]'); if (!bt) return; buzz(15); const a = bt.dataset.a;
      if (a === 'cp') { copyText(prompt); toast('已複製辨識指令'); }
      else if (a === 'local') { bt.disabled = true; try { const j = await rcLocal(b, t => { bt.textContent = t; }); $('#rcT', sh.body).value = j._raw || ''; count(); buzz(30); toast('📱 離線 AI 完成，請核對後按「帶入品項」', 3000); }
        catch (e2) { toast('❌ ' + e2.message, 4000); } bt.disabled = false; bt.textContent = '📱 用離線 AI 辨識'; }
      else if (a === 'paste') { $('#rcT', sh.body).value = await readClip(); count(); }
      else if (a === 'send') { bt.disabled = true; bt.textContent = '準備檔案…';
        try { if (IS_APP && NB.copy) NB.copy(prompt); else try { await navigator.clipboard.writeText(prompt); } catch (e2) {}
          if (IS_APP && NB.shareFiles) { const list = await Promise.all(all.map(async x => ({mime: x.type || 'image/jpeg', b64: await blobB64(x)})));
            const r = NB.shareFiles(JSON.stringify(list), prompt, CLAUDE_PKG); if (r === 'fail') throw new Error('無法開啟分享'); if (r === 'chooser') toast('找不到 Claude App，請在清單裡選 Claude（或先到 Play 商店安裝）', 4000); }
          else { const fl = all.map((x, k) => new File([x], x.type === 'application/pdf' ? `明細${k + 1}.pdf` : `明細${k + 1}.jpg`, {type: x.type || 'image/jpeg'}));
            if (fl.length && navigator.canShare && navigator.canShare({files: fl})) await navigator.share({files: fl, text: prompt});
            else { toast('已複製辨識指令：請在 claude.ai 上傳明細後貼上指令', 5000); openUrl('https://claude.ai/new'); } }
          sent = true; } catch (e2) { toast('❌ ' + e2.message, 3500); }
        render(); } });
    sh.foot.onclick = () => { const t = $('#rcT', sh.body).value, c = cnt(t); if (!(c.n || c.j.sal || c.j.util)) return; buzz(20);
      AILOG.add({kind: '明細辨識', place: c.j.store || b.pname || '', model: 'Claude App', ms: 0, ok: true, n: c.n}); done = true; sh.close(); res(c.j); };
  });
}
/* ============================================================
   明細辨識（獨立流程，不和菜單辨識共用；用精簡的文字行格式串流回傳，最快）
   1. 圖片前處理：轉成灰階 JPEG、寬度 1000px；長截圖在「空白行」切成好幾段，避免字被縮到看不清楚
   2. 一次請求、不串流，要求 Gemini 直接回傳固定格式的 JSON（responseSchema），關閉思考 → 快
   3. Flash 不行自動換 Flash-Lite；額度、忙線、逾時各自處理
   4. 回來的結果用程式再清一次：去掉商品代碼、截斷的括號、0 元贈品、紅利
   ============================================================ */
const RC_PROMPT = `讀取這筆台灣購物明細（全聯／量販店 App 交易明細、發票收據、Foodpanda／Uber Eats 訂單）。圖片依序是同一筆明細的連續片段，片段之間不要重複。
只輸出下面格式的文字行，一行一筆，不要說明、不要 markdown：
店|店名（有分店就寫；Foodpanda 寫「訂購於」後面的餐廳名稱）
日期|YYYY-MM-DD
時間|HH:MM（24 小時制）
總額|消費金額或訂單總額（數字，還沒扣福利扣點）
福利扣點|數字
品|品名|數量|這一行的總金額|規格或品項下面的小字
（加油明細：油品寫阿拉伯數字，例如「九五無鉛汽油」寫成「95無鉛汽油」，數量寫公升數）
折|折扣活動名稱|折扣金額（正數）|套用到第幾個「品」（從 1 開始，多個用逗號）
整單|整筆訂單的折扣或優惠券名稱|金額（正數）
費|平台費、外送服務費、包材費、小費、運費等|金額
平台|Foodpanda、Uber Eats 或 實體店（看得出來才寫）
如果是薪資單（薪資明細、薪資條），改成只輸出這些行（不要輸出「品」「總額」）：
薪資|YYYY-MM（計薪月份）
店|公司名稱
收入|項目名稱|金額|應稅 或 免稅（本薪、加給、津貼、獎金、加班費…）
扣款|項目名稱|金額|應稅 或 免稅（所得稅、勞保、健保、福利金、餐費、請假扣款…）
實發|實發金額
請假|假別|本期時數（本期有請才列）
加班|類別|時數（有加班才列）
其他|項目名稱|數值（公司提撥退休金、年度應稅薪資合計、年度所得稅合計這類參考數字）
金額或時數是 0 的不要列；不要抄員工編號、姓名、身分證字號、銀行帳號。
如果是水費、電費、電話費（電信）帳單，另外輸出這些行（店寫台灣自來水公司／台灣電力公司／電信公司名稱，總額寫應繳總金額，每個不是 0 元的費用項目寫成一行「品」，數量寫 1）：
帳單|水費、電費 或 電話費
帳單月|YYYY-MM（帳單所屬月份；民國年加 1911 換成西元，例如 115年12月份→2026-12）
計費期間|YYYY-MM-DD~YYYY-MM-DD
度數|用了幾度（電話費不用寫）
指針|本期指針|上期指針
繳費期限|YYYY-MM-DD（代收期限或繳費期限）
繳費日|YYYY-MM-DD（已繳費、銷帳日期才寫）
狀態|已繳費 或 待繳費
號碼|水號、電號或門號（照圖片抄，有遮蔽符號就照遮蔽抄）
均價|當期每度平均電價
算式|用水費或電費的計算式（例如 (20*7.35+5*9.45)=194.25）
規則：
1. 看不清楚或不確定的欄位直接留空白，馬上處理下一行，不要猶豫、不要猜。
2. 品名照圖片上的字抄，被截斷就照截斷抄；品名前面的兩位數商品代碼不要寫（「68 礦泉水1500」→「礦泉水1500」）。
3. 金額 0 元的贈品／印花、紅利抵現、付款方式（信用卡、現金）、找零、發票、載具都不要寫。
4. 「折」的套用品項依品牌、品名判斷，判斷不出來就留空白。
5. 外送：品項有劃線原價和折扣後價格時用折扣後價格；如果「小計」是原價加總、下面另外列折扣，品項用原價、那筆折扣寫成「整單」。免費（$0）的費用不寫。
6. 照明細上的順序輸出。
7. 套餐（例如麥當勞、肯德基的 ABC 餐、超值全餐）下面一行一行列出的內容，全部寫在那個「品」的第五欄，每一樣用「、」分開，照原文抄（例如 麥克鷄塊(10塊)、薯條(大)、無糖綠茶(冰)(中)）；「A:」「B:」這種代號不要寫；「不要醬包」「不要番茄醬包」「無需加價購」這類沒有內容的字不要寫。套餐裡的東西不要另外寫成「品」。`;
/* 圖片前處理：寬 1000、灰階、長圖在空白行切段（每段最高 1400px） */
async function rcPrep(blobs) {
  const out = [], W = 1000, H = 1400;
  for (const bl of blobs) {
    let bm; try { bm = await createImageBitmap(bl); } catch (e) { out.push(await imgPart(bl)); continue; }
    const sc = Math.min(1, W / bm.width), w = Math.round(bm.width * sc), h = Math.round(bm.height * sc);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d', {willReadFrequently: true});
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.filter = 'grayscale(1) contrast(1.15)'; g.drawImage(bm, 0, 0, w, h); g.filter = 'none'; bm.close && bm.close();
    /* 找切點：在 [目標-260, 目標] 之間找「最像空白」的一行（像素變化最小） */
    const cuts = [0]; let y = 0;
    while (h - y > H) { const lo = y + H - 260, hi = y + H, d = g.getImageData(0, lo, w, hi - lo).data; let best = hi, bv = Infinity;
      for (let r = 0; r < hi - lo; r += 2) { let s = 0, s2 = 0, n = 0; for (let x = 0; x < w; x += 6) { const v = d[(r * w + x) * 4]; s += v; s2 += v * v; n++; } const va = s2 / n - (s / n) * (s / n); if (va < bv - 0.5) { bv = va; best = lo + r; } }
      cuts.push(best); y = best; }
    cuts.push(h);
    for (let i = 0; i < cuts.length - 1; i++) { const ph = cuts[i + 1] - cuts[i]; if (ph < 8) continue; const c2 = document.createElement('canvas'); c2.width = w; c2.height = ph; c2.getContext('2d').drawImage(cv, 0, cuts[i], w, ph, 0, 0, w, ph);
      const jb = await new Promise(r => c2.toBlob(r, 'image/jpeg', 0.86)); out.push(await imgPart(jb)); }
  }
  return out;
}
/* 思考設定：不同世代參數不同，被拒絕就換下一種 */
/* 串流請求：邊收邊解析，已經讀到的品項會即時顯示；太久沒有新資料就用已經收到的部分 */
async function rcStream(m, parts, think, onText) {
  const gc = {temperature: 0, maxOutputTokens: 4096}; if (think) gc.thinkingConfig = think;
  const body = JSON.stringify({contents: [{role: 'user', parts}], generationConfig: gc}), url = `${AI_BASE}/${encodeURIComponent(m)}`;
  const ctl = new AbortController(); let tm, text = '';
  const arm = ms => { clearTimeout(tm); tm = setTimeout(() => ctl.abort(), ms); }; arm(50000);
  const pick = c => ((c && c.content && c.content.parts) || []).map(p => p.thought ? '' : p.text || '').join('');
  try {
    let r;
    try { r = await fetch(url + ':streamGenerateContent?alt=sse', {method: 'POST', headers: aiHead(), body, signal: ctl.signal}); }
    catch (e) { if (e.name === 'AbortError') throw Object.assign(new Error('連線逾時'), {idle: true});
      if (IS_APP && NB.http) { clearTimeout(tm); const j = await jfetch(url + ':generateContent', {method: 'POST', headers: aiHead(), body}, 90000); if (j.error) throw aiErr(j); text = pick((j.candidates || [])[0]); onText(text); return text; }
      throw new Error('網路連線失敗，請確認網路'); }
    if (!r.ok) { const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {} if (Array.isArray(j)) j = j[0]; throw aiErr(j, r.status); }
    const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '';
    for (;;) { const {value, done} = await rd.read(); if (done) break; buf += dec.decode(value, {stream: true}); arm(25000);
      let i; while ((i = buf.indexOf('\n\n')) >= 0 || (i = buf.indexOf('\r\n\r\n')) >= 0) { const ev = buf.slice(0, i); buf = buf.slice(i + (buf[i] === '\r' ? 4 : 2));
        const data = ev.split(/\r?\n/).filter(l => l.startsWith('data:')).map(l => l.slice(5).trim()).join(''); if (!data) continue; let j; try { j = JSON.parse(data); } catch (e) { continue; }
        if (j.error) throw aiErr(j); if (j.promptFeedback && j.promptFeedback.blockReason) throw Object.assign(new Error('AI 拒絕處理這張圖片（' + j.promptFeedback.blockReason + '）'), {fatalImg: true});
        const add = pick((j.candidates || [])[0]); if (add) { text += add; onText(text); } } }
    return text;
  } catch (e) { if (e.name === 'AbortError') { if (text) return text; throw Object.assign(new Error('AI 太久沒有回應'), {idle: true}); } throw e; }
  finally { clearTimeout(tm); }
}
/* 品項下面的小字 → 備註：套餐內容一條一條用「，」分開；「不要醬包」「無需加價購」這種沒有內容的字拿掉、「A:」代號拿掉 */
const OPT_JUNK = /醬包|加價購|^(無需|無須|不需|不用)(加購|升級)?$|^無$/;
function rcOpts(v) { return String(v || '').split(/[、,，;；\n]+|\s{2,}/).map(t => t.trim().replace(/^[A-Za-z]\s*[:：]\s*/, '').replace(/\s+(?=[(（])/g, '').replace(/（/g, '(').replace(/）/g, ')')).filter(t => t && !OPT_JUNK.test(t)).filter((t, i, a) => a.indexOf(t) === i).join('，'); }
/* 把文字行轉成資料（欄位空白就略過，不會整筆失敗） */
function rcParse(t) {
  const j = {store: '', date: '', time: '', total: 0, points: 0, items: [], discounts: [], orderDiscounts: [], fees: []};
  String(t || '').replace(/```\w*/g, '').split(/\r?\n/).forEach(line => {
    const f = line.split(/[|｜]/).map(x => x.trim()); if (f.length < 2) return; const k = f[0].replace(/^[-*•\s]+/, ''), num = v => { const n = parseFloat(String(v || '').replace(/[^\d.\-]/g, '')); return isNaN(n) ? 0 : n; };
    if (k === '店') j.store = f[1]; else if (k === '日期') { const m = f[1].match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/); if (m) j.date = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`; }
    else if (k === '時間') { const m = f[1].match(/(\d{1,2}):(\d{2})/); if (m) j.time = m[1].padStart(2, '0') + ':' + m[2]; }
    else if (k === '平台') j.platform = f[1] || '';
    else if (/^(薪資|收入|扣款|實發|請假|加班|其他)$/.test(k)) { const s = j.sal = j.sal || {month: '', inc: [], ded: [], net: 0, leave: [], ot: [], other: []};
      if (k === '薪資') { const m = String(f[1]).match(/(\d{3,4})\D+(\d{1,2})/); if (m) { let y = +m[1]; if (y < 1911) y += 1911; s.month = `${y}-${m[2].padStart(2, '0')}`; } }
      else if (k === '收入' || k === '扣款') { const a = num(f[2]); if (f[1] && a) (k === '收入' ? s.inc : s.ded).push({n: f[1], amt: a, free: /免稅/.test(f[3] || '')}); }
      else if (k === '實發') s.net = num(f[1]); else if (k === '請假' && num(f[2])) s.leave.push({n: f[1], h: num(f[2])}); else if (k === '加班' && num(f[2])) s.ot.push({n: f[1], h: num(f[2])}); else if (k === '其他' && f[1] && num(f[2])) s.other.push({n: f[1], v: num(f[2])}); }
    else if (/^(帳單|帳單月|計費期間|度數|指針|繳費期限|繳費日|狀態|號碼|均價|算式)$/.test(k)) { const u = j.util = j.util || {}, dt = v => { const m = String(v || '').match(/(\d{3,4})[-/.](\d{1,2})[-/.](\d{1,2})/) || String(v || '').match(/\b(\d{3,4})(\d{2})(\d{2})\b/); if (!m) return '';   /* 也接受 1150829 這種民國年連寫 */ let y = +m[1]; if (y < 1911) y += 1911; return `${y}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`; };
      if (k === '帳單') u.kind = /水/.test(f[1]) ? '水費' : /電話|電信|手機|門號/.test(f[1]) ? '電話費' : /電/.test(f[1]) ? '電費' : f[1];
      else if (k === '帳單月') { const m = f[1].match(/(\d{3,4})\D+(\d{1,2})/); if (m) { let y = +m[1]; if (y < 1911) y += 1911; u.month = `${y}-${m[2].padStart(2, '0')}`; } }
      else if (k === '計費期間') { const P = f[1].split(/[~～至]/).map(dt).filter(Boolean); if (P.length) u.period = P.join(' ~ '); }
      else if (k === '度數') u.usage = num(f[1]) || ''; else if (k === '指針') { u.mNow = f[1] || ''; u.mPrev = f[2] || ''; }
      else if (k === '繳費期限') u.due = dt(f[1]); else if (k === '繳費日') u.paid = dt(f[1]); else if (k === '狀態') u.status = /已/.test(f[1]) ? '已繳費' : /待|未/.test(f[1]) ? '待繳費' : f[1];
      else if (k === '號碼') u.acct = f[1] || ''; else if (k === '均價') u.avg = num(f[1]) || ''; else if (k === '算式') u.formula = f.slice(1).join('|'); }
    else if (k === '總額') j.total = num(f[1]); else if (k === '福利扣點') j.points = Math.abs(num(f[1]));
    else if (k === '品') { const amt = num(f[3]); j.items.push({name: f[1] || (amt > 0 ? '（看不清楚的品項）' : ''), qty: num(f[2]) || 1, amount: amt, options: f[4] || ''}); }
    else if (k === '折') { if (num(f[2])) j.discounts.push({name: f[1] || '折扣', amount: Math.abs(num(f[2])), itemIndex: String(f[3] || '').split(/[,，、\s]+/).map(x => parseInt(x, 10) - 1).filter(x => x >= 0)}); }
    else if (k === '整單') { if (num(f[2])) j.orderDiscounts.push({name: f[1] || '整單折扣', amount: Math.abs(num(f[2]))}); }
    else if (k === '費') { if (num(f[2]) > 0) j.fees.push({name: f[1] || '費用', amount: num(f[2])}); } });
  if (j.util && !j.util.kind) delete j.util; if (j.util && !j.items.length && j.total) j.items.push({name: j.util.kind, qty: 1, amount: j.total, options: ''});   /* 帳單只有總額時當成一個品項 */
  return j;
}
async function receiptAI(b, onMsg) {
  if (!S.aikey) throw new Error('NOKEY'); const say = t => { if (onMsg) onMsg(t); };
  say('準備檔案…'); const blobs = []; for (const id of b.imgs || []) { const bl = await imgBlob(id); if (bl) blobs.push(bl); }
  const dparts = []; for (const f of b.docs || []) { const bl = await imgBlob(f.id); if (!bl) continue; const k = docKind(f);   /* PDF 直接給 AI 看；Word、Excel 先轉成文字 */
    if (k === 'pdf') dparts.push({inlineData: {mimeType: 'application/pdf', data: await blobB64(bl)}}); else { const tx = await docText(new Blob([bl], {type: f.type}), f.name); if (tx.trim()) dparts.push({text: `檔案「${f.name}」的內容：\n${tx.slice(0, 30000)}`}); } }
  if (!blobs.length && !dparts.length) throw new Error('找不到明細圖片或檔案');
  const imgs = (await rcPrep(blobs)).concat(dparts), parts = [{text: RC_PROMPT}, ...imgs];
  const order = await aiOrder(), t0 = Date.now(), errs = []; let last = null, best = null;
  const TH = [{thinkingLevel: 'minimal'}, {thinkingBudget: 0}, null];
  S.rcTh = S.rcTh || {};
  for (const m of order) {
    if (AIQ.blocked(m)) continue;
    let ti = S.rcTh[m] != null ? S.rcTh[m] : (/gemini-2\./.test(m) ? 1 : 0), tries = 0;
    while (ti < TH.length && tries < 3) {
      if (Date.now() - t0 > 75000) throw Object.assign(new Error('Gemini 超過 1 分鐘還沒完成（可能服務不穩）'), {model: m});   /* 太久就停，讓你改用 Claude */
      say(`${aiShort(m)} 讀取 ${imgs.length} 份${dparts.length ? '檔案' : '圖'}中…`);
      try { const text = await rcStream(m, parts, TH[ti], t => { const n = (t.match(/^\s*品[|｜]/gm) || []).length; if (n) say(`${aiShort(m)} 已讀到 ${n} 項…`); });
        AIQ.inc(m); if (S.rcTh[m] !== ti) { S.rcTh[m] = ti; saveS(); }
        const j = rcParse(text); if (j.items.length || j.sal) { AILOG.add({kind: '明細辨識', place: j.store || b.pname || '', model: m, ms: Date.now() - t0, ok: true, n: j.items.length}); return j; }
        best = best || j; last = new Error('AI 沒有讀到任何品項'); errs.push(aiShort(m) + '：沒有品項'); break; }
      catch (e) { e.model = e.model || m; last = e; errs.push(aiShort(m) + '#' + ti + '：' + (e.raw || e.message));
        if (e.fatal || e.fatalImg) throw e;
        if (e.code === 400) { ti++; continue; }
        if (e.code === 429 && e.perDay) { AIQ.block(m, e.limit); break; }
        if (e.code === 429) { if (tries++ >= 1) break; const w = Math.min(60000, e.retryMs || 20000); say(`Google 限制每分鐘次數，${Math.ceil(w / 1000)} 秒後自動繼續…`); await sleep(w); continue; }
        if (e.gone) { S.aiM = null; saveS(); break; }
        if (e.idle || e.busy || /連線/.test(e.message)) { if (tries++ < 1) { say('連線不穩，重試中…'); await sleep(1500); continue; } break; }
        break; }
    }
  }
  AILOG.add({kind: '明細辨識', place: b.pname || '', model: last && last.model, ms: Date.now() - t0, ok: false, n: 0, err: errs.slice(-4).join('｜')});
  if (last && last.code === 400) last = Object.assign(new Error('Google 不接受這次的請求（' + (last.raw || '400') + '）'), {model: last.model});
  throw last || new Error('AI 沒有回應');
}
/* 品名清理：商品代碼、多餘空白、沒有收尾的括號 */
const RC_UNIT = '入包盒瓶罐組片條顆粒個件支卷抽克斤公升毫克兩串粒顆';
function rcName(n) {
  let s = String(n || '').replace(/[\u3000\s]+/g, ' ').trim();
  let m = s.match(/^(\d{2})\s+(\S.*)$/); if (m && !RC_UNIT.includes(m[2][0])) s = m[2];
  else { m = s.match(/^(\d{2})([\u4e00-\u9fff].*)$/); if (m && !RC_UNIT.includes(m[2][0]) && m[2].length >= 2) s = m[2]; }
  s = s.replace(/^[*＊#＃\-－.。、]+\s*/, '');
  const o = (s.match(/[（(]/g) || []).length, c = (s.match(/[）)]/g) || []).length; if (o > c) s = s.replace(/\s*[（(]\s*$/, '');
  return s.trim();
}
/* 加油明細：「九五無鉛汽油」→「95無鉛汽油」，數量是公升（後面加 L） */
const FUEL = /無鉛|汽油|柴油|酒精汽油|^9[258]\b|^9[258](?=\D)/;
function fuelFix(b) { (b.items || []).forEach(x => { x.n = String(x.n || '').replace(/九二/g, '92').replace(/九五/g, '95').replace(/九八/g, '98').replace(/超級柴油|高級柴油/, m => m);
  if (FUEL.test(x.n) && !/機油|油精|潤滑/.test(x.n)) x.u = 'L'; }); }
function applyReceipt(b, j) {
  const clean = rcName;
  const its = [], idxMap = {}; (j.items || []).forEach((x, i) => { const n = clean(x.name), amt = numP(x.amount); if (!n || !(amt > 0) || /紅利|點數折抵|印花|福利扣點|福利點|儲值|找零/.test(n)) return; const it = {id: 'x' + uid(), n, q: Math.max(1, numP(x.qty) || 1), amt, o: rcOpts(x.options), ppl: []}; its.push(it); idxMap[i] = it.id; });
  b.items = its; fuelFix(b); b.items.forEach(x => { x.ai = x.n; });
  b.disc = (j.discounts || []).filter(d => numP(d.amount)).map(d => { const ids = (d.itemIndex || d.items || []).map(i => idxMap[i]).filter(Boolean); return {id: 'd' + uid(), n: String(d.name || '折扣').trim(), amt: Math.abs(numP(d.amount)), items: ids, auto: !!ids.length}; });
  b.disc.forEach(d => { if (!d.items.length) { const ids = guessDiscItems(d.n, b.items); if (ids.length) { d.items = ids; d.auto = true; } } });
  let pts = Math.abs(numP(j.points)) || 0; (j.orderDiscounts || []).forEach(d => { if (/福利|扣點/.test(d.name || '') && !pts) pts = Math.abs(numP(d.amount)); });
  b.odisc = (j.orderDiscounts || []).filter(d => numP(d.amount) && !/紅利|福利|扣點|回饋|儲值/.test(d.name || '')).map(d => ({id: 'o' + uid(), n: String(d.name || '整單折扣').trim(), amt: Math.abs(numP(d.amount)), ppl: []}));
  b.fees = (j.fees || []).filter(d => numP(d.amount) > 0).map(d => ({id: 'f' + uid(), n: String(d.name || '費用').trim(), amt: numP(d.amount), ppl: []}));
  if (pts > 0) b.odisc.unshift({id: 'o' + uid(), n: '福利扣點', amt: pts, ppl: []});
  if (j.total != null && j.total !== '' && numP(j.total) > 0) b.total = Math.round((numP(j.total) - pts) * 100) / 100;
  if (/^\d{1,2}:\d{2}/.test(j.time || '')) b.time = String(j.time).slice(0, 5);
  if (!b.way && j.platform) b.way = /panda/i.test(j.platform) ? 'Foodpanda' : /uber/i.test(j.platform) ? 'Uber Eats' : /實體|店/.test(j.platform) ? '現場消費' : '';
  if (!b.way && (b.fees || []).some(f => /平台|外送/.test(f.n))) b.way = 'Foodpanda';
  if (j.store && !b.place) { const st = matchShopStore(String(j.store)); if (st) { b.place = st.id; b.pname = st.name; } else b.pname = String(j.store).trim(); }
  /* 明細上的日期 → 放到那一天 */
  if (/^\d{4}-\d{2}-\d{2}$/.test(j.date || '') && !isNaN(new Date(j.date + 'T00:00'))) { const from = Object.keys(DB.bills).find(d => DB.bills[d].includes(b)); if (from && from !== j.date) { DB.bills[from].splice(DB.bills[from].indexOf(b), 1); (DB.bills[j.date] = DB.bills[j.date] || []).push(b); } }
  /* 預設全部給上次常用的人（只有一個人時） */
  if (DB.mcfg.people.length === 1) { const id = DB.mcfg.people[0].id; b.items.forEach(x => { x.ppl = [id]; }); b.odisc.concat(b.fees).forEach(d => { d.ppl = [id]; }); }
}
/* 折扣名稱對不到品項時：用相同的字（至少 2 個字）找最像的品項 */
function guessDiscItems(name, items) {
  const s = String(name || '').replace(/任買|卡友|全系列|特價|優惠|促銷|折抵|折扣|買\d*送\d*|\d+[元組盒包杯瓶入件個袋]|\$?\d+|[折元組盒包杯瓶入件個袋\s\-－:：、,，.。]/g, ' ');
  const toks = []; s.split(/\s+/).filter(t => t.length >= 2).forEach(t => { for (let L = Math.min(t.length, 6); L >= 2; L--) for (let i = 0; i + L <= t.length; i++) toks.push(t.slice(i, i + L)); });
  let best = 0, ids = []; items.forEach(x => { const n = x.n; let sc = 0; toks.forEach(t => { if (n.includes(t)) sc = Math.max(sc, t.length); }); if (sc > best) { best = sc; ids = [x.id]; } else if (sc && sc === best) ids.push(x.id); });
  return best >= 2 ? ids : [];
}
function matchShopStore(name) {
  const L = shopPlaces(); let best = null, sc = 0; const n = name.replace(/\s+/g, '');
  L.forEach(p => { const pn = p.name.replace(/\s+/g, ''); const k = pn.includes(n) || n.includes(pn) ? 99 : lcsStr(n, pn).length; if (k > sc) { sc = k; best = p; } });
  return sc >= 3 ? best : null;
}

/* ---------- 選店家、選人 ---------- */
function pickShopStore(cur) {
  return new Promise(res => { let done = false, q = ''; const sh = sheet({title: '選擇店家', full: true, onClose() { if (!done) res(undefined); }}); const fin = v => { done = true; sh.close(); res(v); };
    const curP = shopPlaces().find(p => p.id === cur), open = new Set(); if (curP) open.add(curP.cat || '');
    const draw = () => { const hit = p => !q || (p.name + ' ' + (p.addr || '')).toLowerCase().includes(q), cats = DB.side.shop.cats.concat([UNCAT]);
      const pys = c => ((DB.acc || {}).payees || []).filter(y => c.id && y.g === c.id && (!q || y.n.toLowerCase().includes(q)) && !shopPlaces().some(p => p.name === y.n));
      const secs = cats.map(c => ({c, ps: shopPlaces().filter(p => (c.id ? p.cat === c.id : !cats.some(x => x.id && x.id === p.cat)) && hit(p)), ys: pys(c)})).filter(s => s.ps.length || s.ys.length);
      $('#psL', sh.body).innerHTML = secs.map(({c, ps, ys}) => { const on = q || open.has(c.id || ''); return `<div class="psSec ${on ? 'open' : ''}" style="--c:${c.color}"><button class="psSH" data-cat="${c.id || ''}"><span>${esc(c.icon)}</span><b>${esc(c.name)}</b><em>${ps.length + ys.length}</em></button>${on ? `<div class="psPL">${ps.map(p => `<button class="psP ${p.id === cur ? 'on' : ''}" data-id="${p.id}"><b>${esc(p.name)}</b><small>${esc(p.addr || '')}</small></button>`).join('')}${ys.map(y => `<button class="psP" data-pn="${esc(y.n)}"><b>${esc(y.n)}</b><small>記帳裡建立的名稱</small></button>`).join('')}</div>` : ''}</div>`; }).join('')
        || `<div class="empty">${shopPlaces().length ? '找不到符合的店家' : '還沒有收藏地點<br><span class="small">可以到地圖頁搜尋全聯、全家…加入「我的店家」，或用上面的「自己輸入店名」</span>'}</div>`; };
    sh.body.innerHTML = `<div class="searchBox" style="margin-bottom:.7rem"><input id="psQ" type="search" placeholder="搜尋我的店家…"></div><div class="row" style="margin-bottom:.8rem;gap:.5rem"><button class="btn sm" data-a="free">✏️ 自己輸入店名</button><button class="btn sm" data-a="none">先不選店家</button></div><div class="psHint">點分類展開店家</div><div id="psL"></div>`;
    draw(); $('#psQ', sh.body).oninput = e => { q = e.target.value.trim().toLowerCase(); draw(); };
    sh.body.addEventListener('click', async e => { const t = e.target.closest('button'); if (!t) return; buzz(8);
      if (t.dataset.cat != null) { const k = t.dataset.cat; if (open.has(k)) open.delete(k); else open.add(k); draw(); if (open.has(k)) { const el = $(`.psSH[data-cat="${k}"]`, sh.body); if (el) el.scrollIntoView({behavior: 'smooth', block: 'nearest'}); } return; }
      if (t.dataset.pn) { fin({id: '', name: t.dataset.pn}); return; }
      if (t.dataset.id) fin(shopPlaces().find(p => p.id === t.dataset.id)); else if (t.dataset.a === 'none') fin(null);
      else if (t.dataset.a === 'free') { const v = ((await askText('店名', '', '例如：好鄰居超市 中央店')) || '').trim(); if (v) fin({id: '', name: v.slice(0, 40)}); } }); });
}
function pickPeople(cur, title, allowNone) {
  return new Promise(res => { let done = false; const sel = new Set(cur || []);
    const sh = sheet({title: title || '選擇人', foot: '<div class="grow ordTot" id="ppT"></div><button class="btn pri" data-a="ok" style="flex:0 0 auto">確定</button>', onClose() { if (!done) res(null); }});
    const draw = () => { sh.body.innerHTML = `<div class="small muted" style="margin-bottom:.7rem">選 1 個人＝這個人付；選好幾個人＝平均分攤</div><div class="whoRow">${DB.mcfg.people.map(u => `<button data-id="${u.id}" class="${sel.has(u.id) ? 'on' : ''}"><span>${esc(u.icon)}</span>${esc(u.name)}</button>`).join('')}<button data-a="all" class="add">全部的人</button><button data-a="newWho" class="add mng">新增・編輯</button></div>`;
      $('#ppT', sh.foot).innerHTML = sel.size ? `${sel.size} 人：${esc(pplNames(pOrder([...sel])))}` : '還沒選人'; };
    draw(); sh.body.onclick = async e => { const t = e.target.closest('button'); if (!t) return; buzz(8);
      if (t.dataset.a === 'all') { DB.mcfg.people.forEach(u => sel.add(u.id)); draw(); return; }
      if (t.dataset.a === 'newWho') { await mealPeopleManage(); [...sel].forEach(id => { if (!DB.mcfg.people.some(u => u.id === id)) sel.delete(id); }); draw(); return; }
      if (sel.has(t.dataset.id)) sel.delete(t.dataset.id); else sel.add(t.dataset.id); draw(); };
    sh.foot.onclick = e => { if (!e.target.closest('[data-a="ok"]')) return; if (!sel.size && !allowNone) { toast('請至少選 1 個人'); return; } done = true; sh.close(); res(pOrder([...sel])); }; });
}

/* ---------- 編輯一筆明細 ---------- */
function editBill(b, opt = {}) {
  /* opt.detached：記帳裡用分帳的方式輸入明細（這筆明細不放進分帳），完成時交給 opt.onDone */
  let qs = null; const DET = !!opt.detached, sh = sheet({title: '🧾 ' + (opt.lite ? '輸入品項' : billStore(b) || (DET ? '輸入消費明細' : '消費明細')), full: true, foot: '<div class="grow ordTot" id="ebT"></div><button class="btn pri" data-a="done" style="flex:0 0 auto">完成</button>', onClose() { if (DET) { opt.onDone && opt.onDone(b); return; }
    /* 手動新增後什麼都沒輸入就返回：不要留下空白明細 */
    if (opt.dropEmpty && !(b.items || []).length && !(b.fees || []).length && !(b.odisc || []).length && !(b.disc || []).length && !numP(b.total) && !(b.imgs || []).length) { Object.keys(DB.bills).forEach(k => { const i = DB.bills[k].indexOf(b); if (i >= 0) DB.bills[k].splice(i, 1); if (!DB.bills[k].length) delete DB.bills[k]; }); }
    shopChanged(); }});
  const POOL = !!opt.pool;   /* 合資：誰的品項是選填，不需要提醒 */
  const chips = ids => (ids || []).length ? `<span class="pplC">${ids.map(id => `<i>${esc(mWho(id).icon)}${esc(mWho(id).name)}</i>`).join('')}</span>` : POOL ? '<span class="pplC opt">誰的（選填）</span>' : '<span class="pplC none">選誰付</span>';
  const draw = () => { discSync(b); const c = billCalc(b), ids = pOrder(Object.keys(c.per)), top = sh.body.scrollTop;
    sh.body.innerHTML = `${b.aiBusy ? `<div class="jobBar"><span class="spin"></span><span class="grow">AI 辨識中…<small class="rcMsg" data-b="${b.id}">${esc(b.aiMsg || '')}</small></span></div>` : ''}
      <div class="ebHead ${opt.lite ? 'hide' : ''}"><button class="ebF" data-a="store"><small>店家</small><b>${esc(billStore(b) || '未選店家')}</b></button>${wayBox(b.way)}<div class="ebF ebDate ${DET ? 'hide' : ''}"><small>日期</small><div class="edRow"><button class="edGo" data-a="goDay"><b>${dayLabel(billKey(b) || Shop.sel)}</b><span>到月曆 ›</span></button><button class="edPick" data-a="pickDate">更改 ${TRI_D}</button></div></div><button class="ebF ebTimeB" data-a="pickTime"><small>時間</small><span class="tv ${b.time ? '' : 'none'}">🕒 ${esc(b.time || '未填')}</span></button><label class="ebF"><small>明細上的實付金額</small><input id="ebTotal" inputmode="decimal" placeholder="選填，用來驗算" value="${b.total == null ? '' : esc(b.total)}"></label></div>
      ${(b.imgs || []).length ? `<div class="ebImgs">${b.imgs.map((id, i) => `<button class="ebImg" data-a="img" data-i="${i}"><img data-img="${id}" alt=""></button>`).join('')}<button class="btn sm" data-a="reAI" ${b.aiBusy ? 'disabled' : ''}>🔄 重新辨識</button></div>` : ''}
      <div class="ebSec"><div class="msH"><b class="grow">🛍️ 品項（${b.items.length}）</b><button class="btn sm" data-a="addItem">＋ 品項</button></div>
        ${b.items.length && !POOL ? `<div class="ebQuick"><span>還沒選人的全部給：</span>${DB.mcfg.people.map(u => `<button data-a="qAll" data-id="${u.id}">${esc(u.icon)}${esc(u.name)}</button>`).join('')}<button data-a="qShare">👥 大家一起分</button></div>` : ''}
        ${b.items.map(x => { const dsc = c.itemDisc[x.id] || 0; return `<div class="ebR ${POOL || (x.ppl || []).length ? '' : 'warn'}" data-x="${x.id}"><div class="grow" data-a="editItem"><b>${esc(x.n)}</b>${x.o ? `<small>${esc(x.o)}</small>` : ''}<small>${x.q > 1 || x.u ? `${x.q}${x.u || ''} × ${money(numP(x.amt) / x.q)} = ` : ''}${money(x.amt)}${dsc ? ` <span class="dscT">折 -${money(dsc)}</span> → <b>${money(numP(x.amt) - dsc)}</b>` : ''}</small></div><button class="ebW" data-a="who">${chips(x.ppl)}</button></div>`; }).join('') || '<div class="empty" style="padding:.8rem">還沒有品項，按「＋ 品項」手動輸入</div>'}</div>
      <div class="ebSec"><div class="msH"><b class="grow">🏷️ 品項折扣（${(b.disc || []).length}）</b><button class="btn sm" data-a="addDisc">＋ 折扣</button></div><div class="small muted" style="margin:-.2rem 0 .4rem">金額、組合價（2件49）或打折（8折）</div>
        ${(b.disc || []).map(d => `<div class="ebR ${(d.items || []).length ? '' : 'warn'}" data-d="${d.id}"><div class="grow" data-a="editDisc"><b>${esc(d.n)}</b><small class="dscT">${d.kind && d.kind !== 'amt' ? esc(discLabel(d)) + '・' : ''}-${money(d.amt)}</small>${d.auto ? '<small class="muted">AI 自動配對，請確認</small>' : ''}</div><button class="ebW" data-a="discItems">${(d.items || []).length ? `<span class="pplC">${d.items.map(id => { const x = b.items.find(y => y.id === id); return x ? `<i>${esc(x.n.slice(0, 8))}</i>` : ''; }).join('')}</span>` : '<span class="pplC none">勾選品項</span>'}</button></div>`).join('')}</div>
      <div class="ebSec"><div class="msH"><b class="grow">🎟️ 整單折扣・優惠券（${(b.odisc || []).length}）</b><button class="btn sm" data-a="addOd">＋</button></div>
        ${(b.odisc || []).map(d => `<div class="ebR ${POOL || (d.ppl || []).length ? '' : 'warn'}" data-o="${d.id}"><div class="grow" data-a="editOd"><b>${esc(d.n)}</b><small class="dscT">${d.kind && d.kind !== 'amt' ? esc(discLabel(d)) + '・' : ''}-${money(d.amt)}${(d.ppl || []).length > 1 ? `（每人 -${money(d.amt / d.ppl.length)}）` : ''}</small></div><button class="ebW" data-a="odWho">${chips(d.ppl)}</button></div>`).join('')}</div>
      <div class="ebSec"><div class="msH"><b class="grow">🛵 費用（${(b.fees || []).length}）</b><button class="btn sm" data-a="addFee">＋</button></div>
        ${(b.fees || []).map(d => `<div class="ebR ${POOL || (d.ppl || []).length ? '' : 'warn'}" data-f="${d.id}"><div class="grow" data-a="editFee"><b>${esc(d.n)}</b><small>${money(d.amt)}${(d.ppl || []).length > 1 ? `（每人 ${money(d.amt / d.ppl.length)}）` : ''}</small></div><button class="ebW" data-a="feeWho">${chips(d.ppl)}</button></div>`).join('')}</div>
      <div class="ebSum card"><div class="psR"><span class="grow">品項合計</span><span>${money(c.sumItems)}</span></div>${c.sumDisc ? `<div class="psR"><span class="grow">品項折扣</span><span class="dscT">-${money(c.sumDisc)}</span></div>` : ''}${c.sumOd ? `<div class="psR"><span class="grow">整單折扣</span><span class="dscT">-${money(c.sumOd)}</span></div>` : ''}${c.sumFee ? `<div class="psR"><span class="grow">費用</span><span>+${money(c.sumFee)}</span></div>` : ''}
        <div class="psR tot"><b class="grow">應付合計</b><span>${money(c.computed)}</span></div>
        ${c.total != null ? `<div class="psR ${c.diff ? 'bad' : 'good'}"><span class="grow">${c.diff ? '⚠️ 和明細上的實付金額不同' : '✅ 和明細上的實付金額一致'}</span><span>${money(c.total)}${c.diff ? `（差 ${money(c.diff)}）` : ''}</span></div>` : ''}
        ${ids.map(id => `<div class="psR"><span class="psI">${esc(mWho(id).icon)}</span><b class="grow">${esc(mWho(id).name)}</b><span>${money(c.per[id])}</span></div>`).join('')}
        ${c.unassigned && !POOL ? `<div class="psR bad"><span class="grow">還沒分配的金額</span><span>${money(c.unassigned)}</span></div>` : ''}</div>`;
    $$('img[data-img]', sh.body).forEach(async im => { im.src = await imgURL(im.dataset.img); });
    const W = billWarn(POOL ? Object.assign({}, c, {noWho: 0, noShare: 0}) : c); $('#ebT', sh.foot).innerHTML = W.length ? `<span style="color:var(--danger)">⚠️ ${esc(W[0])}</span>` : `${POOL ? '總金額' : '應付'} <b>${money(c.computed)}</b>`;
    sh.body.scrollTop = top; };
  draw(); const job = () => { if (!b.aiBusy) { document.removeEventListener('fm:shop', job); } if (!sh.closed) draw(); }; document.addEventListener('fm:shop', job);
  sh.body.addEventListener('change', e => { if (e.target.id === 'ebTotal') { b.total = e.target.value.trim() === '' ? '' : numP(e.target.value); saveBills(); draw(); } });
  sh.body.addEventListener('click', async e => { const t = e.target.closest('[data-a]'); if (!t) return; const a = t.dataset.a, row = t.closest('.ebR');
    const X = row && row.dataset.x && b.items.find(x => x.id === row.dataset.x), D = row && row.dataset.d && b.disc.find(d => d.id === row.dataset.d), O = row && row.dataset.o && b.odisc.find(d => d.id === row.dataset.o), F = row && row.dataset.f && b.fees.find(d => d.id === row.dataset.f);
    if (a === 'store') { const st = await pickShopStore(b.place); if (st === undefined) return; b.place = st ? st.id || '' : ''; b.pname = st ? st.name : ''; $('.shTitle', sh.el).textContent = '🧾 ' + (billStore(b) || '消費明細'); draw(); }
    else if (a === 'way') { buzz(8); b.way = b.way === t.dataset.w ? '' : t.dataset.w; saveBills(); draw(); return; }
    else if (a === 'wayAdd') { const v = await addWay(); if (WAY_REN[b.way]) b.way = WAY_REN[b.way]; if (v) b.way = v; saveBills(); draw(); return; }
    else if (a === 'pickTime') { const v = await timePick(b.time); if (v == null) return; b.time = v; saveBills(); shopChanged(); draw(); }
    else if (a === 'goDay') { const k = billKey(b); if (!k) return; while (sheets.length) sheets[sheets.length - 1].close(); const d = ymdDate(k); Shop.sel = k; Shop.ym = [d.getFullYear(), d.getMonth()]; showTab('Shop'); buzz(15);
      setTimeout(() => { const el = $(`.bill[data-b="${b.id}"]`); if (el) el.scrollIntoView({behavior: 'smooth', block: 'center'}); }, 80); }
    else if (a === 'pickDate') { const from = billKey(b), k = await datePick(from || Shop.sel); if (!k || k === from) return; if (from) DB.bills[from].splice(DB.bills[from].indexOf(b), 1); (DB.bills[k] = DB.bills[k] || []).push(b); shopChanged(); draw(); toast('已改到 ' + dayLabel(k)); }
    else if (a === 'img') Viewer.open(b.imgs.map((id, i) => ({id, label: `明細圖片 ${i + 1}/${b.imgs.length}`})), +t.dataset.i, billStore(b));
    else if (a === 'reAI') { if (b.items.length && !await ask('重新辨識會取代品項、折扣和已選的人，確定嗎？', '重新辨識')) return; b.aiBusy = true; draw(); try { await runReceipt(b); toast('✅ 已重新辨識'); await nameFixAsk(b); } catch (er) { toast('❌ ' + aiErrText(er), 6000); } draw(); shopChanged(); }
    else if (a === 'qAll' || a === 'qShare') { const ids = a === 'qAll' ? [t.dataset.id] : null; let L = ids; if (!L) { L = await pickPeople(DB.mcfg.people.map(u => u.id), '👥 這些品項由誰一起分？'); if (!L) return; } b.items.forEach(x => { if (!(x.ppl || []).length) x.ppl = L.slice(); }); buzz(15); draw(); }
    else if (a === 'who' && X) { const L = await pickPeople(X.ppl, `「${X.n}」誰付？`); if (L) { X.ppl = L; draw(); } }
    else if (a === 'odWho' && O) { const L = await pickPeople(O.ppl, `「${O.n}」由誰均攤？`); if (L) { O.ppl = L; draw(); } }
    else if (a === 'feeWho' && F) { const L = await pickPeople(F.ppl, `「${F.n}」由誰均攤？`); if (L) { F.ppl = L; draw(); } }
    else if (a === 'discItems' && D) { const L = await pickItems(b, D); if (L) { D.items = L; D.auto = false; draw(); } }
    else if (a === 'addItem' || (a === 'editItem' && X)) { await editBillItem(b, X, POOL); draw(); }
    else if (a === 'addDisc' || (a === 'editDisc' && D)) { b.disc = b.disc || []; await invDiscEdit(b, D ? b.disc.indexOf(D) : -1, '品項折扣'); draw(); }
    else if (a === 'addOd' || (a === 'editOd' && O)) { await editAmtRow(b, 'odisc', O); draw(); }
    else if (a === 'addFee' || (a === 'editFee' && F)) { await editAmtRow(b, 'fees', F); draw(); } });
  sh.foot.addEventListener('click', e => { if (e.target.closest('[data-a="done"]')) sh.close(); });
}
function pickItems(b, d) {
  return new Promise(res => { let done = false; const sel = new Set(d.items || []);
    const sh = sheet({title: `「${d.n}」套用到哪些品項？`, full: true, foot: '<div class="grow ordTot" id="piT"></div><button class="btn pri" data-a="ok" style="flex:0 0 auto">確定</button>', onClose() { if (!done) res(null); }});
    const draw = () => { sh.body.innerHTML = `<div class="small muted" style="margin-bottom:.7rem">折扣 -${money(d.amt)} 會平均分到勾選的品項</div>${b.items.map(x => `<label class="mcR"><input type="checkbox" data-id="${x.id}" ${sel.has(x.id) ? 'checked' : ''}><div class="grow"><b>${esc(x.n)}</b><small>${x.q > 1 ? '×' + x.q + '・' : ''}${money(x.amt)}</small></div></label>`).join('')}`;
      $('#piT', sh.foot).innerHTML = sel.size ? `勾選 ${sel.size} 項，每項折 ${money(d.amt / sel.size)}` : '還沒勾選'; };
    draw(); sh.body.onchange = e => { const c = e.target.closest('[data-id]'); if (!c) return; if (c.checked) sel.add(c.dataset.id); else sel.delete(c.dataset.id); $('#piT', sh.foot).innerHTML = sel.size ? `勾選 ${sel.size} 項，每項折 ${money(d.amt / sel.size)}` : '還沒勾選'; };
    sh.foot.onclick = e => { if (!e.target.closest('[data-a="ok"]')) return; done = true; sh.close(); res(b.items.filter(x => sel.has(x.id)).map(x => x.id)); }; });
}
/* ---------- 品名建議：輸入品名時，從記帳區確認過的品項找最接近的 ---------- */
let NAME_IDX = null, NAME_T = 0;
function nameIndex() { if (NAME_IDX && Date.now() - NAME_T < 15000) return NAME_IDX; const M = new Map();
  const add = (n, p, t) => { n = String(n || '').trim(); if (!n || n.length > 60 || /^[-=*~_.\s]+$/.test(n)) return; const k = n.toLowerCase(), o = M.get(k) || {n, c: 0, p: '', t: ''}; o.c++; if (p !== '' && p != null && numP(p) && (!o.t || (t || '') >= o.t)) { o.p = numP(p); o.t = t || ''; } M.set(k, o); };
  (DB.acc && DB.acc.recs || []).forEach(r => { ((r.bill && r.bill.items) || []).forEach(x => add(x.n, numP(x.amt) / (x.q || 1), r.d)); (r.items || []).forEach(x => add(x.n, '', r.d)); });
  /* 只用記帳區確認過的名稱（記帳紀錄的消費明細），不再把發票、點餐、購物清單裡出現過的名稱都拿來猜 */
  NAME_IDX = [...M.values()]; NAME_T = Date.now(); return NAME_IDX; }
/* 相似度：完整包含 > 依序出現 > 共同字數；打越多字越接近 */
function nameScore(n, q) { const a = n.toLowerCase(), b = q.toLowerCase().replace(/\s+/g, ''); if (!b) return 0; if (a === b) return 0;
  const i = a.replace(/\s+/g, '').indexOf(b); if (i >= 0) return 1000 - i * 5 - (a.length - b.length);
  let j = 0; for (const ch of a) if (ch === b[j]) j++; if (j === b.length) return 600 - (a.length - b.length);
  const set = new Set(a); let hit = 0; for (const ch of new Set(b)) if (set.has(ch)) hit++; return hit >= Math.max(2, Math.ceil(new Set(b).size * .6)) ? 200 + hit * 10 - Math.abs(a.length - b.length) : 0; }
function nameSuggest(inp, onPick) { if (!inp || inp._ns) return; inp._ns = 1; const box = document.createElement('div'); box.className = 'nsBox hide'; (inp.closest('.field') || inp.parentElement).after(box);
  const draw = () => { const q = inp.value.trim(); if (q.length < 1 || document.activeElement !== inp) { box.classList.add('hide'); return; }
    const L = nameIndex().map(o => [o, nameScore(o.n, q) + Math.min(o.c, 20)]).filter(([, s]) => s > 20).sort((x, y) => y[1] - x[1]).slice(0, 6).map(([o]) => o);
    if (!L.length) { box.classList.add('hide'); return; } box.classList.remove('hide');
    box.innerHTML = `<div class="nsH">以前的品項</div>` + L.map((o, i) => `<button type="button" data-i="${i}"><span class="grow">${esc(o.n)}</span>${o.p ? `<small>${money(o.p)}</small>` : ''}${o.c > 1 ? `<em>${o.c} 次</em>` : ''}</button>`).join(''); box._L = L; };
  let tm; inp.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(draw, 120); }); inp.addEventListener('focus', draw); inp.addEventListener('blur', () => setTimeout(() => { if (!box.contains(document.activeElement)) box.classList.add('hide'); }, 250));
  box.addEventListener('pointerdown', e => e.preventDefault());
  box.addEventListener('click', async e => { const t = e.target.closest('[data-i]'); if (!t) return; const o = box._L[+t.dataset.i]; buzz(10); box.classList.add('hide');
    if (!await ask(`帶入「${o.n}」${o.p ? `（上次 ${money(o.p)}）` : ''}？`, '帶入')) { inp.focus(); return; }
    inp.value = o.n; inp.dispatchEvent(new Event('change')); if (onPick) onPick(o); buzz(15); }); }
/* ---------- AI 讀明細的品名修正記憶：改過的名稱下次再讀到時，問要不要換成改過的 ---------- */
function nameFixLearn(x, n) { if (!x || !x.ai || !n || n === x.ai) return; const F = DB.scfg.nameFix = DB.scfg.nameFix || {}; F[x.ai] = n; saveScfg(); }
function nameFixAsk(b) {
  const F = DB.scfg.nameFix || {}, L = (b.items || []).filter(x => x.ai && F[x.ai] && F[x.ai] !== x.n); if (!L.length) return Promise.resolve();
  return new Promise(res => { const on = new Set(L.map(x => x.id)); const sh = sheet({title: '✏️ 你改過這些品名', foot: '<button class="btn" data-a="no">不用</button><button class="btn pri" data-a="ok">換成改過的</button>', onClose() { res(); }});
    const draw = () => { sh.body.innerHTML = `<div class="small muted" style="margin-bottom:.6rem">勾選要換成你改過的品名：</div>${L.map(x => `<button class="nfR ${on.has(x.id) ? 'on' : ''}" data-id="${x.id}"><span class="ihCk ${on.has(x.id) ? 'on' : ''}"></span><span class="grow"><s>${esc(x.n)}</s><b>${esc(F[x.ai])}</b></span></button>`).join('')}`; };
    draw(); sh.body.onclick = e => { const t = e.target.closest('[data-id]'); if (!t) return; buzz(8); const id = t.dataset.id; on.has(id) ? on.delete(id) : on.add(id); draw(); };
    sh.foot.onclick = e => { const t = e.target.closest('[data-a]'); if (!t) return; buzz(12); if (t.dataset.a === 'ok') { L.forEach(x => { if (on.has(x.id)) x.n = F[x.ai]; }); toast(`✅ 已換成改過的名稱（${on.size} 項）`); } sh.close(); }; });
}
/* 多個備註：像購物清單一樣，一行一個，按 ＋ 多一行；存成「A，B」，明細顯示成 (A，B) */
const oSplit = v => String(v || '').split(/[，,]/).map(t => t.trim()).filter(Boolean);
const oRow = (v, last) => `<div class="oRow"><input class="oIn" value="${esc(v)}" maxlength="40" placeholder="例如 冰、少辣、薯條(大)" enterkeyhint="next"><button type="button" class="oBtn ${last ? 'add' : 'del'}" data-o="${last ? 'add' : 'del'}" aria-label="${last ? '再加一個備註' : '刪除這個備註'}">${last ? '＋' : '✕'}</button></div>`;
function oRowsHtml(v) { const L = oSplit(v); if (!L.length) L.push(''); return L.map((t, i) => oRow(t, false)).join('') + `<button type="button" class="btn sm oAdd" data-o="add">＋ 再加一個備註</button>`; }
const oRead = box => [...box.querySelectorAll('.oIn')].map(i => i.value.trim().replace(/[，,]/g, ' ')).filter(Boolean).join('，');
function oListBind(box) { const L = box.querySelector('.oList'); if (!L) return;
  L.addEventListener('click', e => { const b = e.target.closest('[data-o]'); if (!b) return; e.stopPropagation(); buzz(8);
    if (b.dataset.o === 'add') { const ad = L.querySelector('.oAdd'), ph = (L.querySelector('.oIn') || {}).placeholder; ad.insertAdjacentHTML('beforebegin', oRow('', false)); const ins = L.querySelectorAll('.oIn'); if (ph) ins[ins.length - 1].placeholder = ph; ins[ins.length - 1].focus(); }
    else { const r = b.closest('.oRow'); if (L.querySelectorAll('.oRow').length > 1) r.remove(); else r.querySelector('.oIn').value = ''; } });
  L.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList.contains('oIn') && !e.isComposing) { e.preventDefault(); const ins = [...L.querySelectorAll('.oIn')], i = ins.indexOf(e.target); if (i === ins.length - 1 && e.target.value.trim()) L.querySelector('.oAdd').click(); else if (ins[i + 1]) ins[i + 1].focus(); } }); }
function editBillItem(b, x, pool) {
  return new Promise(res => { const isNew = !x, d = x ? Object.assign({}, x) : {n: '', q: 1, amt: '', o: '', ppl: []};
    const CX = window.__carCtx && sheets.includes(window.__carCtx.sh) ? window.__carCtx : null; let mt = d.mt || (isNew && CX ? CX.mt : '') || '';
    const sh = sheet({title: isNew ? '新增品項' : '編輯品項', foot: `${isNew ? '' : '<button class="btn danger" data-a="del" style="flex:0 0 auto">刪除</button>'}<button class="btn pri" data-a="ok">${isNew ? '新增' : '儲存'}</button>`, onClose() { res(); }});
    sh.body.innerHTML = `${CX ? `<div class="crMt">${[['', '⛽ 加油'], ['maint', '🔧 保養'], ['fix', '🛠️ 維修']].map(([v, t]) => `<button data-mt="${v}" class="${mt === v ? 'on' : ''}">${t}</button>`).join('')}</div><div id="crQL"></div>` : ''}<div class="field"><label>品名</label><input id="iN" value="${esc(d.n)}" maxlength="60"${CX ? ' placeholder="輸入關鍵字，上面會推薦清單裡的品項"' : ''}></div>
      <div class="iGrid"><div class="field"><label>單價</label><input id="iU" value="${d.amt !== '' && d.q ? esc(Math.round(numP(d.amt) / d.q * 100) / 100) : ''}" inputmode="decimal" placeholder="149"></div><div class="field"><label>數量</label><input id="iQ" value="${d.q}" inputmode="decimal"></div><div class="field"><label>總額</label><input id="iA" value="${esc(d.amt)}" inputmode="decimal" placeholder="298"></div></div>
      <div class="field"><label>規格／備註<span class="muted small">（一行一個，按 ＋ 加下一個）</span></label><div class="oList" id="iOL">${oRowsHtml(d.o)}</div></div>
      <div class="field"><label>${pool ? '誰的（選填）' : '誰付（選好幾個人＝平均分攤）'}</label><div class="whoRow pplGrid">${DB.mcfg.people.map(u => `<button data-id="${u.id}" class="${(d.ppl || []).includes(u.id) ? 'on' : ''}"><span>${esc(u.icon)}</span>${esc(u.name)}</button>`).join('')}</div></div>`;
    const r2 = v => Math.round(v * 100) / 100, iU = $('#iU', sh.body), iQ = $('#iQ', sh.body), iA = $('#iA', sh.body);
    nameSuggest($('#iN', sh.body), o => { if (o.p && iU.value.trim() === '' && iA.value.trim() === '') { iU.value = o.p; iA.value = r2(o.p * (numP(iQ.value) || 1)); } });
    sh.body.addEventListener('input', e => { const q = numP(iQ.value) || 1; if (e.target === iU || e.target === iQ) { if (iU.value.trim() !== '') iA.value = r2(numP(iU.value) * q); } else if (e.target === iA) { if (iA.value.trim() !== '') iU.value = r2(numP(iA.value) / q); } });
    const qlDraw = () => { const box = $('#crQL', sh.body); if (!box) return; if (!mt) { box.innerHTML = ''; return; } const L = carItemsOf(CX.k, mt), kw = $('#iN', sh.body).value.trim(), F = kw ? L.filter(y => y.n.includes(kw) || kw.includes(y.n)) : L;
      box.innerHTML = `<div class="crQH"><b>${CAR_T[mt][0]} ${CAR_K[CX.k][0]}${CAR_T[mt][1]}清單</b><button class="btn sm" data-a="qlEd">✎ 編輯清單</button></div><div class="crQ">${F.map(y => `<button data-qn="${esc(y.id)}" class="${y.n === kw ? 'on' : ''}"><b>${esc(y.n)}</b><small>${+y.p ? money(y.p) : '—'}</small></button>`).join('')}</div>${kw && !L.some(y => y.n === kw) ? `<div class="small muted crQN">清單裡還沒有「${esc(kw)}」，按${isNew ? '新增' : '儲存'}後會自動加進${CAR_T[mt][1]}清單</div>` : ''}`; };
    const phSet = () => { if (!CX) return; const ph = {'': '例如 加滿、自助加油、會員折扣', maint: '例如 5W-40 全合成、原廠濾芯', fix: '例如 前輪、更換零件、工資'}[mt]; sh.body.querySelectorAll('#iOL .oIn').forEach(i => { i.placeholder = ph; }); };
    if (CX) { qlDraw(); phSet(); $('#iN', sh.body).addEventListener('input', qlDraw); }
    oListBind(sh.body); const ws = new Set(d.ppl || []); sh.body.onclick = async e => { if (CX) { const m = e.target.closest('[data-mt]'), q = e.target.closest('[data-qn]'), qe = e.target.closest('[data-a="qlEd"]');
        if (m) { buzz(8); mt = m.dataset.mt; sh.body.querySelectorAll('[data-mt]').forEach(b => b.classList.toggle('on', b.dataset.mt === mt)); qlDraw(); phSet(); return; }
        if (q) { buzz(8); const y = carItemsOf(CX.k, mt).find(z => z.id === q.dataset.qn); if (y) { $('#iN', sh.body).value = y.n; iQ.value = iQ.value || 1; if (+y.p) { iU.value = y.p; iA.value = r2(y.p * (numP(iQ.value) || 1)); } qlDraw(); } return; }
        if (qe) { buzz(8); await carItemsManage(CX.k, mt); qlDraw(); return; } }
      const t = e.target.closest('[data-id]'); if (!t) return; buzz(8); if (ws.has(t.dataset.id)) ws.delete(t.dataset.id); else ws.add(t.dataset.id); t.classList.toggle('on', ws.has(t.dataset.id)); };
    sh.foot.onclick = async e => { const t = e.target.closest('[data-a]'); if (!t) return;
      if (t.dataset.a === 'del') { if (!await ask(`要刪除「${x.n}」嗎？`, '刪除', true)) return; b.items.splice(b.items.indexOf(x), 1); b.disc.forEach(dd => { dd.items = (dd.items || []).filter(id => id !== x.id); }); sh.close(); return; }
      const n = $('#iN', sh.body).value.trim(); if (!n) { toast('請輸入品名'); return; }
      const o = {n, q: Math.max(1, numP($('#iQ', sh.body).value) || 1), amt: numP($('#iA', sh.body).value), o: oRead(sh.body), ppl: pOrder([...ws])};
      if (CX) { if (mt) { o.mt = mt; carItemLearn(CX.k, mt, n, o.amt / o.q); } else if (x) delete x.mt; }
      if (isNew) b.items.push(Object.assign({id: 'x' + uid()}, o)); else { nameFixLearn(x, n); if (x.pw && (x.ppl || []).join() !== o.ppl.join()) delete x.pw; Object.assign(x, o); } sh.close(); }; });
}
/* 組合價／打折的折扣金額跟著品項變動重算 */
const odBase = b => (b.items || []).reduce((t, x) => t + numP(x.amt), 0) - (b.disc || []).reduce((t, d) => t + numP(d.amt), 0);
function odCalc(b, kind, val) { const base = odBase(b), v = +val || 0; if (kind === 'bundle') return Math.max(0, Math.round((base - v) * 100) / 100); if (kind === 'pct') { const r = v > 10 ? v / 10 : v; return r > 0 && r < 10 ? Math.round(base * (1 - r / 10) * 100) / 100 : 0; } return Math.abs(v); }
function discSync(b) { (b.disc || []).forEach(d => { if (d.kind && d.kind !== 'amt') d.amt = discCalc(b, d); }); (b.odisc || []).forEach(d => { if (d.kind && d.kind !== 'amt') d.amt = odCalc(b, d.kind, d.val); }); }
function editAmtRow(b, key, r) {
  const L = b[key] = b[key] || [], isNew = !r, presets = key === 'fees' ? DB.scfg.fees : key === 'odisc' ? DB.scfg.odisc : [], title = {disc: '品項折扣', odisc: '整單折扣・優惠券', fees: '費用'}[key];
  const isOd = key === 'odisc', OD_L = {amt: '折扣金額（折掉多少，填正數）', bundle: '組合價格（整單合起來賣多少）', pct: '打幾折'}, OD_H = {amt: '例如 50', bundle: '例如 199', pct: '例如 9 或 8.5（9 折、85 折）'};
  return new Promise(res => { const d = r ? Object.assign({}, r) : {n: presets[0] || '', amt: ''}; let kind = d.kind || 'amt'; const oldAmt = r ? numP(r.amt) : 0;
    if (d.kind && d.kind !== 'amt') d.amt = d.val;
    const sh = sheet({title: (isNew ? '新增' : '編輯') + title, foot: `${isNew ? '' : '<button class="btn danger" data-a="del" style="flex:0 0 auto">刪除</button>'}<button class="btn pri" data-a="ok">${isNew ? '新增' : '儲存'}</button>`, onClose() { res(); }});
    const canP = key !== 'disc', draw = () => { const nv = $('#aN', sh.body) ? $('#aN', sh.body).value : d.n, av = $('#aA', sh.body) ? $('#aA', sh.body).value : d.amt;
      sh.body.innerHTML = `${canP ? `<div class="lbl">常用名稱<span class="muted small">（長按可刪除）</span></div><div class="whoRow presetRow" style="margin-bottom:.7rem">${presets.map((p, i) => `<button data-p="${esc(p)}" data-i="${i}" class="${p === nv ? 'on' : ''}">${esc(p)}</button>`).join('')}<button class="add" data-a="addP">＋ 自訂名稱</button></div>` : ''}<div class="field"><label>名稱</label><input id="aN" value="${esc(nv)}" maxlength="60"></div>${canP ? `<label class="row small" style="gap:.4rem;margin:-.3rem 0 .7rem;color:var(--text-2)"><input type="checkbox" id="aKeep" style="width:auto" checked>沒有在常用名稱裡的，自動加進去</label>` : ''}${isOd ? `<div class="lbl">折扣方式</div><div class="dkSeg">${Object.entries(DK).map(([kk, t]) => `<button data-k="${kk}" class="${kk === kind ? 'on' : ''}">${t}</button>`).join('')}</div>` : ''}<div class="field"><label id="aL">${isOd ? OD_L[kind] : '金額' + (key === 'fees' ? '' : '（折掉多少，填正數）')}</label><input id="aA" value="${esc(av)}" inputmode="decimal" ${isOd ? `placeholder="${OD_H[kind]}"` : ''}></div>${isOd ? '<div class="dkRes" id="aR"></div>' : ''}`; odUpd(); };
    const odUpd = () => { if (!isOd) return; const v = parseFloat(String($('#aA', sh.body).value).replace(/[^\d.]/g, '')) || 0, base = odBase(b);
      $('#aR', sh.body).innerHTML = kind === 'amt' ? (v ? `折扣 <b>-${money(v)}</b>` : '　') : !v ? `整單品項合計 ${money(base)}（扣掉品項折扣後）` : `整單 ${money(base)} → ${kind === 'bundle' ? '組合價 ' + money(v) : discLabel({kind, val: v})}，折扣 <b>-${money(odCalc(b, kind, v))}</b>`; };
    draw(); sh.body.addEventListener('input', odUpd);
    sh.body.addEventListener('click', async e => { const kb = e.target.closest('[data-k]'); if (kb) { buzz(8); kind = kb.dataset.k; draw(); return; } const t = e.target.closest('[data-p],[data-a="addP"]'); if (!t) return; buzz(8);
      if (t.dataset.a === 'addP') { const v = ((await askText('自訂名稱', '', '例如：福利扣點、會員折扣')) || '').trim(); if (!v) return; if (!presets.includes(v)) { presets.push(v); saveScfg(); } $('#aN', sh.body).value = v; draw(); return; }
      $('#aN', sh.body).value = t.dataset.p; draw(); });
    let lpT = null; sh.body.addEventListener('pointerdown', e => { const t = e.target.closest('[data-p]'); if (!t) return; lpT = setTimeout(async () => { lpT = null; buzz(30); if (!await ask(`從常用名稱刪除「${t.dataset.p}」？`, '刪除', true)) return; presets.splice(+t.dataset.i, 1); saveScfg(); draw(); }, 600); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => sh.body.addEventListener(ev, () => { clearTimeout(lpT); }));
    sh.foot.onclick = async e => { const t = e.target.closest('[data-a]'); if (!t) return;
      if (t.dataset.a === 'del') { L.splice(L.indexOf(r), 1); sh.close(); return; }
      const n = $('#aN', sh.body).value.trim(), raw = Math.abs(numP($('#aA', sh.body).value)), amt = isOd ? odCalc(b, kind, raw) : raw; if (!n || !raw) { toast('請輸入名稱和' + (isOd ? OD_L[kind].replace(/（.*/, '') : '金額')); return; } if (!amt) { toast(kind === 'pct' ? '折數要在 0～10 之間，例如 9 或 8.5' : '組合價要比整單合計低'); return; }
      const kx = isOd ? (kind === 'amt' ? {kind: undefined, val: undefined} : {kind, val: raw}) : {};
      if (canP && $('#aKeep', sh.body) && $('#aKeep', sh.body).checked && !presets.includes(n)) { presets.push(n); saveScfg(); }
      if (isNew) L.push(Object.assign({id: key[0] + uid(), n, amt}, kx, key === 'disc' ? {items: []} : {ppl: []})); else Object.assign(r, {n, amt}, kx);
      if (key === 'odisc' && !b.no && /福利|點數|扣點/.test(n)) ptFix(b, oldAmt);
      sh.close(); }; });
}

/* 福利扣點：明細上的「消費金額」通常還沒扣點數 → 差額剛好等於扣點時，自動把實付金額改成扣完的 */
function ptFix(b, oldAmt, quiet) {
  if (b.total === '' || b.total == null) return; const c = billCalc(b), pts = (b.odisc || []).filter(d => /福利|點數|扣點/.test(d.n)).reduce((s, d) => s + numP(d.amt), 0);
  const delta = Math.round((numP(b.total) - c.computed) * 100) / 100;
  if (delta && (Math.abs(delta - pts) < 0.01 || Math.abs(delta - (pts - oldAmt)) < 0.01)) { b.total = Math.round(c.computed * 100) / 100; if (!quiet) toast('已把實付金額改成扣完福利扣點的 ' + money(b.total)); return true; }
}
/* ---------- 匯出（點餐模板二的格式） ---------- */
/* 品項折扣說明：「組合優惠(A＋B)：組合價 $49，原價 $60，折 -$11」；只列有套用到 ids 品項的 */
function discNoteLines(b, ids) { const its = b.items || [];
  return (b.disc || []).filter(d => (d.items || []).some(i => !ids || ids.includes(i)) && +d.amt).map(d => { const L = its.filter(x => (d.items || []).includes(x.id));
    return `${d.n}(${L.map(x => tn(x.n)).join('+')})：${discHow(d)}`; }); }
/* 折扣方式寫清楚：組合價 NT$ 49、8折、折 NT$ 10 */
const discHow = d => d.kind === 'bundle' ? `組合價 ${ntd(d.val)}` : d.kind === 'pct' ? `${d.val > 10 ? d.val / 10 : d.val}折(折 ${ntd(d.amt)})` : `折 ${ntd(d.amt)}`;
/* 備註裡的括號一律用半形，括號旁不留空白 */
const noteParen = s => String(s).replace(/（/g, '(').replace(/）/g, ')').replace(/[ \t\u3000]+\(/g, '(').replace(/\([ \t\u3000]+/g, '(').replace(/[ \t\u3000]+\)/g, ')');
/* 這個人分到這個品項的幾成（一起吃自訂金額時照金額比例） */
const pFrac = (x, id) => { const ids = x.ppl || [], W = x.pw, sw = W ? ids.reduce((s, k) => s + (+W[k] || 0), 0) : 0; return sw ? (+W[id] || 0) / sw : 1 / (ids.length || 1); };
function billBlock(b) {
  const c = billCalc(b), out = [billStore(b) + (b.way && !/實體/.test(b.way) ? '(' + b.way + ')' : '') + (b.time ? ' ' + b.time : '')], ids = pOrder(Object.keys(c.per));
  ids.forEach(id => { out.push(mWho(id).name + '：'); const mine = b.items.filter(x => (x.ppl || []).includes(id));
    mine.forEach(x => { const unit = numP(x.amt) / (x.q || 1); out.push(`${tn(x.n)}${x.o ? '(' + x.o + ')' : ''}[${ntd(unit)}]×${fq((x.q || 1) * pFrac(x, id))}${x.u || ''}`); });   /* 品項顯示原價，折扣寫在下面 */
    discNoteLines(b, mine.map(x => x.id)).forEach(t => out.push(t));
    (b.odisc || []).filter(d => (d.ppl || []).includes(id)).forEach(d => out.push(`${d.n}：-${ntd(d.amt / d.ppl.length)}`));
    (b.fees || []).filter(d => (d.ppl || []).includes(id)).forEach(d => out.push(`${d.n}：${ntd(d.amt / d.ppl.length)}`));
    out.push(`小計：${ntd(c.per[id])}`); });
  if (c.unassigned) out.push(`(還沒分配：${ntd(c.unassigned)})`);
  out.push(`合計：${ntd(c.computed)}`); return out.map(noteParen);
}
function openShopExport(k, bid) {
  const bs = dayBills(k); if (!bs.length) { toast('這天沒有消費明細'); return; } let sel = bid || 'all';
  const sh = sheet({title: '📤 匯出購物分帳', full: true, foot: '<button class="btn" data-a="xlsx">📊 匯出 Excel</button><button class="btn pri" data-a="copy">📋 複製文字</button>'});
  const pick = () => sel === 'all' ? bs : bs.filter(b => b.id === sel);
  const text = () => { const L = pick(), out = [dayLabel(k)]; L.forEach((b, i) => { out.push(...billBlock(b)); if (i < L.length - 1) out.push(''); });
    if (L.length > 1) { const per = {}; L.forEach(b => { const c = billCalc(b); Object.keys(c.per).forEach(id => { per[id] = (per[id] || 0) + c.per[id]; }); }); out.push('', '每人總計：', ...pOrder(Object.keys(per)).map(id => `${mWho(id).name}：${ntd(per[id])}`), `全部合計：${ntd(L.reduce((s, b) => s + billCalc(b).computed, 0))}`); }
    return out.join('\n').replace(/（/g, '(').replace(/）/g, ')'); };
  const draw = () => { sh.body.innerHTML = `<div class="lbl">要匯出哪一筆</div><div class="whoRow" style="margin-bottom:.7rem"><button data-s="all" class="${sel === 'all' ? 'on' : ''}">📅 整天全部</button>${bs.map(b => `<button data-s="${b.id}" class="${sel === b.id ? 'on' : ''}">🧾 ${esc((billStore(b) || '明細').slice(0, 10))}${b.time ? ' ' + esc(b.time) : ''}</button>`).join('')}</div>
      <div class="lbl">統整文字（可以直接複製貼到 LINE）</div><textarea id="exT" class="exT" rows="14">${esc(text())}</textarea>`; };
  draw(); sh.body.addEventListener('click', e => { const t = e.target.closest('[data-s]'); if (t) { sel = t.dataset.s; draw(); } });
  sh.foot.addEventListener('click', async e => { const t = e.target.closest('[data-a]'); if (!t) return;
    if (t.dataset.a === 'copy') copyText($('#exT', sh.body).value);
    else { try { const L = pick(), nm = `購物分帳_${k.replace(/-/g, '')}${sel === 'all' ? '' : '_' + (billStore(L[0]) || '明細').replace(/[\\/:*?"<>|\s]+/g, '')}.xlsx`; const p = await saveFile(nm, shopXlsx(k, L)); toast(IS_APP ? '已匯出到「下載」資料夾：' + p : '已下載 ' + nm, 4000); } catch (er) { toast('❌ 匯出失敗：' + er.message, 4000); } } });
}
function shopXlsx(k, L) {
  const rows = [[{v: '日日帳本 購物分帳　' + dayLabel(k), s: 2}], [], ['日期', '店家', '品項', '規格', '數量', '金額', '折扣', '實付', '誰付'].map(v => ({v, s: 1}))], per = {};
  L.forEach(b => { const c = billCalc(b), nm = billStore(b);
    b.items.forEach(x => { const dsc = c.itemDisc[x.id] || 0; rows.push([k, nm, x.n, x.o || '', x.q || 1, numP(x.amt), dsc ? -Math.round(dsc * 100) / 100 : '', Math.round((numP(x.amt) - dsc) * 100) / 100, pplNames(x.ppl) + ((x.ppl || []).length > 1 ? '（平均分攤）' : '') || '未指定']); });
    (b.odisc || []).forEach(d => rows.push([k, nm, d.n, '整單折扣', '', '', -numP(d.amt), -numP(d.amt), pplNames(d.ppl) || '未指定']));
    (b.fees || []).forEach(d => rows.push([k, nm, d.n, '費用', '', numP(d.amt), '', numP(d.amt), pplNames(d.ppl) || '未指定']));
    rows.push(['', nm, {v: '合計', s: 1}, '', '', '', '', {v: Math.round(c.computed * 100) / 100, s: 1}, '']);
    Object.keys(c.per).forEach(id => { per[id] = (per[id] || 0) + c.per[id]; }); });
  rows.push([], [{v: '每人要付', s: 1}]); pOrder(Object.keys(per)).forEach(id => rows.push([mWho(id).name, Math.round(per[id] * 100) / 100]));
  rows.push([], [{v: '統整文字', s: 1}]); L.forEach(b => billBlock(b).forEach(t => rows.push([t])));
  return xlsxBook(rows, [12, 20, 26, 14, 7, 9, 9, 9, 18], '購物分帳');
}
/* 通用 .xlsx 產生（手寫 OOXML + 不壓縮 zip） */
function xlsxBook(rows, widths, name) {
  const X = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'), col = i => String.fromCharCode(65 + i);
  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.map((r, i) => `<row r="${i + 1}">${r.map((c, j) => { const o = c && typeof c === 'object' ? c : {v: c}, ref = col(j) + (i + 1), st = o.s ? ` s="${o.s}"` : '';
    return o.v === '' || o.v == null ? '' : typeof o.v === 'number' ? `<c r="${ref}"${st}><v>${o.v}</v></c>` : `<c r="${ref}" t="inlineStr"${st}><is><t xml:space="preserve">${X(o.v)}</t></is></c>`; }).join('')}</row>`).join('')}</sheetData></worksheet>`;
  return zipStore([
    {name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'},
    {name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'},
    {name: 'xl/workbook.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${X(name)}" sheetId="1" r:id="rId1"/></sheets></workbook>`},
    {name: 'xl/_rels/workbook.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'},
    {name: 'xl/styles.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="3"><font><sz val="11"/><name val="Microsoft JhengHei"/></font><font><b/><sz val="11"/><name val="Microsoft JhengHei"/></font><font><b/><sz val="14"/><name val="Microsoft JhengHei"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEBDFC8"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'},
    {name: 'xl/worksheets/sheet1.xml', data: sheetXml}]);
}

/* ---------- 搜尋 ---------- */
function openShopSearch() {
  let q = ''; const sh = sheet({title: '🔍 搜尋消費紀錄', full: true});
  sh.body.innerHTML = `<div class="searchBox" style="margin-bottom:.8rem"><input id="ssQ" type="search" placeholder="輸入店名或商品，例如：全聯、衛生紙"></div><div id="ssR"></div>`;
  const draw = () => { const by = {};
    Object.keys(DB.bills).sort().reverse().forEach(k => DB.bills[k].forEach(b => { const nm = billStore(b) || '未選店家', hitItems = q ? b.items.filter(x => x.n.toLowerCase().includes(q)) : []; if (q && !nm.toLowerCase().includes(q) && !hitItems.length) return;
      const key = b.place || 'n:' + nm; (by[key] = by[key] || {nm, rows: []}).rows.push({k, b, hitItems}); }));
    const G = Object.values(by);
    $('#ssR', sh.body).innerHTML = G.length ? G.map(g => `<div class="srS"><div class="srH"><b class="grow">🏪 ${esc(g.nm)}</b><span class="muted">${g.rows.length} 筆 · ${money(g.rows.reduce((s, r) => s + billCalc(r.b).computed, 0))}</span></div>${g.rows.map(r => { const c = billCalc(r.b), ids = pOrder(Object.keys(c.per));
        return `<button class="srD" data-k="${r.k}" data-id="${r.b.id}"><div class="row"><b class="grow">${dayLabel(r.k)}${r.b.time ? ' ' + esc(r.b.time) : ''}</b><span class="srA">${money(c.computed)}</span></div>${(r.hitItems.length ? r.hitItems : r.b.items.slice(0, 3)).map(x => `<div class="srL">${esc(x.n)}${x.q > 1 ? '×' + x.q : ''} ${money(x.amt)}${(x.ppl || []).length ? '・' + esc(pplNames(x.ppl)) : ''}</div>`).join('')}${ids.length ? `<div class="srL muted">${ids.map(id => esc(mWho(id).name) + ' ' + money(c.per[id])).join('・')}</div>` : ''}</button>`; }).join('')}</div>`).join('')
      : `<div class="empty">${Object.keys(DB.bills).length ? '找不到符合的店家或商品' : '還沒有任何消費紀錄'}</div>`; };
  draw(); $('#ssQ', sh.body).oninput = debounce(e => { q = e.target.value.trim().toLowerCase(); draw(); }, 200);
  sh.body.addEventListener('click', e => { const t = e.target.closest('[data-k]'); if (!t) return; sh.close(); gotoBill(t.dataset.k, t.dataset.id); });
}

/* ---------- 設定 ---------- */
function openShopSettings() {
  const sh = sheet({title: '🧾 分帳明細設定', full: true, onClose() { if (curTab === 'Shop') renderShop(); }});
  const list = (key, title, tip) => `<div class="msSec"><div class="msH"><b class="grow">${title}</b><button class="btn sm" data-a="add" data-k="${key}">＋ 新增</button></div><div class="small muted" style="margin:-.2rem 0 .5rem">${tip}</div><div class="msL" data-k="${key}">${DB.scfg[key].map((n, i) => `<div class="msR" data-i="${i}"><span class="grip"></span><b class="grow">${esc(n)}</b><button class="btn sm" data-a="ren">✎</button><button class="ic" data-a="del" style="color:var(--danger)" aria-label="刪除">🗑</button></div>`).join('')}</div></div>`;
  const draw = () => { const n = Object.values(DB.bills).reduce((s, L) => s + L.length, 0);
    sh.body.innerHTML = `<div class="msSec"><div class="msH"><b class="grow">人名</b><button class="btn sm" data-a="addP">＋ 新增</button></div><div class="small muted" style="margin:-.2rem 0 .5rem">和點餐共用同一份人名，按住 ☰ 拖曳排序</div>
        <div class="msL" data-k="people">${DB.mcfg.people.map(u => `<div class="msR" data-id="${u.id}"><span class="grip"></span><span class="msI">${esc(u.icon)}</span><b class="grow">${esc(u.name)}</b><button class="btn sm" data-a="editP">✎ 編輯</button></div>`).join('')}</div></div>
      <div class="msSec"><div class="msH"><b class="grow">小數點處理</b></div><div class="small muted" style="margin:-.2rem 0 .6rem">分到的金額有小數時，每個人各自怎麼算（例如 $144.5 進位成 $145、捨去成 $144）</div>
        ${DB.mcfg.people.map(u => { const m = (DB.scfg.round || {})[u.id] || ''; return `<div class="rdR"><b><span class="msI">${esc(u.icon)}</span>${esc(u.name)}</b><div class="seg rdSeg">${[['', '保留小數'], ['up', '無條件進位'], ['down', '無條件捨去'], ['round', '四捨五入']].map(([k, t]) => `<button data-rd="${u.id}" data-m="${k}" class="${m === k ? 'on' : ''}">${t}</button>`).join('')}</div></div>`; }).join('')}</div>
      <div class="msSec"><button class="setR" data-a="wayMng" style="width:100%;text-align:left"><div class="t"><b>消費方式</b><small>現場消費、Foodpanda、Uber Eats…</small></div><span class="chev">›</span></button></div>${list('fees', '費用名稱', '新增費用時可以一鍵選，例如平台費、外送服務費、包材費')}${list('odisc', '整單折扣名稱', '例如優惠券、整單折扣')}
`;
    $$('.msL', sh.body).forEach(l => sortable(l, {item: '.msR', handle: '.grip', scroller: sh.body, onSort(from, to) { const k = l.dataset.k; moveItem(k === 'people' ? DB.mcfg.people : DB.scfg[k], from, to); k === 'people' ? saveMcfg() : saveScfg(); draw(); }})); };
  draw();
  sh.body.addEventListener('click', e => { const r = e.target.closest('[data-rd]'); if (!r) return; buzz(10); DB.scfg.round = DB.scfg.round || {}; if (r.dataset.m) DB.scfg.round[r.dataset.rd] = r.dataset.m; else delete DB.scfg.round[r.dataset.rd]; saveScfg(); draw(); });
  sh.body.addEventListener('click', async e => { const t = e.target.closest('[data-a]'); if (!t) return; const a = t.dataset.a, row = t.closest('.msR'), k = (t.closest('.msL') || t).dataset.k;
    if (a === 'wayMng') { await wayManage(); draw(); return; }
    if (a === 'addP') editMealCfg('people', null, draw); else if (a === 'editP') editMealCfg('people', DB.mcfg.people.find(u => u.id === row.dataset.id), draw);
    else if (a === 'add') { const v = ((await askText('名稱', '')) || '').trim(); if (v) { DB.scfg[k].push(v); saveScfg(); draw(); } }
    else if (a === 'ren') { const i = +row.dataset.i, v = ((await askText('名稱', DB.scfg[k][i])) || '').trim(); if (v) { DB.scfg[k][i] = v; saveScfg(); draw(); } }
    else if (a === 'del') { DB.scfg[k].splice(+row.dataset.i, 1); saveScfg(); draw(); }
    else if (a === 'wipe') { if (!await ask('確定要清除「所有」消費紀錄嗎？這個動作無法復原。', '全部清除', true)) return; DB.bills = {}; saveBills(); draw(); } });
}
