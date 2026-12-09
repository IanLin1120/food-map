/* ================= 車輛管理：里程、油耗、保養、維修、花費（資料存在 DB.acc.cars，紀錄就是記帳裡連結車輛的那幾筆） ================= */
const CAR_K = {moto: ['機車', '🛵'], car: ['汽車', '🚗']};
const CAR_T = {fuel: ['⛽', '加油'], maint: ['🔧', '保養'], fix: ['🛠️', '維修']};
const CAR_FUEL = ['92', '95', '98', '柴油'];
const CAR_PARTS0 = {
  moto: [['機油', '🛢️', 1000, 0], ['齒輪油', '⚙️', 2000, 0], ['空氣濾芯', '🌀', 5000, 0], ['火星塞', '⚡', 10000, 0], ['輪胎(前)', '🛞', 8000, 0], ['輪胎(後)', '🛞', 8000, 0], ['煞車皮(前)', '🛑', 10000, 0], ['煞車皮(後)', '🛑', 10000, 0], ['皮帶', '➰', 20000, 0], ['普利珠', '⚪', 20000, 0], ['電瓶', '🔋', 0, 18]],
  car: [['機油', '🛢️', 5000, 6], ['機油芯', '🧴', 10000, 0], ['空氣濾芯', '🌀', 20000, 0], ['冷氣濾網', '❄️', 20000, 12], ['煞車油', '🛑', 40000, 24], ['變速箱油', '⚙️', 40000, 0], ['輪胎', '🛞', 40000, 0], ['雨刷', '🌧️', 0, 12], ['電瓶', '🔋', 0, 24]]};
const CAR_ITEMS0 = {
  moto: {maint: [['機油', 300], ['齒輪油', 100], ['空氣濾芯', 250], ['火星塞', 200], ['煞車皮(前)', 400], ['煞車皮(後)', 400], ['皮帶', 900], ['普利珠', 400], ['輪胎(前)', 1200], ['輪胎(後)', 1300], ['電瓶', 1200], ['汽油精', 100]],
    fix: [['噴油嘴清潔', 600], ['汽缸頭清潔', 800], ['節流閥清潔', 300], ['煞車油更換', 300], ['燈泡', 150], ['碼錶線', 200]]},
  car: {maint: [['機油', 1500], ['機油芯', 300], ['空氣濾芯', 600], ['冷氣濾網', 500], ['煞車油', 1000], ['變速箱油', 2500], ['雨刷', 600], ['輪胎', 3000], ['電瓶', 3000], ['水箱精', 800]],
    fix: [['煞車皮', 2000], ['鈑金烤漆', 3000], ['冷氣維修', 3000], ['避震器', 5000], ['燈泡', 300]]}};
function carDB() { const A = DB.acc; if (!A.cars) A.cars = {list: [], cur: '', items: {}}; const C = A.cars; C.items = C.items || {};
  ['moto', 'car'].forEach(k => { C.items[k] = C.items[k] || {}; ['maint', 'fix'].forEach(m => { if (!C.items[k][m]) C.items[k][m] = CAR_ITEMS0[k][m].map(([n, p]) => ({id: 'ci' + uid(), n, p})); }); }); return C; }
const carList = () => (DB.acc && DB.acc.cars && DB.acc.cars.list) || [];
const carGet = id => carList().find(c => c.id === id) || null;
const carCur = () => (DB.acc && DB.acc.cars && carGet(DB.acc.cars.cur)) || carList()[0] || null;
const carItemsOf = (k, m) => carDB().items[k === 'car' ? 'car' : 'moto'][m === 'fix' ? 'fix' : 'maint'];
const carRecs = c => DB.acc.recs.filter(r => r.car && r.car.id === c.id).sort((a, b) => (b.d + (b.t || '')).localeCompare(a.d + (a.t || '')));
const carItemNames = r => ((r.bill && r.bill.items) || []).concat(r.bill ? [] : (r.items || [])).map(x => String(x.n || ''));
const carNum = v => Math.round(+v || 0).toLocaleString('en-US');
const carKm = v => Math.round(v * 1000) / 1000;
/* 記帳裡的加油明細：公升數、油品 */
function carFuelOf(r) { const L = ((r.bill && r.bill.items) || r.items || []).filter(x => x.u === 'L' || FUEL.test(String(x.n || '')) && !/機油|油精|潤滑/.test(String(x.n || ''))); if (!L.length) return null;
  const q = L.reduce((s, x) => s + (+x.q || 0), 0), f = (String(L[0].n).match(/92|95|98|柴油/) || [''])[0]; return {L: Math.round(q * 1000) / 1000, f, n: L[0].n}; }
/* 這筆記帳像不像車子的花費：加油 / 保養 / 維修 */
function carGuess(r) { const items = (r.bill && r.bill.items) || [], c = typeof accCat === 'function' && r.cat ? accCat(r) : {n: ''}, P = typeof catFind === 'function' && r.cat ? (catFind(r.type || 'out', r.cat).p || {}) : {}, nm = `${c.n || ''} ${P.n || ''} ${r.payee || ''}`;
  if (items.some(x => x.mt === 'fix')) return 'fix'; if (items.some(x => x.mt === 'maint')) return 'maint';
  if (carFuelOf(r) || /加油|油錢|油資|汽油|中油|台塑石油|全國加油/.test(nm)) return 'fuel'; if (/保養/.test(nm)) return 'maint'; if (/維修|修車|機車行|車行|輪胎行/.test(nm)) return 'fix'; return ''; }
