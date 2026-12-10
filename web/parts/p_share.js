/* ================= 線上點餐・分享菜單 =================
   資料用 ntfy.sh（免費、不用帳號的訊息轉送）傳遞，內容先用 AES-GCM 加密，金鑰只放在連結 # 後面（不會送到伺服器）。
   客人打開 GitHub Pages 上的 order.html 點餐，送出後這裡會即時收到；同一個人再送一次就覆蓋前一次。 */
const SH_BASE = 'https://ianlin1120.github.io/food-map/order.html', SH_NTFY = 'https://ntfy.sh/';
const shB64u = {enc: u8 => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); },
  dec: s => { const b = atob(String(s).replace(/-/g, '+').replace(/_/g, '/')); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }};
async function shDeflate(u8, back) { const C = back ? window.DecompressionStream : window.CompressionStream; if (!C) return null; const s = new Blob([u8]).stream().pipeThrough(new C('deflate-raw')); return new Uint8Array(await new Response(s).arrayBuffer()); }
const shAesKey = raw => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
async function shSealObj(obj, kRaw) { const js = new TextEncoder().encode(JSON.stringify(obj)); let d = await shDeflate(js), f = 1; if (!d) { d = js; f = 0; }
  const iv = crypto.getRandomValues(new Uint8Array(12)), ct = new Uint8Array(await crypto.subtle.encrypt({name: 'AES-GCM', iv}, await shAesKey(kRaw), d)), o = new Uint8Array(13 + ct.length); o[0] = f; o.set(iv, 1); o.set(ct, 13); return shB64u.enc(o); }
async function shOpenObj(s, kRaw) { const u = shB64u.dec(s), pt = new Uint8Array(await crypto.subtle.decrypt({name: 'AES-GCM', iv: u.slice(1, 13)}, await shAesKey(kRaw), u.slice(13))); return JSON.parse(new TextDecoder().decode(u[0] ? await shDeflate(pt, 1) : pt)); }
const shRandId = n => { const A = 'abcdefghijkmnpqrstuvwxyz23456789', r = crypto.getRandomValues(new Uint8Array(n)); return [...r].map(x => A[x % A.length]).join(''); };
/* 送出：太長就切成好幾段（每段 3500 字以內） */
async function shPublish(topic, kind, obj, kRaw) { const s = await shSealObj(obj, kRaw), id = shRandId(6), N = Math.ceil(s.length / 3500);
  for (let i = 0; i < N; i++) { const r = await fetch(SH_NTFY + topic, {method: 'POST', body: `DD1|${kind}|${id}|${i}|${N}|${s.slice(i * 3500, (i + 1) * 3500)}`}); if (!r.ok) throw new Error('傳送失敗（' + r.status + '）'); } }
/* 讀取：把切段的訊息接回來、解密 */
async function shPullAll(topic, kRaw) { const r = await fetch(SH_NTFY + topic + '/json?poll=1&since=all', {cache: 'no-store'}); if (!r.ok) throw new Error('讀取失敗（' + r.status + '）');
  const msgs = (await r.text()).split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(x => x && x.event === 'message' && /^DD1\|/.test(x.message || ''));
  const G = {}; msgs.forEach(m => { const [, kind, id, i, n, ...rest] = m.message.split('|'); const g = G[id] = G[id] || {kind, n: +n, parts: [], time: m.time}; g.parts[+i] = rest.join('|'); g.time = Math.max(g.time, m.time); });
  const out = []; for (const id of Object.keys(G)) { const g = G[id]; if (g.parts.filter(x => x != null).length !== g.n) continue; try { out.push({kind: g.kind, time: g.time * 1000, d: await shOpenObj(g.parts.join(''), kRaw)}); } catch (e) {} }
  return out.sort((a, b) => a.time - b.time); }

/* ---------- 菜單快照：店家資訊＋所有品項、尺寸、選項（換飲料補差價、冰塊甜度、加料、蛋的熟度…） ---------- */
function menuSnap(P, rg) { const C = menuChoices(P, rg), notes = (P.menu || []).filter(x => x.t === 'note' && (!C.cur || !x.g || x.g === C.cur)).map(x => ({c: x.c || '', n: x.n || ''}));
  return {v: 1, name: P.name || '', addr: P.addr || '', phone: P.phone || '', ig: P.ig || '', fb: P.fb || '', line: P.line || '', web: P.web || '', rg: C.cur || '', at: ymd(new Date()),
    notes, items: C.list.map(o => ({t: o.t, c: o.c, n: o.n, f: o.full || o.n, v: o.v.map(x => ({s: x.s || '', p: x.p === '' || x.p == null ? '' : numP(x.p)})), og: (o.og || []).map(g => ({l: g.label, tag: g.tag || '', m: g.multi ? 1 : 0, max: g.max || 0, sw: g.swap || '', L: g.L.map(r => ({n: r.n, p: r.p === '' || r.p == null ? '' : numP(r.p)}))}))}))}; }
