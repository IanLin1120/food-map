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
/* 連線：先用瀏覽器 fetch；在 App 裡被擋（Failed to fetch：CORS、限流回應沒有 CORS 標頭等）就改走手機原生連線，再不行等一下重試 */
async function shHttp(url, opt) { opt = opt || {}; let last = null;
  for (let k = 0; k < 3; k++) {
    try { const r = await fetch(url, opt); const t = await r.text(); if (r.status === 429) throw Object.assign(new Error('轉送服務暫時忙碌（429）'), {st: 429}); return {status: r.status, text: t}; }
    catch (e) { last = e;
      if (IS_APP && NB.http && e.st !== 429) { try { const id = 'h' + uid(); const r = await new Promise((res, rej) => { const tm = setTimeout(() => { delete NBCB[id]; rej(new Error('連線逾時')); }, 25000); NBCB[id] = x => { clearTimeout(tm); res(x); }; NB.http(id, opt.method || 'GET', url, '{}', opt.body || '', 25000); });
          if (r.status && r.status !== 429) return r; last = new Error(r.status ? '轉送服務暫時忙碌（' + r.status + '）' : '手機連不上轉送服務 ntfy.sh（網路不通或被擋）'); } catch (e2) { last = e2; } } }
    await sleep(1500 * (k + 1)); }
  throw new Error(/Failed to fetch|NetworkError|Load failed/i.test(String(last && last.message)) ? '連不上轉送服務 ntfy.sh，請確認網路後再試' : String((last && last.message) || '連線失敗')); }
/* 2026/12 起 ntfy.sh 拒收帶 Origin 的送出（網頁、WebView 的 fetch 都會帶）→ App 直接走手機原生連線（不帶 Origin）；
   網頁版改用 GET /publish（no-cors，不帶 Origin）再讀回來確認 */
