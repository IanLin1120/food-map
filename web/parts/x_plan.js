/* ---------- 💳 分次付款（訂金） ----------
   DB.acc.plans = [{id, name, total, ppl:[{p,amt}]（整筆各自要出多少，空＝不分攤）, due:[{d, cum}]（到那天累計要付到多少）, closed, rec:{cat,payee}, items, made}]
   每次付款就是一筆一般支出（r.ins = 計畫 id），哪個月付就算哪個月；已付、尚欠都由紀錄加總，刪掉某次付款會自動加回尚欠 */
const PLAN_HM = '09:00';
const plans = () => DB.acc.plans || (DB.acc.plans = []);
const planOf = id => plans().find(p => p.id === id);
const planRecs = P => DB.acc.recs.filter(r => r.ins === P.id && r.type === 'out').sort((a, b) => (a.d + (a.t || '')).localeCompare(b.d + (b.t || '')));
const planPaid = P => r2(planRecs(P).reduce((s, r) => s + (+r.amt || 0), 0));
const planLeft = P => r2(P.total - planPaid(P));
const planActive = P => !P.closed && planLeft(P) > 0.004;
/* 還沒付到的期數：[{d, amt}] */
function planDues(P) { const paid = planPaid(P); let prev = paid; return (P.due || []).slice().sort((a, b) => a.d.localeCompare(b.d)).filter(x => x.cum > paid + 0.004).map(x => { const amt = r2(Math.min(x.cum, P.total) - prev); prev = Math.min(x.cum, P.total); return {d: x.d, amt}; }).filter(x => x.amt > 0.004); }
const planMD = d => { const x = ymdDate(d); return (x.getFullYear() === new Date().getFullYear() ? '' : x.getFullYear() + '/') + `${x.getMonth() + 1}/${x.getDate()}`; };
/* 這次付的錢，照整筆的比例分給大家；累計起來剛好等於各自該出的，零頭算我的 */
function planSplit(P, amt) { const me = accMe(), L = (P.ppl || []).filter(x => +x.amt > 0); if (!L.length || (L.length === 1 && L[0].p === me)) return [];
  const rs = planRecs(P), cum = Math.min(P.total, r2(planPaid(P) + amt)), had = p => r2(rs.reduce((s, r) => s + (((r.split || []).find(x => x.p === p) || {}).amt || (!(r.split || []).length && p === me ? +r.amt : 0)), 0));
  const ord = L.slice().sort((a, b) => (a.p === me) - (b.p === me)); let rest = amt;
  return ord.map((x, i) => { const v = i === ord.length - 1 ? r2(rest) : r2(Math.max(0, Math.min(rest, Math.round(x.amt * cum / P.total) - had(x.p)))); rest = r2(rest - v); return {p: x.p, amt: v}; }).filter(x => x.amt > 0); }
function planRec(P, amt, o) { const n = planRecs(P).length + 1;
  const r = Object.assign({id: 'r' + uid(), type: 'out', imgs: [], items: [], note: ''}, o.base || {}, {d: o.d, t: o.t, amt, acct: o.acct, payee: (o.base || P.rec).payee || '', cat: (o.base || P.rec).cat || '', payer: accMe(), split: planSplit(P, amt), ins: P.id});
  if (!o.base) r.note = `${P.name}・分次付款第 ${n} 次`;
  if (o.fund) r.fund = o.fund; else delete r.fund; paySnap(r); return r; }
function planDone() { saveAcc(); if (curTab === 'Acc') renderAcc(); else if (curTab === 'AccA') renderAccAsset(); }
const planAccts = (cur, fund) => { const a = accAcct(cur);
  return `<div class="acAccts">${DB.acc.accts.map(x => `<button data-pa="${x.id}" class="${x.id === cur ? 'on' : ''}">${aIco(x)}<span class="acN ${[...x.n].length > 7 ? 'lg' : ''}">${esc(x.n)}</span></button>`).join('')}</div>${a && a.kind === 'pay' ? `<div class="acFund"><small>實際從哪裡扣款</small><div class="acAccts">${DB.acc.accts.filter(x => x.kind === 'bank' || x.kind === 'card' || x.kind === 'stored').map(x => `<button data-pf="${x.id}" class="${x.id === (fund || a.fund) ? 'on' : ''}">${aIco(x)}<span class="acN">${esc(x.n)}</span></button>`).join('')}</div></div>` : ''}`; };
