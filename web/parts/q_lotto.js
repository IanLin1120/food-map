/* ---------- 掃描・截圖 二選一 ---------- */
function invScanPick() { buzz(12);
  const sh = sheet({title: '📷 掃描・匯入發票', html: `<div class="isPick">
    <button class="isOpt card" data-a="scan"><span class="isI">📷</span><b>掃描</b><small>電子發票 QR Code<br>傳統發票號碼・日期</small><em>可以連續掃好幾張</em></button>
    <button class="isOpt card" data-a="shot"><span class="isI">🖼️</span><b>截圖</b><small>發票大師等 App 的<br>發票畫面截圖</small><em>AI 讀取，可以多選</em></button></div>`});
  sh.body.onclick = e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(10); sh.close(); if (b.dataset.a === 'scan') openInvScan(); else $('#invShotPick').click(); }; }

/* ---------- 對發票：每單數月 25 日開出前兩個月的號碼（例：1/25 開 11-12 月） ---------- */
const LOT_P = [[8, '頭獎', 200000], [7, '二獎', 40000], [6, '三獎', 10000], [5, '四獎', 4000], [4, '五獎', 1000], [3, '六獎', 200]];
const lotDB = () => (DB.scfg.lotto = DB.scfg.lotto || {});
const lotKey = d => { if (!d) return ''; const [y, m] = d.split('-').map(Number); const s = m % 2 ? m : m - 1; return String(y - 1911) + String(s).padStart(2, '0'); };
const lotLabel = k => `${+k.slice(0, -2)}年 ${+k.slice(-2)}-${+k.slice(-2) + 1}月`;
const lotDraw = k => { const y = +k.slice(0, -2) + 1911, m = +k.slice(-2); return new Date(y, m + 1, 25, 13, 30); };   /* 期別最後一個月的下個月 25 日 */
const lotPrev = k => { let y = +k.slice(0, -2), m = +k.slice(-2) - 2; if (m < 1) { m = 11; y--; } return y + String(m).padStart(2, '0'); };
const lotNext = k => { let y = +k.slice(0, -2), m = +k.slice(-2) + 2; if (m > 12) { m = 1; y++; } return y + String(m).padStart(2, '0'); };
const lotMD = d => `${d.getFullYear() - 1911}/${d.getMonth() + 1}/${d.getDate()}（${MWD[d.getDay()]}）`;
const lotLatest = () => { let k = lotKey(ymd(new Date())); while (lotDraw(k) > new Date()) k = lotPrev(k); return k; };   /* 最近一期已經開獎的 */
const lotClaimEnd = (k, D) => { const c = D && D.claim && D.claim.match(/至(\d+)年(\d+)月(\d+)日/); if (c) return new Date(+c[1] + 1911, c[2] - 1, +c[3], 23, 59); const d = lotDraw(k); return new Date(d.getFullYear(), d.getMonth() + 4, 5, 23, 59); };
function lotPrize(no, D) { if (!D || !/^[A-Z]{2}\d{8}$/.test(no || '')) return null; const s = no.slice(2);
  if (s === D.sp) return {n: '特別獎', amt: 10000000, m: 8}; if (s === D.gp) return {n: '特獎', amt: 2000000, m: 8};
  let best = null; (D.fp || []).forEach(f => { let L = 0; while (L < 8 && s[7 - L] === f[7 - L]) L++; const p = LOT_P.find(x => x[0] === L) || (L > 8 ? LOT_P[0] : null); if (L >= 3 && (!best || L > best.m)) best = {n: p[1], amt: p[2], m: L, f}; });
  if (!best) (D.add || []).forEach(a => { if (s.endsWith(a)) best = {n: '增開六獎', amt: 200, m: 3, f: a}; }); return best; }
