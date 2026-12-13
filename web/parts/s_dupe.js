/* ---------- 收藏地點：重複檢查、合併、地址改了重新定位 ---------- */
const plNorm = x => String(x || '').replace(/[\s\-－–—_・·.,，。()（）\[\]【】]/g, '').toLowerCase();
const plNear = (a, b, d) => a && b && a.lat != null && b.lat != null && Math.abs(a.lat - b.lat) < (d || 6e-4) && Math.abs(a.lon - b.lon) < (d || 6e-4) * 1.1;
const twN = s => String(s || '').replace(/臺/g, '台');
/* 從地址抓出縣市＋鄉鎮市區（例如 苗栗縣 頭份市） */
function addrTown(a) { const s = twN(String(a || '').replace(/^\d{3,6}\s*/, '').replace(/^(台灣|臺灣)/, '')); const m = s.match(/^(.{2}[縣市])(.{1,3}?[市鎮鄉區])/); return m ? {c: m[1], t: m[2]} : null; }
const posTown = (lat, lon) => { if (lat == null || !TW.init()) return null; const t = TW.townAt(lon, lat); return t ? {c: twN(t.county), t: twN(t.name)} : null; };
/* 用地址找座標，並確認找到的位置真的在地址寫的鄉鎮（以前「頭份市中華路」會被找到「苗栗市中華路」） */
async function geoAddrChk(addr) { const want = addrTown(addr); let r = null, err = '';
  try { r = await geoAddr(addr); } catch (e) { err = e.message; }
  const same = x => { const g = x && posTown(x.lat, x.lon); return !want || !g || (g.c === want.c && g.t === want.t); };
  if ((!r || !same(r)) && want) { const g = areaGeo({c: TW.counties[want.c] ? want.c : want.c.replace(/台/g, '臺'), t: want.t}) || areaGeo({c: want.c.replace(/台/g, '臺'), t: want.t.replace(/台/g, '臺')});
    if (g) { const q = String(addr).replace(/^\d{3,6}\s*/, '').replace(/.{1,4}里(?=.{1,6}[路街道])/, '');
      try { const L = S.gkey ? await gPlaces(q, null, {n: 5, area: g}) : await nomSearch(q, null, g); const x = L.find(same); if (x) r = x; } catch (e) {}
      if (!r || !same(r)) { try { const L = await nomSearch(q.replace(/\d+(之\d+)?(-\d+)?號.*$/, ''), null, g); const x = L.find(same); if (x) r = Object.assign({}, x, {rough: 1}); } catch (e) {} } } }
  if (!r) throw new Error(err || `找不到「${addr}」這個地址`);
  return {lat: r.lat, lon: r.lon, addr: r.addr, ok: same(r), rough: !!r.rough, got: posTown(r.lat, r.lon), want}; }
/* 三選一的小視窗 */
function choose3(title, msg, opts) { return new Promise(res => { let done = false; const sh = sheet({title, onClose() { if (!done) res(null); }, html: `<div class="small" style="line-height:1.6;margin-bottom:.8rem;white-space:pre-line">${esc(msg)}</div><div class="ch3">${opts.map(o => `<button class="btn ${o.pri ? 'pri' : ''} block" data-k="${o.k}">${esc(o.t)}</button>`).join('')}</div>`});
  sh.body.onclick = e => { const b = e.target.closest('[data-k]'); if (!b) return; buzz(10); done = true; sh.close(); res(b.dataset.k); }; }); }
/* 新增收藏前：同名（或很近、名字相似）的已經收藏過了 */
function placeDupOf(d) { const n = plNorm(d.name); if (!n) return null;
  return DB.places.find(p => p !== d && p.id !== d.id && !isTruck(p) && plNorm(p.name) === n) || DB.places.find(p => p !== d && p.id !== d.id && !isTruck(p) && plNear(p, d, 3e-4) && (plNorm(p.name).includes(n) || n.includes(plNorm(p.name)))) || null; }