/* 精美菜單（存成圖片用；order.html 也用同一個樣式） */
const MENU_CARD_CSS = `body{margin:0;background:#efe5d3;font-family:"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif;color:#3a2e22}.wrap{padding:24px 0;display:flex;justify-content:center}
.mc{width:740px;background:#fbf6ea;border-radius:18px;box-shadow:0 6px 24px rgba(80,55,30,.18);overflow:hidden}.mcH{background:linear-gradient(135deg,#a2613a,#85502e);color:#fff;padding:30px 34px 24px}.mcH h1{margin:0;font-size:38px;font-weight:900;letter-spacing:.04em}
.mcH .rg{display:inline-block;margin-top:8px;background:rgba(255,255,255,.2);border-radius:6px;padding:2px 10px;font-size:15px;font-weight:700}.mcI{display:grid;grid-template-columns:1fr;gap:4px;margin-top:12px;font-size:17px;opacity:.95}.mcB{padding:20px 30px 26px}
.mcS{margin-bottom:22px;break-inside:avoid}.mcST{display:flex;align-items:baseline;gap:10px;border-bottom:3px solid #6f7d4c;padding-bottom:6px;margin-bottom:8px}.mcST b{font-size:24px;color:#6f7d4c;font-weight:900}.mcST small{font-size:14px;color:#7d6c57}
.mcN{font-size:14px;color:#85502e;background:#f4e3cf;border-radius:8px;padding:6px 10px;margin:6px 0 8px;line-height:1.5}.mcSO{font-size:14px;color:#5d4d3a;background:#eef0e2;border-radius:8px;padding:6px 10px;margin:4px 0 8px;line-height:1.6}.mcSO b{color:#6f7d4c}
.mcR{display:flex;align-items:flex-start;gap:10px;padding:8px 0;border-bottom:1px dashed #d9c9a8}.mcR:last-child{border-bottom:0}.mcRN{flex:1;min-width:0}.mcRN b{font-size:19px;font-weight:800;line-height:1.35}.mcRO{font-size:13.5px;color:#7d6c57;line-height:1.55;margin-top:2px}.mcRO em{font-style:normal;color:#6f7d4c;font-weight:700}
.mcRP{flex:none;display:flex;flex-wrap:wrap;justify-content:flex-end;gap:5px;max-width:52%}.mcRP span{background:#fff;border:1px solid #c9b792;border-radius:6px;padding:2px 8px;font-size:16px;font-weight:800;white-space:nowrap}.mcRP span i{font-style:normal;font-size:13px;color:#7d6c57;margin-right:4px;font-weight:700}
.mcF{text-align:center;font-size:13px;color:#9a8a72;padding:0 0 18px}`;
function menuOptTxt(g) { return `<em>${esc(g.l)}${g.sw ? '' : g.tag ? '（' + esc(g.tag) + '）' : ''}</em>：${g.L.map(r => esc(r.n) + (r.p !== '' && +r.p ? ` +$${r.p}` : '')).join('／')}`; }
function menuCardHtml(S) { const cats = [], by = {}; S.items.forEach(o => { if (!by[o.c]) { by[o.c] = []; cats.push(o.c); } by[o.c].push(o); });
  const nOf = c => S.notes.filter(x => x.c && (x.c === c || c.includes(x.c) || x.c.includes(String(c).replace(/^[➕🧩⭐]\s*/, '')))), used = new Set();
  const sig = g => g.l + '|' + g.L.map(r => r.n + r.p).join(',');
  const body = cats.map(c => { const L = by[c]; const share = L.length > 1 ? (L[0].og || []).filter(g => !g.sw && L.every(o => (o.og || []).some(h => sig(h) === sig(g)))) : []; const shS = new Set(share.map(sig));
    const ns = nOf(c); ns.forEach(x => used.add(x));
    return `<div class="mcS"><div class="mcST"><b>${esc(c)}</b><small>${L.length} 項</small></div>${ns.map(x => `<div class="mcN">📝 ${esc(x.n)}</div>`).join('')}${share.length ? `<div class="mcSO"><b>本區都可以選</b>　${share.map(menuOptTxt).join('　')}</div>` : ''}
      ${L.map(o => { const og = (o.og || []).filter(g => !shS.has(sig(g))); return `<div class="mcR"><div class="mcRN"><b>${esc(o.n)}</b>${og.length ? `<div class="mcRO">${og.map(g => g.sw ? `<em>換飲料補差價</em>（原本${esc(g.sw)}）：${g.L.map(r => esc(r.n) + (+r.p ? ` +$${r.p}` : '')).join('／')}` : menuOptTxt(g)).join('<br>')}</div>` : ''}</div><div class="mcRP">${o.v.map(x => `<span>${x.s ? `<i>${esc(x.s)}</i>` : ''}${x.p === '' ? '時價' : '$' + x.p}</span>`).join('')}</div></div>`; }).join('')}</div>`; }).join('');
  const rest = S.notes.filter(x => !used.has(x));
  return `<div class="mc"><div class="mcH"><h1>${esc(S.name)}</h1>${S.rg ? `<span class="rg">${esc(S.rg)}</span>` : ''}<div class="mcI">${S.addr ? `<span>📍 ${esc(S.addr)}</span>` : ''}${S.phone ? `<span>📞 ${esc(S.phone)}</span>` : ''}${S.ig || S.fb || S.line ? `<span>${[S.ig ? '📸 Instagram' : '', S.fb ? '📘 Facebook' : '', S.line ? '💬 LINE' : ''].filter(Boolean).join('　')}</span>` : ''}</div></div>
    <div class="mcB">${rest.length ? `<div class="mcS"><div class="mcST"><b>店家說明</b></div>${rest.map(x => `<div class="mcN">📝 ${x.c && x.c !== '其他' ? esc(x.c) + '：' : ''}${esc(x.n)}</div>`).join('')}</div>` : ''}${body}</div><div class="mcF">菜單整理日期 ${esc(S.at)}・日日帳本</div></div>`; }