async function shNative(method, url, body) { const id = 'h' + uid(); return new Promise((res, rej) => { const tm = setTimeout(() => { delete NBCB[id]; rej(new Error('連線逾時')); }, 25000); NBCB[id] = x => { clearTimeout(tm); res(x); }; NB.http(id, method, url, '{}', body || '', 25000); }); }
async function shLanded(topic, body) { try { const r = await shHttp(SH_NTFY + topic + '/json?poll=1&since=5m', {cache: 'no-store'}); return r.status < 400 && r.text.split('\n').some(l => { try { return JSON.parse(l).message === body; } catch (e) { return false; } }); } catch (e) { return false; } }
async function shPubPart(topic, body) { let last = null;
  for (let k = 0; k < 3; k++) {
    if (IS_APP && NB.http) { try { const r = await shNative('POST', SH_NTFY + topic, body); if (r.status && r.status < 400) return; last = new Error(r.status ? '轉送服務回應 ' + r.status : '手機連不上轉送服務 ntfy.sh'); } catch (e) { last = e; } }
    try { await fetch(SH_NTFY + topic + '/publish?message=' + encodeURIComponent(body), {mode: 'no-cors', cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer'}); } catch (e) { last = last || e; }
    for (let w = 0; w < 3; w++) { await sleep(700 + w * 600); if (await shLanded(topic, body)) return; }
    await sleep(1500 * (k + 1)); }
  throw new Error(last && !/Failed to fetch|NetworkError|Load failed/i.test(last.message) ? '傳送失敗：' + last.message : '連不上轉送服務 ntfy.sh，請確認網路後再試'); }
async function shPublish(topic, kind, obj, kRaw) { const s = await shSealObj(obj, kRaw), id = shRandId(6), N = Math.ceil(s.length / 3500);
  for (let i = 0; i < N; i++) { if (i) await sleep(250); await shPubPart(topic, `DD1|${kind}|${id}|${i}|${N}|${s.slice(i * 3500, (i + 1) * 3500)}`); } }

/* ---------- 點餐轉送網址（Google Apps Script）----------
   2026/12/16 起 ntfy.sh 拒收所有「從網頁送出」的訊息（帶 Origin／Referer／Sec-Fetch-Site 都擋），對方用瀏覽器點餐一定送不出去。
   解法：用自己的 Google 帳號架一個免費的小轉送站（Apps Script 網頁應用程式），對方的點單送到這裡、App 從這裡讀。
   內容在手機上就已經加密（金鑰只在連結 # 後面），轉送站和 Google 都看不到點了什麼。 */
const RELAY_RE = /^https:\/\/script\.google\.com\/(a\/[^/]+\/)?macros\/s\/[\w-]+\/exec$/;
const RELAY_GS = `// 日日帳本・點餐轉送站（貼到 script.google.com 的新專案，部署成「網頁應用程式」）
// 只收日日帳本的加密點單（DD1| 開頭），3 天後自動刪除
var KEEP = 3 * 24 * 3600 * 1000;
function doGet(e) { var p = e.parameter || {}; if (p.m) return put_(p.t, p.m); if (p.t) return list_(p.t, +p.since || 0); return out_('日日帳本轉送站 OK'); }
function doPost(e) { var p = e.parameter || {}; return put_(p.t, (e.postData && e.postData.contents) || p.m); }
function put_(t, m) {
  if (!/^dd[a-z0-9]{6,40}$/.test(t || '') || !/^DD1\\|/.test(m || '') || m.length > 8000) return out_('{"ok":false}');
  var P = PropertiesService.getScriptProperties(), now = Date.now(), all = P.getProperties();
  for (var k in all) { var ts = +k.split('|')[1]; if (!ts || now - ts > KEEP) P.deleteProperty(k); }
  P.setProperty(t + '|' + now + '|' + Math.random().toString(36).slice(2, 8), m);
  return out_('{"ok":true}');
}
function list_(t, since) { var all = PropertiesService.getScriptProperties().getProperties(), L = [];
  for (var k in all) { var a = k.split('|'); if (a[0] === t && +a[1] >= since) L.push(JSON.stringify({id: a[2], time: Math.floor(+a[1] / 1000), event: 'message', topic: t, message: all[k]})); }
  return out_(L.join('\\n') + '\\n'); }
function out_(s) { return ContentService.createTextOutput(s).setMimeType(ContentService.MimeType.TEXT); }
`;
async function relayLines(relay, topic) { if (!relay) return []; try { const r = await shHttp(relay + '?t=' + encodeURIComponent(topic) + '&_=' + Date.now(), {cache: 'no-store'}); return r.status < 400 ? r.text.split('\n').filter(Boolean) : []; } catch (e) { return []; } }
async function relayTest(url) { const t = 'ddtest' + shRandId(10), m = 'DD1|test|' + shRandId(6) + '|0|1|ok';
  const r = await shHttp(url + '?t=' + t + '&m=' + encodeURIComponent(m), {cache: 'no-store'}); if (r.status >= 400) throw new Error('轉送站回應 ' + r.status);
  if (/<html|accounts\.google|Sign in|登入/i.test(r.text)) throw new Error('需要登入才能開：部署時「誰可以存取」要選「所有人」');
  if (!/"ok":true/.test(r.text)) throw new Error('回應不對（' + r.text.replace(/\s+/g, ' ').slice(0, 60) + '）');
  const L = await relayLines(url, t); if (!L.some(l => l.includes(m))) throw new Error('寫入後讀不到'); }
function relaySetup(after) { const sh = sheet({title: '📡 點餐轉送網址', foot: '<button class="btn" data-a="x">關閉</button><button class="btn pri" data-a="save">測試並儲存</button>'});
  const step = (n, t, d) => `<div class="rlS"><b class="rlN">${n}</b><div><b>${t}</b><small>${d}</small></div></div>`;
  sh.body.innerHTML = `<div class="callout small">ntfy.sh 已拒收網頁訊息，要架一個免費轉送站（<b>設定一次</b>，約 3 分鐘）。</div>
    <div class="rlSteps">${step(1, '開啟 Apps Script', '按下面「開啟 script.google.com」，用你的 Google 帳號登入，按左上「新專案」')}${step(2, '貼上程式碼', '按「複製程式碼」，把編輯器裡原本的內容全部刪掉、貼上，按 💾 儲存')}${step(3, '部署', '右上「部署 → 新增部署作業」→ 齒輪選「網頁應用程式」→ 執行身分「我」、誰可以存取「<b>所有人</b>」→ 部署，照畫面授權（若出現「Google 尚未驗證這個應用程式」，按「進階 → 前往（不安全）」，這是你自己的程式）')}${step(4, '貼回網址', '複製「網頁應用程式」網址（https://script.google.com/macros/s/…/exec），貼到下面，按「測試並儲存」')}</div>
    <div class="rlBtns"><button class="btn" data-a="open">🌐 開啟 script.google.com</button><button class="btn" data-a="copy">📋 複製程式碼</button></div>
    <label class="small muted" style="display:block;margin:.8rem 0 .3rem">網頁應用程式網址</label><input id="rlU" class="inp" style="width:100%" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(S.relay || '')}">
    <div id="rlM" class="small" style="margin-top:.5rem;line-height:1.6">${S.relay ? '✅ 目前已設定，對方送出的點單會經過你的轉送站' : ''}</div>
    ${S.relay ? '<button class="btn sm" data-a="clear" style="margin-top:.6rem">移除轉送網址</button>' : ''}`;
  const msg = (t, bad) => { const e = $('#rlM', sh.body); e.textContent = t; e.style.color = bad ? 'var(--danger)' : ''; };
  const go = async e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(10); const a = b.dataset.a;
    if (a === 'x') { sh.close(); return; } if (a === 'open') { openUrl('https://script.google.com/home/projects/create'); return; }
    if (a === 'copy') { await copyText(RELAY_GS); toast('已複製程式碼，貼到 Apps Script 編輯器'); return; }
    if (a === 'clear') { if (!await ask('移除轉送網址？之後對方的點單會送不出去。', '移除', true)) return; S.relay = ''; saveS(); sh.close(); toast('已移除'); after && after(); return; }
    if (a === 'save') { const u = $('#rlU', sh.body).value.trim().replace(/\/dev$/, '/exec'); if (!RELAY_RE.test(u)) { msg('網址格式不對：要是 https://script.google.com/macros/s/…/exec（部署後「網頁應用程式」那一欄）', true); return; }
      b.disabled = true; msg('測試中…'); try { await relayTest(u); S.relay = u; saveS(); msg('✅ 測試成功，已儲存'); buzz([20, 40, 20]); setTimeout(() => { sh.close(); after && after(); }, 700); } catch (er) { msg('❌ ' + er.message, true); } finally { b.disabled = false; } } };
  sh.body.addEventListener('click', go); sh.foot.addEventListener('click', go); }
/* 讀取：把切段的訊息接回來、解密（ntfy 和自己的轉送站都讀，合在一起） */
async function shPullAll(topic, kRaw, relay) { const [r, RL] = await Promise.all([shHttp(SH_NTFY + topic + '/json?poll=1&since=all', {cache: 'no-store'}).catch(e => ({status: 0, text: '', e})), relayLines(relay, topic)]); if (!(r.status < 400 && r.status) && !RL.length) throw (r.e || new Error('讀取失敗（' + r.status + '）'));
  const msgs = (r.text || '').split('\n').concat(RL).filter(Boolean).map(l => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(x => x && x.event === 'message' && /^DD1\|/.test(x.message || ''));
  const G = {}; msgs.forEach(m => { const [, kind, id, i, n, ...rest] = m.message.split('|'); const g = G[id] = G[id] || {kind, n: +n, parts: [], time: m.time}; g.parts[+i] = rest.join('|'); g.time = Math.max(g.time, m.time); });
  const out = []; for (const id of Object.keys(G)) { const g = G[id]; if (g.parts.filter(x => x != null).length !== g.n) continue; try { out.push({kind: g.kind, time: g.time * 1000, d: await shOpenObj(g.parts.join(''), kRaw)}); } catch (e) {} }
  return out.sort((a, b) => a.time - b.time); }

/* ---------- 菜單快照：店家資訊＋所有品項、尺寸、選項（換飲料補差價、冰塊甜度、加料、蛋的熟度…） ---------- */
function menuSnap(P, rg) { const C = menuChoices(P, rg), notes = (P.menu || []).filter(x => x.t === 'note' && (!C.cur || !x.g || x.g === C.cur)).map(x => ({c: x.c || '', n: x.n || ''}));
  return {v: 1, name: P.name || '', addr: P.addr || '', phone: P.phone || '', ig: P.ig || '', fb: P.fb || '', line: P.line || '', web: P.web || '', rg: C.cur || '', at: ymd(new Date()),
    notes, items: C.list.map(o => ({t: o.t, c: o.c, n: o.n, f: o.full || o.n, v: o.v.map(x => ({s: x.s || '', p: x.p === '' || x.p == null ? '' : numP(x.p)})), og: (o.og || []).map(g => ({l: g.label, tag: g.tag || '', m: g.multi ? 1 : 0, max: g.max || 0, sw: g.swap || '', dep: g.dep || '', L: g.L.map(r => ({n: r.n, p: r.p === '' || r.p == null ? '' : numP(r.p)}))}))}))}; }
/* 精美菜單（存成圖片用；order.html 也用同一個樣式） */
const MENU_CARD_CSS = `body{margin:0;background:#efe5d3;font-family:"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif;color:#3a2e22}.wrap{padding:24px 0;display:flex;justify-content:center}
.mz{width:740px;background:#fbf6ea;border-radius:18px;box-shadow:0 6px 24px rgba(80,55,30,.18);overflow:hidden}.mzH{background:linear-gradient(135deg,#a2613a,#85502e);color:#fff;padding:30px 34px 24px}.mzH h1{margin:0;font-size:38px;font-weight:900;letter-spacing:.04em}
.mzH .rg{display:inline-block;margin-top:8px;background:rgba(255,255,255,.2);border-radius:6px;padding:2px 10px;font-size:15px;font-weight:700}.mzI{display:grid;grid-template-columns:1fr;gap:4px;margin-top:12px;font-size:17px;opacity:.95}.mzB{padding:20px 30px 26px}
.mzS{margin-bottom:22px;break-inside:avoid}.mzST{display:flex;align-items:baseline;gap:10px;border-bottom:3px solid #6f7d4c;padding-bottom:6px;margin-bottom:8px}.mzST b{font-size:24px;color:#6f7d4c;font-weight:900}.mzST small{font-size:14px;color:#7d6c57}
.mzN{font-size:14px;color:#85502e;background:#f4e3cf;border-radius:8px;padding:6px 10px;margin:6px 0 8px;line-height:1.5}.mzSO{font-size:14px;color:#5d4d3a;background:#eef0e2;border-radius:8px;padding:6px 10px;margin:4px 0 8px;line-height:1.6}.mzSO b{color:#6f7d4c}
.mzR{display:flex;align-items:flex-start;gap:10px;padding:8px 0;border-bottom:1px dashed #d9c9a8}.mzR:last-child{border-bottom:0}.mzRN{flex:1;min-width:0}.mzRN b{font-size:19px;font-weight:800;line-height:1.35}.mzRO{font-size:13.5px;color:#7d6c57;line-height:1.55;margin-top:2px}.mzRO em{font-style:normal;color:#6f7d4c;font-weight:700}
.mzRP{flex:none;display:flex;flex-wrap:wrap;justify-content:flex-end;gap:5px;max-width:52%}.mzRP span{background:#fff;border:1px solid #c9b792;border-radius:6px;padding:2px 8px;font-size:16px;font-weight:800;white-space:nowrap}.mzRP span i{font-style:normal;font-size:13px;color:#7d6c57;margin-right:4px;font-weight:700}
.mzF{text-align:center;font-size:13px;color:#9a8a72;padding:0 0 18px}`;
function menuOptTxt(g) { return `<em>${esc(g.l)}${g.sw ? '' : g.tag ? '（' + esc(g.tag) + '）' : ''}</em>：${g.L.map(r => esc(r.n) + (r.p !== '' && +r.p ? ` +$${r.p}` : '')).join('／')}`; }
function menuCardHtml(S) { const cats = [], by = {}; S.items.forEach(o => { if (!by[o.c]) { by[o.c] = []; cats.push(o.c); } by[o.c].push(o); });
  const nOf = c => S.notes.filter(x => x.c && (x.c === c || c.includes(x.c) || x.c.includes(String(c).replace(/^[➕🧩⭐]\s*/, '')))), used = new Set();
  const sig = g => g.l + '|' + g.L.map(r => r.n + r.p).join(',');
  const body = cats.map(c => { const L = by[c]; const share = L.length > 1 ? (L[0].og || []).filter(g => !g.sw && L.every(o => (o.og || []).some(h => sig(h) === sig(g)))) : []; const shS = new Set(share.map(sig));
    const ns = nOf(c); ns.forEach(x => used.add(x));
    return `<div class="mzS"><div class="mzST"><b>${esc(c)}</b><small>${L.length} 項</small></div>${ns.map(x => `<div class="mzN">📝 ${esc(x.n)}</div>`).join('')}${share.length ? `<div class="mzSO"><b>本區都可以選</b>　${share.map(menuOptTxt).join('　')}</div>` : ''}
      ${L.map(o => { const og = (o.og || []).filter(g => !shS.has(sig(g))); return `<div class="mzR"><div class="mzRN"><b>${esc(o.n)}</b>${og.length ? `<div class="mzRO">${og.map(g => g.sw ? `<em>換飲料補差價</em>（原本${esc(g.sw)}）：${g.L.map(r => esc(r.n) + (+r.p ? ` +$${r.p}` : '')).join('／')}` : menuOptTxt(g)).join('<br>')}</div>` : ''}</div><div class="mzRP">${o.v.map(x => `<span>${x.s ? `<i>${esc(x.s)}</i>` : ''}${x.p === '' ? '時價' : '$' + x.p}</span>`).join('')}</div></div>`; }).join('')}</div>`; }).join('');
  const rest = S.notes.filter(x => !used.has(x));
  return `<div class="mz"><div class="mzH"><h1>${esc(S.name)}</h1>${S.rg ? `<span class="rg">${esc(S.rg)}</span>` : ''}<div class="mzI">${S.addr ? `<span>📍 ${esc(S.addr)}</span>` : ''}${S.phone ? `<span>📞 ${esc(S.phone)}</span>` : ''}${S.ig || S.fb || S.line ? `<span>${[S.ig ? '📸 Instagram' : '', S.fb ? '📘 Facebook' : '', S.line ? '💬 LINE' : ''].filter(Boolean).join('　')}</span>` : ''}</div></div>
    <div class="mzB">${rest.length ? `<div class="mzS"><div class="mzST"><b>店家說明</b></div>${rest.map(x => `<div class="mzN">📝 ${x.c && x.c !== '其他' ? esc(x.c) + '：' : ''}${esc(x.n)}</div>`).join('')}</div>` : ''}${body}</div><div class="mzF">菜單整理日期 ${esc(S.at)}・日日帳本</div></div>`; }
const shShareTxt = (txt, url) => { if (IS_APP && NB.share) NB.share(txt); else if (navigator.share) navigator.share({text: txt}).catch(() => {}); else { copyText(url); toast('已複製連結'); } };

/* ---------- 分享菜單 ---------- */
async function menuShare(P, rg) { const S = menuSnap(P, rg); if (!S.items.length) { toast('這間店還沒有菜單'); return; }
  const sh = sheet({title: '📜 分享菜單', full: true, foot: '<button class="btn" data-a="png">🖼️ 存成圖片</button><button class="btn pri" data-a="link">🔗 分享連結</button>'});
  let link = '', qrLink = '', note = '';
  sh.body.innerHTML = `<div class="small muted" style="margin:-.2rem 0 .7rem">「${esc(P.name)}」的菜單，包含所有尺寸、套餐換飲料、冰塊甜度、加料等可以調整的選項。</div><div class="shQR card" id="shQR"><div class="shQRb"><div class="spin"></div></div><small>產生連結中…</small></div><div class="mcWrap"><style>${MENU_CARD_CSS.replace(/body\{[^}]*\}/, '').replace(/\.wrap\{[^}]*\}/, '')}</style>${menuCardHtml(S)}</div>`;
  const gen = async () => { try { const z = await shDeflate(new TextEncoder().encode(JSON.stringify(S))); link = SH_BASE + '#z=' + (z ? shB64u.enc(z) : 'j' + shB64u.enc(new TextEncoder().encode(JSON.stringify(S))));
      if (link.length <= 1400) qrLink = link; else { const t = 'ddm' + shRandId(20), k = crypto.getRandomValues(new Uint8Array(16)); await shPublish(t, 'menu', S, k); qrLink = `${SH_BASE}#m=${t}&k=${shB64u.enc(k)}`; note = 'QR Code 12 小時內有效（菜單太長放不進 QR）；分享出去的連結一直有效。'; }
      const b = $('#shQR', sh.body); if (b) b.innerHTML = `<div class="shQRb">${qrSvgStr(qrLink, 260)}</div><small>掃 QR Code 或點連結就能看菜單${note ? '<br>' + note : ''}</small><div class="crTwo" style="margin:.6rem 0 0"><button class="btn" data-a="copy">📋 複製連結</button><button class="btn" data-a="open">👀 預覽</button></div>`; }
    catch (e) { const b = $('#shQR', sh.body); if (!b) return;
      /* QR Code 要經過轉送服務才放得下；連結本身不用網路，照樣可以分享 */
      b.innerHTML = link ? `<small>⚠️ 菜單太長，QR Code 要經過網路轉送，這次沒成功（${esc(e.message)}）。<br><b>下面的「🔗 分享連結」不受影響</b>，傳給對方一樣能看完整菜單。</small><div class="crTwo" style="margin:.6rem 0 0"><button class="btn" data-a="copy">📋 複製連結</button><button class="btn" data-a="retry">↻ 重試 QR Code</button></div>`
        : `<small>❌ 產生連結失敗：${esc(e.message)}<br>（還是可以存成圖片分享）</small>`; } }; gen();
  sh.body.onclick = e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(10); if (b.dataset.a === 'copy') { copyText(link); toast('已複製連結'); } else if (b.dataset.a === 'open') openUrl(link); else if (b.dataset.a === 'retry') { const q = $('#shQR', sh.body); q.innerHTML = '<div class="shQRb"><div class="spin"></div></div><small>產生 QR Code 中…</small>'; gen(); } };
  sh.foot.onclick = e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(10); if (b.dataset.a === 'png') menuPoster(S); else if (link) shShareTxt(`📜 ${P.name} 的菜單\n${link}`, link); else toast('連結還在產生中'); }; }

/* ---------- 線上點餐紀錄：存在 DB.mcfg.webs，App 關掉、換頁都不會不見；打開 App 會自動把 12 小時內的回傳補抓回來 ---------- */
let webMig = 0;
function webList() { DB.mcfg.webs = DB.mcfg.webs || []; if (!webMig) { webMig = 1; let ch = 0;
    Object.keys(DB.days).forEach(d => (DB.days[d] || []).forEach(m => { if (m.web && m.web.t) { const P = FP().find(x => x.id === m.place); const r = Object.assign({id: 'w' + uid(), date: d, mid: m.id, place: m.place || '', pname: P ? P.name : m.pname || '', type: m.type}, m.web); DB.mcfg.webs.unshift(r); m.webId = r.id; delete m.web; ch = 1; } }));
    /* 舊版把「建立時間」和「點餐時間」都存在 at，建立時間把點餐時間蓋掉了 → 建立時間改放 made */
    DB.mcfg.webs.forEach(r => { if (r.made == null) { r.made = r.at || Date.now(); if (r.at && Math.abs(r.at - r.made) < 1) r.at = 0; ch = 1; } });
    if (!DB.mcfg.webAtFix) { DB.mcfg.webAtFix = 1; ch = 1; DB.mcfg.webs.forEach(r => { const m = r.imp && webMeal(r); if (m) webTime(r, m); }); }
    if (ch) { saveDays(); saveMcfg(); } }
  return DB.mcfg.webs; }
const webOf = m => m && m.webId ? webList().find(r => r.id === m.webId) || null : null;
const webMeal = r => (DB.days[r.date] || []).find(m => m.id === r.mid) || null;
/* 把線上點餐設定的點餐時間帶到那一餐（只在那一餐還沒有時間、而且是同一天時） */
const webTime = (r, m) => { if (!r.at || m.at || ymd(new Date(r.at)) !== r.date) return false; m.at = r.at; m.t = hm2(new Date(r.at)); return true; };
const webSt = r => r.end ? 'end' : Date.now() < r.dl ? 'live' : 'due';
const webOpen = r => !r.end && (Date.now() < r.dl || !r.imp);   /* 進行中：還沒截止，或截止了還沒匯入 */
const webTot = o => o.items.reduce((a, x) => a + (+x.p || 0) * (+x.q || 1), 0);
const webName = r => { const P = FP().find(x => x.id === r.place); return P ? P.name : r.pname || '未命名店家'; };
const webLeft = r => { const mm = Math.max(0, Math.round((r.dl - Date.now()) / 6e4)); return `${mm >= 60 ? Math.floor(mm / 60) + ' 小時 ' : ''}${mm % 60} 分鐘`; };
const webDay = r => { if (!r.date) return ''; const d = ymdDate(r.date); return `${d.getMonth() + 1}/${d.getDate()}（${MWD[d.getDay()]}）`; };
/* 抓回傳：同一個人以最後一次送出的為準；截止 90 秒後送出的不算 */
async function webPull(r) { const L = await shPullAll(r.t, shB64u.dec(r.k), r.relay); let n = 0;
  L.forEach(x => { if (x.kind === 'upd' && x.d.dl && !x.d.closed) r.dl = x.d.dl; });
  L.filter(x => x.kind === 'ord' && x.d && x.d.who).forEach(x => { if (x.time > r.dl + 90e3) return; const o = r.orders[x.d.who], ts = x.d.ts || x.time; if (!o || ts > (o.ts || 0)) { r.orders[x.d.who] = {items: x.d.items || [], note: x.d.note || '', ts, at: x.time}; n++; } });
  r.sync = Date.now(); saveMcfg(); return n; }
async function webSyncAll(quiet) { const L = webList().filter(r => !r.end && Date.now() - (r.made || r.at || 0) < 13 * 36e5); if (!L.length) return 0;
  const R = await Promise.all(L.map(r => webPull(r).catch(() => 0))), n = R.reduce((a, b) => a + b, 0);
  if (n && !quiet) toast(`📡 收到 ${n} 筆線上點餐回傳`, 3000); webBadge(); return n; }
function webBadge() { const b = $('#mealRec'); if (!b) return; const n = (DB.mcfg && DB.mcfg.webs || []).filter(webOpen).length; b.innerHTML = `🗂️ 記錄${n ? `<i class="woBadge">${n}</i>` : ''}`; }
/* 記錄：進行中／過往紀錄 */
function webRecords() { let tab = webList().some(webOpen) || !webList().length ? 'open' : 'old', syncing = false;
  const sh = sheet({title: '🗂️ 線上點餐紀錄', full: true, foot: '<button class="btn block" data-a="sync">🔄 重新整理</button>', onClose() { clearInterval(tk); webBadge(); }});
  const card = r => { const st = webSt(r), ppl = r.ppl.map(mWho), done = r.ppl.filter(id => r.orders[id]).length, tot = Object.values(r.orders).reduce((a, o) => a + webTot(o), 0), T = mType(r.type);
    const pill = st === 'live' ? '<span class="woPill live">● 等待回傳</span>' : st === 'due' ? (r.imp ? '<span class="woPill ok">✓ 已匯入</span>' : '<span class="woPill due">已截止・待匯入</span>') : r.imp ? '<span class="woPill ok">✓ 已匯入</span>' : '<span class="woPill end">已結束</span>';
    return `<button class="woRec card" data-r="${r.id}"><div class="woRH"><span class="woRI">${esc(T.icon)}</span><div class="woRT"><b>${esc(webName(r))}</b><small>${esc(T.name)}・${webDay(r)}</small></div>${pill}</div>
      <div class="woRB"><div class="woRP"><span>已回傳 <b>${done}</b> / ${r.ppl.length} 人</span><b>${money(tot)}</b></div><div class="woBar"><i style="width:${r.ppl.length ? Math.round(done / r.ppl.length * 100) : 0}%"></i></div></div>
      <div class="woRW">${ppl.map(u => `<span class="${r.orders[u.id] ? 'ok' : ''}">${esc(u.icon || '🙂')} ${esc(u.name)}${r.orders[u.id] ? ' ✓' : ''}</span>`).join('')}</div>
      <div class="woRF"><span>${r.at ? `🕒 ${esc(whenTxt(r.at))} 點餐・` : ''}⏰ ${st === 'live' ? `${rmWhen(new Date(r.dl))} 截止・還有 ${webLeft(r)}` : `${rmWhen(new Date(r.dl))} 截止`}</span><i>›</i></div></button>`; };
  const draw = () => { const A = webList().filter(webOpen), B = webList().filter(r => !webOpen(r)), L = tab === 'open' ? A : B;
    sh.body.innerHTML = `<div class="dkSeg woTabs"><button data-t="open" class="${tab === 'open' ? 'on' : ''}">⏳ 進行中<i>${A.length}</i></button><button data-t="old" class="${tab === 'old' ? 'on' : ''}">📜 過往紀錄<i>${B.length}</i></button></div>
      <div class="woSync small muted">${syncing ? '<span class="spin sm"></span> 正在抓最新回傳…' : '每次打開 App 會自動補抓 12 小時內的回傳，App 關掉也不會漏掉'}</div>
      ${L.length ? `<div class="woRL">${L.map(card).join('')}</div>` : `<div class="woEmpty card"><span>${tab === 'open' ? '📡' : '📜'}</span><b>${tab === 'open' ? '目前沒有進行中的線上點餐' : '還沒有過往紀錄'}</b><small>${tab === 'open' ? '在點餐畫面按「📡 線上點餐」，產生連結或 QR Code 傳給大家' : '結束或匯入的線上點餐會留在這裡'}</small></div>`}`; };
  const sync = async () => { syncing = true; draw(); await webSyncAll(); syncing = false; if (!sh.closed) draw(); };
  draw(); sync(); const tk = setInterval(() => { if (!sh.closed) draw(); }, 30e3);
  sh.body.onclick = e => { const t = e.target.closest('[data-t]'); if (t) { buzz(8); tab = t.dataset.t; draw(); return; } const c = e.target.closest('[data-r]'); if (!c) return; buzz(10); const r = webList().find(x => x.id === c.dataset.r); if (r) webOrderPanel(r, () => { if (!sh.closed) draw(); }); };
  sh.foot.onclick = e => { if (e.target.closest('[data-a="sync"]')) { buzz(10); sync(); } }; }

/* ---------- 線上點餐：設定人員、截止時間 → 產生連結／QR → 即時收單 → 匯入這一餐 ---------- */
async function webOrderStart(m) { const P = FP().find(x => x.id === m.place); if (!P || !(P.menu || []).length) { toast('這一餐的店家還沒有菜單，先在地點加上菜單'); return; }
  const r0 = webOf(m); if (r0 && !r0.end) { webOrderPanel(r0); return; }
  if (!S.relay && !window.__noRelayAsk) { const a = await ask('還沒設定「點餐轉送網址」。\n\n沒有轉送站，對方點完會送不出去（只能複製貼 LINE）。\n設定一次就好，約 3 分鐘。', '現在設定', false, '先不用');
    if (a) { relaySetup(() => { if (S.relay) webOrderStart(m); }); return; } }
  const ppl = new Set((m.items || []).map(x => x.who).filter(id => DB.mcfg.people.some(u => u.id === id))); if (!ppl.size) DB.mcfg.people.forEach(u => ppl.add(u.id));
  const now = new Date(); let at = m.at && m.at > Date.now() ? new Date(m.at) : null, dl = new Date(now.getTime() + 60 * 6e4); dl.setMinutes(Math.ceil(dl.getMinutes() / 5) * 5, 0, 0);
  if (at && at - 30 * 6e4 > now.getTime() + 10 * 6e4) dl = new Date(at.getTime() - 30 * 6e4);   /* 有點餐時間：預設在點餐前 30 分鐘截止 */
  const sh = sheet({title: '📡 線上點餐・設定', full: true, foot: '<button class="btn pri block" data-a="ok">產生點餐連結</button>'});
  const hm = d => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const draw = () => { sh.body.innerHTML = `<div class="small muted" style="margin:-.2rem 0 .8rem">傳連結或 QR Code，各自點餐；截止前可修改。</div>
      <div class="svHero card in"><span class="svAv">${esc(mType(m.type).icon)}</span><div class="grow"><small>${esc(mType(m.type).name)}</small><b style="font-size:1.25rem">${esc(P.name)}</b><em>${esc(P.addr || '')}</em></div></div>
      <div class="lbl">這次點餐的人（點選）</div><div class="whoRow pplGrid">${DB.mcfg.people.map(u => `<button data-p="${u.id}" class="${ppl.has(u.id) ? 'on' : ''}">${esc(u.icon || '🙂')} ${esc(u.name)}</button>`).join('')}</div>
      <div class="lbl">點餐時間（什麼時候要點，大家會看到）</div><button class="ordWhen card" data-a="at"><span class="owI">🕒</span><div class="grow"><small>點餐時間</small><b>${at ? esc(whenTxt(at)) : '現在（沒有指定）'}</b></div><em>${at ? '改時間' : '設定'}</em><i>›</i></button>
      <div class="lbl">截止時間（超過就不能改）</div><div class="prQ n4">${[30, 60, 90, 120].map(min => { const d = new Date(Date.now() + min * 6e4); return `<button data-min="${min}"><b>${min % 60 ? min + ' 分鐘' : min / 60 + ' 小時'}後</b><small>${hm(d)}</small></button>`; }).join('')}</div>
      <div class="prC"><button class="btn" data-a="d">📅 ${ymd(dl).replace(/-/g, '/')}（${MWD[dl.getDay()]}）</button><button class="btn" data-a="t">🕒 ${hm(dl)}</button></div>
      <div class="rmNext card"><div><small>截止時間</small><b>${rmWhen(dl)}</b></div></div>${at && dl > at ? '<div class="blWarn">⚠️ 截止時間比點餐時間還晚，請把截止時間調到點餐之前</div>' : ''}
      <div class="small muted rmNote">資料加密傳送；回傳存在「日常 → 🗂️ 記錄」。</div>`; };
  draw();
  sh.body.onclick = async e => { const b = e.target.closest('button'); if (!b) return; buzz(8); const d = b.dataset;
    if (d.p) { ppl.has(d.p) ? ppl.delete(d.p) : ppl.add(d.p); } else if (d.min) { dl = new Date(Date.now() + d.min * 6e4); dl.setSeconds(0, 0); }
    else if (d.a === 'at') { const v = await whenPick(at); if (v) { at = v === 'now' ? null : v; if (at && at - 30 * 6e4 > Date.now() + 10 * 6e4) dl = new Date(at.getTime() - 30 * 6e4); } }
    else if (d.a === 'd') { const v = await datePick(ymd(dl)); if (v) { const x = ymdDate(v); dl.setFullYear(x.getFullYear(), x.getMonth(), x.getDate()); } } else if (d.a === 't') { const v = await timePick(hm(dl)); if (v) { const [H, M] = v.split(':'); dl.setHours(+H, +M, 0, 0); } }
    draw(); };
  sh.foot.onclick = async e => { if (!e.target.closest('[data-a="ok"]')) return; buzz(12); if (!ppl.size) { toast('至少選一個人'); return; } if (dl <= new Date()) { toast('截止時間已經過了'); return; } if (at && dl > at) { await alertBox('截止時間比點餐時間還晚。\n請把截止時間調到點餐時間之前。'); return; }
    if (at || m.at) mealSetAt(m, at || 'now');
    busy('產生點餐連結…'); try { const t = 'ddo' + shRandId(20), k = crypto.getRandomValues(new Uint8Array(16)), people = DB.mcfg.people.filter(u => ppl.has(u.id)).map(u => ({id: u.id, n: u.name, i: u.icon || '🙂'}));
      const cfg = {menu: menuSnap(P), people, dl: dl.getTime(), at: at ? at.getTime() : 0, title: `${mType(m.type).name}・${P.name}`, date: mealDateOf(m), relay: S.relay || ''};
      await shPublish(t, 'cfg', cfg, k);
      const r = {id: 'w' + uid(), t, k: shB64u.enc(k), dl: dl.getTime(), at: at ? at.getTime() : 0, ppl: [...ppl], orders: {}, made: Date.now(), date: mealDateOf(m), mid: m.id, place: P.id, pname: P.name, type: m.type, relay: S.relay || ''};
      webList().unshift(r); m.webId = r.id; saveMcfg(); saveDays(); webBadge(); busy(false); sh.close(); webOrderPanel(r); }
    catch (er) { busy(false); await alertBox(`❌ 產生點餐連結失敗\n${er.message}\n\n稍後再試，或用「分享菜單」存圖請大家用 LINE 回覆。`); } }; }
const mealDateOf = m => { let d = ''; Object.keys(DB.days).forEach(k => { if ((DB.days[k] || []).includes(m)) d = k; }); return d; };
const webLink = W => `${SH_BASE}#o=${W.t}&k=${W.k}`;
function webOrderPanel(r, onDone) { let es = null, live = false, err = '';
  const foot = () => r.end ? '<button class="btn" data-a="del">🗑 刪除紀錄</button><button class="btn pri" data-a="imp">📥 匯入這一餐</button>' : '<button class="btn" data-a="end">結束</button><button class="btn pri" data-a="imp">📥 匯入這一餐</button>';
  const sh = sheet({title: '📡 線上點餐', full: true, foot: foot(), onClose() { if (es) es.close(); renderMeal(); webBadge(); if (onDone) onDone(); }});
  const pull = async () => { if (r.end) return; try { await webPull(r); err = ''; } catch (e) { err = e.message; } if (!sh.closed) draw(); };
  const draw = () => { const st = webSt(r), left = r.dl - Date.now(), link = webLink(r), people = r.ppl.map(mWho), T = mType(r.type);
    const tot = Object.values(r.orders).reduce((s, o) => s + webTot(o), 0), done = r.ppl.filter(id => r.orders[id]).length;
    sh.body.innerHTML = `<div class="woHd"><span class="woRI">${esc(T.icon)}</span><div class="woRT"><b>${esc(webName(r))}</b><small>${esc(T.name)}・${webDay(r)}${r.imp ? '・✓ 已匯入' : ''}</small></div></div>
      ${r.end ? `<div class="woEndB card">📜 已結束；收到的點餐仍可匯入</div>` : `<div class="shQR card"><div class="shQRb">${qrSvgStr(link, 240)}</div><small>掃 QR Code 或分享連結，選自己的名字點餐</small><div class="crTwo" style="margin:.6rem 0 0"><button class="btn" data-a="share">🔗 分享連結</button><button class="btn" data-a="copy">📋 複製連結</button></div></div>
      ${r.at ? `<div class="woSt card"><div><small>點餐時間</small><b>${esc(whenTxt(r.at))}</b><em>告訴大家什麼時候要點</em></div><button class="btn sm" data-a="at">✎ 改時間</button></div>` : `<div class="woSt card"><div><small>點餐時間</small><b>現在（沒有指定）</b></div><button class="btn sm" data-a="at">✎ 設定</button></div>`}
      <div class="woSt card ${left <= 0 ? 'end' : ''}"><div><small>截止時間</small><b>${rmWhen(new Date(r.dl))}</b><em>${left > 0 ? `還有 ${webLeft(r)}` : '已截止，不能再修改'}</em></div><button class="btn sm" data-a="dl">✎ 改時間</button></div>`}
      <div class="svH"><b>大家點的${live && st === 'live' ? ' <span class="woLive">● 即時</span>' : ''}</b><small>${done}/${r.ppl.length} 人送出・合計 ${money(tot)}</small></div>
      ${err ? `<div class="svLock top">⚠️ ${esc(err)}，稍後再按重新整理</div>` : ''}
      <div class="woL">${people.map(u => { const o = r.orders[u.id]; const sb = o ? webTot(o) : 0;
        return `<div class="woP card ${o ? 'ok' : ''}"><div class="woPH"><span class="woAv">${esc(u.icon || '🙂')}</span><b>${esc(u.name)}</b><small>${o ? `✓ ${new Date(o.ts).toTimeString().slice(0, 5)} 送出` : '還沒送出'}</small><b class="woPT">${o ? money(sb) : ''}</b></div>
          ${o ? `<div class="woIt">${o.items.map(x => `<div><span>${esc(x.n)}${x.s ? ` <i>${esc(x.s)}</i>` : ''}${x.o ? `<small>${esc(x.o)}</small>` : ''}</span><span>×${x.q}</span><span>${money((+x.p || 0) * (+x.q || 1))}</span></div>`).join('') || '<div class="muted small">這次不點</div>'}${o.note ? `<div class="woNote">📝 ${esc(o.note)}</div>` : ''}</div>` : ''}</div>`; }).join('')}</div>
      ${r.end ? '' : '<button class="btn block" data-a="pull" style="margin-top:.6rem">🔄 重新整理</button>'}`; };
  draw(); pull();
  if (!r.end) try { es = new EventSource(SH_NTFY + r.t + '/sse'); es.onopen = () => { live = true; if (!sh.closed) draw(); }; es.onmessage = () => { clearTimeout(es._t); es._t = setTimeout(pull, 600); }; es.onerror = () => { live = false; }; } catch (e) {}
  /* 即時通知（SSE）連不上時，每 20 秒自動拉一次，不用一直按重新整理 */
  let pk = 0; const poll = setInterval(() => { if (sh.closed || r.end) { clearInterval(poll); return; } if (r.relay || (!live && ++pk % 2 === 0)) pull(); }, 10e3);   /* 轉送站沒有即時通知，每 10 秒讀一次 */
  const tick = setInterval(() => { if (sh.closed) { clearInterval(tick); return; } draw(); }, 30e3);
  sh.body.onclick = async e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(10); const a = b.dataset.a, link = webLink(r);
    if (a === 'share') shShareTxt(`📡 ${mType(r.type).name}線上點餐${r.at ? `（${whenTxt(r.at)} 點餐）` : ''}（${rmWhen(new Date(r.dl))} 截止）\n選自己的名字點餐、送出就好，之後還能用同一個連結修改：\n${link}`, link);
    else if (a === 'at') { const v = await whenPick(r.at || null); if (!v) return; const nat = v === 'now' ? 0 : v.getTime(); if (nat && nat < r.dl && !r.end) { if (!await ask('點餐時間比截止時間還早，大家可能來不及送出。\n還是要改嗎？', '改')) return; }
      busy('更新點餐時間…'); try { await shPublish(r.t, 'upd', {at: nat}, shB64u.dec(r.k)); r.at = nat; const mm = webMeal(r); if (mm) { mealSetAt(mm, nat ? new Date(nat) : 'now'); r.date = mealDateOf(mm) || r.date; renderMeal(); } else if (nat) r.date = ymd(new Date(nat)); saveMcfg(); busy(false); toast('🕒 點餐時間：' + (nat ? whenTxt(nat) : '現在')); draw(); } catch (er) { busy(false); toast('❌ ' + er.message); } }
    else if (a === 'copy') { copyText(link); toast('已複製連結'); } else if (a === 'pull') pull();
    else if (a === 'dl') { const d0 = new Date(Math.max(r.dl, Date.now() + 30 * 6e4)), v = await timePick(`${String(d0.getHours()).padStart(2, '0')}:${String(d0.getMinutes()).padStart(2, '0')}`); if (!v) return; const [H, M] = v.split(':'), nd = new Date(d0); nd.setHours(+H, +M, 0, 0); if (nd <= new Date()) nd.setDate(nd.getDate() + 1);
      busy('更新截止時間…'); try { await shPublish(r.t, 'upd', {dl: nd.getTime()}, shB64u.dec(r.k)); r.dl = nd.getTime(); saveMcfg(); busy(false); toast('✅ 截止時間改成 ' + rmWhen(nd)); draw(); } catch (er) { busy(false); toast('❌ ' + er.message); } } };
  sh.foot.onclick = async e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(12); const a = b.dataset.a;
    if (a === 'end') { if (!await ask('結束這次線上點餐？\n連結會失效，已收到的仍保留。', '結束', true)) return; try { await shPublish(r.t, 'upd', {dl: Date.now() - 1, closed: 1}, shB64u.dec(r.k)); } catch (er) {} r.end = Date.now(); saveMcfg(); sh.close(); toast('已結束，紀錄移到「過往紀錄」'); return; }
    if (a === 'del') { if (!await ask('刪除這筆線上點餐紀錄？\n（已經匯入這一餐的品項不會被刪掉）', '刪除', true)) return; DB.mcfg.webs = webList().filter(x => x !== r); const m = webMeal(r); if (m && m.webId === r.id) { delete m.webId; if (!(m.items || []).length && !(m.imgs || []).length) { const L = DB.days[r.date]; L.splice(L.indexOf(m), 1); if (!L.length) delete DB.days[r.date]; } saveDays(); } saveMcfg(); sh.close(); return; }
    const ids = Object.keys(r.orders).filter(id => r.ppl.includes(id)); if (!ids.length) { toast('還沒有人送出'); return; }
    let m = webMeal(r);
    if (!await ask(`把 ${ids.map(id => mWho(id).name).join('、')} 點的餐匯入${m ? '這一餐' : ` ${webDay(r)} 的${mType(r.type).name}（原本那一餐已經刪掉，會重新建立）`}？\n（這幾個人原本在這一餐點的會被換成線上送出的內容）`, '匯入')) return;
    if (!m) { m = {id: 'm' + uid(), type: r.type, place: r.place || '', pname: r.pname || '', items: [], webId: r.id}; if (r.at) r.date = ymd(new Date(r.at)); (DB.days[r.date] = DB.days[r.date] || []).push(m); r.mid = m.id; }
    webTime(r, m);
    ids.forEach(id => { m.items = m.items.filter(x => x.who !== id); r.orders[id].items.forEach(x => { const it = {id: 'i' + uid(), n: x.n, s: x.s || '', p: +x.p || 0, q: Math.max(1, +x.q || 1), who: id}; if (x.o) it.o = x.o; fixOptSize(it); m.items.push(it); }); });
    r.imp = Date.now(); saveDays(); saveMcfg(); toast(`✅ 已匯入 ${ids.length} 個人的餐點`); draw(); }; }