const lotWin = v => { const D = lotDB()[lotKey(v.date)]; return D ? lotPrize(v.no, D) : null; };
/* 財政部網站：https://www.etax.nat.gov.tw/etw-main/ETW183W2_11509/ */
const TXTCB = {}; window.__nbTxt = (id, ok, t) => { const f = TXTCB[id]; if (!f) return; delete TXTCB[id]; ok ? f[0](t) : f[1](new Error(t || '下載失敗')); };
function lotGet(url) { if (IS_APP && NB.httpText) return new Promise((res, rej) => { const id = 't' + uid(); TXTCB[id] = [res, rej]; setTimeout(() => { if (TXTCB[id]) { delete TXTCB[id]; rej(new Error('逾時')); } }, 25000); NB.httpText(id, url); });
  return fetch(url).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); }).catch(() => { throw new Error(IS_APP ? '需要更新到 v3.92 以上的 App 才能下載號碼' : '網頁版不能連到財政部網站，請在 App 裡使用或手動輸入'); }); }
function lotParse(html) { const t = String(html).replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
  const sp = t.match(/特別獎\D{0,80}?(\d{8})(?!\d)/), gp = t.match(/特獎\D{0,80}?(\d{8})(?!\d)/), fp = t.match(/頭獎\D{0,80}?(\d{8})\D{1,40}?(\d{8})\D{1,40}?(\d{8})(?!\d)/);
  if (!sp || !gp || !fp) return null; const D = {sp: sp[1], gp: gp[1], fp: [fp[1], fp[2], fp[3]], add: [], at: Date.now()};
  const ad = t.match(/增開六獎\s*((?:\d{3}(?!\d)[\s、,，]*){1,4})/); if (ad) D.add = ad[1].match(/\d{3}/g) || [];
  const cl = t.match(/領獎期間自\s*(\d+)\s*年\s*(\d+)\s*月\s*(\d+)\s*日起至\s*(\d+)\s*年\s*(\d+)\s*月\s*(\d+)\s*日止/); if (cl) D.claim = `${cl[1]}年${cl[2]}月${cl[3]}日起至${cl[4]}年${cl[5]}月${cl[6]}日止`;
  return D; }
async function lotFetch(k) { const h = await lotGet(`https://www.etax.nat.gov.tw/etw-main/ETW183W2_${k}/`), D = lotParse(h); if (!D) throw new Error('網頁裡找不到這期的號碼（可能還沒公布）'); lotDB()[k] = D; saveScfg(); return D; }
/* 有發票的期別 + 最近兩期 */
function lotKeys() { const set = new Set(invList().map(v => lotKey(v.date)).filter(Boolean)), L = lotLatest(); set.add(L); set.add(lotNext(L)); Object.keys(lotDB()).forEach(k => set.add(k)); return [...set].sort().reverse(); }
const lotInvs = k => invList().filter(v => lotKey(v.date) === k && /^[A-Z]{2}\d{8}$/.test(v.no));
/* 打開 App 時：開獎後還沒下載的期別自動下載、對獎；有中獎就提醒一次 */
async function lotAuto() { const ks = lotKeys().filter(k => lotDraw(k) <= new Date() && !lotDB()[k] && lotInvs(k).length && Date.now() - lotDraw(k) < 200 * 864e5).slice(0, 3); let msg = [];
  for (const k of ks) { try { const D = await lotFetch(k), W = lotInvs(k).map(v => lotPrize(v.no, D)).filter(Boolean); DB.scfg.lotSeen = DB.scfg.lotSeen || {};
    if (!DB.scfg.lotSeen[k]) { DB.scfg.lotSeen[k] = 1; saveScfg(); if (W.length) msg.push(`${lotLabel(k)} 中 ${W.length} 張 ${money(W.reduce((a, w) => a + w.amt, 0))}`); } } catch (e) {} }
  if (ks.length && curTab === 'Inv') renderInv(); if (msg.length) { buzz(80); toast('🎉 對發票：' + msg.join('、') + '！到「🎯 對發票」看看', 6000); } }