const planWhen = o => `<div class="acRow2"><button class="btn" data-a="pd">📅 ${o.d.replace(/-/g, '/')}（${MWD[ymdDate(o.d).getDay()]}）</button><button class="btn" data-a="pt">🕒 ${o.t}</button></div>`;
/* 期數表：[{d, amt}]，日期不設定就整個留空 */
const planDueRows = L => `${L.map((x, i) => `<div class="plDue"><button class="btn" data-dd="${i}">📅 ${planMD(x.d)}</button><input data-da="${i}" inputmode="decimal" value="${x.amt || ''}" placeholder="金額"><button class="btn" data-dx="${i}" aria-label="移除">✕</button></div>`).join('')}
  <div class="plQuick"><button class="btn" data-dn="2">分 2 期</button><button class="btn" data-dn="3">分 3 期</button><button class="btn" data-dn="4">分 4 期</button><button class="btn" data-a="dadd">＋ 一期</button></div>`;
function planAddMonth(k, n) { const d = ymdDate(k), day = d.getDate(), x = new Date(d.getFullYear(), d.getMonth() + n, 1); x.setDate(Math.min(day, new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate())); return ymd(x); }
function planDivide(rest, n, from) { const b = Math.floor(rest / n); return Array.from({length: n}, (_, i) => ({d: planAddMonth(from, i + 1), amt: i ? b : r2(rest - b * (n - 1))})); }
async function planDueClick(d, L, rest, from, buzzed) {
  if (d.dn) { if (!(rest > 0)) { toast('已經沒有要分期的金額'); return true; } L.splice(0, L.length, ...planDivide(rest, +d.dn, from)); return true; }
  if (d.a === 'dadd') { const left = r2(rest - L.reduce((s, x) => s + (+x.amt || 0), 0)); L.push({d: planAddMonth(L.length ? L[L.length - 1].d : from, 1), amt: Math.max(0, left)}); return true; }
  if (d.dx != null) { L.splice(+d.dx, 1); return true; }
  if (d.dd != null) { const v = await datePick(L[+d.dd].d); if (v) L[+d.dd].d = v; return true; }
  return false; }
const planDueSave = (L, paid) => { let c = paid; return L.filter(x => +x.amt > 0).sort((a, b) => a.d.localeCompare(b.d)).map(x => ({d: x.d, cum: c = r2(c + +x.amt)})); };
const planDueNote = (L, rest) => { const s = r2(L.reduce((t, x) => t + (+x.amt || 0), 0)), left = r2(rest - s); return !L.length ? '<small class="muted">不排日期也可以，之後隨時按「付款」</small>' : left > 0.004 ? `<small class="muted">還有 ${money(left)} 沒排日期</small>` : left < -0.004 ? `<small class="bad">⚠️ 排的金額比尚欠多 ${money(-left)}</small>` : '<small class="good">✓ 尚欠的金額都排好了（到期早上 9 點通知）</small>'; };