/* 重複的收藏（同名）：一組一組列出來 */
function placeDupes() { const G = {}; DB.places.forEach(p => { if (isTruck(p)) return; const k = plNorm(p.name); if (k) (G[k] = G[k] || []).push(p); }); return Object.values(G).filter(L => L.length > 1); }
const plRefs = p => { let n = 0; Object.values(DB.days || {}).forEach(L => (L || []).forEach(m => { if (m.place === p.id) n++; })); Object.values(DB.lists || {}).forEach(L => (L || []).forEach(l => { if (l.place === p.id) n++; })); Object.values(DB.bills || {}).forEach(L => (L || []).forEach(b => { if (b.place === p.id) n++; })); return n; };
const plTownOk = p => { const tw = posTown(p.lat, p.lon), at = addrTown(p.addr); return !tw || !at ? 0 : tw.c === at.c && tw.t === at.t ? 1 : -1; };
const plScore = p => plTownOk(p) * 50 + (p.menu || []).length * 3 + imgCount(p) * 5 + plRefs(p) * 4 + (p.note ? 2 : 0) + (p.hours || []).length * .1;
/* 合併：留下 keep，其他的資料（菜單、菜單圖片、備註、社群…）補進去，所有日常、清單、分帳、線上點餐都改指向 keep */
async function placeMerge(keep, others) {
  for (const o of others) {
    if (!(keep.menu || []).length && (o.menu || []).length) { keep.menu = o.menu; if (o.menuSrc) keep.menuSrc = o.menuSrc; if (o.chain) keep.chain = o.chain; }
    if ((o.albums || []).length) keep.albums = (keep.albums || []).concat(o.albums);
    ['phone', 'ig', 'fb', 'line', 'web', 'menuUrl'].forEach(k => { if (!keep[k] && o[k]) keep[k] = o[k]; });
    if (!(keep.hours || []).length && (o.hours || []).length) keep.hours = o.hours;
    if (o.note && !String(keep.note || '').includes(o.note)) keep.note = [keep.note, o.note].filter(Boolean).join('\n');
    keep.cats2 = [...new Set((keep.cats2 || []).concat(o.cat ? [o.cat] : [], o.cats2 || []))].filter(c => c && c !== keep.cat);
    Object.values(DB.days || {}).forEach(L => (L || []).forEach(m => { if (m.place === o.id) m.place = keep.id; }));
    Object.values(DB.lists || {}).forEach(L => (L || []).forEach(l => { if (l.place === o.id) l.place = keep.id; }));
    Object.values(DB.bills || {}).forEach(L => (L || []).forEach(b => { if (b.place === o.id) b.place = keep.id; }));
    ((DB.mcfg || {}).webs || []).forEach(r => { if (r.place === o.id) r.place = keep.id; });
    if (M.sel === o.id) clearSel(); DB.places.splice(DB.places.indexOf(o), 1); await IDB.del('places', o.id).catch(() => {}); }
  await savePlace(keep); saveDays(); if (typeof saveLists === 'function') saveLists(); if (typeof saveBills === 'function') saveBills(); saveMcfg(); refreshAll(); }
function placeDupeSheet(onDone) { const G = placeDupes(); if (!G.length) { toast('沒有重複的收藏'); return; } let gi = 0;
  const sh = sheet({title: '🧹 合併重複的收藏', full: true, foot: '<button class="btn" data-a="skip">先跳過這組</button><button class="btn pri" data-a="ok">合併</button>', onClose() { refreshAll(); onDone && onDone(); }});
  let keep = null;
  const draw = () => { const L = G[gi]; if (!L) { sh.close(); toast('✅ 已整理完重複的收藏'); return; } if (!keep || !L.includes(keep)) keep = L.slice().sort((a, b) => plScore(b) - plScore(a))[0];
    sh.body.innerHTML = `<div class="small muted" style="margin:-.2rem 0 .7rem">第 ${gi + 1}／${G.length} 組：這幾筆名字一樣。選一筆<b>留下</b>（位置、地址以它為準），其他筆的菜單、菜單圖片、備註會補進來，日常和分帳的紀錄也會改到留下的那筆。</div>
      ${L.map(p => { const tw = posTown(p.lat, p.lon), at = addrTown(p.addr), bad = tw && at && (tw.c !== at.c || tw.t !== at.t);
        return `<button class="dpR card ${p === keep ? 'on' : ''}" data-id="${p.id}"><span class="dpCk">${p === keep ? '✓' : ''}</span><span class="grow"><b>${esc(p.name)}</b><small>${esc(p.addr || '（沒有地址）')}</small>
          <small>${tw ? '📍 地圖位置在 ' + esc(tw.c + tw.t) : ''}${bad ? ' <em class="dpBad">⚠️ 和地址不一樣</em>' : ''}</small><small>${(p.menu || []).length ? '📋 ' + p.menu.length + ' 個品項・' : ''}${imgCount(p) ? '🖼️ ' + imgCount(p) + ' 張菜單・' : ''}${plRefs(p) ? '📒 ' + plRefs(p) + ' 筆紀錄・' : ''}${p.phone ? '📞 ' + esc(p.phone) : ''}</small></span></button>`; }).join('')}`; };
  draw();
  sh.body.onclick = e => { const b = e.target.closest('[data-id]'); if (!b) return; buzz(8); keep = DB.places.find(x => x.id === b.dataset.id); draw(); };
  sh.foot.onclick = async e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(12); if (b.dataset.a === 'skip') { gi++; keep = null; draw(); return; }
    const L = G[gi]; await placeMerge(keep, L.filter(p => p !== keep)); toast(`✅ 已合併成「${keep.name}」`); gi++; keep = null; draw(); }; }