function lotNoHtml(no, w) { const s = no.slice(2), m = w ? w.m : 0; return `<span class="ltNo"><i>${no.slice(0, 2)}</i>${s.slice(0, 8 - m)}${m ? `<b>${s.slice(8 - m)}</b>` : ''}</span>`; }
function lotPage() {
  const sh = sheet({title: '🎯 對發票', full: true, foot: '<button class="btn block" data-a="upd">🔄 更新開獎號碼</button>'});
  let quick = '';
  const draw = () => { const ks = lotKeys(), now = new Date(), nk = ks.filter(k => lotDraw(k) > now).pop() || lotNext(lotLatest()), nd = lotDraw(nk), days = Math.ceil((nd - now) / 864e5);
    let wn = 0, wa = 0, wait = 0; ks.forEach(k => { const D = lotDB()[k]; if (!D) return; lotInvs(k).forEach(v => { const w = lotPrize(v.no, D); if (!w) return; wn++; wa += w.amt; if (!v.lotGot && lotClaimEnd(k, D) > now) wait++; }); });
    const L = lotLatest(), LD = lotDB()[L]; let qr = '';
    if (quick.length >= 3) { if (!LD) qr = `<span class="muted">${lotLabel(L)} 還沒下載號碼</span>`; else { const s = quick; const hit = [LD.sp, LD.gp, ...LD.fp, ...(LD.add || [])].some(n => n.endsWith(s.slice(-3)));
        qr = s.length < 8 ? (hit ? `<b class="ltHit">⚠️ 末三碼 ${s.slice(-3)} 有對中，請輸入完整 8 碼確認</b>` : `<span>😌 ${s.slice(-3)} 沒有中</span>`) : (() => { const w = lotPrize('XX' + s, LD); return w ? `<b class="ltHit">🎉 ${w.n} ${money(w.amt)}</b>` : '<span>😌 沒有中獎</span>'; })(); } }
    sh.body.innerHTML = `<div class="ltHero card"><div class="ltHT"><small>下一次開獎</small><b>${lotMD(nd)}</b><em>${lotLabel(nk)}・已存 ${lotInvs(nk).length} 張</em></div><div class="ltDay"><b>${days}</b><small>天後</small></div></div>
      <div class="ltSum"><span><small>累計中獎</small><b>${wn} 張</b></span><span><small>累計獎金</small><b>${money(wa)}</b></span><span><small>待領獎</small><b class="${wait ? 'hot' : ''}">${wait} 張</b></span></div>
      <div class="ltQ card"><div class="ltQH"><b>🔢 快速對獎</b><small>${lotLabel(L)}</small></div><input id="ltQi" inputmode="numeric" maxlength="8" placeholder="輸入發票末 3 碼或完整 8 碼" value="${esc(quick)}"><div class="ltQr" id="ltQr">${qr || '<span class="muted">沒存進來的紙本發票也可以在這裡對</span>'}</div></div>
      <div class="svH"><b>各期對獎結果</b><small>點一期看號碼和中獎發票</small></div>
      <div class="ltList">${ks.map(k => { const D = lotDB()[k], I = lotInvs(k), drawn = lotDraw(k) <= now, W = D ? I.map(v => lotPrize(v.no, D)).filter(Boolean) : [], amt = W.reduce((a, w) => a + w.amt, 0);
        const st = !drawn ? `<span class="woPill">⏳ ${lotDraw(k).getMonth() + 1}/25 開獎</span>` : !D ? '<span class="woPill due">未下載號碼</span>' : W.length ? `<span class="woPill ltW">🎉 中 ${W.length} 張</span>` : '<span class="woPill end">沒有中獎</span>';
        return `<button class="ltP card ${W.length ? 'win' : ''}" data-k="${k}"><div class="woRT"><b>${lotLabel(k)}</b><small>${drawn ? lotMD(lotDraw(k)) + ' 開獎' : '還沒開獎'}・${I.length} 張發票</small></div><div class="ltPR">${st}${W.length ? `<b>${money(amt)}</b>` : ''}</div><i>›</i></button>`; }).join('')}</div>
      <div class="small muted rmNote">中獎號碼來自財政部稅務入口網。雲端發票專屬獎由財政部直接對獎、通知載具，這裡不包含。</div>`;
    const qi = $('#ltQi', sh.body); qi.oninput = () => { quick = qi.value.replace(/\D/g, ''); const pos = qi.selectionStart; draw(); const q2 = $('#ltQi', sh.body); q2.focus(); try { q2.setSelectionRange(pos, pos); } catch (e) {} }; };
  draw();
  const upd = async quiet => { const ks = lotKeys().filter(k => lotDraw(k) <= new Date() && (!lotDB()[k] || !quiet)).slice(0, quiet ? 3 : 6); if (!ks.length) return; if (!quiet) busy('下載開獎號碼…'); let ok = 0, er = '';
    for (const k of ks) { try { await lotFetch(k); ok++; } catch (e) { er = e.message; } } if (!quiet) busy(false); if (!sh.closed) draw(); renderInv();
    if (!quiet) toast(ok ? `✅ 已更新 ${ok} 期開獎號碼` : '❌ ' + er, 4000); };
  upd(true);
  sh.body.onclick = e => { const b = e.target.closest('[data-k]'); if (!b) return; buzz(10); lotPeriod(b.dataset.k, () => { if (!sh.closed) draw(); }); };
  sh.foot.onclick = e => { if (e.target.closest('[data-a="upd"]')) { buzz(12); upd(false); } }; }
