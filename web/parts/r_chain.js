/* ---------- 連鎖速食店菜單（麥當勞、肯德基、漢堡王、拿坡里）：App 內建一份，也可以一鍵檢查 GitHub 上的新版 ---------- */
const CHAIN_BUILTIN = __CHAINS__;
const CHAIN_URL = 'https://raw.githubusercontent.com/IanLin1120/food-map/main/web/chains.json';
const chainData = () => { const c = DB.scfg.chains; return c && c.ver > CHAIN_BUILTIN.ver ? c : CHAIN_BUILTIN; };
const chainOf = p => { if (!p) return null; const C = chainData().chains; if (p.chain && C[p.chain]) return Object.assign({id: p.chain}, C[p.chain]);
  const k = Object.keys(C).find(k => new RegExp(C[k].match, 'i').test(p.name || '')); return k ? Object.assign({id: k}, C[k]) : null; };
const chainVer = v => String(v || '').split('.')[0].replace(/-/g, '/');
const chainKey = r => (r.t || 'item') + '|' + normCat(r.c) + '|' + String(r.n).trim();
/* 比對兩份菜單：新增、下架、改價 */
function chainDiff(A, B) { const a = {}, b = {}; (A || []).filter(r => r.t !== 'note').forEach(r => { a[chainKey(r)] = r; }); (B || []).filter(r => r.t !== 'note').forEach(r => { b[chainKey(r)] = r; });
  const add = Object.keys(b).filter(k => !a[k]).map(k => b[k]), del = Object.keys(a).filter(k => !b[k]).map(k => a[k]), chg = Object.keys(b).filter(k => a[k] && String(a[k].p) !== String(b[k].p)).map(k => ({r: b[k], o: a[k].p}));
  return {add, del, chg, n: add.length + del.length + chg.length}; }
async function chainApply(p, ch) { const old = p.menu || []; if (!(ch.menu || []).length) { chainWeb(p); return false; }
  if (old.length && !(p.menuSrc && p.menuSrc.kind === 'chain') && !await ask(`這家店目前有 ${old.length} 列菜單，要換成${ch.name}的整理菜單嗎？\n（含套餐、配餐、換飲料補差價）`, '換成新菜單')) return false;
  p.menu = groupMenu(ch.menu.map(r => Object.assign({}, r))); p.chain = ch.id; p.menuSrc = {kind: 'chain', t: Date.now(), ver: chainData().ver, chain: ch.id}; if (!p.menuUrl) p.menuUrl = ch.url; await savePlace(p);
  toast(`✅ 已套用${ch.name}菜單（${chainVer(chainData().ver)} 整理，${ch.menu.filter(r => r.t === 'item').length} 個品項）`, 3500); return true; }
/* 一鍵檢查：下載 GitHub 上最新的整理版，和目前的菜單比對 */
async function chainCheck(p, quiet) { const ch0 = chainOf(p); if (!ch0) return;
  if (!quiet) busy('檢查新菜單…'); let D = null; try { const r = await fetch(CHAIN_URL + '?t=' + Date.now(), {cache: 'no-store'}); if (!r.ok) throw new Error('HTTP ' + r.status); D = await r.json(); } catch (e) { if (!quiet) { busy(false); toast('❌ 檢查失敗（需要網路）：' + e.message, 4000); } return; }
  if (!quiet) busy(false); if (D && D.ver > (DB.scfg.chains || CHAIN_BUILTIN).ver) { DB.scfg.chains = D; saveScfg(); }
  p.chainChk = Date.now(); savePlace(p);
  const ch = chainOf(p), cur = p.menuSrc && p.menuSrc.kind === 'chain' ? p.menuSrc.ver : '', dif = chainDiff(p.menu, ch.menu);
  if (cur && cur >= chainData().ver && (!dif.n || p.menuSrc.web)) { if (!quiet) toast(`✅ 已經是最新版（${chainVer(cur)} 整理）`, 3000); return; }
  if (quiet) { toast(`🍔 ${ch.name}菜單有新版本（${chainVer(chainData().ver)}），到店家菜單按「🔄 檢查新菜單」更新`, 5000); return; }
  if (await chainDiffSheet(p, ch.name, ch.menu, `${chainVer(chainData().ver)} 整理`, cur ? '目前是 ' + chainVer(cur) + ' 的版本' : '目前的菜單不是整理版')) { p.menuSrc = {kind: 'chain'}; await chainApply(p, ch); if (typeof renderMeal === 'function') renderMeal(); } }