/* 新增：從「記一筆」帶進來（o.r 是編輯中的那筆，o.total 是總金額） */
function planNew(o) { return new Promise(res => {
  const me = accMe(), now = new Date(), r = o.r, total = o.total;
  const S0 = {name: r.payee || ((r.items || [])[0] || {}).n || accCat(r).n || '分次付款', total: String(total), dep: '', d: r.d, t: r.t || hm2(now), acct: r.acct, fund: r.fund || '', split: (r.split || []).length > 0, who: new Set((r.split || []).map(x => x.p)), custom: {}, due: []};
  if ((r.split || []).length && Math.max(...r.split.map(x => x.amt)) - Math.min(...r.split.map(x => x.amt)) > 1) r.split.forEach(x => S0.custom[x.p] = x.amt); if (!S0.who.size) S0.who.add(me);
  const T = () => r2(numP(S0.total)), D = () => r2(numP(S0.dep)), rest = () => r2(T() - D());
  const shares = () => { const L = pOrder([...S0.who]), t = T(), fixed = L.filter(p => S0.custom[p] != null && S0.custom[p] !== ''), auto = L.filter(p => !fixed.includes(p)), left = r2(t - fixed.reduce((s, p) => s + numP(S0.custom[p]), 0)), base = auto.length ? Math.floor(Math.max(0, left) / auto.length) : 0;
    return L.map(p => ({p, amt: fixed.includes(p) ? r2(numP(S0.custom[p])) : p === auto[auto.length - 1] ? r2(Math.max(0, left) - base * (auto.length - 1)) : base})); };
  let done = false;
  const sh = sheet({title: '💳 分次付款（訂金）', full: true, foot: '<button class="btn pri block" data-a="ok">✓ 儲存</button>', onClose() { if (!done) res(false); }});
  const info = () => { const i = $('#plRest', sh.body); if (i) i.innerHTML = `尚欠 <b>${money(Math.max(0, rest()))}</b>`; const n = $('#plDN', sh.body); if (n) n.innerHTML = planDueNote(S0.due, rest());
    if (S0.split) { const sp = shares(), sum = r2(sp.reduce((s, x) => s + x.amt, 0)); sp.forEach(x => { const e = sh.body.querySelector(`[data-sh="${x.p}"]`); if (e && e !== document.activeElement) e.placeholder = x.amt; }); const w = $('#plSW', sh.body); if (w) w.innerHTML = Math.abs(sum - T()) > 0.004 ? `<div class="blWarn">⚠️ 分攤合計 ${money(sum)}，和總金額 ${money(T())} 不一樣</div>` : ''; } };
  const draw = () => { const top = sh.body.scrollTop;
    sh.body.innerHTML = `<div class="field"><label>名稱</label><input id="plName" value="${esc(S0.name)}"></div>
      <div class="plTwo"><div class="field"><label>總金額</label><input id="plTotal" inputmode="decimal" value="${S0.total}"></div><div class="field"><label>這次付（訂金）</label><input id="plDep" inputmode="decimal" value="${S0.dep}" placeholder="0"></div></div>
      <div class="plRest card" id="plRest"></div>
      <div class="lbl">這次付款時間</div>${planWhen(S0)}
      <div class="lbl">付款帳戶</div>${planAccts(S0.acct, S0.fund)}
      <div class="lbl">下次付款（可以不設定）</div>${planDueRows(S0.due)}<div id="plDN"></div>
      <div class="lbl">要跟別人分嗎</div><div class="dkSeg"><button data-sp="0" class="${S0.split ? '' : 'on'}">我自己付</button><button data-sp="1" class="${S0.split ? 'on' : ''}">跟別人分</button></div>
      ${S0.split ? `<div class="whoRow pplGrid">${accPeople().map(u => `<button data-w="${u.id}" class="${S0.who.has(u.id) ? 'on' : ''}">${esc(u.icon)} ${esc(u.name)}</button>`).join('')}<button data-a="ppl" class="mng">新增・編輯</button></div>
        <div class="acShares">${pOrder([...S0.who]).map(p => `<div class="acShR"><span>${esc(aWho(p).icon)} ${esc(aWho(p).name)}</span><input data-sh="${p}" inputmode="decimal" value="${S0.custom[p] != null ? S0.custom[p] : ''}"></div>`).join('')}</div><div id="plSW"></div>
        <small class="muted">填的是整筆各自要出多少（空白＝平均）。每次付款照比例分，別人只欠已經付出去的部分。</small>` : ''}`;
    sh.body.scrollTop = top; info(); };
  draw();
  sh.body.addEventListener('input', e => { const t = e.target; if (t.id === 'plName') S0.name = t.value; else if (t.id === 'plTotal') S0.total = t.value; else if (t.id === 'plDep') S0.dep = t.value; else if (t.dataset.da != null) S0.due[+t.dataset.da].amt = numP(t.value); else if (t.dataset.sh) S0.custom[t.dataset.sh] = t.value; info(); });
  sh.body.addEventListener('click', async e => { const b = e.target.closest('button'); if (!b) return; buzz(8); const d = b.dataset;
    if (await planDueClick(d, S0.due, rest(), S0.d)) { draw(); return; }
    if (d.pa) { S0.acct = d.pa; S0.fund = ''; } else if (d.pf) S0.fund = d.pf; else if (d.sp != null) S0.split = d.sp === '1';
    else if (d.w) { S0.who.has(d.w) ? S0.who.delete(d.w) : S0.who.add(d.w); delete S0.custom[d.w]; }
    else if (d.a === 'ppl') await mealPeopleManage(); else if (d.a === 'pd') { const v = await datePick(S0.d); if (v) S0.d = v; } else if (d.a === 'pt') { const v = await timePick(S0.t); if (v) S0.t = v; } else return;
    draw(); });
  sh.foot.onclick = async e => { if (!e.target.closest('[data-a="ok"]')) return; buzz(10);
    if (!(T() > 0)) return alertBox('請輸入總金額'); if (D() < 0 || D() > T()) return alertBox('這次付的金額要在 0 到總金額之間');
    if (D() > 0 && !accAcct(S0.acct)) return alertBox('請選付款帳戶');
    if (r2(S0.due.reduce((s, x) => s + (+x.amt || 0), 0)) > rest() + 0.004) return alertBox('排好的期數金額比尚欠的多，請調整');
    const sp = S0.split ? shares() : []; if (S0.split && Math.abs(r2(sp.reduce((s, x) => s + x.amt, 0)) - T()) > 0.004) return alertBox('分攤的金額加起來要等於總金額');
    const P = {id: 'pl' + uid(), name: (S0.name.trim() || '分次付款').slice(0, 30), total: T(), ppl: sp, due: planDueSave(S0.due, D()), rec: {cat: r.cat || '', payee: r.payee || ''}, items: (r.items || []).map(x => ({n: x.n, amt: x.amt})), made: Date.now()};
    plans().push(P);
    if (D() > 0) { const base = JSON.parse(JSON.stringify(r)); ['items', 'bill', 'pool', 'src', 'settled', 'part', 'fund'].forEach(k => delete base[k]); base.items = []; base.note = `${P.name}・分次付款第 1 次${r.note ? '\n' + r.note : ''}`;
      const x = planRec(P, D(), {base, d: S0.d, t: S0.t, acct: S0.acct, fund: S0.fund}); const i = DB.acc.recs.findIndex(y => y.id === x.id); if (i >= 0) DB.acc.recs[i] = x; else DB.acc.recs.push(x); }
    else if (!o.isNew) DB.acc.recs = DB.acc.recs.filter(y => y.id !== r.id);
    done = true; sh.close(); planDone(); toast(`✅ 已記下，尚欠 ${money(planLeft(P))}`, 2800); res(true); };
}); }