/* 油耗：每次加滿，用「這次和上次的里程差 ÷ 這次加的公升數」 */
function carEco(c) { const F = carRecs(c).filter(r => r.car.k === 'fuel' && +r.car.odo > 0 && +r.car.L > 0).sort((a, b) => (+a.car.odo) - (+b.car.odo)), P = [];
  for (let i = 1; i < F.length; i++) { const km = (+F[i].car.odo) - (+F[i - 1].car.odo); if (km > 0) P.push({r: F[i], km, L: +F[i].car.L, eco: km / (+F[i].car.L), cost: +F[i].amt}); }
  const km = P.reduce((s, x) => s + x.km, 0), L = P.reduce((s, x) => s + x.L, 0), cost = P.reduce((s, x) => s + x.cost, 0);
  return {P, F, avg: L ? km / L : 0, last: P.length ? P[P.length - 1].eco : 0, perKm: km ? cost / km : 0, km}; }
/* 零件：上次在哪個里程、哪天換的，還剩多少 */
function carPartLast(c, p) { const R = carRecs(c).filter(r => r.car.k !== 'fuel' && carItemNames(r).some(n => n.includes(p.n) || p.n.includes(n) && n.length >= 2));
  const r = R[0]; return r ? {odo: +r.car.odo || 0, d: r.d, r, all: R} : {odo: +c.odo0 || 0, d: c.created || '', r: null, all: []}; }
function carPartState(c, p) { const L = carPartLast(c, p), used = Math.max(0, (+c.odo || 0) - L.odo), kmLeft = p.km ? p.km - used : null;
  const moUsed = L.d ? (Date.now() - ymdDate(L.d).getTime()) / (864e5 * 30.44) : 0, moLeft = p.mo ? p.mo - moUsed : null;
  const pct = Math.max(0, Math.min(1, Math.min(p.km ? kmLeft / p.km : 1, p.mo ? moLeft / p.mo : 1)));
  const txt = kmLeft != null && (moLeft == null || kmLeft / p.km <= moLeft / p.mo) ? (kmLeft >= 0 ? `剩 ${carNum(kmLeft)} 公里` : `超過 ${carNum(-kmLeft)} 公里`) : moLeft != null ? (moLeft >= 0 ? `剩 ${moLeft >= 1 ? Math.floor(moLeft) + ' 個月' : Math.max(0, Math.round(moLeft * 30)) + ' 天'}` : `超過 ${Math.ceil(-moLeft)} 個月`) : '';
  return {L, pct, txt, over: (kmLeft != null && kmLeft < 0) || (moLeft != null && moLeft < 0), soon: pct < .25}; }
const carDays = d => d ? Math.ceil((ymdDate(d).getTime() - ymdDate(ymd(new Date())).getTime()) / 864e5) : null;
const carIco = c => c.icon || CAR_K[c.k][1];
function carNew(k) { const c = {id: 'car' + uid(), k: k || 'moto', n: '', plate: '', icon: '', odo: 0, odo0: 0, odoD: ymd(new Date()), fuel: '95', created: ymd(new Date()), dates: {}, parts: CAR_PARTS0[k || 'moto'].map(([n, i, km, mo]) => ({id: 'cp' + uid(), n, i, km, mo}))}; return c; }

/* ---------- 新增・編輯車輛 ---------- */
function carEdit(c0, kind) { return new Promise(res => { const isNew = !c0, c = c0 ? JSON.parse(JSON.stringify(c0)) : carNew(kind || 'moto');
  const sh = sheet({title: isNew ? '🚗 新增車輛' : '⚙️ 車輛設定', full: true, foot: `${isNew ? '' : '<button class="btn danger" data-a="del" style="flex:0 0 auto">刪除</button>'}<button class="btn pri" data-a="ok">${isNew ? '新增車輛' : '儲存'}</button>`, onClose() { res(null); }});
  const read = () => { const g = id => $('#' + id, sh.body); if (g('crN')) c.n = g('crN').value.trim(); if (g('crP')) c.plate = g('crP').value.trim().toUpperCase(); if (g('crO')) { const v = Math.round(numP(g('crO').value)); if (v >= 0) { if (isNew) c.odo0 = v; if (v !== +c.odo) { c.odo = v; c.odoD = ymd(new Date()); } } } };
  const draw = () => { sh.body.innerHTML = `<div class="crKind">${Object.entries(CAR_K).map(([k, [n, i]]) => `<button data-k="${k}" class="${c.k === k ? 'on' : ''}"><i>${i}</i><b>${n}</b></button>`).join('')}</div>
      <div class="field"><label>名稱</label><input id="crN" value="${esc(c.n)}" placeholder="${c.k === 'car' ? '例如：家裡的休旅車' : '例如：小綿羊'}" maxlength="20"></div>
      <div class="field"><label>車牌（選填）</label><input id="crP" value="${esc(c.plate)}" placeholder="例如：ABC-1234" maxlength="12"></div>
      <div class="field"><label>目前里程（公里）</label><input id="crO" value="${c.odo || ''}" inputmode="numeric" placeholder="看儀表板上的總里程"></div>
      <div class="lbl">圖示</div><div class="crIco">${(c.k === 'car' ? ['🚗', '🚙', '🚐', '🛻', '🚕', '🏎️'] : ['🛵', '🏍️', '🛺', '🚲', '🦽', '🛴']).map(i => `<button data-ic="${i}" class="${carIco(c) === i ? 'on' : ''}">${i}</button>`).join('')}</div>
      <div class="lbl">常加的油</div><div class="crFuel">${CAR_FUEL.map(f => `<button data-f="${f}" class="${c.fuel === f ? 'on' : ''}">${f === '柴油' ? '柴油' : f + ' 無鉛'}</button>`).join('')}</div>
      ${isNew ? '' : `<div class="lbl">零件・清單</div><div class="crTwo"><button class="btn" data-a="parts">🧩 零件更換週期</button><button class="btn" data-a="lists">📋 保養・維修清單</button></div>`}`; };
  draw();
  sh.body.onclick = async e => { const b = e.target.closest('button'); if (!b) return; buzz(8); read(); const d = b.dataset;
    if (d.k && d.k !== c.k) { const keep = c.parts && c.parts.length && !isNew; c.k = d.k; c.icon = ''; if (!keep) c.parts = CAR_PARTS0[c.k].map(([n, i, km, mo]) => ({id: 'cp' + uid(), n, i, km, mo})); }
    else if (d.ic) c.icon = d.ic; else if (d.f) c.fuel = d.f;
    else if (d.a === 'parts') { await carPartsManage(c); } else if (d.a === 'lists') { await carListsPick(c.k); return; }
    draw(); };
  sh.foot.onclick = async e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(12); read(); const C = carDB();
    if (b.dataset.a === 'del') { const n = carRecs(c).length; if (!await ask(`刪除「${c.n || CAR_K[c.k][0]}」？${n ? `\n（${n} 筆記帳不會刪掉，只是不再連結這台車）` : ''}`, '刪除', true)) return;
      DB.acc.recs.forEach(r => { if (r.car && r.car.id === c.id) delete r.car; }); C.list = C.list.filter(x => x.id !== c.id); if (C.cur === c.id) C.cur = (C.list[0] || {}).id || ''; saveAcc(); res('del'); sh.close(); return; }
    if (!c.n) c.n = CAR_K[c.k][0] + (C.list.filter(x => x.k === c.k).length + (isNew ? 1 : 0) > 1 ? ' ' + (C.list.filter(x => x.k === c.k).length + 1) : '');
    if (isNew) { C.list.push(c); C.cur = c.id; } else Object.assign(c0, c); saveAcc(); res(isNew ? c : c0); sh.close(); toast(isNew ? `🚗 已新增「${c.n}」` : '已儲存'); }; }); }