/* 新舊菜單比對畫面：新增、改價、下架 → 確認後回傳 true */
function chainDiffSheet(p, name, menu, title, sub) { return new Promise(res => { let done = false; const dif = chainDiff(p.menu, menu);
  const li = (L, f) => L.slice(0, 60).map(f).join('') + (L.length > 60 ? `<div class="muted small">…還有 ${L.length - 60} 項</div>` : '');
  const sh = sheet({title: `🔄 ${name}新菜單`, full: true, foot: '<button class="btn" data-a="no">先不要</button><button class="btn pri" data-a="ok">更新成新菜單</button>', onClose() { if (!done) res(false); }});
  sh.body.innerHTML = `<div class="woHd"><span class="woRI">🍔</span><div class="woRT"><b>${esc(name)}・${esc(title)}</b><small>${esc(sub || '')}</small></div></div>
    <div class="ltSum"><span><small>新增</small><b>${dif.add.length}</b></span><span><small>改價</small><b>${dif.chg.length}</b></span><span><small>下架</small><b>${dif.del.length}</b></span></div>
    ${dif.chg.length ? `<div class="svH"><b>💲 改價</b></div><div class="chD card">${li(dif.chg, x => `<div><span>${esc(x.r.n)}<small>${esc(x.r.c)}</small></span><em>${x.o ? '$' + esc(x.o) : '—'} → <b>$${esc(x.r.p)}</b></em></div>`)}</div>` : ''}
    ${dif.add.length ? `<div class="svH"><b>🆕 新增</b></div><div class="chD card">${li(dif.add, r => `<div><span>${esc(r.n)}<small>${esc(r.c)}${r.t === 'opt' ? '・選項' : ''}</small></span><em>${r.p ? '$' + esc(r.p) : ''}</em></div>`)}</div>` : ''}
    ${dif.del.length ? `<div class="svH"><b>🗑 下架</b></div><div class="chD card off">${li(dif.del, r => `<div><span>${esc(r.n)}<small>${esc(r.c)}</small></span><em>${r.p ? '$' + esc(r.p) : ''}</em></div>`)}</div>` : ''}
    ${dif.n ? '' : '<div class="woEmpty card"><span>✅</span><b>品項和價格都一樣</b><small>菜單沒有換期</small></div>'}`;
  sh.foot.onclick = e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(12); done = true; res(b.dataset.a === 'ok'); sh.close(); }; }); }