function planPay(id) { const P = planOf(id); if (!P) return; const left = planLeft(P); if (!(left > 0.004)) { toast('已經付清了'); return; }
  const next = planDues(P)[0], last = planRecs(P).slice(-1)[0], now = new Date();
  const S0 = {amt: String(next ? next.amt : left), d: ymd(now), t: hm2(now), acct: (last && last.acct) || (DB.acc.accts[0] || {}).id, fund: (last && last.fund) || ''};
  const sh = sheet({title: `付款・${P.name}`, full: true, foot: '<button class="btn pri block" data-a="ok">✓ 記下這次付款</button>'});
  const info = () => { const a = numP(S0.amt), i = $('#plRest', sh.body); if (i) i.innerHTML = a > left + 0.004 ? `<span class="bad">⚠️ 比尚欠 ${money(left)} 還多</span>` : `尚欠 ${money(left)} → 付完剩 <b>${money(left - a)}</b>`; };
  const draw = () => { const top = sh.body.scrollTop; sh.body.innerHTML = `<div class="field"><label>這次付多少</label><input id="plAmt" inputmode="decimal" value="${S0.amt}"></div><button class="btn block" data-a="all">全部付清 ${money(left)}</button><div class="plRest card" id="plRest"></div>
      <div class="lbl">付款時間</div>${planWhen(S0)}<div class="lbl">付款帳戶</div>${planAccts(S0.acct, S0.fund)}`; sh.body.scrollTop = top; info(); };
  draw();
  sh.body.addEventListener('input', e => { if (e.target.id === 'plAmt') { S0.amt = e.target.value; info(); } });
  sh.body.addEventListener('click', async e => { const b = e.target.closest('button'); if (!b) return; buzz(8); const d = b.dataset;
    if (d.pa) { S0.acct = d.pa; S0.fund = ''; } else if (d.pf) S0.fund = d.pf; else if (d.a === 'all') S0.amt = String(left); else if (d.a === 'pd') { const v = await datePick(S0.d); if (v) S0.d = v; } else if (d.a === 'pt') { const v = await timePick(S0.t); if (v) S0.t = v; } else return; draw(); });
  let busy_ = false;
  sh.foot.onclick = e => { if (!e.target.closest('[data-a="ok"]') || busy_) return; buzz(10); const a = r2(numP(S0.amt));
    if (!(a > 0)) return alertBox('請輸入這次付的金額'); if (a > planLeft(P) + 0.004) return alertBox(`最多只能付 ${money(planLeft(P))}。總價有變的話，先到付款明細改總金額。`); if (!accAcct(S0.acct)) return alertBox('請選付款帳戶');
    busy_ = true; DB.acc.recs.push(planRec(P, a, S0)); sh.close(); planDone(); toast(planLeft(P) > 0.004 ? `✅ 已付款，尚欠 ${money(planLeft(P))}` : '🎉 已付清', 2800); };
}