/* ---------- 零件更換週期 ---------- */
function carPartsManage(c) { return listManage({title: `🧩 ${c.n || CAR_K[c.k][0]}・零件更換週期`, items: () => c.parts, icon: p => esc(p.i || '🔩'), name: p => p.n, sub: p => [p.km ? `每 ${carNum(p.km)} 公里` : '', p.mo ? `每 ${p.mo} 個月` : ''].filter(Boolean).join('・') || '沒有設定週期',
  tip: '設定每個零件多久要換一次（公里或月份，先到先提醒）。保養、維修記帳的品項名稱有包含零件名稱，就會從那次開始重新計算。按住 ☰ 拖曳排序。',
  onEdit: async p => { const v = await carPartEdit(p); if (!v) return; if (v.del) c.parts.splice(c.parts.indexOf(p), 1); else Object.assign(p, v); saveAcc(); },
  onAdd: async () => { const v = await carPartEdit(null); if (v && !v.del) { c.parts.push(Object.assign({id: 'cp' + uid()}, v)); saveAcc(); } }, addLabel: '＋ 新增零件', onSort: (f, t) => { moveItem(c.parts, f, t); saveAcc(); }}); }
function carPartEdit(p) { return new Promise(res => { const d = p ? Object.assign({}, p) : {n: '', i: '🔩', km: 5000, mo: 0};
  const sh = sheet({title: p ? '編輯零件' : '新增零件', foot: `${p ? '<button class="btn danger" data-a="del" style="flex:0 0 auto">刪除</button>' : ''}<button class="btn pri" data-a="ok">儲存</button>`, onClose() { res(null); }});
  sh.body.innerHTML = `<div class="niRow"><button class="niIc" data-a="ic">${icoHtml(d.i)}<small>換圖示</small></button><div class="field grow" style="margin:0"><label>零件名稱</label><input id="cpN" value="${esc(d.n)}" placeholder="例如：機油"></div></div>
    <div class="crTwo" style="margin-top:.8rem"><div class="field" style="margin:0"><label>每幾公里換</label><input id="cpK" value="${d.km || ''}" inputmode="numeric" placeholder="不用就留空"></div><div class="field" style="margin:0"><label>每幾個月換</label><input id="cpM" value="${d.mo || ''}" inputmode="numeric" placeholder="不用就留空"></div></div>
    <div class="small muted" style="margin-top:.6rem">公里和月份都填的話，先到的那個先提醒。</div>`;
  sh.body.onclick = async e => { if (!e.target.closest('[data-a="ic"]')) return; buzz(8); const v = await iconPick(d.i); if (v) { d.i = v; $('[data-a="ic"]', sh.body).innerHTML = icoHtml(v) + '<small>換圖示</small>'; } };
  sh.foot.onclick = async e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(10);
    if (b.dataset.a === 'del') { if (!await ask(`刪除「${p.n}」？`, '刪除', true)) return; res({del: true}); sh.close(); return; }
    const n = $('#cpN', sh.body).value.trim(); if (!n) { toast('請輸入零件名稱'); return; } res({n, i: d.i, km: Math.round(numP($('#cpK', sh.body).value)) || 0, mo: Math.round(numP($('#cpM', sh.body).value)) || 0}); sh.close(); }; }); }