/* ---------- v3.99：坐唄早餐店的套餐（AI 把「A. 蘑菇麵/黑胡椒麵+雞塊/小菜+蛋+20元飲料」拆錯成好幾個品項）照菜單改正 ---------- */
function fixZuoBei() { if (DB.scfg.fixZB) return; let n = 0;
  (DB.places || []).forEach(p => { if (!/坐唄/.test(p.name || '') || !(p.menu || []).some(r => /套餐/.test(r.c || '') && /蘑菇麵|蘿蔔糕|肉燥飯/.test(r.n || ''))) return;
    const R = [], it = (nm, pr) => R.push({t: 'item', c: '套餐', n: nm, p: String(pr)}), op = (c, nm, pr) => R.push({t: 'opt', c, n: nm, p: pr ? String(pr) : ''}), nt = t => R.push({t: 'note', c: '套餐', n: t, p: ''});
    const drink = k => { ['紅茶', '奶茶', '豆漿', '檸檬紅茶'].forEach(d => op(k + '・飲料（選一）', d)); [['巧克力牛奶', 20], ['抹茶牛奶', 20], ['鮮奶茶', 20], ['美式咖啡', 30], ['原味拿鐵', 40], ['玉米濃湯', 15]].forEach(([d, x]) => op(k + '・飲料（選一）', d, x)); ['冰', '溫', '熱'].forEach(d => op(k + '・飲料溫度（選一）', d)); op(k + '・飲料大小（選一）', '中杯 M'); op(k + '・飲料大小（選一）', '大杯 L', 5); };
    it('A 套餐', 100); ['蘑菇麵', '黑胡椒麵'].forEach(d => op('A 套餐・主餐（選一）', d)); [['義式肉醬麵', 5], ['奶油培根麵', 10], ['炸醬麵', 10], ['麻醬麵', 10]].forEach(([d, x]) => op('A 套餐・主餐（選一）', d, x)); ['雞塊', '小菜'].forEach(d => op('A 套餐・雞塊或小菜（選一）', d)); drink('A 套餐');
    it('B 套餐', 90); drink('B 套餐');
    it('C 套餐', 90); ['雞塊', '小菜'].forEach(d => op('C 套餐・雞塊或小菜（選一）', d)); drink('C 套餐');
    nt('A 套餐：蘑菇麵或黑胡椒麵＋雞塊或小菜＋蛋＋20 元飲料'); nt('B 套餐：蘿蔔糕＋熱狗蛋＋20 元飲品'); nt('C 套餐：肉燥飯＋雞塊或小菜＋蛋＋20 元飲料'); nt('意麵和疙瘩不可搭套餐；補差價可換其他麵類和飲料');
    const at = p.menu.findIndex(r => /套餐/.test(r.c || '')); p.menu = p.menu.filter(r => !/套餐/.test(r.c || '')); p.menu.splice(at < 0 ? p.menu.length : Math.min(at, p.menu.length), 0, ...R); savePlace(p); n++; });
  DB.scfg.fixZB = 1; saveScfg(); if (n) setTimeout(() => toast('✅ 已修正坐唄早餐店的 A／B／C 套餐（可以選主餐、雞塊或小菜、飲料）', 4500), 2500); }
