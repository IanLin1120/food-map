/* ---------- 連鎖速食店菜單（麥當勞、肯德基、漢堡王、拿坡里）：App 內建一份，也可以一鍵檢查 GitHub 上的新版 ---------- */
const CHAIN_BUILTIN = __CHAINS__;
const CHAIN_URL = 'https://raw.githubusercontent.com/IanLin1120/food-map/main/web/chains.json';
const chainData = () => { const c = DB.scfg.chains; return c && c.ver > CHAIN_BUILTIN.ver ? c : CHAIN_BUILTIN; };
const chainOf = p => { if (!p) return null; const C = chainData().chains; if (p.chain && C[p.chain]) return Object.assign({id: p.chain}, C[p.chain]);
  const k = Object.keys(C).find(k => new RegExp(C[k].match, 'i').test(p.name || '')); return k ? Object.assign({id: k}, C[k]) : null; };
const chainVer = v => String(v || '').replace(/-/g, '/');
const chainKey = r => (r.t || 'item') + '|' + normCat(r.c) + '|' + String(r.n).trim();
/* 比對兩份菜單：新增、下架、改價 */
function chainDiff(A, B) { const a = {}, b = {}; (A || []).filter(r => r.t !== 'note').forEach(r => { a[chainKey(r)] = r; }); (B || []).filter(r => r.t !== 'note').forEach(r => { b[chainKey(r)] = r; });
  const add = Object.keys(b).filter(k => !a[k]).map(k => b[k]), del = Object.keys(a).filter(k => !b[k]).map(k => a[k]), chg = Object.keys(b).filter(k => a[k] && String(a[k].p) !== String(b[k].p)).map(k => ({r: b[k], o: a[k].p}));
  return {add, del, chg, n: add.length + del.length + chg.length}; }
async function chainApply(p, ch) { const old = p.menu || [];
  if (old.length && !(p.menuSrc && p.menuSrc.kind === 'chain') && !await ask(`這家店目前有 ${old.length} 列菜單，要換成${ch.name}的整理菜單嗎？\n（含套餐、配餐、換飲料補差價）`, '換成新菜單')) return false;
  p.menu = groupMenu(ch.menu.map(r => Object.assign({}, r))); p.chain = ch.id; p.menuSrc = {kind: 'chain', t: Date.now(), ver: chainData().ver, chain: ch.id}; if (!p.menuUrl) p.menuUrl = ch.url; await savePlace(p);
  toast(`✅ 已套用${ch.name}菜單（${chainVer(chainData().ver)} 整理，${ch.menu.filter(r => r.t === 'item').length} 個品項）`, 3500); return true; }
/* 一鍵檢查：下載 GitHub 上最新的整理版，和目前的菜單比對 */
async function chainCheck(p, quiet) { const ch0 = chainOf(p); if (!ch0) return;
  if (!quiet) busy('檢查新菜單…'); let D = null; try { const r = await fetch(CHAIN_URL + '?t=' + Date.now(), {cache: 'no-store'}); if (!r.ok) throw new Error('HTTP ' + r.status); D = await r.json(); } catch (e) { if (!quiet) { busy(false); toast('❌ 檢查失敗（需要網路）：' + e.message, 4000); } return; }
  if (!quiet) busy(false); if (D && D.ver > (DB.scfg.chains || CHAIN_BUILTIN).ver) { DB.scfg.chains = D; saveScfg(); }
  p.chainChk = Date.now(); savePlace(p);
  const ch = chainOf(p), cur = p.menuSrc && p.menuSrc.kind === 'chain' ? p.menuSrc.ver : '', dif = chainDiff(p.menu, ch.menu);
  if (cur && cur >= chainData().ver && !dif.n) { if (!quiet) toast(`✅ 已經是最新版（${chainVer(cur)} 整理）`, 3000); return; }
  if (quiet) { toast(`🍔 ${ch.name}菜單有新版本（${chainVer(chainData().ver)}），到店家菜單按「🔄 檢查新菜單」更新`, 5000); return; }
  const li = (L, f) => L.slice(0, 40).map(f).join('') + (L.length > 40 ? `<div class="muted small">…還有 ${L.length - 40} 項</div>` : '');
  const sh = sheet({title: `🔄 ${ch.name}新菜單`, full: true, foot: '<button class="btn" data-a="no">先不要</button><button class="btn pri" data-a="ok">更新成新菜單</button>'});
  sh.body.innerHTML = `<div class="woHd"><span class="woRI">🍔</span><div class="woRT"><b>${esc(ch.name)}・${chainVer(chainData().ver)} 整理</b><small>${cur ? '目前是 ' + chainVer(cur) + ' 的版本' : '目前的菜單不是整理版'}</small></div></div>
    <div class="ltSum"><span><small>新增</small><b>${dif.add.length}</b></span><span><small>改價</small><b>${dif.chg.length}</b></span><span><small>下架</small><b>${dif.del.length}</b></span></div>
    ${dif.chg.length ? `<div class="svH"><b>💲 改價</b></div><div class="chD card">${li(dif.chg, x => `<div><span>${esc(x.r.n)}<small>${esc(x.r.c)}</small></span><em>${x.o ? '$' + esc(x.o) : '—'} → <b>$${esc(x.r.p)}</b></em></div>`)}</div>` : ''}
    ${dif.add.length ? `<div class="svH"><b>🆕 新增</b></div><div class="chD card">${li(dif.add, r => `<div><span>${esc(r.n)}<small>${esc(r.c)}${r.t === 'opt' ? '・選項' : ''}</small></span><em>${r.p ? '$' + esc(r.p) : ''}</em></div>`)}</div>` : ''}
    ${dif.del.length ? `<div class="svH"><b>🗑 下架</b></div><div class="chD card off">${li(dif.del, r => `<div><span>${esc(r.n)}<small>${esc(r.c)}</small></span><em>${r.p ? '$' + esc(r.p) : ''}</em></div>`)}</div>` : ''}
    ${dif.n ? '' : '<div class="woEmpty card"><span>✅</span><b>品項和價格都一樣</b><small>只更新版本日期</small></div>'}`;
  sh.foot.onclick = async e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(12); if (b.dataset.a === 'no') { sh.close(); return; } p.menuSrc = {kind: 'chain'}; sh.close(); await chainApply(p, ch); if (typeof renderMeal === 'function') renderMeal(); }; }