/* ---------- 保養・維修品項清單（機車、汽車分開；記帳輸入品項也用同一份） ---------- */
function carListsPick(k) { return new Promise(res => { let kk = k || (carCur() || {}).k || 'moto';
  const sh = sheet({title: '📋 保養・維修清單', full: true, onClose() { res(); }});
  const draw = () => { sh.body.innerHTML = `<div class="small muted" style="margin:-.2rem 0 .7rem">記帳時「輸入品項」選保養或維修，就能從這裡快速選名稱，金額會自動帶入。機車、汽車的清單和金額分開記。</div>
      <div class="crKind sm">${Object.entries(CAR_K).map(([k2, [n, i]]) => `<button data-k="${k2}" class="${kk === k2 ? 'on' : ''}"><i>${i}</i><b>${n}</b></button>`).join('')}</div>
      ${['maint', 'fix'].map(m => { const L = carItemsOf(kk, m); return `<button class="crLC card" data-m="${m}"><span class="crLI">${CAR_T[m][0]}</span><span class="grow"><b>${CAR_K[kk][0]}${CAR_T[m][1]}清單</b><small>${L.length} 個品項：${esc(L.slice(0, 4).map(x => x.n).join('、'))}${L.length > 4 ? '…' : ''}</small></span><span class="chev">›</span></button>`; }).join('')}`; };
  draw();
  sh.body.onclick = async e => { const b = e.target.closest('[data-k],[data-m]'); if (!b) return; buzz(8); if (b.dataset.k) { kk = b.dataset.k; draw(); return; } await carItemsManage(kk, b.dataset.m); draw(); }; }); }
function carItemsManage(k, m) { const L = carItemsOf(k, m);
  return listManage({title: `${CAR_T[m][0]} ${CAR_K[k][0]}${CAR_T[m][1]}清單`, items: () => L, icon: () => CAR_T[m][0], name: x => x.n, sub: x => +x.p ? `預設 ${money(x.p)}` : '沒有預設金額',
    tip: `記帳「輸入品項」選${CAR_T[m][1]}時，會依這個順序列出來。每次記帳會自動記住最新的金額，也可以先在這裡填好。按住 ☰ 拖曳排序。`,
    onEdit: async x => { const v = await carItemEdit(x, m); if (!v) return; if (v.del) L.splice(L.indexOf(x), 1); else Object.assign(x, v); saveAcc(); },
    onAdd: async () => { const v = await carItemEdit(null, m); if (v && !v.del) { if (L.some(y => y.n === v.n)) { toast('清單裡已經有「' + v.n + '」'); return; } L.push(Object.assign({id: 'ci' + uid()}, v)); saveAcc(); } }, addLabel: '＋ 新增品項', onSort: (f, t) => { moveItem(L, f, t); saveAcc(); }}); }
function carItemEdit(x, m) { return new Promise(res => { const sh = sheet({title: (x ? '編輯' : '新增') + CAR_T[m][1] + '品項', foot: `${x ? '<button class="btn danger" data-a="del" style="flex:0 0 auto">刪除</button>' : ''}<button class="btn pri" data-a="ok">儲存</button>`, onClose() { res(null); }});
  sh.body.innerHTML = `<div class="field"><label>品項名稱</label><input id="ciN" value="${esc(x ? x.n : '')}" placeholder="${m === 'fix' ? '例如：噴油嘴清潔' : '例如：機油'}" maxlength="30"></div><div class="field"><label>預設金額（選填）</label><input id="ciP" value="${x && +x.p ? x.p : ''}" inputmode="decimal" placeholder="例如 300"></div>`;
  setTimeout(() => { const i = $('#ciN', sh.body); if (i && !x) i.focus(); }, 250);
  sh.foot.onclick = async e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(10); if (b.dataset.a === 'del') { if (!await ask(`從清單刪除「${x.n}」？`, '刪除', true)) return; res({del: true}); sh.close(); return; }
    const n = $('#ciN', sh.body).value.trim(); if (!n) { toast('請輸入品項名稱'); return; } res({n, p: r2(numP($('#ciP', sh.body).value)) || 0}); sh.close(); }; }); }
/* 記帳輸入品項：存好之後把名稱和最新金額記進清單 */
function carItemLearn(k, m, n, unit) { if (!n || !m || !DB.acc) return; const L = carItemsOf(k, m), x = L.find(y => y.n === n); if (x) { if (unit > 0) x.p = r2(unit); } else L.push({id: 'ci' + uid(), n, p: unit > 0 ? r2(unit) : 0}); saveAcc(); }

/* ---------- 記一筆裡的「🚗 車輛」區塊 ---------- */
/* 只有「加油」「保養維修」這類的類別才連結車輛 */
function carCatKind(r) { if (!r.cat || (r.type || 'out') !== 'out' || typeof catFind !== 'function') return ''; const f = catFind('out', r.cat), n = `${(f.s || {}).n || ''}`, pn = `${(f.p || {}).n || ''}`, t = n || pn;
  if (/加油|油資|油錢|汽油|柴油/.test(t)) return 'fuel'; if (/保養/.test(t)) return 'maint'; if (/維修|修車|修理/.test(t)) return 'fix'; return ''; }