function lotPeriod(k, onDone) {
  const sh = sheet({title: '🎯 ' + lotLabel(k), full: true, foot: '<button class="btn" data-a="man">✍️ 手動輸入號碼</button><button class="btn pri" data-a="dl">🔄 下載號碼</button>', onClose() { renderInv(); onDone && onDone(); }});
  let showAll = false;
  const draw = () => { const D = lotDB()[k], now = new Date(), drawn = lotDraw(k) <= now, I = lotInvs(k).sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')));
    const W = D ? I.map(v => ({v, w: lotPrize(v.no, D)})).filter(x => x.w).sort((a, b) => b.w.amt - a.w.amt) : [], miss = D ? I.filter(v => !lotPrize(v.no, D)) : I, ce = D ? lotClaimEnd(k, D) : null, left = ce ? Math.ceil((ce - now) / 864e5) : 0;
    const big = (lb, amt, n, cls) => `<div class="ltR ${cls || ''}"><span><b>${lb}</b><small>${amt}</small></span><em>${n}</em></div>`;
    sh.body.innerHTML = `${D ? `<div class="ltNums card">${big('特別獎', '1,000 萬元', D.sp)}${big('特獎', '200 萬元', D.gp)}<div class="ltR"><span><b>頭獎</b><small>20 萬元</small></span><em class="ltF">${D.fp.map(f => `<i>${f.slice(0, 5)}<u>${f.slice(5)}</u></i>`).join('')}</em></div>${(D.add || []).length ? big('增開六獎', '200 元', D.add.join('　')) : ''}
        <div class="ltRule">頭獎號碼末 7～3 碼相同：二獎 4 萬・三獎 1 萬・四獎 4 千・五獎 1 千・六獎 2 百</div></div>
        <div class="woSt card ${left < 0 ? 'end' : ''}"><div><small>領獎期間</small><b>${esc(D.claim ? D.claim.replace(/起至/, ' ～ ').replace(/止$/, '') : `到 ${lotMD(ce)}`)}</b><em>${left >= 0 ? `還有 ${left} 天可以領獎` : '已經過了領獎期限'}</em></div></div>`
      : drawn ? `<div class="woEmpty card"><span>📥</span><b>還沒有這期的號碼</b><small>按下面「🔄 下載號碼」從財政部網站下載，或手動輸入</small></div>`
      : `<div class="woEmpty card"><span>⏳</span><b>${lotMD(lotDraw(k))} 開獎</b><small>開獎後打開 App 會自動下載號碼、幫你對獎</small></div>`}
      ${D ? `<div class="svH"><b>${W.length ? `🎉 中獎發票 ${W.length} 張` : '這期沒有中獎'}</b><small>${W.length ? '合計 ' + money(W.reduce((a, x) => a + x.w.amt, 0)) : `${I.length} 張都對過了`}</small></div>
        ${W.map(({v, w}) => `<div class="ltWin card"><div class="ltWH">${lotNoHtml(v.no, w)}<span class="woPill ltW">${w.n}</span></div><div class="ltWB"><span>${esc(invSeller(v))}・${dayLabel(v.date)}</span><b>${money(w.amt)}</b></div>
          <div class="crTwo"><button class="btn sm" data-no="${v.no}">🧾 發票明細</button><button class="btn sm ${v.lotGot ? 'pri' : ''}" data-got="${v.no}">${v.lotGot ? '✓ 已領獎' : '標記已領獎'}</button></div></div>`).join('')}` : ''}
      ${miss.length ? `<button class="ltMore" data-a="all">${D ? '沒有中獎的' : '這期的'}發票 ${miss.length} 張 <i>${showAll ? '收起' : '展開'}</i></button>${showAll ? `<div class="ltMiss card">${miss.map(v => `<button data-no="${v.no}">${lotNoHtml(v.no, null)}<small>${esc(invSeller(v))}・${v.date.slice(5).replace('-', '/')}</small></button>`).join('')}</div>` : ''}` : I.length ? '' : '<div class="empty" style="padding:1rem">這期沒有存發票</div>'}`;
    $('[data-a="dl"]', sh.foot).disabled = !drawn; };
  draw();
  sh.body.onclick = async e => { const b = e.target.closest('[data-no],[data-got],[data-a]'); if (!b) return; buzz(8);
    if (b.dataset.got) { const v = DB.invs[b.dataset.got]; if (v) { v.lotGot = v.lotGot ? 0 : Date.now(); saveInvs(); draw(); } return; }
    if (b.dataset.no) { openInvDetail(b.dataset.no); return; } if (b.dataset.a === 'all') { showAll = !showAll; draw(); } };
  sh.foot.onclick = async e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(12);
    if (b.dataset.a === 'dl') { busy('下載開獎號碼…'); try { await lotFetch(k); busy(false); toast('✅ 已下載 ' + lotLabel(k)); draw(); } catch (er) { busy(false); toast('❌ ' + er.message, 4000); } return; }
    const D = await lotManual(k); if (D) { lotDB()[k] = D; saveScfg(); draw(); } }; }