async function menuPng(S) { try { busy('產生菜單圖片…');
    const html = `<!doctype html><html><head><meta charset="utf-8"><style>${MENU_CARD_CSS}</style></head><body><div class="wrap">${menuCardHtml(S)}</div></body></html>`, [c] = await renderPages(html, false);
    const W = c.width, k = W / 794, cw = Math.round(780 * k), x0 = Math.round((W - cw) / 2), o = document.createElement('canvas'); o.width = cw; o.height = c.height; o.getContext('2d').drawImage(c, x0, 0, cw, c.height, 0, 0, cw, c.height);
    const name = `菜單_${(S.name || 'menu').replace(/[\\/:*?"<>|\s]+/g, '')}.png`, url = o.toDataURL('image/png'); busy(false);
    if (IS_APP && NB.shareImg) { const ok = NB.shareImg(url.split(',')[1], name, '', false); toast(ok ? '🖼️ 已存到相簿（圖片／日日帳本）' : '存檔失敗', 3500); return; }
    await saveFile(name, await (await fetch(url)).blob()); } catch (e) { busy(false); toast('❌ 產生圖片失敗：' + e.message, 3500); } }
const shShareTxt = (txt, url) => { if (IS_APP && NB.share) NB.share(txt); else if (navigator.share) navigator.share({text: txt}).catch(() => {}); else { copyText(url); toast('已複製連結'); } };