function planEdit(id, after) { const P = planOf(id); if (!P) return; const paid = planPaid(P), S0 = {name: P.name, total: String(P.total), due: planDues(P)};
  const rest = () => r2(numP(S0.total) - paid);
  const sh = sheet({title: '✎ 改總金額・期數', full: true, foot: '<button class="btn pri block" data-a="ok">✓ 儲存</button>'});
  const info = () => { const n = $('#plDN', sh.body); if (n) n.innerHTML = planDueNote(S0.due, rest()); const i = $('#plRest', sh.body); if (i) i.innerHTML = `已付 ${money(paid)}・尚欠 <b>${money(Math.max(0, rest()))}</b>`; };
  const draw = () => { const top = sh.body.scrollTop; sh.body.innerHTML = `<div class="field"><label>名稱</label><input id="plName" value="${esc(S0.name)}"></div><div class="field"><label>總金額</label><input id="plTotal" inputmode="decimal" value="${S0.total}"></div><div class="plRest card" id="plRest"></div><div class="lbl">下次付款（可以不設定）</div>${planDueRows(S0.due)}<div id="plDN"></div>`; sh.body.scrollTop = top; info(); };
  draw();
  sh.body.addEventListener('input', e => { const t = e.target; if (t.id === 'plName') S0.name = t.value; else if (t.id === 'plTotal') S0.total = t.value; else if (t.dataset.da != null) S0.due[+t.dataset.da].amt = numP(t.value); info(); });
  sh.body.addEventListener('click', async e => { const b = e.target.closest('button'); if (!b) return; buzz(8); if (await planDueClick(b.dataset, S0.due, rest(), ymd(new Date()))) draw(); });
  sh.foot.onclick = e => { if (!e.target.closest('[data-a="ok"]')) return; buzz(10); const T = r2(numP(S0.total));
    if (!(T > 0) || T < paid - 0.004) return alertBox(`總金額不能比已經付的 ${money(paid)} 少`); if (r2(S0.due.reduce((s, x) => s + (+x.amt || 0), 0)) > T - paid + 0.004) return alertBox('排好的期數金額比尚欠的多，請調整');
    if (T !== P.total && (P.ppl || []).length) { let rs = T; P.ppl = P.ppl.map((x, i, A) => { const v = i === A.length - 1 ? r2(rs) : Math.round(x.amt * T / P.total); rs = r2(rs - v); return {p: x.p, amt: v}; }); }
    P.name = (S0.name.trim() || P.name).slice(0, 30); P.total = T; P.due = planDueSave(S0.due, paid); sh.close(); planDone(); if (after) after(); toast('✅ 已儲存'); };
}