function lotManual(k) { return new Promise(res => { const D0 = lotDB()[k] || {fp: []};
  let done = false; const sh = sheet({title: '✍️ ' + lotLabel(k) + ' 號碼', foot: '<button class="btn pri block" data-a="ok">儲存</button>', onClose() { if (!done) res(null); }});
  const inp = (id, lb, v, ph) => `<div class="lbl">${lb}</div><input id="${id}" inputmode="numeric" maxlength="8" placeholder="${ph || '8 位數字'}" value="${esc(v || '')}">`;
  sh.body.innerHTML = inp('lmS', '特別獎（1,000 萬）', D0.sp) + inp('lmG', '特獎（200 萬）', D0.gp) + `<div class="lbl">頭獎（20 萬，三組）</div><div class="ltIn3">${[0, 1, 2].map(i => `<input id="lmF${i}" inputmode="numeric" maxlength="8" placeholder="第 ${i + 1} 組" value="${esc(D0.fp[i] || '')}">`).join('')}</div>`
    + `<div class="lbl">增開六獎（可不填，3 位數，用空白分開）</div><input id="lmA" inputmode="numeric" placeholder="例如 123 456" value="${esc((D0.add || []).join(' '))}">`;
  sh.foot.onclick = () => { const g = id => $('#' + id, sh.body).value.replace(/\D/g, ''), D = {sp: g('lmS'), gp: g('lmG'), fp: [g('lmF0'), g('lmF1'), g('lmF2')].filter(Boolean), add: ($('#lmA', sh.body).value.match(/\d{3}/g) || []), at: Date.now(), man: 1, claim: D0.claim};
    if (![D.sp, D.gp, ...D.fp].every(x => /^\d{8}$/.test(x)) || !D.fp.length) { toast('特別獎、特獎、頭獎都要是 8 位數字'); return; } buzz(12); done = true; res(D); sh.close(); }; }); }