function carSecHtml(r) { if (!DB.acc || !carList().length || (r.type || 'out') !== 'out') { delete r.car; return ''; } const ck = carCatKind(r);
  if (!ck) { delete r.car; delete r._carOff; delete r._carCat; return ''; }
  const items = (r.bill && r.bill.items) || [], g = items.some(x => x.mt === 'fix') ? 'fix' : items.some(x => x.mt === 'maint') ? 'maint' : ck === 'fuel' ? 'fuel' : ck;
  if (!r.car && !r._carOff && !DB.acc.recs.some(x => x.id === r.id)) { const c = carCur(); r.car = {id: c.id, k: g, odo: +c.odo || ''}; r._carCat = r.cat; const F = carFuelOf(r); if (g === 'fuel' && F) { r.car.L = F.L; r.car.f = F.f; } }
  if (r.car && r._carCat !== r.cat) { if (!r.car.km) r.car.k = g; r._carCat = r.cat; }
  const cc = r.car ? carGet(r.car.id) : null, F = carFuelOf(r);
  if (r.car && r.car.k === 'fuel' && F && !r.car.Lm) { r.car.L = F.L; r.car.f = F.f; }
  const prev = cc && r.car.k === 'fuel' ? carRecs(cc).filter(x => x.car.k === 'fuel' && x.id !== r.id && +x.car.odo > 0 && +x.car.odo < (+r.car.odo || 1e12)).sort((a, b) => (+b.car.odo) - (+a.car.odo))[0] : null;
  const km = prev && +r.car.odo ? (+r.car.odo) - (+prev.car.odo) : 0;
  return `<div class="crSec card"><div class="crSecH"><b>🚗 車輛</b><small>${cc ? `目前里程 ${carNum(cc.odo)} 公里` : '不連結車輛'}</small></div>
    <div class="crChips">${carList().map(c => `<button data-car="${c.id}" class="${r.car && r.car.id === c.id ? 'on' : ''}">${esc(carIco(c))} ${esc(c.n)}</button>`).join('')}<button data-car="" class="${r.car ? '' : 'on'}">不連結</button></div>
    ${r.car ? `<div class="crSeg">${Object.entries(CAR_T).map(([k, [i, n]]) => `<button data-ck="${k}" class="${r.car.k === k ? 'on' : ''}">${i} ${n}</button>`).join('')}</div>
    <div class="crOdo"><label for="acOdo">${r.car.k === 'fuel' ? '加油時的里程' : r.car.k === 'maint' ? '保養時的里程' : '維修時的里程'}</label><div class="crOdoIn"><input id="acOdo" value="${r.car.odo || ''}" inputmode="numeric" placeholder="${cc ? carNum(cc.odo) : ''}"><span>公里</span></div></div>
    ${r.car.k === 'fuel' ? `<div class="crFuelRow"><div class="crOdoIn"><input id="acLit" value="${r.car.L || ''}" inputmode="decimal" placeholder="公升數"><span>公升</span></div><div class="crFuelSel">${CAR_FUEL.map(f => `<button data-cf="${f}" class="${(r.car.f || (cc || {}).fuel) === f ? 'on' : ''}">${f}</button>`).join('')}</div></div>
      <div class="small muted crHint">${F ? `⛽ 從加油明細帶入 ${F.L} 公升・${esc(F.n)}` : '沒有加油明細的話，自己填公升數'}${km > 0 && +r.car.L ? `・距離上次加油 ${carNum(km)} 公里，油耗 <b>${carKm(km / r.car.L)} 公里/公升</b>` : ''}</div>` : ''}` : ''}</div>`; }
function carSecClick(r, t) { const d = t.dataset;
  if (d.car != null) { if (!d.car) { delete r.car; r._carOff = true; } else { const c = carGet(d.car); const k = (r.car && r.car.k) || carCatKind(r) || 'fuel'; r.car = Object.assign({}, r.car || {}, {id: c.id, k, odo: r.car && r.car.odo || +c.odo || ''}); r._carOff = false; } return true; }
  if (d.ck && r.car) { r.car.k = d.ck; r.car.km = 1; return true; } if (d.cf && r.car) { r.car.f = d.cf; return true; } return false; }
function carSecKeep(r, box) { if (!r.car) return; const o = $('#acOdo', box), l = $('#acLit', box); if (o) r.car.odo = Math.round(numP(o.value)) || ''; if (l) { const v = Math.round(numP(l.value) * 1000) / 1000; if (v !== +r.car.L) r.car.Lm = 1; r.car.L = v || ''; } }
/* 儲存前整理：把里程更新到車子上 */
function carSecBuild(r) { delete r._carOff; delete r._carShow; delete r._carCat; if (r.car && !carCatKind(r)) delete r.car; if (!r.car) return; delete r.car.km; const c = carGet(r.car.id); if (!c) { delete r.car; return; }
  if (r.car.k !== 'fuel') { delete r.car.L; delete r.car.f; delete r.car.Lm; } else if (!r.car.f) r.car.f = c.fuel;
  const o = +r.car.odo || 0; if (o > (+c.odo || 0)) { c.odo = o; c.odoD = r.d || ymd(new Date()); } }