/* ---------- 菜單圖片（手機滿版 1080×1920、可選字體與配色、品項多就分好幾張） ---------- */
const MZ_FONTS = [
  {id: 'huninn', n: '粉圓體', d: '圓滾滾・可愛', q: 'Huninn'},
  {id: 'iansui', n: '芫荽', d: '手寫感・俏皮', q: 'Iansui'},
  {id: 'wenkai', n: '霞鶩文楷', d: '文青・溫柔', q: 'LXGW+WenKai+TC:wght@400;700'},
  {id: 'goround', n: '甜圓體', d: '圓潤・俐落', q: 'Chiron+GoRound+TC:wght@400;700;900'},
  {id: 'serif', n: '思源宋體', d: '典雅・高級', q: 'Noto+Serif+TC:wght@400;700;900'},
  {id: 'sys', n: '系統字體', d: '不用網路', q: ''}];
const MZ_THEMES = [
  {id: 'latte', n: '奶茶', bg: '#f6eddd', bg2: '#ecdcc0', ink: '#3a2b1f', sub: '#806a52', acc: '#9c5b35', acc2: '#6f7d4c', line: '#d6c09b', card: '#fcf7ee'},
  {id: 'forest', n: '森林', bg: '#22392e', bg2: '#182a21', ink: '#f5eddb', sub: '#c3ccb5', acc: '#e3bf78', acc2: '#b3c994', line: '#4f6a5a', card: '#2a463a'},
  {id: 'night', n: '夜幕', bg: '#201f26', bg2: '#141318', ink: '#f4eee3', sub: '#b8b0a3', acc: '#d8ae60', acc2: '#cdb88f', line: '#4a4652', card: '#2a2930'},
  {id: 'berry', n: '莓果', bg: '#fcedeb', bg2: '#f5d9d7', ink: '#4b2a31', sub: '#97727b', acc: '#c4566a', acc2: '#8e6a9c', line: '#ebc4c5', card: '#fff7f5'}];