/* ---------- 分享菜單 ---------- */
async function menuShare(P, rg) { const S = menuSnap(P, rg); if (!S.items.length) { toast('這間店還沒有菜單'); return; }
  const sh = sheet({title: '📜 分享菜單', full: true, foot: '<button class="btn" data-a="png">🖼️ 存成圖片</button><button class="btn pri" data-a="link">🔗 分享連結</button>'});
  let link = '', qrLink = '', note = '';
  sh.body.innerHTML = `<div class="small muted" style="margin:-.2rem 0 .7rem">「${esc(P.name)}」的菜單，包含所有尺寸、套餐換飲料、冰塊甜度、加料等可以調整的選項。</div><div class="shQR card" id="shQR"><div class="shQRb"><div class="spin"></div></div><small>產生連結中…</small></div><div class="mcWrap"><style>${MENU_CARD_CSS.replace(/body\{[^}]*\}/, '').replace(/\.wrap\{[^}]*\}/, '')}</style>${menuCardHtml(S)}</div>`;
  (async () => { try { const z = await shDeflate(new TextEncoder().encode(JSON.stringify(S))); link = SH_BASE + '#z=' + (z ? shB64u.enc(z) : 'j' + shB64u.enc(new TextEncoder().encode(JSON.stringify(S))));
      if (link.length <= 1400) qrLink = link; else { const t = 'ddm' + shRandId(20), k = crypto.getRandomValues(new Uint8Array(16)); await shPublish(t, 'menu', S, k); qrLink = `${SH_BASE}#m=${t}&k=${shB64u.enc(k)}`; note = 'QR Code 12 小時內有效（菜單太長放不進 QR）；分享出去的連結一直有效。'; }
      const b = $('#shQR', sh.body); if (b) b.innerHTML = `<div class="shQRb">${qrSvgStr(qrLink, 260)}</div><small>掃 QR Code 或點連結就能看菜單${note ? '<br>' + note : ''}</small><div class="crTwo" style="margin:.6rem 0 0"><button class="btn" data-a="copy">📋 複製連結</button><button class="btn" data-a="open">👀 預覽</button></div>`; }
    catch (e) { const b = $('#shQR', sh.body); if (b) b.innerHTML = `<small>❌ 產生連結失敗：${esc(e.message)}<br>（需要網路；還是可以存成圖片分享）</small>`; } })();
  sh.body.onclick = e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(10); if (b.dataset.a === 'copy') { copyText(link); toast('已複製連結'); } else if (b.dataset.a === 'open') openUrl(link); };
  sh.foot.onclick = e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(10); if (b.dataset.a === 'png') menuPng(S); else if (link) shShareTxt(`📜 ${P.name} 的菜單\n${link}`, link); else toast('連結還在產生中'); }; }

/* ---------- 線上點餐：設定人員、截止時間 → 產生連結／QR → 即時收單 → 匯入這一餐 ---------- */
function webOrderStart(m) { const P = FP().find(x => x.id === m.place); if (!P || !(P.menu || []).length) { toast('這一餐的店家還沒有菜單，先在地點加上菜單'); return; }
  if (m.web && m.web.t) { webOrderPanel(m); return; }
  const ppl = new Set((m.items || []).map(x => x.who).filter(id => DB.mcfg.people.some(u => u.id === id))); if (!ppl.size) DB.mcfg.people.forEach(u => ppl.add(u.id));
  const now = new Date(); let dl = new Date(now.getTime() + 60 * 6e4); dl.setMinutes(Math.ceil(dl.getMinutes() / 5) * 5, 0, 0);
  const sh = sheet({title: '📡 線上點餐・設定', full: true, foot: '<button class="btn pri block" data-a="ok">產生點餐連結</button>'});
  const hm = d => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const draw = () => { sh.body.innerHTML = `<div class="small muted" style="margin:-.2rem 0 .8rem">把連結或 QR Code 傳給大家，每個人選自己的名字點餐、送出。送出後還能用同一個連結修改，截止時間一到就不能再改。</div>
      <div class="svHero card in"><span class="svAv">${esc(mType(m.type).icon)}</span><div class="grow"><small>${esc(mType(m.type).name)}</small><b style="font-size:1.25rem">${esc(P.name)}</b><em>${esc(P.addr || '')}</em></div></div>
      <div class="lbl">這次點餐的人（點選）</div><div class="whoRow pplGrid">${DB.mcfg.people.map(u => `<button data-p="${u.id}" class="${ppl.has(u.id) ? 'on' : ''}">${esc(u.icon || '🙂')} ${esc(u.name)}</button>`).join('')}</div>
      <div class="lbl">截止時間（超過就不能改）</div><div class="prQ n4">${[30, 60, 90, 120].map(min => { const d = new Date(Date.now() + min * 6e4); return `<button data-min="${min}"><b>${min % 60 ? min + ' 分鐘' : min / 60 + ' 小時'}後</b><small>${hm(d)}</small></button>`; }).join('')}</div>
      <div class="prC"><button class="btn" data-a="d">📅 ${ymd(dl).replace(/-/g, '/')}（${MWD[dl.getDay()]}）</button><button class="btn" data-a="t">🕒 ${hm(dl)}</button></div>
      <div class="rmNext card"><div><small>截止時間</small><b>${rmWhen(dl)}</b></div></div>
      <div class="small muted rmNote">點餐資料會加密後經過 ntfy.sh（免費的訊息轉送服務）傳給你，只有拿到連結的人看得到，約 12 小時後自動清除。</div>`; };
  draw();
  sh.body.onclick = async e => { const b = e.target.closest('button'); if (!b) return; buzz(8); const d = b.dataset;
    if (d.p) { ppl.has(d.p) ? ppl.delete(d.p) : ppl.add(d.p); } else if (d.min) { dl = new Date(Date.now() + d.min * 6e4); dl.setSeconds(0, 0); }
    else if (d.a === 'd') { const v = await datePick(ymd(dl)); if (v) { const x = ymdDate(v); dl.setFullYear(x.getFullYear(), x.getMonth(), x.getDate()); } } else if (d.a === 't') { const v = await timePick(hm(dl)); if (v) { const [H, M] = v.split(':'); dl.setHours(+H, +M, 0, 0); } }
    draw(); };
  sh.foot.onclick = async e => { if (!e.target.closest('[data-a="ok"]')) return; buzz(12); if (!ppl.size) { toast('至少選一個人'); return; } if (dl <= new Date()) { toast('截止時間已經過了'); return; }
    busy('產生點餐連結…'); try { const t = 'ddo' + shRandId(20), k = crypto.getRandomValues(new Uint8Array(16)), people = DB.mcfg.people.filter(u => ppl.has(u.id)).map(u => ({id: u.id, n: u.name, i: u.icon || '🙂'}));
      const cfg = {menu: menuSnap(P), people, dl: dl.getTime(), title: `${mType(m.type).name}・${P.name}`, date: mealDateOf(m)};
      await shPublish(t, 'cfg', cfg, k); m.web = {t, k: shB64u.enc(k), dl: dl.getTime(), ppl: [...ppl], orders: {}, at: Date.now()}; saveDays(); busy(false); sh.close(); webOrderPanel(m); }
    catch (er) { busy(false); toast('❌ ' + er.message + '（需要網路）', 4000); } }; }