/* ---------- 車輛管理頁 ---------- */
function carPage() { carDB(); let tab = 'dash', rf = 'all', yr = new Date().getFullYear();
  const sh = sheet({title: '🚗 車輛管理', full: true, foot: ' '});
  const draw = () => { const C = carDB(), c = carCur(); const top = sh.body.scrollTop;
    if (!c) { sh.body.innerHTML = `<div class="empty mealEmpty"><span class="big">🚗</span>還沒有車輛<small class="crEmptyS">新增機車或汽車，記錄里程、油耗、保養、維修和花費</small></div><div class="crKind">${Object.entries(CAR_K).map(([k, [n, i]]) => `<button data-new="${k}"><i>${i}</i><b>新增${n}</b></button>`).join('')}</div>`; sh.foot.innerHTML = '<button class="btn block" data-a="lists">📋 保養・維修清單</button>'; return; }
    const E = carEco(c), R = carRecs(c), ring = Math.max(.04, Math.min(1, E.avg / (c.k === 'car' ? 25 : 60)));
    const dc = (k, n) => { const v = carDays((c.dates || {})[k]); return `<button class="crDC ${v != null && v < 0 ? 'over' : v != null && v <= 30 ? 'soon' : ''}" data-dt="${k}"><small>${n}</small><b>${v == null ? '---' : v < 0 ? '過期 ' + (-v) : v}</b><em>${v == null ? '點一下設定' : v < 0 ? '天' : '天後'}</em></button>`; };
    let body = '';
    if (tab === 'dash') { const P = c.parts.map(p => Object.assign({p}, carPartState(c, p)));
      body = `<div class="crH2"><b>零件更換</b><button class="btn sm" data-a="parts">⚙️ 週期設定</button></div>
        <div class="crParts card">${P.map(x => `<button class="crPart" data-part="${x.p.id}"><span class="crPI">${esc(x.p.i || '🔩')}</span><span class="grow"><span class="crPT"><b>${esc(x.p.n)}</b><small>${[x.p.km ? carNum(x.p.km) + ' 公里' : '', x.p.mo ? x.p.mo + ' 個月' : ''].filter(Boolean).join('・')}</small></span><span class="crBar ${x.over ? 'over' : x.soon ? 'soon' : ''}"><i style="width:${Math.round(x.pct * 100)}%"></i><em>${x.txt}</em></span></span><span class="chev">›</span></button>`).join('') || '<div class="empty">還沒有零件，按「週期設定」新增</div>'}</div>
        <div class="crTwo"><button class="btn" data-a="lists">📋 保養・維修清單</button><button class="btn" data-a="odoLog">📈 里程紀錄</button></div>`; }
    else if (tab === 'rec') { const cnt = k => R.filter(r => k === 'all' || r.car.k === k).length, L = R.filter(r => rf === 'all' || r.car.k === rf), eco = {}; E.P.forEach(x => { eco[x.r.id] = x; });
      body = `<div class="crF">${[['all', '📋', '全部'], ['fuel', '⛽', '加油'], ['maint', '🔧', '保養'], ['fix', '🛠️', '維修']].map(([k, i, n]) => `<button data-rf="${k}" class="${rf === k ? 'on' : ''}"><span>${i} ${n}</span><b>${cnt(k)}</b></button>`).join('')}</div>
        <div class="crRL">${L.map(r => { const k = r.car.k, its = carItemNames(r), x = eco[r.id];
          const t1 = k === 'fuel' ? `${r.car.L ? r.car.L + ' 公升' : '加油'}${r.car.f ? '・' + (r.car.f === '柴油' ? '柴油' : r.car.f + ' 無鉛') : ''}` : esc(its.slice(0, 3).join('、') || r.payee || CAR_T[k][1]) + (its.length > 3 ? '…' : '');
          return `<button class="crR card" data-r="${r.id}"><span class="crRI ${k}">${CAR_T[k][0]}</span><span class="grow"><b>${t1}</b><small>${r.d.replace(/-/g, '/')}${+r.car.odo ? `・<em>${carNum(r.car.odo)} 公里</em>` : ''}${k !== 'fuel' && r.payee ? '・' + esc(r.payee) : ''}${x ? `・${carKm(x.eco)} km/L` : ''}</small></span><b class="crRA">${money(r.amt)}</b></button>`; }).join('') || `<div class="empty">還沒有${rf === 'all' ? '' : CAR_T[rf][1]}紀錄<small>在記帳「記一筆」連結這台車就會出現在這裡</small></div>`}</div>`; }
    else { const Y = R.filter(r => r.d.slice(0, 4) === String(yr)), tot = k => Y.filter(r => k === 'all' || r.car.k === k).reduce((s, r) => s + (+r.amt || 0), 0), T = tot('all');
      const M = Array.from({length: 12}, (_, i) => { const mm = String(i + 1).padStart(2, '0'), L = Y.filter(r => r.d.slice(5, 7) === mm); return {i, fuel: L.filter(r => r.car.k === 'fuel').reduce((s, r) => s + (+r.amt || 0), 0), other: L.filter(r => r.car.k !== 'fuel').reduce((s, r) => s + (+r.amt || 0), 0)}; }), mx = Math.max(1, ...M.map(m => m.fuel + m.other));
      const EY = E.P.filter(x => x.r.d.slice(0, 4) === String(yr)), ly = EY.reduce((s, x) => s + x.L, 0), ky = EY.reduce((s, x) => s + x.km, 0), thisM = ymd(new Date()).slice(0, 7);
      const Ly = Y.filter(r => r.car.k === 'fuel').reduce((s, r) => s + (+r.car.L || 0), 0), LM = R.filter(r => r.car.k === 'fuel' && r.d.slice(0, 7) === thisM).reduce((s, r) => s + (+r.car.L || 0), 0), FY = Y.filter(r => r.car.k === 'fuel' && +r.car.L), price = FY.length ? FY.reduce((s, r) => s + (+r.amt || 0), 0) / FY.reduce((s, r) => s + (+r.car.L || 0), 0) : 0;
      body = `<div class="crYr"><button class="btn" data-yr="-1">‹</button><b>${yr} 年</b><button class="btn" data-yr="1" ${yr >= new Date().getFullYear() ? 'disabled' : ''}>›</button></div>
        <div class="crTot card"><small>${yr} 年總花費</small><b>${money(T)}</b><div class="crStack">${['fuel', 'maint', 'fix'].map(k => tot(k) ? `<i class="${k}" style="width:${tot(k) / T * 100}%"></i>` : '').join('')}</div>
          <div class="crLeg">${['fuel', 'maint', 'fix'].map(k => `<span><i class="${k}"></i>${CAR_T[k][1]}<b>${money(tot(k))}</b><small>${T ? Math.round(tot(k) / T * 100) : 0}%</small></span>`).join('')}</div></div>
        <div class="crH2"><b>每月花費</b><small class="muted">⛽ 加油・🔧 保養維修</small></div>
        <div class="crMon card">${M.map(m => `<div class="crMR"><span>${m.i + 1}月</span><span class="crMB"><i class="fuel" style="width:${m.fuel / mx * 100}%"></i><i class="other" style="width:${m.other / mx * 100}%"></i></span><b>${m.fuel + m.other ? money(m.fuel + m.other) : ''}</b></div>`).join('')}</div>
        <div class="crH2"><b>油耗分析</b><small class="muted">每次加滿油的里程差 ÷ 公升</small></div>
        <div class="crEco card">${[['平均油耗', E.avg ? carKm(E.avg) : '---', '公里/公升'], ['上次油耗', E.last ? carKm(E.last) : '---', '公里/公升'], [`${yr} 年平均`, ly ? carKm(ky / ly) : '---', '公里/公升'], ['每公里油錢', E.perKm ? (Math.round(E.perKm * 100) / 100) : '---', '元/公里'], ['本月加油量', LM ? Math.round(LM * 100) / 100 : '---', '公升'], [`${yr} 年加油量`, Ly ? Math.round(Ly * 100) / 100 : '---', '公升'], ['平均油價', price ? Math.round(price * 10) / 10 : '---', '元/公升'], ['加油次數', Y.filter(r => r.car.k === 'fuel').length, '次']].map(([a, b, u]) => `<div><small>${a}</small><b>${b}</b><em>${u}</em></div>`).join('')}</div>
        ${E.P.length >= 2 ? `<div class="crH2"><b>最近油耗</b></div><div class="crSpark card">${(() => { const P = E.P.slice(-12), hi = Math.max(...P.map(x => x.eco)), lo = Math.min(...P.map(x => x.eco)); return P.map((x, i) => `<span><em>${Math.round(x.eco)}</em><i style="height:${hi > lo ? 25 + (x.eco - lo) / (hi - lo) * 65 : 55}%"></i><small>${i % 3 === 0 || i === P.length - 1 ? x.r.d.slice(5).replace('-', '/') : ''}</small></span>`).join(''); })()}</div>` : ''}`; }
    sh.body.innerHTML = `<div class="crSw">${carList().map(x => `<button data-sel="${x.id}" class="${x.id === c.id ? 'on' : ''}">${esc(carIco(x))} ${esc(x.n)}</button>`).join('')}<button data-a="add" class="add">＋ 新增車輛</button></div>
      <div class="crHero card"><div class="crRing" style="--p:${ring}"><div><b>${E.avg ? carKm(E.avg).toFixed(1) : '--'}</b><small>公里/公升</small></div></div>
        <div class="grow crHT"><small>${esc(c.plate || CAR_K[c.k][0])}・目前里程</small><button class="crOdoBtn" data-a="odo"><b>${carNum(c.odo)}</b><span>公里</span><i>✎</i></button><em>${c.odoD ? '更新於 ' + c.odoD.slice(5).replace('-', '/') : ''}${E.km ? `・油耗紀錄 ${carNum(E.km)} 公里` : ''}</em></div></div>
      <div class="crDCs">${dc('ins', '🛡️ 保險')}${dc('maint', '🔧 保養')}${dc('insp', '📋 驗車')}</div>
      <div class="spSeg three crTab"><button data-tab="dash" class="${tab === 'dash' ? 'on' : ''}">儀表板</button><button data-tab="rec" class="${tab === 'rec' ? 'on' : ''}">紀錄</button><button data-tab="stat" class="${tab === 'stat' ? 'on' : ''}">費用統計</button></div>${body}`;
    sh.foot.innerHTML = '<button class="btn" data-a="set">⚙️ 車輛設定</button><button class="btn pri" data-a="rec">＋ 記一筆</button>'; sh.body.scrollTop = top; };
  draw();
  const act = async (b) => { const d = b.dataset, c = carCur(); buzz(8);
    if (d.new) { const v = await carEdit(null, d.new); if (v) draw(); return; }
    if (d.sel) { carDB().cur = d.sel; saveAcc(); draw(); return; } if (d.tab) { tab = d.tab; draw(); sh.body.scrollTop = 0; return; } if (d.rf) { rf = d.rf; draw(); return; }
    if (d.yr) { yr += +d.yr; draw(); return; }
    if (d.dt) { const cur = (c.dates || {})[d.dt], v = await datePick(cur || ymd(new Date())); if (v) { c.dates = c.dates || {}; c.dates[d.dt] = v; saveAcc(); draw(); } return; }
    if (d.part) { await carPartView(c, c.parts.find(p => p.id === d.part)); draw(); return; }
    if (d.r) { const r = DB.acc.recs.find(x => x.id === d.r); if (r) { await accEdit(r); renderAcc && renderAcc(); } draw(); return; }
    const a = d.a;
    if (a === 'add') { const v = await carEdit(null); if (v) draw(); }
    else if (a === 'set') { const v = await carEdit(c); if (v) draw(); }
    else if (a === 'odo') { const v = await carOdoEdit(c); if (v) draw(); }
    else if (a === 'parts') { await carPartsManage(c); draw(); }
    else if (a === 'lists') { await carListsPick(c ? c.k : 'moto'); draw(); }
    else if (a === 'odoLog') { await carOdoLog(c); draw(); }
    else if (a === 'rec') { const pre = {type: 'out', car: {id: c.id, k: 'fuel', odo: +c.odo || ''}}; const cat = carCatGuess('fuel'); if (cat) pre.cat = cat; await accEdit(null, pre); try { renderAcc(); } catch (e) {} draw(); } };
  sh.body.onclick = e => { const b = e.target.closest('button'); if (b && !b.disabled) act(b); };
  sh.foot.onclick = e => { const b = e.target.closest('[data-a]'); if (b) act(b); }; }
