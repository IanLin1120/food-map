/* ---------- 點餐時間（v4.0.7） ----------
   m.at：這一餐預計什麼時候點餐（時間戳；沒有 = 現在／沒指定）
   可以先提早訂好，實際當天晚上或隔天才點；選了別天，這一餐會移到那一天。
   線上點餐的設定、分享文字、點餐網頁也會顯示「點餐時間」 */
const hm2 = d => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
/* 今天 18:00／明天 12:00／12/16（三）18:00 */
function whenTxt(ms) { const d = new Date(ms), t0 = new Date(); t0.setHours(0, 0, 0, 0); const dd = new Date(d); dd.setHours(0, 0, 0, 0); const k = Math.round((dd - t0) / 864e5);
  return `${k === 0 ? '今天' : k === 1 ? '明天' : k === 2 ? '後天' : k === -1 ? '昨天' : `${d.getMonth() + 1}/${d.getDate()}（${MWD[d.getDay()]}）`} ${hm2(d)}`; }
/* 選點餐時間：快速選＋自訂日期時間；回傳 Date，'now' = 現在（不指定），null = 取消 */
function whenPick(cur, title = '🕒 點餐時間') {
  return new Promise(res => { let done = false, d = cur ? new Date(cur) : null;
    const at = (dayAdd, H, M) => { const x = new Date(); x.setDate(x.getDate() + dayAdd); x.setHours(H, M, 0, 0); return x; };
    const QQ = [['⚡', '現在', null], ['🌤️', '今天中午', at(0, 12, 0)], ['🌙', '今天晚上', at(0, 18, 0)], ['🌅', '明天早上', at(1, 7, 30)], ['🌤️', '明天中午', at(1, 12, 0)], ['🌙', '明天晚上', at(1, 18, 0)]];
    const sh = sheet({title, foot: '<button class="btn pri block" data-a="ok">確定</button>', onClose() { if (!done) res(null); }});
    const draw = () => { sh.body.innerHTML = `<div class="small muted" style="margin:-.2rem 0 .8rem">可以先把餐點訂好，設定實際要點餐的時間（例如今天晚上、明天中午）。選別天的話，這一餐會移到那一天。</div>
      <div class="lbl">快速選</div><div class="prQ n3">${QQ.map((q, i) => `<button data-q="${i}" class="${q[2] ? (+q[2] === +d ? 'on' : '') : (d === null ? 'on' : '')}"><i>${q[0]}</i><b>${q[1]}</b><small>${q[2] ? `${q[2].getMonth() + 1}/${q[2].getDate()} ${hm2(q[2])}` : '不指定'}</small></button>`).join('')}</div>
      <div class="lbl">自訂日期時間</div><div class="prC"><button class="btn" data-a="d">📅 ${ymd(d || new Date()).replace(/-/g, '/')}（${MWD[(d || new Date()).getDay()]}）</button><button class="btn" data-a="t">🕒 ${hm2(d || new Date())}</button></div>
      <div class="rmNext card"><div><small>點餐時間</small><b>${d ? whenTxt(d) : '現在（不指定）'}</b></div></div>`; };
    draw();
    sh.body.onclick = async e => { const b = e.target.closest('button'); if (!b) return; buzz(8);
      if (b.dataset.q != null) { const q = QQ[+b.dataset.q]; d = q[2] ? new Date(q[2]) : null; draw(); return; }
      if (!d) { d = new Date(); d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5, 0, 0); }
      if (b.dataset.a === 'd') { const v = await datePick(ymd(d)); if (v) { const x = ymdDate(v); d.setFullYear(x.getFullYear(), x.getMonth(), x.getDate()); } }
      else if (b.dataset.a === 't') { const v = await timePick(hm2(d)); if (v) { const [H, M] = v.split(':'); d.setHours(+H, +M, 0, 0); } }
      draw(); };
    sh.foot.onclick = () => { buzz(12); done = true; sh.close(); res(d ? d : 'now'); }; });
}
/* 設定一餐的點餐時間；日期不同就把這一餐搬到那一天 */
function mealSetAt(m, d) { const from = mealDateOf(m);
  if (d === 'now' || !d) { delete m.at; saveDays(); return from; }
  m.at = d.getTime(); m.t = hm2(d); const k = ymd(d);
  if (from && from !== k) { const L = DB.days[from] || [], i = L.indexOf(m); if (i >= 0) L.splice(i, 1); if (!L.length) delete DB.days[from]; (DB.days[k] = DB.days[k] || []).push(m);
    const r = typeof webOf === 'function' && webOf(m); if (r) { r.date = k; saveMcfg(); } }
  saveDays(); return k; }
async function mealWhenEdit(m) { const v = await whenPick(m.at); if (!v) return false; const from = mealDateOf(m), k = mealSetAt(m, v);
  const r = typeof webOf === 'function' && webOf(m); if (r && !r.end) { r.at = m.at || 0; saveMcfg(); try { await shPublish(r.t, 'upd', {at: m.at || 0}, shB64u.dec(r.k)); } catch (e) {} }
  if (k && from && k !== from) { Meal.sel = k; const d = ymdDate(k); Meal.ym = [d.getFullYear(), d.getMonth()]; toast(`🕒 已移到 ${d.getMonth() + 1}/${d.getDate()}（${MWD[d.getDay()]}）`); }
  else toast(m.at ? '🕒 點餐時間：' + whenTxt(m.at) : '🕒 點餐時間：現在');
  mealChanged(); return true; }