function planView(id) { const P = planOf(id); if (!P) { toast('找不到這筆分次付款'); return; }
  const sh = sheet({title: `💳 ${P.name}`, full: true, foot: '<div class="plFoot"></div>'});
  const draw = () => { if (!planOf(id)) return; const paid = planPaid(P), left = planLeft(P), R = planRecs(P), D = P.closed ? [] : planDues(P), today = ymd(new Date());
    sh.body.innerHTML = `<div class="plSum card"><div><small>總金額</small><b>${money(P.total)}</b></div><div><small>已付</small><b>${money(paid)}</b></div><div><small>尚欠</small><b class="${left > 0.004 ? 'neg' : 'pos'}">${money(Math.max(0, left))}</b></div></div>
      ${left <= 0.004 ? '<div class="plState">✓ 已付清</div>' : P.closed ? '<div class="plState">⏸ 已停止，不再付款</div>' : ''}
      ${D.length ? `<div class="lbl">接下來要付</div>${D.map(x => `<div class="plRow card ${x.d < today ? 'late' : ''}"><span class="grow">📅 ${planMD(x.d)}${x.d < today ? '・逾期' : x.d === today ? '・今天' : ''}</span><b>${money(x.amt)}</b></div>`).join('')}` : ''}
      <div class="lbl">付款紀錄</div>${R.length ? R.map((r, i) => `<button class="plRow card" data-r="${r.id}"><span class="grow"><b>第 ${i + 1} 次</b><small>${r.d.replace(/-/g, '/')} ${r.t || ''}・${esc(acctTxt(r.acct))}</small></span><b>${money(r.amt)}</b><i>›</i></button>`).join('') : '<div class="small muted">還沒有付款</div>'}
      ${(P.ppl || []).length ? `<div class="lbl">整筆分攤</div>${P.ppl.map(x => `<div class="plRow card"><span class="grow">${esc(aWho(x.p).icon)} ${esc(aWho(x.p).name)}</span><b>${money(x.amt)}</b></div>`).join('')}` : ''}
      ${(P.items || []).length ? `<div class="lbl">品項</div>${P.items.map(x => `<div class="plRow card"><span class="grow">${esc(x.n)}</span><b>${money(x.amt)}</b></div>`).join('')}` : ''}`;
    $('.plFoot', sh.foot).innerHTML = `${left > 0.004 && !P.closed ? '<button class="btn pri" data-a="pay">💵 付款</button>' : ''}<div><button class="btn" data-a="edit">✎ 修改</button>${left > 0.004 ? `<button class="btn" data-a="stop">${P.closed ? '▶ 恢復' : '⏸ 停止'}</button>` : ''}<button class="btn danger" data-a="del">🗑 刪除</button></div>`; };
  draw();
  sh.body.onclick = async e => { const b = e.target.closest('[data-r]'); if (!b) return; buzz(8); const r = DB.acc.recs.find(x => x.id === b.dataset.r); if (r) { await accEdit(r); draw(); } };
  sh.foot.onclick = async e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(10); const a = b.dataset.a;
    if (a === 'pay') { sh.close(); planPay(id); } else if (a === 'edit') planEdit(id, draw);
    else if (a === 'stop') { if (!P.closed && !await ask('停止這筆分次付款？（例如取消訂單）\n已付的紀錄會保留；有退款的話，另外記一筆收入。', '停止')) return; P.closed = !P.closed; planDone(); draw(); }
    else if (a === 'del') { if (!await ask('刪除這個分次付款？\n已經記的付款會保留在帳本裡，只是不再追蹤尚欠。', '刪除', true)) return; DB.acc.recs.forEach(r => { if (r.ins === id) delete r.ins; }); DB.acc.plans = plans().filter(x => x !== P); sh.close(); planDone(); toast('已刪除'); } };
}
function planList() { const sh = sheet({title: '💳 分次付款', full: true});
  const L = plans().slice().sort((a, b) => planActive(b) - planActive(a) || b.made - a.made);
  sh.body.innerHTML = L.map(planRowHtml).join('') || '<div class="empty">還沒有分次付款</div>';
  sh.body.onclick = e => { const b = e.target.closest('[data-plan]'); if (!b) return; buzz(8); sh.close(); planView(b.dataset.plan); }; }
function planRowHtml(P) { const left = planLeft(P), n = !P.closed && planDues(P)[0], today = ymd(new Date());
  return `<button class="plRow card ${n && n.d < today ? 'late' : ''}" data-plan="${P.id}"><span class="grow"><b>${esc(P.name)}</b><small>${left <= 0.004 ? '✓ 已付清' : P.closed ? '⏸ 已停止' : n ? `${n.d < today ? '逾期・' : '下次 '}${planMD(n.d)}　${money(n.amt)}` : '未排日期'}</small></span><span class="plR"><small>${left > 0.004 ? '尚欠' : '總金額'}</small><b>${money(left > 0.004 ? left : P.total)}</b></span><i>›</i></button>`; }
function planCardHtml() { if (!plans().length) return ''; const L = plans().filter(planActive).sort((a, b) => ((planDues(a)[0] || {}).d || '9').localeCompare((planDues(b)[0] || {}).d || '9'));
  return `<div class="plCard card"><div class="acDH"><b>💳 待付款</b><button class="btn sm" data-a="planAll">全部</button></div>${L.map(planRowHtml).join('') || '<div class="small muted">目前沒有要付的款項</div>'}</div>`; }
function planRmItems(now = Date.now()) { return (DB.acc.plans || []).filter(planActive).flatMap(P => planDues(P).map((x, i) => ({id: `plan_${P.id}_${i}`, at: new Date(`${x.d}T${PLAN_HM}:00`).getTime(), open: 'plan:' + P.id, title: `💳 今天要付款：${P.name}`, text: `這期 ${money(x.amt)}，尚欠 ${money(planLeft(P))}。點這裡打開付款明細。`})).filter(x => x.at > now)); }