const carCatGuess = k => { const L = (DB.acc.cats.out || []); for (const p of L) for (const s of p.subs || []) if ((k === 'fuel' ? /加油|油錢|油資/ : k === 'maint' ? /保養/ : /維修/).test(s.n)) return s.id; return ''; };
/* 修改目前里程 */
function carOdoEdit(c) { return new Promise(res => { const sh = sheet({title: '✎ 目前里程', foot: '<button class="btn" data-a="no">取消</button><button class="btn pri" data-a="ok">儲存</button>', onClose() { res(false); }});
  sh.body.innerHTML = `<div class="small muted" style="margin:-.2rem 0 .7rem">加油、保養前先更新里程，記帳時會自動帶入。</div><div class="paIn"><input id="coV" inputmode="numeric" value="${c.odo || ''}"><span style="font-size:1rem">公里</span></div><div class="small muted" style="margin-top:.5rem">上次：${carNum(c.odo)} 公里${c.odoD ? '（' + c.odoD.replace(/-/g, '/') + '）' : ''}</div>`;
  setTimeout(() => { const i = $('#coV', sh.body); if (i) { i.focus(); i.select(); } }, 250);
  sh.foot.onclick = async e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(10); if (b.dataset.a === 'no') { sh.close(); return; }
    const v = Math.round(numP($('#coV', sh.body).value)); if (!(v >= 0)) { toast('請輸入里程'); return; } if (v < (+c.odo || 0) && !await ask(`新的里程 ${carNum(v)} 比原本的 ${carNum(c.odo)} 少，確定要改嗎？`, '確定')) return;
    c.odoLog = (c.odoLog || []).concat([{d: ymd(new Date()), odo: v}]).slice(-200); c.odo = v; c.odoD = ymd(new Date()); saveAcc(); toast('✅ 里程已更新'); res(true); sh.close(); }; }); }