const mzFam = F => F.id === 'sys' ? '' : `'MZ-${F.id}',`;
const mzCache = {};
/* Google Fonts 用 text= 只下載用到的字（一次 180 個字一段），轉成 data URL 才能畫進圖片 */
async function mzFontCss(F, text) { if (F.id === 'sys') return '';
  const chars = [...new Set([...String(text).replace(/\s/g, '')])].filter(c => c.codePointAt(0) > 32).sort(), key = F.id + '|' + chars.join('');
  if (mzCache[key]) return mzCache[key];
  const rng = L => L.map(c => 'U+' + c.codePointAt(0).toString(16).toUpperCase()).join(','), out = [];
  for (let i = 0; i < chars.length; i += 180) { const ck = chars.slice(i, i + 180);
    const r = await fetch(`https://fonts.googleapis.com/css2?family=${F.q}&text=${encodeURIComponent(ck.join(''))}&display=block`); if (!r.ok) throw new Error('字體下載失敗（' + r.status + '）');
    for (let b of (await r.text()).match(/@font-face\s*{[^}]*}/g) || []) { const u = (b.match(/url\(([^)]+)\)/) || [])[1]; if (!u) continue;
      const fb = await (await fetch(u.replace(/['"]/g, ''))).blob(), du = await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(fb); });
      b = b.replace(/font-family:[^;]+;/, `font-family:"MZ-${F.id}";`).replace(/src:[^;]+;/, `src:url(${du});`); if (!/unicode-range/.test(b)) b = b.replace(/}\s*$/, `unicode-range:${rng(ck)};}`); out.push(b); } }
  return (mzCache[key] = out.join('\n')); }
const MZ_ICO = {pin: '<svg viewBox="0 0 24 24" width="13" height="13"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.6A2.6 2.6 0 1 1 12 6.4a2.6 2.6 0 0 1 0 5.2z"/></svg>',
  tel: '<svg viewBox="0 0 24 24" width="13" height="13"><path fill="currentColor" d="M6.6 10.8a15.2 15.2 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.6a1 1 0 0 1-.25 1z"/></svg>',
  web: '<svg viewBox="0 0 24 24" width="13" height="13"><path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm6.9 6h-3a15.6 15.6 0 0 0-1.4-3.6A8 8 0 0 1 18.9 8zM12 4a14 14 0 0 1 1.9 4h-3.8A14 14 0 0 1 12 4zM4.3 14a8.2 8.2 0 0 1 0-4h3.4a16.5 16.5 0 0 0 0 4zm.8 2h3a15.6 15.6 0 0 0 1.4 3.6A8 8 0 0 1 5.1 16zm3-8h-3a8 8 0 0 1 4.3-3.6A15.6 15.6 0 0 0 8.1 8zM12 20a14 14 0 0 1-1.9-4h3.8A14 14 0 0 1 12 20zm2.3-6H9.7a14.7 14.7 0 0 1 0-4h4.6a14.7 14.7 0 0 1 0 4zm.3 5.6a15.6 15.6 0 0 0 1.4-3.6h3a8 8 0 0 1-4.4 3.6zm1.7-5.6a16.5 16.5 0 0 0 0-4h3.4a8.2 8.2 0 0 1 0 4z"/></svg>'};
function mzCss(T, F) { const f = `${mzFam(F)}"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif`;
  return `.pg{width:540px;height:960px;position:relative;overflow:hidden;box-sizing:border-box;font-family:${f};color:${T.ink};background:radial-gradient(120% 70% at 85% -5%,${T.bg2} 0,transparent 55%),radial-gradient(110% 60% at -10% 105%,${T.bg2} 0,transparent 55%),${T.bg}}
.pg *{box-sizing:border-box}.fr{position:absolute;inset:16px;border:1.6px solid ${T.acc};border-radius:16px;opacity:.75}.fr2{position:absolute;inset:22px;border:.8px solid ${T.line};border-radius:12px}
.cn{position:absolute;width:9px;height:9px;background:${T.acc};transform:rotate(45deg)}.cn.a{left:50%;top:11.5px;margin-left:-4.5px}.cn.b{left:50%;bottom:11.5px;margin-left:-4.5px}
.in{position:absolute;left:40px;right:40px;top:36px;bottom:52px;overflow:hidden}
.ft{position:absolute;left:0;right:0;bottom:28px;text-align:center;font-size:11px;letter-spacing:.18em;color:${T.sub}}
.hero{text-align:center;padding:14px 0 12px}.kick{display:flex;align-items:center;justify-content:center;gap:12px;font-size:12px;letter-spacing:.6em;color:${T.acc};font-weight:700;padding-left:.6em}.kick:before,.kick:after{content:"";width:46px;height:1px;background:${T.acc};opacity:.6}
.hero h1{margin:12px 0 0;font-weight:700;line-height:1.18;letter-spacing:.04em;word-break:break-all}.rg{display:inline-block;margin-top:8px;font-size:12px;padding:2px 12px;border-radius:99px;border:1px solid ${T.acc};color:${T.acc}}
.orn{display:flex;align-items:center;justify-content:center;gap:8px;margin:14px auto 12px;width:60%}.orn i{flex:1;height:1px;background:${T.line}}.orn b{width:7px;height:7px;background:${T.acc};transform:rotate(45deg)}.orn b.s{width:4px;height:4px;opacity:.7}
.inf{display:flex;flex-direction:column;align-items:center;gap:5px;font-size:12.5px;color:${T.sub};line-height:1.4}.inf span{display:flex;align-items:center;gap:5px;max-width:100%}.inf svg{flex:none;color:${T.acc}}
.top{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:2px 2px 9px;margin-bottom:4px;border-bottom:1px solid ${T.line};font-size:12px;color:${T.sub}}.top b{font-weight:700;color:${T.ink};font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.top i{font-style:normal;letter-spacing:.4em;color:${T.acc};font-weight:700;flex:none}
.u{padding:0}.sh{display:flex;align-items:center;gap:9px;padding:15px 0 7px}.sh .dm{flex:none;width:8px;height:8px;background:${T.acc};transform:rotate(45deg)}.sh b{font-size:21px;font-weight:700;color:${T.acc};letter-spacing:.06em;white-space:nowrap}.sh small{font-size:11px;color:${T.sub};white-space:nowrap}.sh i{flex:1;height:1px;background:${T.line}}
.so,.nt{font-size:11.5px;line-height:1.6;border-radius:10px;padding:6px 11px;margin:2px 0 6px;color:${T.ink}}.so{background:${T.card};border:1px solid ${T.line}}.so em{font-style:normal;color:${T.acc2};font-weight:700}.so .tg{display:inline-block;font-size:10.5px;font-weight:700;color:${T.card};background:${T.acc};border-radius:5px;padding:0 6px;margin-right:6px}
.nt{background:${T.card};border-left:3px solid ${T.acc};border-radius:0 10px 10px 0}
.r{display:flex;align-items:baseline;gap:8px;padding:5px 2px}.nm{font-size:16px;font-weight:700;line-height:1.35;min-width:0}.ld{flex:1;min-width:14px;border-bottom:1.6px dotted ${T.line};transform:translateY(-4px)}.pr{flex:none;font-size:15.5px;font-weight:700;color:${T.acc};white-space:nowrap}.pr i{font-style:normal;font-size:11px;color:${T.sub};font-weight:400;margin:0 2px 0 7px}.pr i:first-child{margin-left:0}
.op{font-size:11px;line-height:1.55;color:${T.sub};padding:0 2px 4px;margin-top:-3px}.op em{font-style:normal;color:${T.acc2};font-weight:700}
.two{display:grid;grid-template-columns:1fr 1fr;column-gap:24px}.two .nm{font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.two .pr{font-size:14.5px}
.end{text-align:center;font-size:11px;color:${T.sub};padding-top:14px;letter-spacing:.08em}`; }
/* 把菜單拆成一段一段（分類標題、共用選項、品項…），量高度後分頁 */
function mzUnits(S) { const cats = [], by = {}; S.items.forEach(o => { if (!by[o.c]) { by[o.c] = []; cats.push(o.c); } by[o.c].push(o); });
  const nOf = c => S.notes.filter(x => x.c && (x.c === c || c.includes(x.c) || x.c.includes(String(c).replace(/^[➕🧩⭐]\s*/, '')))), used = new Set(), sig = g => g.l + '|' + g.L.map(r => r.n + r.p).join(',');
  const opt = g => `<em>${esc(g.l)}</em>${g.tag && !g.sw ? `（${esc(g.tag)}）` : ''}：${g.L.map(r => esc(r.n) + (r.p !== '' && +r.p ? ` +$${r.p}` : '')).join('／')}`;
  const price = o => o.v.map(x => `${x.s ? `<i>${esc(x.s)}</i>` : ''}${x.p === '' ? '時價' : '$' + x.p}`).join('');
  const row = (o, og) => `<div class="r"><span class="nm">${esc(o.n)}</span><span class="ld"></span><span class="pr">${price(o)}</span></div>${og.length ? `<div class="op">${og.map(g => g.sw ? `<em>換飲料補差價</em>（原本${esc(g.sw)}）：${g.L.map(r => esc(r.n) + (+r.p ? ` +$${r.p}` : '')).join('／')}` : opt(g)).join('<br/>')}</div>` : ''}`;
  const U = [], head = (c, n) => `<div class="sh"><span class="dm"></span><b>${esc(String(c).replace(/^[➕🧩⭐]\s*/, ''))}</b><small>${n} 品項</small><i></i></div>`;
  cats.forEach(c => { const L = by[c], share = L.length > 1 ? (L[0].og || []).filter(g => !g.sw && L.every(o => (o.og || []).some(h => sig(h) === sig(g)))) : [], shS = new Set(share.map(sig));
    U.push({k: 'h', c, html: head(c, L.length), cont: head(c + '（續）', L.length)});
    nOf(c).forEach(x => { used.add(x); U.push({k: 'x', c, html: `<div class="nt">${esc(x.n)}</div>`}); });
    if (share.length) U.push({k: 'x', c, html: `<div class="so"><span class="tg">本區可選</span>${share.map(opt).join('　')}</div>`});
    const rows = L.map(o => ({o, og: (o.og || []).filter(g => !shS.has(sig(g)))})), simple = x => !x.og.length && x.o.v.length === 1 && [...x.o.n].length <= 8, nS = rows.filter(simple).length;
    for (let i = 0; i < rows.length; i++) { const a = rows[i], b = rows[i + 1];
      if (nS >= 4 && simple(a) && b && simple(b)) { U.push({k: 'r', c, html: `<div class="two">${row(a.o, [])}${row(b.o, [])}</div>`}); i++; }
      else U.push({k: 'r', c, html: row(a.o, a.og)}); } });
  const rest = S.notes.filter(x => !used.has(x)); if (rest.length) { const h = `<div class="sh"><span class="dm"></span><b>店家說明</b><i></i></div>`; U.unshift(...[{k: 'h', c: '_n', html: h, cont: h}, ...rest.map(x => ({k: 'x', c: '_n', html: `<div class="nt">${x.c && x.c !== '其他' ? esc(x.c) + '：' : ''}${esc(x.n)}</div>`}))]); }
  return U; }
function mzHero(S) { const n = [...S.name].length, fs = n <= 5 ? 46 : n <= 8 ? 40 : n <= 11 ? 33 : n <= 15 ? 27 : 23;
  const soc = [S.ig ? 'Instagram' : '', S.fb ? 'Facebook' : '', S.line ? 'LINE' : ''].filter(Boolean).join('・');
  return `<div class="hero"><div class="kick">MENU</div><h1 style="font-size:${fs}px">${esc(S.name)}</h1>${S.rg ? `<span class="rg">${esc(S.rg)}</span>` : ''}<div class="orn"><i></i><b class="s"></b><b></b><b class="s"></b><i></i></div>
    <div class="inf">${S.addr ? `<span>${MZ_ICO.pin}${esc(S.addr)}</span>` : ''}${S.phone ? `<span>${MZ_ICO.tel}${esc(S.phone)}</span>` : ''}${soc ? `<span>${MZ_ICO.web}${soc}</span>` : ''}</div></div>`; }
const mzText = S => [S.name, S.addr, S.phone, S.rg, S.at, ...S.items.flatMap(o => [o.c, o.n, ...o.v.map(x => x.s + x.p), ...(o.og || []).flatMap(g => [g.l, g.tag, g.sw, ...g.L.map(r => r.n + r.p)])]), ...S.notes.flatMap(x => [x.c, x.n]),
  'MENU 0123456789 $+／：（）、・ 品項續本區可選店家說明換飲料補差價原本時價菜單整理日期日日帳本 InstagramFacebookLINE'].join('');
/* 排版＋畫成圖片：回傳每一頁的 canvas */
async function mzRender(S, F, T, css) { const W = 540, H = 960, SC = 2, st = mzCss(T, F) + css;
  const f = document.createElement('iframe'); f.style.cssText = `position:fixed;left:-10000px;top:0;width:${W}px;height:${H}px;border:0;visibility:hidden`; document.body.append(f);
  try { const d = f.contentDocument; d.open(); d.write(`<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}${st}</style></head><body></body></html>`); d.close();
    if (d.fonts) { if (F.id !== 'sys') await Promise.all(['400', '700'].map(w => d.fonts.load(`${w} 16px "MZ-${F.id}"`, S.name || '菜單').catch(() => {}))); await d.fonts.ready; }
    const mk = (inner, pn) => { const p = d.createElement('div'); p.className = 'pg'; p.innerHTML = `<div class="fr"></div><div class="fr2"></div><span class="cn a"></span><span class="cn b"></span><div class="in">${inner}</div><div class="ft">${pn}</div>`; d.body.append(p); return p; };
    /* 量每一段的高度 */
    const U = mzUnits(S), probe = mk(mzHero(S) + '<div class="top"><b>x</b><i>MENU</i></div>' + U.map((u, i) => `<div class="u" data-i="${i}">${u.html}</div>`).join('') + U.filter(u => u.k === 'h').map((u, i) => `<div class="u" data-c="${i}">${u.cont}</div>`).join(''), '');
    const inn = probe.querySelector('.in'); inn.style.bottom = 'auto'; inn.style.overflow = 'visible';
    const hH = probe.querySelector('.hero').offsetHeight, tH = probe.querySelector('.top').offsetHeight + 4, avail = H - 36 - 52;
    U.forEach((u, i) => { u.h = probe.querySelector(`[data-i="${i}"]`).offsetHeight; }); U.filter(u => u.k === 'h').forEach((u, i) => { u.ch = probe.querySelector(`[data-c="${i}"]`).offsetHeight; }); probe.remove();
    /* 分頁：標題不會落單在頁尾；分類跨頁就在下一頁補「（續）」 */
    const pages = []; let cur = [], used = hH, curC = null; const newPage = () => { pages.push(cur); cur = []; used = tH; };
    for (let i = 0; i < U.length; i++) { const u = U[i];
      if (u.k === 'h') { const nx = U[i + 1] ? U[i + 1].h : 0; if (cur.length && used + u.h + nx > avail) newPage(); cur.push(u.html); used += u.h; curC = u; continue; }
      if (used + u.h > avail && cur.length) { newPage(); if (curC && curC.c === u.c) { cur.push(curC.cont); used += curC.ch; } }
      cur.push(u.html); used += u.h; }
    if (cur.length) pages.push(cur);
    const N = pages.length, top = `<div class="top"><b>${esc(S.name)}</b><i>MENU</i></div>`, out = [];
    for (let k = 0; k < N; k++) { const last = k === N - 1;
      const p = mk((k === 0 ? mzHero(S) : top) + pages[k].join('') + (last ? `<div class="end">菜單整理日期 ${esc(S.at)}・日日帳本</div>` : ''), N > 1 ? `${k + 1} / ${N}` : '');
      /* 只有一張而且很空：字放大一點填滿版面 */
      if (N === 1) { const inn = p.querySelector('.in'); for (let z = 1.45; z > 1.01; z -= .05) { inn.style.zoom = z; if (inn.scrollHeight <= inn.clientHeight + 1) break; inn.style.zoom = ''; } }
      const wrap = d.createElement('div'); wrap.innerHTML = `<style>${st}</style>`; wrap.append(p);
      const xml = new XMLSerializer().serializeToString(wrap), svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><foreignObject x="0" y="0" width="${W}" height="${H}">${xml}</foreignObject></svg>`;
      const im = new Image(); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await im.decode();
      const c = document.createElement('canvas'); c.width = W * SC; c.height = H * SC; const g = c.getContext('2d'); g.fillStyle = T.bg; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); out.push(c); wrap.remove(); }
    return out; } finally { f.remove(); } }
/* 選字體、配色 → 預覽 → 下載 */
function menuPoster(MS) { let fid = MZ_FONTS.some(x => x.id === S.mzFont) ? S.mzFont : 'huninn', tid = MZ_THEMES.some(x => x.id === S.mzTheme) ? S.mzTheme : 'latte', imgs = [], job = 0;
  const sh = sheet({title: '🖼️ 菜單圖片', full: true, foot: '<button class="btn pri block" data-a="dl" disabled>⬇️ 下載圖片</button>'});
  const sample = MS.name.slice(0, 6) || '美味菜單', samp = {};
  sh.body.innerHTML = `<div class="small muted" style="margin:-.2rem 0 .7rem">選字體和配色；品項多會自動分張。</div>
    <div class="lbl">字體</div><div class="mzFs">${MZ_FONTS.map(F => `<button data-f="${F.id}" class="${F.id === fid ? 'on' : ''}"><b class="mzS" style="font-family:${mzFam(F)}sans-serif">${esc(sample)}</b><span>${F.n}</span><small>${F.d}</small></button>`).join('')}</div>
    <div class="lbl">配色</div><div class="mzTs">${MZ_THEMES.map(T => `<button data-t="${T.id}" class="${T.id === tid ? 'on' : ''}"><i style="background:linear-gradient(135deg,${T.bg} 50%,${T.acc} 50%)"></i>${T.n}</button>`).join('')}</div>
    <div class="mzPvH"><b>預覽</b><small id="mzN"></small></div><div class="mzPv" id="mzPv"></div>`;
  /* 字體按鈕先載入一小段樣字 */
  let stl = document.getElementById('mzStyle'); if (!stl) { stl = document.createElement('style'); stl.id = 'mzStyle'; document.head.append(stl); }
  MZ_FONTS.filter(F => F.id !== 'sys').forEach(F => mzFontCss(F, sample).then(c => { samp[F.id] = c; stl.textContent = Object.values(samp).join('\n'); }).catch(() => {}));
  const run = async () => { const my = ++job, pv = $('#mzPv', sh.body), btn = $('[data-a="dl"]', sh.foot); btn.disabled = true; pv.innerHTML = `<div class="mzLd"><div class="spin"></div><small>排版中…</small></div>`; $('#mzN', sh.body).textContent = '';
    const F = MZ_FONTS.find(x => x.id === fid), T = MZ_THEMES.find(x => x.id === tid); let css = '', F2 = F;
    try { css = await mzFontCss(F, mzText(MS)); } catch (e) { F2 = MZ_FONTS.find(x => x.id === 'sys'); toast('⚠️ 字體下載失敗（需要網路），先用系統字體預覽', 3500); }
    if (my !== job) return;
    try { const cs = await mzRender(MS, F2, T, css); if (my !== job) return; imgs = cs.map(c => c.toDataURL('image/png'));
      pv.innerHTML = imgs.map((u, i) => `<div class="mzPg"><img src="${u}" data-i="${i}" alt=""><small>${i + 1} / ${imgs.length}</small></div>`).join('');
      $('#mzN', sh.body).textContent = `共 ${imgs.length} 張${imgs.length > 1 ? '・左右滑動看每一張' : ''}`; btn.disabled = false; btn.textContent = `⬇️ 下載圖片（${imgs.length} 張）`; }
    catch (e) { if (my === job) pv.innerHTML = `<div class="mzLd"><small>❌ 產生失敗：${esc(e.message)}</small></div>`; } };
  run();
  sh.body.onclick = e => { const b = e.target.closest('[data-f],[data-t]'); if (b) { buzz(8); if (b.dataset.f) { fid = b.dataset.f; S.mzFont = fid; } else { tid = b.dataset.t; S.mzTheme = tid; } saveS();
      sh.body.querySelectorAll('[data-f]').forEach(x => x.classList.toggle('on', x.dataset.f === fid)); sh.body.querySelectorAll('[data-t]').forEach(x => x.classList.toggle('on', x.dataset.t === tid)); run(); return; }
    const im = e.target.closest('.mzPg img'); if (im) { buzz(8); const ov = document.createElement('div'); ov.className = 'mzZoom'; ov.innerHTML = `<img src="${im.src}" alt=""><small>點一下關閉</small>`; ov.onclick = () => { buzz(6); ov.remove(); }; document.body.append(ov); } };
  sh.foot.onclick = async e => { if (!e.target.closest('[data-a="dl"]') || !imgs.length) return; buzz(12); const base = `菜單_${(MS.name || 'menu').replace(/[\\/:*?"<>|\s]+/g, '')}`;
    let ok = 0; for (let i = 0; i < imgs.length; i++) { const name = `${base}${imgs.length > 1 ? '_' + (i + 1) : ''}.png`;
      if (IS_APP && NB.shareImg) { if (NB.shareImg(imgs[i].split(',')[1], name, '', false)) ok++; } else { await saveFile(name, await (await fetch(imgs[i])).blob()); ok++; await new Promise(r => setTimeout(r, 350)); } }
    toast(IS_APP ? `🖼️ 已存 ${ok} 張到相簿（圖片／日日帳本）` : `已下載 ${ok} 張`, 3500); }; }