/* 從官網讀取最新菜單：App 在背景打開官網每一頁（優惠券頁會逐一點開品項讀出可以選的組合），再交給 AI 整理成表格、和現在的菜單比對 */
const CHAIN_PROMPT = `這是台灣連鎖速食店「官網點餐頁」好幾頁的文字。除了一般規則，請特別注意：
A. 同一個主餐有「單點」和「套餐」兩個價格時：主餐寫成品項（單點價），套餐寫成選項，分類用「系列名稱・套餐（選一）」，加價寫「套餐價－單點價」，例如：選項|皇家華堡系列・套餐（選一）|A 套餐（薯條＋飲料）|55。
B. 組合優惠（1+1 自由配、買一送一、兩堡任選、單人餐、雙人餐、分享餐、桶餐、官網獨家）每一個寫成一個品項（組合價），分類照官網的分類。組合裡要選的東西寫成這個組合專屬的選項，分類用「組合名稱・第幾組（幾選一）」，例如：選項|1+1 自由配 89 元・第一組（三選一）|雙起士培根牛肉堡|。
C. 套餐的飲料、副餐可以更換或升級時，寫成選項，補差價寫在價格欄。
D. 披薩的尺寸（大／中／小／個人）照尺寸規則各寫一行；餅皮、起司加量、口味寫成選項。
E. 期間限定、新品、優惠也要列出，期限寫成說明行。不要列出塑膠袋、提袋。`;
async function chainWeb(p) { const ch = chainOf(p); if (!ch || !(ch.pages || []).length) { toast(ch && ch.app ? ch.app : '這家店沒有官網點餐頁可以讀'); return; }
  if (!S.aikey) { needAiKey(); return; } if (AIJ.jobs[p.id]) { toast('這間店的 AI 工作還在進行中'); return; }
  if (!(IS_APP && NB.pageText)) { toast('網頁版沒辦法讀取其他網站，請在 App 裡使用'); return; }
  const t0 = Date.now(); AIJ.set(p.id, {kind: 'url', msg: `打開${ch.name}官網…`}); toast(`已在背景讀取${ch.name}官網（${ch.pages.length} 頁），完成後會列出和現在的差異`, 3500);
  let body = '', rows = [], err = '';
  try { for (let i = 0; i < ch.pages.length; i++) { const g = ch.pages[i];
      try { let t; if (g.deep && canDeep()) { AIJ.msg(p.id, `第 ${i + 1}/${ch.pages.length} 頁：逐一點開品項…`); const pg = await readDeep(g.u, (n, tt, nm) => AIJ.msg(p.id, `第 ${i + 1}/${ch.pages.length} 頁：點開 ${n}/${tt}${nm ? '・' + nm : ''}`)); t = pg.items.length ? deepText(pg) : pg.text; }
        else { AIJ.msg(p.id, `讀取第 ${i + 1}/${ch.pages.length} 頁…`); t = (await readPage(g.u)).text; }
        body += `\n\n===== 第 ${i + 1} 頁：${g.u} =====\n` + String(t || '').slice(0, 30000); } catch (e) { body += `\n\n===== 第 ${i + 1} 頁讀不到：${e.message} =====`; } }
    if (body.replace(/\s+/g, '').length < 200) throw new Error('官網上沒有讀到菜單文字（可能要先選門市或登入）');
    AIJ.msg(p.id, `讀到 ${Math.round(body.length / 100) / 10}k 字，AI 整理中…`);
    const r = await aiRun({contents: [{role: 'user', parts: [{text: URL_PROMPT + '\n' + MENU_PROMPT.split('\n').slice(1).join('\n') + '\n' + CHAIN_PROMPT + '\n\n' + body.slice(0, 120000)}]}], generationConfig: {temperature: 0, maxOutputTokens: 32768}},
      {keepPartial: true, firstMs: 150000, onText: t => AIJ.msg(p.id, `AI 整理中… 已讀到 ${parseMenu(t).length} 項`), onWait: s => AIJ.msg(p.id, `Google 限制每分鐘次數，${s} 秒後自動繼續…`)});
    rows = parseMenu(r.text); if (!rows.length) throw new Error('AI 在官網文字裡找不到菜單品項');
    AILOG.add({kind: '連鎖官網', place: p.name, model: r.model, ms: Date.now() - t0, ok: true, n: rows.length}); }
  catch (e) { err = e.code || e.idle || e.fatal ? aiErrText(e) : e.message; AILOG.add({kind: '連鎖官網', place: p.name, model: e.model || '', ms: Date.now() - t0, ok: false, err}); }
  AIJ.set(p.id, null); if (!rows.length) { toast('❌ 讀取官網失敗：' + err, 5000); return; } buzz(40);
  if (await chainDiffSheet(p, ch.name, rows, `官網 ${ymd(new Date()).replace(/-/g, '/')} 讀取`, `讀到 ${rows.filter(r => r.t === 'item').length} 個品項，請核對價格`)) {
    p.menu = groupMenu(rows); p.chain = ch.id; p.menuSrc = {kind: 'chain', t: Date.now(), ver: ymd(new Date()) + '.9', chain: ch.id, web: 1}; await savePlace(p); toast(`✅ 已更新成${ch.name}官網最新菜單`); if (typeof renderMeal === 'function') renderMeal(); } }