/* 里程紀錄：手動更新＋每筆記帳的里程 */
function carOdoLog(c) { return new Promise(res => { const L = (c.odoLog || []).map(x => ({d: x.d, odo: x.odo, t: '✎ 手動更新'})).concat(carRecs(c).filter(r => +r.car.odo).map(r => ({d: r.d, odo: +r.car.odo, t: `${CAR_T[r.car.k][0]} ${CAR_T[r.car.k][1]}`}))).sort((a, b) => b.odo - a.odo || b.d.localeCompare(a.d));
  const sh = sheet({title: '📈 里程紀錄', full: true, onClose() { res(); }}); sh.body.innerHTML = `<div class="svL card">${L.map((x, i) => { const nx = L[i + 1]; return `<div class="svR"><span class="grow"><b>${carNum(x.odo)} 公里</b><small>${x.d.replace(/-/g, '/')}・${x.t}</small></span>${nx && x.odo > nx.odo ? `<small class="muted">+${carNum(x.odo - nx.odo)}</small>` : ''}</div>`; }).join('') || '<div class="empty">還沒有里程紀錄</div>'}</div>`; }); }
/* 零件詳細：更換紀錄 */
function carPartView(c, p) { if (!p) return Promise.resolve(); return new Promise(res => { const sh = sheet({title: `${p.i || '🔩'} ${p.n}`, full: true, foot: '<button class="btn block" data-a="ed">⚙️ 修改週期</button>', onClose() { res(); }});
  const draw = () => { const S = carPartState(c, p), L = S.L.all;
    sh.body.innerHTML = `<div class="crPV card"><div class="crBar big ${S.over ? 'over' : S.soon ? 'soon' : ''}"><i style="width:${Math.round(S.pct * 100)}%"></i><em>${S.txt}</em></div>
      <div class="crPVG"><div><small>更換週期</small><b>${[p.km ? carNum(p.km) + ' 公里' : '', p.mo ? p.mo + ' 個月' : ''].filter(Boolean).join('・') || '—'}</b></div><div><small>上次更換</small><b>${S.L.r ? carNum(S.L.odo) + ' 公里' : '還沒有紀錄'}</b></div><div><small>上次日期</small><b>${S.L.d ? S.L.d.replace(/-/g, '/') : '—'}</b></div><div><small>下次約在</small><b>${p.km ? carNum(S.L.odo + p.km) + ' 公里' : '—'}</b></div></div></div>
      <div class="svH"><b>更換紀錄</b><small>${L.length} 次・點一下看當天的記帳</small></div>
      <div class="svL card">${L.map(r => { const x = ((r.bill && r.bill.items) || r.items || []).find(y => String(y.n).includes(p.n) || p.n.includes(String(y.n))); return `<button class="svR" data-r="${r.id}"><span class="grow"><b>${r.d.replace(/-/g, '/')}・${carNum(r.car.odo)} 公里</b><small>${esc(x ? x.n : p.n)}${r.payee ? '・' + esc(r.payee) : ''}</small></span><b>${x && +x.amt ? money(x.amt) : money(r.amt)}</b><span class="chev">›</span></button>`; }).join('') || '<div class="empty">保養或維修記帳的品項名稱有「' + esc(p.n) + '」，就會出現在這裡</div>'}</div>`; };
  draw();
  sh.body.onclick = async e => { const b = e.target.closest('[data-r]'); if (!b) return; buzz(10); const r = DB.acc.recs.find(x => x.id === b.dataset.r); if (r) await accEdit(r); if (!sh.closed) draw(); };
  sh.foot.onclick = async () => { buzz(10); const v = await carPartEdit(p); if (v) { if (v.del) { c.parts.splice(c.parts.indexOf(p), 1); saveAcc(); sh.close(); return; } Object.assign(p, v); saveAcc(); draw(); } }; }); }
