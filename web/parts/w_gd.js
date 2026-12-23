/* ============================================================
   Google 登入＋備份到自己的 Google 雲端硬碟（照「棋樂無窮」的做法）
   ・Android 用手機內建的 Google 帳戶（AccountManager），不用在 App 裡輸入密碼
   ・權限只有 drive.file：只看得到本 App 自己建立的檔案
   ・每支手機各一組檔案（appProperties：app=foodmap、dev=這支手機），不會互相蓋掉
   ・文字資料一個 gzip 檔（main）；圖片另外打包成數個 pack 檔，只上傳新增或改過的
   ・記帳多一層保險：每天另外留一份有日期的副本（hist），只留最近 5 份
   ・還原：先把全部檔案下載並檢查完，再把手機目前的資料另存一份，最後才寫入
   ============================================================ */
const GDR = {APP: 'foodmap', FN: '日日帳本備份', API: 'https://www.googleapis.com', st: null, W: {}, tk: null, busy: '', gap: 10 * 60e3, PACK: 4 * 1048576, HIST: 5,
  native: () => IS_APP && !!NB.gTok, can: () => GDR.native(),
  /* 不放進備份：這個功能自己的狀態（登入、權杖、裝置編號） */ skip: k => k === 'gd',
  save() { IDB.put('kv', 'gd', GDR.st).catch(() => {}); },
  info() { try { return JSON.parse(NB.gInfo()); } catch (e) { return {}; } },
  dev() { const o = GDR.native() ? GDR.info() : {}; return o.dev || 'Android 手機'; },
  /* ---------- 權杖 ---------- */
  nat(o) { const f = GDR.W[o.id]; if (f) { delete GDR.W[o.id]; f(o); } },
  wait: (id, go, ms) => new Promise((res, rej) => { const t = setTimeout(() => { delete GDR.W[id]; rej(GDR.err('TIMEOUT')); }, ms || 180000); GDR.W[id] = o => { clearTimeout(t); o.err ? rej(GDR.err(o.err)) : res(o); }; go(); }),
  err(raw) { raw = String(raw || ''); const e = new Error(raw), M = (c, t) => { e.code = c; e.message = t; return e; };
    if (/UNREGISTERED|INVALID_AUDIENCE|INVALID_CLIENT|DEVELOPER|ServiceDisabled/i.test(raw)) { e.raw = raw; return M('REG', 'Google 還不認得這個 App，要先登記一次'); }
    /* Google 只回一個 ERROR：套件名稱＋SHA-1 有登記，但那個專案的登入還沒設定好（品牌、目標對象），或專案已被刪除 */
    if (/^ERROR$/i.test(raw.trim())) { e.raw = raw; e.half = 1; return M('REG', 'Google 拒絕這次登入（ERROR）'); }
    if (/invalid_client|unauthorized_client|deleted_client/i.test(raw)) { e.raw = raw; return M('REG', 'Google 不認得這個 App 的登入用戶端'); }
    if (/^NOSECRET/.test(raw)) return M('NOSEC', '這版 App 還沒放入 Google 登入密鑰，請更新到最新版');
    if (/^REAUTH/.test(raw)) return M('REAUTH', '登入已過期，請重新登入 Google');
    if (/^NOBROWSER/.test(raw)) return M('NOBROWSER', '打不開瀏覽器，請確認手機有安裝瀏覽器');
    if (/^CANCEL/.test(raw)) return M('CANCEL', '已取消'); if (/^LOGIN$/.test(raw)) return M('LOGIN', '還沒登入 Google');
    if (/CONSENT|NeedPermission|BadAuthentication/i.test(raw)) return M('CONSENT', '需要重新允許存取，請按「立即備份」');
    if (/^NETWORK|Failed to fetch|NetworkError|Load failed/i.test(raw)) return M('NET', '網路連不上 Google'); if (/^TIMEOUT/.test(raw)) return M('NET', 'Google 沒有回應');
    if (/^NOPICK/.test(raw)) return M('NOPICK', '打不開「選擇帳戶」視窗，請確認有 Google Play 服務'); return M('X', raw || '不明的錯誤'); },
  async token(ui, bad) { if (GDR.tk && !bad && GDR.tk.x > Date.now()) return GDR.tk.t; if (bad) GDR.tk = null; if (!GDR.native()) throw GDR.err('LOGIN');
    const id = 't' + uid(), o = await GDR.wait(id, () => NB.gTok(id, !!ui, bad || ''), ui ? 180000 : 25000); GDR.tk = {t: o.token, x: Date.now() + 40 * 60e3}; return o.token; },
  /* ---------- 呼叫 Google 雲端硬碟（401 換新權杖重試一次） ---------- */
  async call(method, url, o = {}, ui) { let t = await GDR.token(ui); for (let k = 0; ; k++) { let r; try { r = await fetch(/^https/.test(url) ? url : GDR.API + url, {method, headers: {Authorization: 'Bearer ' + t, ...(o.h || {})}, body: o.b}); } catch (e) { throw GDR.err('NETWORK'); }
      if (r.status === 401 && !k) { t = await GDR.token(ui, t); continue; } if (r.ok) return r; const x = await r.text().catch(() => ''); let m = ''; try { m = JSON.parse(x).error.message; } catch (e) {}
      if (r.status === 403 && /has not been used|disabled|accessNotConfigured|SERVICE_DISABLED/i.test(x)) { const e = GDR.err('x'); e.code = 'API'; e.raw = m; e.message = 'Google 專案還沒啟用 Google Drive API'; throw e; }
      if (r.status === 403 && /storageQuota/i.test(x)) throw GDR.err('你的 Google 雲端硬碟空間滿了'); const e = GDR.err('Google 回應 ' + r.status + (m ? '：' + m : '')); e.http = r.status; throw e; } },
  js: r => r.json(), Q: q => encodeURIComponent(q),
  async who(ui) { const o = await GDR.js(await GDR.call('GET', '/drive/v3/about?fields=user(displayName,emailAddress)', {}, ui)); GDR.st.acct = (o.user || {}).emailAddress || GDR.st.acct || ''; GDR.st.nm = (o.user || {}).displayName || ''; },
  async folder(ui) { if (GDR.st.fid) { try { const f = await GDR.js(await GDR.call('GET', `/drive/v3/files/${GDR.st.fid}?fields=id,trashed`, {}, ui)); if (!f.trashed) return f.id; } catch (e) { if (e.http !== 404) throw e; } }
    const L = (await GDR.js(await GDR.call('GET', `/drive/v3/files?q=${GDR.Q(`name='${GDR.FN}' and mimeType='application/vnd.google-apps.folder' and trashed=false`)}&fields=files(id)`, {}, ui))).files || []; if (L[0]) return GDR.st.fid = L[0].id;
    const f = await GDR.js(await GDR.call('POST', '/drive/v3/files?fields=id', {h: {'Content-Type': 'application/json'}, b: JSON.stringify({name: GDR.FN, mimeType: 'application/vnd.google-apps.folder'})}, ui)); return GDR.st.fid = f.id; },
  /* 用 appProperties 找（改名、搬資料夾都找得到）；app=foodmap 跟同一個 Google 專案的其他 App 分開 */
  async list(ui, kind) { const out = []; let pt = '';
    do { const j = await GDR.js(await GDR.call('GET', `/drive/v3/files?q=${GDR.Q(`appProperties has { key='app' and value='${GDR.APP}' } and trashed=false`)}&orderBy=${GDR.Q('modifiedTime desc')}&pageSize=200&fields=${GDR.Q('nextPageToken,files(id,name,size,modifiedTime,appProperties)')}${pt ? '&pageToken=' + pt : ''}`, {}, ui)); out.push(...(j.files || [])); pt = j.nextPageToken || ''; } while (pt);
    return out.filter(f => (f.appProperties || {}).app === GDR.APP && (!kind || ((f.appProperties || {}).kind || 'main') === kind)); },
  /* ---------- 打包 ---------- */
  async enc(v) { if (v == null || typeof v !== 'object') return typeof v === 'bigint' ? String(v) : v; const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); };
    if (v instanceof Blob) return {$t: 'Blob', m: v.type, d: b64(new Uint8Array(await v.arrayBuffer()))}; if (v instanceof ArrayBuffer) return {$t: 'ArrayBuffer', d: b64(new Uint8Array(v))}; if (ArrayBuffer.isView(v)) return {$t: v.constructor.name, d: b64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength))}; if (v instanceof Date) return {$t: 'Date', d: +v};
    if (Array.isArray(v)) { const a = []; for (const x of v) a.push(await GDR.enc(x)); return a; } if (Object.getPrototypeOf(v) !== Object.prototype && Object.getPrototypeOf(v) !== null) return null; const o = {}; for (const k of Object.keys(v)) if (v[k] !== undefined) o[k] = await GDR.enc(v[k]); return o; },
  dcd(v) { if (v == null || typeof v !== 'object') return v; if (Array.isArray(v)) return v.map(GDR.dcd); if (v.$t) { const u = () => Uint8Array.from(atob(v.d), c => c.charCodeAt(0)), T = {Uint8Array, Int8Array, Uint8ClampedArray, Uint16Array, Int16Array, Uint32Array, Int32Array, Float32Array, Float64Array}; if (v.$t === 'Blob') return new Blob([u()], {type: v.m || ''}); if (v.$t === 'ArrayBuffer') return u().buffer; if (v.$t === 'Date') return new Date(v.d); if (T[v.$t]) return new T[v.$t](u().buffer); return null; } const o = {}; for (const k of Object.keys(v)) o[k] = GDR.dcd(v[k]); return o; },
  zip: async s => { const b = new Blob([s]); return window.CompressionStream ? new Response(b.stream().pipeThrough(new CompressionStream('gzip'))).blob() : b; },
  unzip: async b => { const u = new Uint8Array(await b.slice(0, 2).arrayBuffer()); if (u[0] !== 31 || u[1] !== 139) return b.text(); if (!window.DecompressionStream) throw new Error('這個瀏覽器太舊，解不開備份檔'); return new Response(b.stream().pipeThrough(new DecompressionStream('gzip'))).text(); },
  /* 筆數和金額：顯示在備份清單上，也用來檢查還原有沒有少 */
  num(acc, imgN) { const R = ((acc || DB.acc || {}).recs) || []; return {recs: R.length, amt: Math.round(R.reduce((a, r) => a + (+r.amt || 0), 0) * 100) / 100, img: imgN}; },
  fresh: async () => !((DB.acc || {}).recs || []).length && !(await IDB.keys('places')).length && !Object.keys(DB.invs || {}).length && !(await IDB.keys('imgs')).length,
  /* 文字資料：kv 的每一項＋收藏地點＋食譜；S 裡的登入狀態不放 */
  async text(imgs, packs) { const kv = {}; for (const k of await IDB.keys('kv')) { if (GDR.skip(k)) continue; let v = await IDB.get('kv', k); if (k === 'S' && v) { v = Object.assign({}, v); delete v.pc; delete v.gd; } kv[k] = await GDR.enc(v); }
    const places = await GDR.enc(await IDB.all('places')), recipes = await GDR.enc(await IDB.all('recipes')), acc = await IDB.get('kv', 'acc');
    return {app: GDR.APP, fmt: 1, v: APP_VER, t: Date.now(), dev: GDR.st.dev, nm: GDR.dev(), n: GDR.num(acc, Object.keys(imgs).length), kv, places, recipes, imgs, packs, ls: (() => { const o = {}; for (const k of BACKUP_LS) { const v = lsGet(k, null); if (v != null) o[k] = v; } return o; })()}; },
  /* ---------- 上傳 ---------- */
  async upFile(id, meta, blob, mime, ui) {
    const r = await GDR.call(id ? 'PATCH' : 'POST', `/upload/drive/v3/files${id ? '/' + id : ''}?uploadType=resumable&fields=id`, {h: {'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(blob.size)}, b: JSON.stringify(meta)}, ui), loc = r.headers.get('Location');
    if (!loc) throw GDR.err('Google 沒有回傳上傳位址'); return GDR.js(await GDR.call('PUT', loc, {h: {'Content-Type': mime}, b: blob}, ui)); },
  ap: (kind, x) => Object.assign({app: GDR.APP, dev: GDR.st.dev, nm: GDR.dev().slice(0, 40), kind, v: APP_VER}, x || {}),
  /* 圖片：沒上傳過或大小變了的才打包上傳。順序是先傳圖片、最後才更新文字檔，中途斷線舊的備份還是完整的 */
  async upImgs(fid, ui) { const st = GDR.st, im = st.im = st.im || {}, pk = st.pk = st.pk || {}, keys = await IDB.keys('imgs'), have = new Set(keys);
    const mine = new Set((await GDR.list(ui, 'pack')).filter(f => f.appProperties.dev === st.dev).map(f => f.appProperties.pk)); for (const p of Object.keys(pk)) if (!mine.has(p)) { delete pk[p]; for (const k of Object.keys(im)) if (im[k][0] === p) delete im[k]; }
    for (const k of Object.keys(im)) if (!have.has(k)) delete im[k];
    let parts = [], meta = [], size = 0, sent = 0; const todo = []; for (const k of keys) { const r = await IDB.get('imgs', k); if (!r || !r.buf) continue; const L = r.buf.byteLength; if (!im[k] || im[k][2] !== L) todo.push(k); }
    const flush = async () => { if (!parts.length) return; const p = 'p' + uid(), blob = new Blob(parts, {type: 'application/octet-stream'}); GDR.prog(`上傳圖片 ${sent}/${todo.length}`);
      const f = await GDR.upFile('', Object.assign({name: `日日帳本圖片_${p}.bin`, parents: [fid], appProperties: GDR.ap('pack', {pk: p})}), blob, 'application/octet-stream', ui); pk[p] = f.id; meta.forEach(([k, o, l, t, w, h]) => { im[k] = [p, o, l, t, w, h]; }); GDR.save(); parts = []; meta = []; size = 0; };
    for (const k of todo) { const r = await IDB.get('imgs', k); if (!r || !r.buf) continue; meta.push([k, size, r.buf.byteLength, r.type || 'image/jpeg', r.w || 0, r.h || 0]); parts.push(r.buf); size += r.buf.byteLength; sent++; if (size >= GDR.PACK) await flush(); }
    await flush(); const out = {}; for (const k of keys) if (im[k]) out[k] = {p: im[k][0], o: im[k][1], l: im[k][2], t: im[k][3], w: im[k][4], h: im[k][5]}; return out; },
  prog(t) { GDR.pt = t; GDR.draw(); },
  async up(ui) { if (GDR.busy) return; GDR.busy = 'up'; GDR.pt = ''; GDR.draw(); const rev = GDR.rev, st = GDR.st;
    try { if (!st.acct || ui) await GDR.who(ui); const fid = await GDR.folder(ui), imgs = await GDR.upImgs(fid, ui), packs = {}; Object.values(imgs).forEach(x => { packs[x.p] = st.pk[x.p]; });
      GDR.prog('上傳資料'); const j = await GDR.text(imgs, packs), b = await GDR.zip(JSON.stringify(j)), meta = {name: `日日帳本備份_${GDR.dev().replace(/[^\w一-龥 -]/g, '')}.json.gz`, appProperties: GDR.ap('main', {n: [j.n.recs, j.n.amt, j.n.img].join(',')})};
      let id = st.bid; if (id) { try { const f = await GDR.js(await GDR.call('GET', `/drive/v3/files/${id}?fields=id,trashed`, {}, ui)); if (f.trashed) id = ''; } catch (e) { if (e.http !== 404) throw e; id = ''; } }
      if (!id) { const f = (await GDR.list(ui, 'main')).find(f => f.appProperties.dev === st.dev); if (f) id = f.id; } if (!id) meta.parents = [fid];
      const f = await GDR.upFile(id, meta, b, 'application/gzip', ui); st.bid = f.id; st.last = Date.now(); st.sz = b.size + Object.values(imgs).reduce((a, x) => a + (x.l || 0), 0); st.err = ''; st.fail = 0; if (GDR.rev === rev) st.dirty = 0; st.used = Object.keys(packs); GDR.save();
      await GDR.keep(fid, ui).catch(e => console.warn('hist', e)); return true;
    } catch (e) { st.err = e.code === 'CANCEL' ? '' : e.message; st.ecode = e.code || ''; GDR.save(); throw e; } finally { GDR.busy = ''; GDR.pt = ''; GDR.draw(); } },
  /* 每天一份有日期的副本，只留最近 5 份；沒有任何備份在用的圖片包才刪 */
  async keep(fid, ui) { const st = GDR.st, day = ymd(new Date()); st.hp = st.hp || {};
    if (st.hday !== day) { const c = await GDR.js(await GDR.call('POST', `/drive/v3/files/${st.bid}/copy?fields=id`, {h: {'Content-Type': 'application/json'}, b: JSON.stringify({name: `日日帳本備份_${day}_${GDR.dev().replace(/[^\w一-龥 -]/g, '')}.json.gz`, parents: [fid], appProperties: GDR.ap('hist', {day, n: ''})})}, ui)); st.hp[c.id] = st.used || []; st.hday = day; GDR.save(); }
    const H = (await GDR.list(ui, 'hist')).filter(f => f.appProperties.dev === st.dev).sort((a, b) => String(b.appProperties.day).localeCompare(String(a.appProperties.day)) || b.modifiedTime.localeCompare(a.modifiedTime));
    for (const f of H.slice(GDR.HIST)) { await GDR.call('DELETE', `/drive/v3/files/${f.id}`, {}, ui).catch(() => {}); delete st.hp[f.id]; }
    const live = new Set(H.slice(0, GDR.HIST).map(f => f.id)); Object.keys(st.hp).forEach(k => { if (!live.has(k)) delete st.hp[k]; });
    const used = new Set([...(st.used || []), ...Object.values(st.hp).flat()]);
    for (const p of Object.keys(st.pk || {})) if (!used.has(p)) { await GDR.call('DELETE', `/drive/v3/files/${st.pk[p]}`, {}, ui).catch(() => {}); delete st.pk[p]; for (const k of Object.keys(st.im || {})) if (st.im[k][0] === p) delete st.im[k]; }
    GDR.save(); },
  /* ---------- 下載：全部抓完、檢查過，才開始動手機裡的資料 ---------- */
  async fetchAll(f) { GDR.prog('下載資料'); const j = JSON.parse(await GDR.unzip(await (await GDR.call('GET', `/drive/v3/files/${f.id}?alt=media`, {}, true)).blob()));
    if (j.app !== GDR.APP || !j.kv) throw new Error('這不是日日帳本的備份檔'); const imgs = {}, P = {}; Object.entries(j.imgs || {}).forEach(([k, x]) => { (P[x.p] = P[x.p] || []).push([k, x]); });
    let i = 0; for (const p of Object.keys(P)) { i++; GDR.prog(`下載圖片 ${i}/${Object.keys(P).length}`); const fid = (j.packs || {})[p]; if (!fid) throw new Error('備份裡少了一包圖片，請改選別的備份'); const buf = await (await GDR.call('GET', `/drive/v3/files/${fid}?alt=media`, {}, true)).arrayBuffer();
      for (const [k, x] of P[p]) { if (x.o + x.l > buf.byteLength) throw new Error('圖片檔不完整，請改選別的備份'); imgs[k] = {buf: buf.slice(x.o, x.o + x.l), type: x.t || 'image/jpeg', w: x.w, h: x.h}; } }
    const kv = {}; for (const k of Object.keys(j.kv)) if (!GDR.skip(k)) kv[k] = GDR.dcd(j.kv[k]); const n = GDR.num(kv.acc, Object.keys(imgs).length);
    if (j.n && (n.recs !== j.n.recs || Math.abs(n.amt - j.n.amt) > 0.005 || n.img !== j.n.img)) throw new Error('備份內容對不起來（筆數或金額不一致），沒有還原');
    return {kv, places: GDR.dcd(j.places || []), recipes: GDR.dcd(j.recipes || []), imgs, n, t: j.t, ls: j.ls || {}}; },
  /* ---------- 合併：同一筆（同一個 id、同一張發票號碼）只留一份，兩邊獨有的都留著；兩邊都有的以這支手機為準 ---------- */
  /* 同一筆的判斷：一般用 id（發票用號碼）；異動紀錄用「時間＋動作＋哪一筆」；商家用名稱 */
  KEYF: {'acc.log': x => 'L' + x.t + '|' + x.k + '|' + x.id + '|' + (x.s || ''), 'acc.payees': x => x.name != null ? 'm' + x.name : x.n != null ? 'm' + x.n : null},
  key(x, path) { if (!x || typeof x !== 'object' || Array.isArray(x)) return null; const f = GDR.KEYF[path]; if (f) return f(x); return x.id != null ? 'i' + x.id : x.no != null ? 'n' + x.no : null; },
  mix(a, b, path = '', d = 0) { if (a == null) return b; if (b == null) return a;
    if (Array.isArray(a) && Array.isArray(b)) { const ka = a.map(x => GDR.key(x, path)), kb = b.map(x => GDR.key(x, path));
      if ((a.length || b.length) && ka.every(Boolean) && kb.every(Boolean)) { const m = new Map(a.map((x, i) => [ka[i], i])), out = a.slice();
        b.forEach((x, i) => { const k = kb[i]; if (!m.has(k)) { m.set(k, out.length); out.push(x); } else { const o = out[m.get(k)]; if (Array.isArray(x.subs) && Array.isArray(o.subs)) out[m.get(k)] = Object.assign({}, o, {subs: GDR.mix(o.subs, x.subs, path + '.subs', d + 1)}); } });
        return path === 'acc.log' ? out.sort((x, y) => (x.t || 0) - (y.t || 0)) : out; }
      if (a.every(x => typeof x !== 'object') && b.every(x => typeof x !== 'object')) { const s = new Set(a.map(String)); return a.concat(b.filter(x => !s.has(String(x)) && s.add(String(x)))); }
      return a.length ? a : b; }   /* 設定類的清單（沒有編號）：以這支手機為準 */
    if (typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b) && d < 8) { const o = Object.assign({}, a);
      for (const k of Object.keys(b)) { if (!(k in a) || a[k] == null) { o[k] = b[k]; continue; } if (GDR.key(a[k]) && !Array.isArray(a[k])) continue; /* 同一張發票、同一筆：整筆以這支手機為準，不拼湊 */ o[k] = GDR.mix(a[k], b[k], path ? path + '.' + k : k, d + 1); }
      return o; }
    return a; },
  /* 收藏地點：同一個 id，或同一個 Google 地點／同名同位置的，只留一份 */
  placeKey: p => p.gid ? 'g' + p.gid : 'n' + String(p.name || '').trim() + '@' + (+p.lat || 0).toFixed(4) + ',' + (+p.lng || 0).toFixed(4),
  /* ---------- 寫入 ---------- */
  async apply(D, mode) { window.__restoring = true; try { return await GDR.apply0(D, mode); } catch (e) { window.__restoring = false; throw e; } },
  async apply0(D, mode) { const old = (await IDB.keys('kv')).filter(k => !GDR.skip(k)); await sleep(200);
    if (mode === 'all') for (const k in D.ls || {}) if (BACKUP_LS.includes(k)) lsSet(k, D.ls[k]);
    if (mode === 'all') { for (const s of ['places', 'recipes', 'imgs']) await IDB.clear(s); for (const k of old) if (!(k in D.kv)) await IDB.del('kv', k);
      for (const k of Object.keys(D.kv)) { let v = D.kv[k]; if (k === 'S') v = Object.assign({}, S_DEF, v || {}, {pc: S.pc, onboard: true}); await IDB.put('kv', k, v); }
      for (const p of D.places) await IDB.put('places', p.id, p); for (const r of D.recipes) await IDB.put('recipes', r.id, r); for (const k of Object.keys(D.imgs)) await IDB.put('imgs', k, D.imgs[k]); }
    else { for (const k of Object.keys(D.kv)) { if (k === 'S') { const cur = Object.assign({}, S); for (const q of Object.keys(D.kv.S || {})) if (cur[q] === undefined || cur[q] === '' || cur[q] === null) cur[q] = D.kv.S[q]; await IDB.put('kv', 'S', cur); continue; }
        const cur = old.includes(k) ? await IDB.get('kv', k) : null; await IDB.put('kv', k, cur == null ? D.kv[k] : GDR.mix(cur, D.kv[k], k)); }
      const mine = await IDB.all('places'), ids = new Set(mine.map(p => p.id)), pk = new Set(mine.map(GDR.placeKey)); for (const p of D.places) { if (ids.has(p.id) || pk.has(GDR.placeKey(p))) continue; ids.add(p.id); pk.add(GDR.placeKey(p)); await IDB.put('places', p.id, p); }
      const rids = new Set(await IDB.keys('recipes')); for (const r of D.recipes) if (!rids.has(r.id)) await IDB.put('recipes', r.id, r);
      const iks = new Set(await IDB.keys('imgs')); for (const k of Object.keys(D.imgs)) if (!iks.has(k)) await IDB.put('imgs', k, D.imgs[k]); }
    GDR.st.dirty = 1; await IDB.put('kv', 'gd', GDR.st); },
  /* 還原前先把手機目前的資料存成檔案（下載資料夾），還原失敗可以用「從手機還原」救回來 */
  async safety() { if (await GDR.fresh()) return 'empty'; GDR.prog('先備份手機目前的資料'); const d = new Date(), p = n => String(n).padStart(2, '0'), nm = `日日帳本_還原前自動備份_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}.json`;
    const blob = await makeBackupBlob(); await saveFile(nm, blob); return nm; },
  async down(f, mode) { GDR.busy = 'down'; GDR.draw(); let D, saved = '';
    try { D = await GDR.fetchAll(f);
      if (typeof rescueOn === 'function' && rescueOn()) { const imgs = {}; for (const k of Object.keys(D.imgs)) imgs[k] = {type: D.imgs[k].type, w: D.imgs[k].w, h: D.imgs[k].h, d: await blobB64(new Blob([D.imgs[k].buf]))}; placeRescue({app: 'shiguang', places: D.places, cats: (D.kv.cats || []), imgs, t: D.t}); return; }
      try { saved = await GDR.safety(); } catch (e) { if (!await ask(`沒辦法先把手機目前的資料另存一份（${e.message}）。\n還是要繼續還原嗎？`, '繼續還原', true)) return; }
      GDR.prog('寫入手機'); await GDR.apply(D, mode);
    } catch (e) { if (D && saved && saved !== 'empty') e.message += `\n\n手機原本的資料已另存在「下載」資料夾的 ${saved}，可以到「備份與換機 → 從手機還原」救回來。`; throw e; }
    finally { GDR.busy = ''; GDR.pt = ''; GDR.draw(); }
    IDB.put = () => Promise.resolve(); IDB.del = () => Promise.resolve(); IDB.clear = () => Promise.resolve();   /* 接著重新開啟，避免舊畫面把資料寫回去 */
    toast(`✅ 還原完成（記帳 ${D.n.recs} 筆、圖片 ${D.n.img} 張），重新開啟中…`, 3000); if (!GDR.noLoad) setTimeout(() => location.reload(), 1200); }
};
window.GDR = GDR;
/* 有資料變動就記下來，等一下自動備份 */
GDR.rev = 0; { const p0 = IDB.put, d0 = IDB.del, c0 = IDB.clear, hit = (st, k) => { if (st === 'kv' && GDR.skip(k)) return; GDR.rev++; if (GDR.st && !GDR.st.dirty) { GDR.st.dirty = 1; GDR.save(); } GDR.soon(); };
  IDB.put = function (st, k, ...a) { hit(st, k); return p0.call(this, st, k, ...a); }; IDB.del = function (st, k) { hit(st, k); return d0.call(this, st, k); }; IDB.clear = function (st) { hit(st, ''); return c0.call(this, st); }; }
GDR.soon = () => { if (GDR.tm || !GDR.st || !GDR.st.acct || GDR.st.auto === false || !GDR.native()) return; GDR.tm = setTimeout(() => { GDR.tm = null; GDR.auto(); }, Math.max(45e3, (GDR.st.last || 0) + GDR.gap - Date.now())); };
/* 自動備份：不跳視窗，失敗只記在設定頁；網路不通 5 分鐘後再試，其他錯誤 30 分鐘後再試 */
GDR.auto = async () => { const s = GDR.st; if (!s || !s.acct || s.auto === false || !s.dirty || GDR.busy || !GDR.native()) return; if (navigator.onLine === false) { s.err = '網路連不上 Google'; s.ecode = 'NET'; GDR.draw(); return GDR.soon(); }
  if (Date.now() - (s.last || 0) < GDR.gap || document.hidden) return GDR.soon(); if ((s.fail || 0) > Date.now() - (s.ecode === 'NET' ? 5 : 30) * 60e3) return GDR.soon();
  try { await GDR.up(false); } catch (e) { s.fail = Date.now(); GDR.save(); GDR.soon(); console.info('自動備份', e.message); } };

/* ---------- 登入、登出 ---------- */
GDR.fail = e => { if (e.code === 'CANCEL') return toast('已取消'); if (e.code === 'REAUTH') { GDR.draw(); return GDR.login(); } if (e.code === 'REG' || e.code === 'API') return GDR.guide(e); if (e.code === 'NET') return toast('⚠️ 網路連不上 Google，等一下會自動再試', 4000); alertBox('⚠️ ' + e.message); };
GDR.login = async () => { try { if (!GDR.can()) return toast(IS_APP ? '請先更新到最新版 App' : 'Google 備份要在 Android App 裡使用', 4000); const old = GDR.st.acct; GDR.busy = 'login'; GDR.draw(); let o; try { o = await GDR.wait('pick', () => NB.gPick(), 600000); } finally { GDR.busy = ''; GDR.draw(); }
    if (o.acct !== old) Object.assign(GDR.st, {fid: '', bid: '', last: 0, err: '', im: {}, pk: {}, hp: {}, hday: '', used: []}); GDR.tk = null; GDR.busy = 'login'; GDR.draw(); try { await GDR.who(true); } finally { GDR.busy = ''; }
    GDR.st.auto = GDR.st.auto !== false; GDR.save(); GDR.draw(); await GDR.after(); }
  catch (e) { if (e.code !== 'CANCEL' && GDR.native() && !GDR.st.last) { NB.gOut(); GDR.st.acct = ''; GDR.save(); } GDR.draw(); GDR.fail(e); } };
/* 剛登入：雲端有別支手機的備份就先讓你選要不要還原，沒有就馬上備份一次 */
GDR.after = async () => { toast('✅ 已登入 ' + GDR.st.acct, 3000); const L = (await GDR.list(true, 'main')).filter(f => f.appProperties.dev !== GDR.st.dev); if (L.length) return GDR.pick(L, true); await GDR.up(true); toast('✅ 已備份到你的 Google 雲端硬碟', 3500); };
GDR.out = async () => { if (!await ask('要登出 Google 嗎？\n手機裡的資料會保留，只是不再自動備份；雲端上的備份也不會刪掉。', '登出')) return; if (GDR.native()) NB.gOut(); GDR.tk = null; Object.assign(GDR.st, {acct: '', nm: '', fid: '', bid: '', last: 0, err: ''}); GDR.save(); GDR.draw(); toast('已登出'); };
GDR.ago = t => { const m = Math.round((Date.now() - t) / 60e3); return !t ? '還沒備份過' : m < 1 ? '剛剛' : m < 60 ? m + ' 分鐘前' : m < 1440 ? Math.round(m / 60) + ' 小時前' : Math.round(m / 1440) + ' 天前'; };
GDR.kb = n => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
GDR.when = s => new Date(s).toLocaleString('zh-TW', {hour12: false, month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit'});
/* 選一個備份還原：每支手機最新的一份在上面，每天的副本在下面 */
GDR.pick = async (L, first) => { const H = first ? [] : L.filter(f => f.appProperties.kind === 'hist'), M = L.filter(f => (f.appProperties.kind || 'main') === 'main'), A = M.concat(H);
  const sh = sheet({title: '從雲端還原', foot: first ? '<button class="btn block" data-gdf="skip">先不要，直接備份這支手機</button>' : ''});
  const row = (f, i) => { const p = f.appProperties || {}, n = String(p.n || '').split(','); return `<button class="gdxF" data-i="${i}"><span class="gdxFi">${p.kind === 'hist' ? '🗓️' : '📦'}</span><span class="gdxFt"><b>${esc(p.nm || f.name)}${p.dev === GDR.st.dev ? '（這支手機）' : ''}</b><small>${p.kind === 'hist' ? esc(p.day || '') + ' 的副本' : GDR.when(f.modifiedTime)}${n.length === 3 ? `・記帳 ${n[0]} 筆・圖片 ${n[2]} 張` : ''}</small></span><span class="chev">›</span></button>`; };
  sh.body.innerHTML = A.length ? `<div class="small muted" style="margin:-.2rem 0 .6rem">${first ? '找到以前的備份，選一個還原到這支手機。' : '選一個備份還原到這支手機。'}</div>${M.map((f, i) => row(f, i)).join('')}${H.length ? `<div class="gdxH">每天的副本（最近 ${GDR.HIST} 份）</div>${H.map((f, i) => row(f, M.length + i)).join('')}` : ''}` : '<div class="empty">雲端上還沒有備份</div>';
  if (first) sh.foot.onclick = async () => { sh.close(); try { await GDR.up(true); toast('✅ 已備份到你的 Google 雲端硬碟', 3500); } catch (e) { GDR.fail(e); } };
  sh.body.onclick = async e => { const b = e.target.closest('[data-i]'); if (!b || GDR.busy) return; buzz(10); const f = A[+b.dataset.i], mode = (typeof RESCUE !== 'undefined' && RESCUE.t && Date.now() - RESCUE.t < 15 * 60e3) ? 'rescue' : (await GDR.fresh()) ? 'all' : await GDR.how(); if (!mode) return; sh.close();
    try { await GDR.down(f, mode === 'rescue' ? 'mix' : mode); } catch (x) { GDR.fail(x); } }; };
GDR.how = () => new Promise(res => { let v = ''; const sh = sheet({title: '這支手機裡也有資料', onClose() { res(v); }}); sh.body.innerHTML = `<div class="gdxHow">${[['mix', '🧩', '合併兩邊（建議）', '同一筆只留一份，兩邊獨有的都留著'], ['all', '📥', '完全換成雲端的', '手機目前的資料會被取代，適合換手機']].map(x => `<button class="gdxF" data-v="${x[0]}"><span class="gdxFi">${x[1]}</span><span class="gdxFt"><b>${x[2]}</b><small>${x[3]}</small></span><span class="chev">›</span></button>`).join('')}</div><div class="small muted" style="margin-top:.5rem">還原前會先把手機目前的資料另存到「下載」資料夾。</div>`;
  sh.body.onclick = e => { const b = e.target.closest('[data-v]'); if (b) { buzz(10); v = b.dataset.v; sh.close(); } }; });
/* Google 還不認得這個 App、或還沒啟用 Drive API：教學＋可以複製的值 */
GDR.guide = e => { const I = GDR.info(), api = e.code === 'API', sh = sheet({title: api ? '先啟用 Google Drive API' : '先到 Google 登記一次', full: true}), cp = (n, v) => `<div class="gdxK"><small>${n}</small><b>${esc(v || '')}</b><button class="btn sm" data-cp="${esc(v || '')}">複製</button></div>`;
  sh.body.innerHTML = `${e.half ? '<div class="gdxNote">Google 只回「ERROR」，通常是：日日帳本的套件名稱＋SHA-1 已經登記在某個專案（建立時會說「已在使用中」），但那個專案的登入沒設定好，或專案已被刪除。請到 Google Cloud「管理資源 → 待刪除的資源」找找看；找到就還原那個專案，在裡面啟用 Google Drive API、設定「品牌」和「目標對象」。</div>' : ''}<div class="small muted" style="margin-bottom:.6rem">只有第一次要做，做完就能登入。</div><ol class="invSteps">${api ? '<li>打開下面的連結，左上角選這個 App 用的專案</li><li>按「啟用」</li><li>等幾分鐘再回來登入</li>' : (I.web ? '<li>打開下面的連結（棋樂無窮的專案）</li><li>確認有一個類型是「電腦版應用程式」的用戶端，ID 跟下面一樣</li><li>它的密鑰要放在 GitHub Secrets 的 GOOGLE_DESKTOP_SECRET，再重新發布 App</li>' : '<li>打開下面的連結（棋樂無窮的專案）</li><li>按「建立用戶端」，類型選 Android</li><li>填入下面的套件名稱和 SHA-1</li><li>建立後等 5～10 分鐘再回來登入</li>')}</ol>${api ? '' : I.web ? cp('用戶端 ID', '538382545014-1vaoojisdq0fu54oaajnbch5ifijtot5.apps.googleusercontent.com') : cp('套件名稱', I.pkg || 'com.ian.foodmap') + cp('SHA-1 憑證指紋', I.sha1)}<button class="btn pri block" data-go style="margin-top:.8rem">打開 Google Cloud ↗</button><div class="small muted" style="margin-top:.8rem;overflow-wrap:anywhere">Google 的訊息：${esc(e.raw || e.message)}</div>`;
  sh.body.onclick = x => { const c = x.target.closest('[data-cp]'); if (c) { buzz(8); copyText(c.dataset.cp); } else if (x.target.closest('[data-go]')) openUrl(api ? 'https://console.cloud.google.com/apis/library/drive.googleapis.com?project=538382545014' : 'https://console.cloud.google.com/auth/clients?project=538382545014'); }; };
/* 帳號那一列：換帳號、登出 */
GDR.acct = () => { const s = GDR.st, sh = sheet({title: 'Google 帳號'}); sh.body.innerHTML = `<div class="gdxU" style="margin-bottom:.8rem"><span class="gdxA">${esc((s.nm || s.acct || 'G')[0]).toUpperCase()}</span><span class="gdxUt"><b>${esc(s.nm || s.acct)}</b><small>${esc(s.acct)}</small></span></div><div class="gdxB"><button class="btn" data-g="sw">換帳號</button><button class="btn danger" data-g="out">登出</button></div>`;
  sh.body.onclick = e => { const b = e.target.closest('[data-g]'); if (!b) return; buzz(10); sh.close(); if (b.dataset.g === 'sw') GDR.login(); else GDR.out(); }; };

/* ---------- 設定頁的卡片 ---------- */
GDR.G = '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
GDR.card = () => { const s = GDR.st || {}, B = GDR.busy;
  if (!GDR.can()) return `<div class="gdxC"><div class="gdxTop"><span class="gdxI">☁️</span><span class="gdxUt"><b>備份到 Google 雲端</b><small>${IS_APP ? '請先更新到最新版 App' : '要在 Android App 裡使用'}</small></span></div></div>`;
  if (!s.acct || B === 'login') return `<div class="gdxC"><div class="gdxTop"><span class="gdxI">☁️</span><span class="gdxUt"><b>備份到 Google 雲端</b><small>${B === 'login' ? '在瀏覽器選帳號、按「允許」，完成後會自動回來' : '換手機也能全部還原'}</small></span></div>${B === 'login' ? '<button class="gdxL" data-gd="cancel"><span>取消登入</span></button>' : `<button class="gdxL" data-gd="in" ${B ? 'disabled' : ''}>${GDR.G}<span>使用 Google 登入</span></button>`}</div>`;
  const st = B === 'up' ? ['run', '備份中…', GDR.pt || ''] : B === 'down' ? ['run', '還原中…', GDR.pt || ''] : B === 'list' ? ['run', '讀取雲端…', ''] : s.err ? ['bad', s.err, s.last ? '上次成功 ' + GDR.ago(s.last) : ''] : s.last ? ['ok', s.dirty ? '已備份，有新資料待備份' : '已備份', GDR.ago(s.last) + (s.sz ? '・' + GDR.kb(s.sz) : '')] : ['bad', '還沒備份過', ''];
  return `<div class="gdxC"><button class="gdxU" data-gd="acct"><span class="gdxA">${esc((s.nm || s.acct || 'G')[0]).toUpperCase()}</span><span class="gdxUt"><b>${esc(s.nm || s.acct)}</b><small>${esc(s.acct)}</small></span><span class="chev">›</span></button>
    <div class="gdxS ${st[0]}"><span class="gdxSi">${st[0] === 'ok' ? '✓' : st[0] === 'run' ? '<i class="spin"></i>' : '!'}</span><b>${esc(st[1])}</b><span>${esc(st[2])}</span></div>
    <div class="gdxB"><button class="btn pri" data-gd="up" ${B ? 'disabled' : ''}>立即備份</button><button class="btn" data-gd="down" ${B ? 'disabled' : ''}>還原</button></div>
    <button class="gdxR" data-gd="auto" role="switch" aria-checked="${s.auto !== false}"><span class="gdxUt"><b>自動備份</b><small>有新資料時，至少隔 10 分鐘存一次</small></span><span class="sw2 ${s.auto === false ? '' : 'on'}"></span></button></div>`; };
GDR.draw = () => { $$('.gdBox').forEach(b => { b.innerHTML = GDR.card(); }); };
GDR.act = async k => { if (!GDR.st) return; if (k === 'cancel') { const f = GDR.W.pick; if (f) { delete GDR.W.pick; f({err: 'CANCEL'}); } return; } if (k === 'in') return GDR.login(); if (k === 'acct') return GDR.acct(); if (k === 'auto') { GDR.st.auto = GDR.st.auto === false; GDR.save(); GDR.draw(); GDR.soon(); return; } if (GDR.busy) return;
  if ((k === 'up' || k === 'down') && !GDR.st.acct) return GDR.login();
  try { if (k === 'up') { await GDR.up(true); toast('✅ 已備份到你的 Google 雲端硬碟', 3500); }
    else if (k === 'down') { GDR.busy = 'list'; GDR.draw(); let L; try { L = await GDR.list(true); } finally { GDR.busy = ''; GDR.draw(); } GDR.pick(L.filter(f => ['main', 'hist'].includes(f.appProperties.kind || 'main'))); } }
  catch (e) { GDR.draw(); GDR.fail(e); } };
document.addEventListener('click', e => { const b = e.target.closest('[data-gd]'); if (b) { e.stopPropagation(); buzz(10); GDR.act(b.dataset.gd); } });
/* ---------- 開 App 時 ---------- */
GDR.boot = async () => { const s = await IDB.get('kv', 'gd').catch(() => null); GDR.st = s && typeof s === 'object' ? s : {}; if (!GDR.st.dev) { GDR.st.dev = uid() + uid(); GDR.save(); }
  if (S.gd) { delete S.gd; saveS(); }   /* 舊版（網頁登入）留下的設定 */
  if (GDR.native() && GDR.st.acct) { try { if (!GDR.info().acct) GDR.st.acct = ''; } catch (e) {} } GDR.draw();
  setTimeout(GDR.auto, 15e3); document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(GDR.auto, 4000); }); };