const mealDateOf = m => { let d = ''; Object.keys(DB.days).forEach(k => { if ((DB.days[k] || []).includes(m)) d = k; }); return d; };
const webLink = W => `${SH_BASE}#o=${W.t}&k=${W.k}`;
function webOrderPanel(m) { const W = m.web; if (!W) return; let es = null, live = false, err = '';
  const sh = sheet({title: '📡 線上點餐', full: true, foot: '<button class="btn" data-a="end">結束</button><button class="btn pri" data-a="imp">📥 匯入這一餐</button>', onClose() { if (es) es.close(); renderMeal(); }});
  const pull = async () => { try { const L = await shPullAll(W.t, shB64u.dec(W.k)); err = '';
      L.forEach(x => { if (x.kind === 'upd' && x.d.dl) W.dl = x.d.dl; });
      L.filter(x => x.kind === 'ord' && x.d && x.d.who).forEach(x => { if (x.time > W.dl + 90e3) return; const o = W.orders[x.d.who]; if (!o || (x.d.ts || 0) >= (o.ts || 0)) W.orders[x.d.who] = {items: x.d.items || [], note: x.d.note || '', ts: x.d.ts || x.time, at: x.time}; });
      saveDays(); } catch (e) { err = e.message; } if (!sh.closed) draw(); };
  const draw = () => { const left = W.dl - Date.now(), mm = Math.max(0, Math.round(left / 6e4)), link = webLink(W), people = W.ppl.map(mWho);
    const tot = Object.values(W.orders).reduce((s, o) => s + o.items.reduce((a, x) => a + (+x.p || 0) * (+x.q || 1), 0), 0), done = W.ppl.filter(id => W.orders[id]).length;
    sh.body.innerHTML = `<div class="shQR card"><div class="shQRb">${qrSvgStr(link, 240)}</div><small>掃 QR Code 或分享連結，選自己的名字點餐</small><div class="crTwo" style="margin:.6rem 0 0"><button class="btn" data-a="share">🔗 分享連結</button><button class="btn" data-a="copy">📋 複製連結</button></div></div>
      <div class="woSt card ${left <= 0 ? 'end' : ''}"><div><small>截止時間</small><b>${rmWhen(new Date(W.dl))}</b><em>${left > 0 ? `還有 ${mm >= 60 ? Math.floor(mm / 60) + ' 小時 ' : ''}${mm % 60} 分鐘` : '已截止，不能再修改'}</em></div><button class="btn sm" data-a="dl">✎ 改時間</button></div>
      <div class="svH"><b>大家點的${live ? ' <span class="woLive">● 即時</span>' : ''}</b><small>${done}/${W.ppl.length} 人送出・合計 ${money(tot)}</small></div>
      ${err ? `<div class="svLock top">⚠️ ${esc(err)}，稍後再按重新整理</div>` : ''}
      <div class="woL">${people.map(u => { const o = W.orders[u.id]; const st = o ? o.items.reduce((a, x) => a + (+x.p || 0) * (+x.q || 1), 0) : 0;
        return `<div class="woP card ${o ? 'ok' : ''}"><div class="woPH"><span class="woAv">${esc(u.icon || '🙂')}</span><b>${esc(u.name)}</b><small>${o ? `✓ ${new Date(o.ts).toTimeString().slice(0, 5)} 送出` : '還沒送出'}</small><b class="woPT">${o ? money(st) : ''}</b></div>
          ${o ? `<div class="woIt">${o.items.map(x => `<div><span>${esc(x.n)}${x.s ? ` <i>${esc(x.s)}</i>` : ''}${x.o ? `<small>${esc(x.o)}</small>` : ''}</span><span>×${x.q}</span><span>${money((+x.p || 0) * (+x.q || 1))}</span></div>`).join('') || '<div class="muted small">這次不點</div>'}${o.note ? `<div class="woNote">📝 ${esc(o.note)}</div>` : ''}</div>` : ''}</div>`; }).join('')}</div>
      <button class="btn block" data-a="pull" style="margin-top:.6rem">🔄 重新整理</button>`; };
  draw(); pull();
  try { es = new EventSource(SH_NTFY + W.t + '/sse'); es.onopen = () => { live = true; if (!sh.closed) draw(); }; es.onmessage = () => { clearTimeout(es._t); es._t = setTimeout(pull, 600); }; es.onerror = () => { live = false; }; } catch (e) {}
  const tick = setInterval(() => { if (sh.closed) { clearInterval(tick); return; } draw(); }, 30e3);
  sh.body.onclick = async e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(10); const a = b.dataset.a, link = webLink(W);
    if (a === 'share') shShareTxt(`📡 ${mType(m.type).name}線上點餐（${rmWhen(new Date(W.dl))} 截止）\n選自己的名字點餐、送出就好，之後還能用同一個連結修改：\n${link}`, link);
    else if (a === 'copy') { copyText(link); toast('已複製連結'); } else if (a === 'pull') pull();
    else if (a === 'dl') { const d0 = new Date(Math.max(W.dl, Date.now() + 30 * 6e4)), v = await timePick(`${String(d0.getHours()).padStart(2, '0')}:${String(d0.getMinutes()).padStart(2, '0')}`); if (!v) return; const [H, M] = v.split(':'), nd = new Date(d0); nd.setHours(+H, +M, 0, 0); if (nd <= new Date()) nd.setDate(nd.getDate() + 1);
      busy('更新截止時間…'); try { await shPublish(W.t, 'upd', {dl: nd.getTime()}, shB64u.dec(W.k)); W.dl = nd.getTime(); saveDays(); busy(false); toast('✅ 截止時間改成 ' + rmWhen(nd)); draw(); } catch (er) { busy(false); toast('❌ ' + er.message); } } };
  sh.foot.onclick = async e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(12);
    if (b.dataset.a === 'end') { if (!await ask('結束這次線上點餐？\n（連結會失效；已經收到的還沒匯入的話會一起清掉）', '結束', true)) return; try { await shPublish(W.t, 'upd', {dl: Date.now() - 1, closed: 1}, shB64u.dec(W.k)); } catch (er) {} delete m.web; saveDays(); sh.close(); return; }
    const ids = Object.keys(W.orders).filter(id => W.ppl.includes(id)); if (!ids.length) { toast('還沒有人送出'); return; }
    if (!await ask(`把 ${ids.map(id => mWho(id).name).join('、')} 點的餐匯入這一餐？\n（這幾個人原本在這一餐點的會被換成線上送出的內容）`, '匯入')) return;
    ids.forEach(id => { m.items = m.items.filter(x => x.who !== id); W.orders[id].items.forEach(x => { const it = {id: 'i' + uid(), n: x.n, s: x.s || '', p: +x.p || 0, q: Math.max(1, +x.q || 1), who: id}; if (x.o) it.o = x.o; fixOptSize(it); m.items.push(it); }); });
    saveDays(); toast(`✅ 已匯入 ${ids.length} 個人的餐點`); draw(); }; }
