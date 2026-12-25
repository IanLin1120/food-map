/* 日期加星期：2026-12-13 → 12/13（日） */
const mdW = d => { try { return d.slice(5).replace('-', '/') + '（' + '日一二三四五六'[ymdDate(d).getDay()] + '）'; } catch (e) { return String(d || '').slice(5).replace('-', '/'); } };
/* ============================================================
   記帳區（獨立功能區，底部四個分頁：記帳／資產／分析／設定）
   DB.acc = {v:2, recs, settles, cats:{out:[母分類{id,n,i,subs:[{id,n,i,opt}]}], in:[…]}, accts:[{id,n,i,kind,bal0,payDay,payFrom}],
             payees:[{id,n,cat}], tpls:[範本], me, autopay:{卡id:'YYYY-MM'}}
   rec = {id, d, t, type:'out'|'in'|'tr', amt, cat(子分類或母分類 id), acct, to, fee, note, payee, payer, split:[{p,amt}], items, imgs, src, settled:{人:結清id}}
   欠款：付錢的是我 → 分到的人欠我；付錢的是別人 → 我分到的部分我欠他
   ============================================================ */
const ACC_OUT2 = [['吃喝', '🍽️', [['早餐', '🍳'], ['午餐', '🍱'], ['晚餐', '🍲'], ['宵夜', '🌙'], ['飲料', '🧋', 1], ['點心', '🍰', 1], ['食材生鮮', '🥕']]],
  ['購物', '🛍️', [['日用品', '🧻'], ['衣服鞋子', '👕', 1], ['3C 電子', '📱', 1], ['家具家電', '🛋️'], ['美妝保養', '💄', 1]]],
  ['交通', '🚌', [['加油', '⛽'], ['停車費', '🅿️'], ['大眾運輸', '🚇'], ['計程車', '🚕', 1], ['高鐵火車', '🚄'], ['保養維修', '🔧']]],
  ['生活', '🏠', [['房租', '🏠'], ['水費', '💧'], ['電費', '💡'], ['瓦斯費', '🔥'], ['電話網路', '📶'], ['管理費', '🏢']]],
  ['娛樂', '🎬', [['電影', '🎬', 1], ['遊戲', '🎮', 1], ['訂閱服務', '📺', 1], ['運動健身', '🏃']]],
  ['旅行', '✈️', [['住宿', '🏨', 1], ['門票', '🎫', 1], ['伴手禮', '🎁', 1], ['機票車票', '🎟️']]],
  ['學習', '📚', [['書籍', '📖'], ['課程', '🎓'], ['文具', '✏️']]],
  ['醫療', '💊', [['看診', '🩺'], ['藥品', '💊'], ['保健食品', '🫚']]],
  ['投資', '📈', [['股票', '📈'], ['基金', '💹'], ['保險', '🛡️']]],
  ['人情', '🎁', [['禮物', '🎁', 1], ['紅包', '🧧'], ['請客', '🍻', 1]]],
  ['其他', '📦', [['其他', '📦']]]];
const ACC_IN2 = [['工作', '💼', [['薪水', '💰'], ['獎金', '🎉'], ['加班費', '⏰'], ['兼職', '🧑‍💻']]], ['投資', '📈', [['利息', '🏦'], ['股利', '💹'], ['投資收益', '📈']]],
  ['其他', '💵', [['退款', '🔁'], ['紅包', '🧧'], ['收回欠款', '↩️'], ['二手拍賣', '🏷️'], ['其他收入', '💵']]]];
const AK = {cash: ['現金', '💵'], bank: ['銀行', '🏦'], card: ['信用卡', '💳'], stored: ['儲值', '🎫'], pay: ['行動支付', '📲']};
const AK0 = JSON.parse(JSON.stringify(AK));
/* 帳戶種類可以改名稱、圖示、順序：DB.acc.ak = {o: [順序], n: {種類: 名稱}, i: {種類: 圖示}} */
function akApply() { const c = (DB.acc && DB.acc.ak) || {}, ord = (c.o || []).filter(k => AK0[k]).concat(Object.keys(AK0).filter(k => !(c.o || []).includes(k)));
  ord.forEach(k => { delete AK[k]; AK[k] = [(c.n || {})[k] || AK0[k][0], (c.i || {})[k] || AK0[k][1]]; }); }
function akManage() { const c = () => DB.acc.ak = DB.acc.ak || {};
  return listManage({title: '🗂️ 帳戶種類・編輯', items: () => Object.keys(AK).map(k => ({k})), icon: x => esc(AK[x.k][1]), name: x => AK[x.k][0], sub: x => DB.acc.accts.filter(a => a.kind === x.k).length + ' 個帳戶' + (AK[x.k][0] !== AK0[x.k][0] ? '・原本叫「' + AK0[x.k][0] + '」' : ''),
    tip: '可改名稱、圖示，拖 ☰ 排序；種類不能增刪。',
    onEdit: async x => { const v = await nameIcon('編輯帳戶種類', {n: AK[x.k][0], i: AK[x.k][1]}); if (!v) return; const C = c(); (C.n = C.n || {})[x.k] = v.n.slice(0, 6); (C.i = C.i || {})[x.k] = v.i; akApply(); saveAcc(); },
    onAdd: async () => { if (!await ask('把所有帳戶種類的名稱、圖示和順序改回預設？', '改回預設')) return; delete DB.acc.ak; akApply(); saveAcc(); }, addLabel: '↩ 改回預設',
    onSort: (f, t) => { const o = Object.keys(AK); moveItem(o, f, t); c().o = o; akApply(); saveAcc(); }}); }
/* 常見的銀行、行動支付、儲值帳戶（圖示用官網的網站圖示，沒有網路時顯示表情符號） */
/* 資產區的圖示：自己畫的銀行／支付簡稱徽章（品牌色＋簡稱），和記帳區的美食、生活圖示分開 */
const ACCT_PRESET = {   /* [名稱, 簡稱, 底色, 第二色（下緣色條）, 字色] */
  bank: [['玉山銀行', '玉山', '#009a77'], ['國泰世華', '國泰', '#00a04a'], ['中國信託', '中信', '#008c7e', '#e60012'], ['台新銀行', '台新', '#e8380d'], ['富邦銀行', '富邦', '#0067b1', '#00a8b5'], ['永豐銀行', '永豐', '#d6001c'], ['兆豐銀行', '兆豐', '#c8102e', '#f39800'], ['第一銀行', '一銀', '#0b6db7', '#22a84a'], ['華南銀行', '華南', '#d7000f'], ['彰化銀行', '彰銀', '#e4002b'], ['合作金庫', '合庫', '#0060a9', '#3aaa35'], ['土地銀行', '土銀', '#00954c'], ['臺灣銀行', '臺銀', '#004b8d', '#c9a227'], ['上海商銀', '上海', '#a6192e'], ['中華郵政', '郵局', '#00924a', '#e60012'], ['元大銀行', '元大', '#003f87', '#e60012'], ['聯邦銀行', '聯邦', '#d6000f'], ['遠東商銀', '遠銀', '#c8102e'], ['新光銀行', '新光', '#e60012'], ['凱基銀行', '凱基', '#00305e', '#c8a24a'], ['星展銀行', '星展', '#e3001b'], ['渣打銀行', '渣打', '#0473ea', '#38d200'], ['匯豐銀行', '匯豐', '#db0011'], ['台中銀行', '中銀', '#d6001c'], ['臺灣企銀', '企銀', '#00529b'], ['王道銀行', '王道', '#1b1f4a', '#ffb81c'], ['將來銀行', '將來', '#2a2f8f'], ['LINE Bank', 'LINE', '#06c755'], ['樂天銀行', '樂天', '#bf0000'], ['陽信銀行', '陽信', '#f18d00'], ['京城銀行', '京城', '#004a98'], ['安泰銀行', '安泰', '#c8102e'], ['板信銀行', '板信', '#0068b7'], ['高雄銀行', '高銀', '#0087cf'], ['三信銀行', '三信', '#1f7a3a'], ['華泰銀行', '華泰', '#00449e'], ['瑞興銀行', '瑞興', '#8c1d2c'], ['農會', '農會', '#3f8f2f']],
  card: [['國泰世華信用卡', '國泰', '#00a04a'], ['中信信用卡', '中信', '#008c7e', '#e60012'], ['台新信用卡', '台新', '#e8380d'], ['玉山信用卡', '玉山', '#009a77'], ['富邦信用卡', '富邦', '#0067b1', '#00a8b5'], ['永豐信用卡', '永豐', '#d6001c'], ['聯邦信用卡', '聯邦', '#d6000f'], ['匯豐信用卡', '匯豐', '#db0011'], ['兆豐信用卡', '兆豐', '#c8102e', '#f39800'], ['第一信用卡', '一銀', '#0b6db7', '#22a84a'], ['星展信用卡', '星展', '#e3001b'], ['遠東信用卡', '遠銀', '#c8102e'], ['樂天信用卡', '樂天', '#bf0000'], ['將來信用卡', '將來', '#2a2f8f'], ['華南信用卡', '華南', '#d7000f'], ['元大信用卡', '元大', '#003f87', '#e60012'], ['凱基信用卡', '凱基', '#00305e', '#c8a24a'], ['新光信用卡', '新光', '#e60012']],
  pay: [['LINE Pay', 'LINE', '#06c755'], ['街口支付', '街口', '#e3002c'], ['全支付', '全支', '#ff5a00'], ['Apple Pay', 'Pay', '#000000'], ['Google Pay', 'G', '#ffffff', '#4285f4', '#4285f4'], ['Samsung Pay', 'S', '#1428a0'], ['悠遊付', '悠遊付', '#00a0e9', '#8dc21f'], ['icash Pay', 'icash', '#e5006e'], ['台灣 Pay', 'TW', '#0059a8', '#e60012'], ['Pi 拍錢包', 'Pi', '#00a7e1'], ['歐付寶', '歐付', '#00a650'], ['OPEN 錢包', 'OPEN', '#f39800', '#00a651'], ['全盈+PAY', '全盈', '#ffd400', '', '#1f1f1f'], ['橘子支付', '橘子', '#ff7f00'], ['中油 Pay', '中油', '#0062b0', '#00a650'], ['萬家福 Pay', '萬家福', '#e60012', '#0057a8'], ['Hami Pay', 'Hami', '#00a0e9'], ['PayPal', 'PP', '#003087', '#009cde']],
  stored: [['悠遊卡', '悠遊', '#00a0e9', '#8dc21f'], ['一卡通', '一卡通', '#e4007f'], ['icash', 'icash', '#e5006e'], ['POYA Pay', 'POYA', '#e6007e'], ['星巴克隨行卡', '星巴克', '#00704a'], ['My FamiPay', 'Fami', '#0068b7', '#00a73c'], ['有錢卡', '有錢', '#ffcc00', '', '#3a2a00'], ['麥當勞點點卡', 'M', '#da291c', '', '#ffc72c'], ['家樂福錢包', '家樂福', '#004e9e', '#e2001a'], ['高鐵 TGo', 'TGo', '#ff7a00'], ['屈臣氏', '屈臣氏', '#00a0a8'], ['康是美', '康是美', '#e5004f'], ['路易莎', '路易莎', '#1d3b6e'], ['85度C', '85°C', '#8a1538']],
  cash: [['錢包', '💵'], ['零錢罐', '🪙'], ['外幣現金', '💱'], ['紅包袋', '🧧']]};
const mono = (t, c, c2, fg) => `m:${t}:${c}${c2 || fg ? ':' + (c2 || '') + ':' + (fg || '') : ''}`;
const lightBg = c => { const n = parseInt(String(c).slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255; return r * .299 + g * .587 + b * .114 > 170; };
const monoHtml = s2 => { const [, t, c, c2, fg] = String(s2).split(':'); return `<span class="aMono ${[...t].length > 2 ? 'sm' : ''} ${!fg && lightBg(c) ? 'dk' : ''} ${c2 ? 'two' : ''} ${lightBg(c) ? 'lt' : ''}" style="--m:${c};${c2 ? '--m2:' + c2 + ';' : ''}${fg ? 'color:' + fg : ''}">${esc(t)}</span>`; };
const icoHtml = e => { e = String(e || ''); return e.startsWith('m:') ? monoHtml(e) : e.startsWith('img:') ? `<img class="aLogo own" src="${e.slice(4)}" alt="">` : esc(e); };
const logoURL = d => `https://www.google.com/s2/favicons?domain=${encodeURIComponent(d)}&sz=64`;
const aIco = a => !a ? '' : /^(m|img):/.test(String(a.i || '')) ? icoHtml(a.i) : a.logo ? `<img class="aLogo" src="${logoURL(a.logo)}" alt="" onerror="this.replaceWith(document.createTextNode('${AK[a.kind] ? AK[a.kind][1] : '🏦'}'))">` : esc(a.i || '');
const ICONS = {'常用': '🍳🍱🍲🍜🍣🍔🍕🥗🧋☕🍰🍪🥕🧻🛍️👕📱💄🚌⛽🅿️🚕🚄🏠💧💡🔥📶🎬🎮📺🏃🏨🎫🎁✈️📚🎓✏️💊🩺📈🛡️🧧🍻📦💰🎉',
  '餐飲': '🍳🥐🥞🍞🥪🌮🍱🍙🍛🍜🍝🍲🍣🍤🍔🍟🍕🌭🥗🥘🍗🍖🥩🥟🦞🍦🍰🧁🍩🍪🍫🍬🍡🍧🍉🍎🍌🍇🥕🥦🧄🥚🥛🧋☕🍵🧃🥤🍺🍷🍶',
  '購物': '🛍️🛒👕👖👗👟👜👓💍💄🧴🧼🧻🧽🪥🧺📱💻🖥️⌨️🎧📷🔌🔋🛋️🛏️🪑🧸🪴🎁📦🏷️',
  '交通': '🚌🚇🚆🚄🚕🚗🏍️🛵🚲🛴✈️🚢⛽🅿️🔧🛞🎫🛣️',
  '生活': '🏠🏢🏡💧💡🔥📶📞📺🧹🧺🐶🐱🐾👶💇💅🧖🏥💊🩺🦷👓',
  '娛樂': '🎬🎮🎤🎵🎸🎨📚📖🎓✏️🏃⚽🏀🏸🏊🧘🎳🎢🏕️🏖️🎪🃏',
  '收入': '💰💵🎉🎁🧧↩️🔁📈💹🏆💼⏰🧑‍💻🏷️',
  '其他': '⭐❤️✨🌙☀️🌈🍀🌸🎯📌📍🔖📝📎🔑🎈🎀⚙️🧩❓'};
const ICONS_FIN = {'帳戶': '💵🪙💴💶💷💱🏦🏧💳🎫📲👛💰🧧🐷📈📉💹🧾💸🔐🏠🚗'};
function iconPick(cur, lib) {
  return new Promise(res => { let done = false, monoC = '#5a7a44'; const fin = lib === 'fin', rk = fin ? 'iconsF' : 'icons', rec = (DB.acc[rk] || []).slice(0, 16), sh = sheet({title: fin ? '選擇帳戶圖示' : '選擇圖示', full: true, onClose() { if (!done) res(null); }});
    const seg = v => [...new Set(Array.from(new Intl.Segmenter().segment(v), x => x.segment))];
    const curH = cur ? icoHtml(cur) : '？';
    const monos = fin ? Object.entries({bank: '銀行', card: '信用卡', pay: '行動支付', stored: '儲值'}).map(([k, n]) => `<div class="lbl">${n}</div><div class="icG mono">${ACCT_PRESET[k].map(([nm, t, c, c2, fg]) => `<button data-e="${esc(mono(t, c, c2, fg))}" title="${esc(nm)}">${monoHtml(mono(t, c, c2, fg))}</button>`).join('')}</div>`).join('') : '';
    sh.body.innerHTML = `<div class="icCur"><span>${curH}</span><input id="icIn" placeholder="${fin ? '輸入簡稱做成徽章（例如 合庫）或貼表情符號' : '或輸入／貼上任何表情符號'}" maxlength="8"><button class="btn sm pri" data-a="use">使用</button></div>
      ${fin ? '<button class="btn block" data-a="img" style="margin-bottom:.6rem">🖼️ 用自己的圖片（例如銀行 App 的截圖）</button>' : ''}${fin ? `<div class="icColors">${['#0f8f74', '#2e8b3d', '#d7282f', '#1a5fa8', '#0067b1', '#c8102e', '#f39800', '#7a1f2b', '#5a7a44', '#1d1d1f', '#00a0e9', '#e4007f'].map(c => `<button data-c="${c}" style="background:${c}" class="${c === monoC ? 'on' : ''}"></button>`).join('')}</div>` : ''}
      ${rec.length ? `<div class="lbl icRecL">最近用過<span class="muted small">（長按可刪除）</span></div><div class="icG icRec ${fin ? 'mono' : ''}">${rec.map(e => `<button data-e="${esc(e)}" data-rc="1">${icoHtml(e)}</button>`).join('')}</div>` : ''}
      ${monos}${Object.entries(fin ? ICONS_FIN : ICONS).map(([k, v]) => `<div class="lbl">${k}</div><div class="icG">${seg(v).map(e => `<button data-e="${e}" class="${e === cur ? 'on' : ''}">${e}</button>`).join('')}</div>`).join('')}`;
    const finish = e => { if (!e) return; DB.acc[rk] = [e].concat((DB.acc[rk] || []).filter(x => x !== e)).slice(0, 24); saveAcc(); done = true; sh.close(); res(e); };
    /* 長按「最近用過」的圖示可以刪掉（自己上傳的圖片也一樣） */
    let lpT = null, lpDone = false;
    sh.body.addEventListener('pointerdown', e => { const t = e.target.closest('[data-rc]'); if (!t) return; lpDone = false; t.classList.add('holding');
      lpT = setTimeout(async () => { lpT = null; lpDone = true; t.classList.remove('holding'); buzz(35);
        if (!await ask('從「最近用過」移除這個圖示？（使用中的不受影響）', '刪除', true)) return;
        const v = t.dataset.e; DB.acc[rk] = (DB.acc[rk] || []).filter(x => x !== v); saveAcc(); const g = t.parentElement; t.remove(); buzz(20);
        if (!g.children.length) { g.previousElementSibling && g.previousElementSibling.remove(); g.remove(); } toast('已刪除'); }, 550); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => sh.body.addEventListener(ev, () => { if (lpT) { clearTimeout(lpT); lpT = null; } $$('[data-rc].holding', sh.body).forEach(b => b.classList.remove('holding')); }));
    sh.body.addEventListener('scroll', () => { if (lpT) { clearTimeout(lpT); lpT = null; } }, {passive: true});
    sh.body.addEventListener('contextmenu', e => { if (e.target.closest('[data-rc]')) e.preventDefault(); });
    sh.body.onclick = e => { const t = e.target.closest('button'); if (!t) return; if (lpDone) { lpDone = false; return; } buzz(8);
      if (t.dataset.c) { monoC = t.dataset.c; $$('[data-c]', sh.body).forEach(b => b.classList.toggle('on', b === t)); return; }
      if (t.dataset.a === 'img') { (async () => { const fs = await pickImages(false); if (!fs.length) return; const u = URL.createObjectURL(fs[0]), im = new Image(); im.onload = () => { const c = document.createElement('canvas'), n = 96, sc = Math.max(n / im.width, n / im.height); c.width = c.height = n; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, n, n); g.drawImage(im, (n - im.width * sc) / 2, (n - im.height * sc) / 2, im.width * sc, im.height * sc); URL.revokeObjectURL(u); finish('img:' + c.toDataURL('image/jpeg', .85)); }; im.src = u; })(); return; }
      if (t.dataset.e) finish(t.dataset.e);
      else if (t.dataset.a === 'use') { const v = $('#icIn', sh.body).value.trim(); if (!v) return; const first = Array.from(new Intl.Segmenter().segment(v), x => x.segment)[0];
        finish(fin && !/\p{Extended_Pictographic}/u.test(first) ? mono(v.slice(0, 4), monoC) : first); } }; });
}
/* 名稱和圖示分開設定（類別、帳戶共用） */
function nameIcon(title, o, opts = {}) {
  return new Promise(res => { let done = false, ic = o.i || opts.icon || '📁'; const sh = sheet({title, onClose() { if (!done) res(null); }, foot: `${opts.del ? '<button class="btn danger" data-a="del" style="flex:0 0 auto">刪除</button>' : ''}<button class="btn pri" data-a="ok">儲存</button>`});
    sh.body.innerHTML = `<div class="niRow"><button class="niIc" data-a="ic">${icoHtml(ic)}<small>換圖示</small></button><div class="field grow" style="margin:0"><label>名稱</label><input id="niN" value="${esc(o.n || '')}" placeholder="${esc(opts.ph || '')}"></div></div>${opts.extra || ''}${opts.move ? `<button class="btn block niMv" data-a="mv"><span>📂</span><span class="grow"><b>搬到其他母分類</b><small>${esc(opts.move)}</small></span><span class="chev">›</span></button>` : ''}`;
    sh.body.onclick = async e => { if (e.target.closest('[data-a="mv"]')) { buzz(8); done = true; sh.close(); res({move: true}); return; } const t = e.target.closest('[data-a="ic"]'); if (!t) return; buzz(8); const v = await iconPick(ic, opts.lib); if (v) { ic = v; t.innerHTML = icoHtml(v) + '<small>換圖示</small>'; } };
    sh.foot.onclick = e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(10); if (b.dataset.a === 'del') { done = true; sh.close(); res({del: true}); return; }
      const n = $('#niN', sh.body).value.trim(); if (!n) { toast('請輸入名稱'); return; } const extra = opts.read ? opts.read(sh.body) : {}; done = true; sh.close(); res(Object.assign({n: n.slice(0, 14), i: ic}, extra)); };
    setTimeout(() => { const i = $('#niN', sh.body); if (i && !o.n) i.focus(); }, 250); });
}
const Acc = {ym: null, day: null, sym: null, statOpen: ''};
const saveAcc = debounce(() => { try { accLogDiff(); } catch (e) {} IDB.put('kv', 'acc', DB.acc).catch(saveErr); accWidgetPush(); try { remindSync(); } catch (e) {} }, 200);
/* ---------- 📜 異動紀錄：每次存檔前後比對，記下新增、修改、刪除了哪一筆、改了什麼（帳戶餘額也是） ----------
   DB.acc.log = [{t, k: add|mod|del|acct, id, s: 說明, b: 修改前, a: 修改後}]，最多留 3000 筆 */
let accSnapR = null, accSnapA = null;
function accSnap() { if (!DB.acc) return; accSnapR = new Map(DB.acc.recs.map(r => [r.id, JSON.stringify(r)])); accSnapA = new Map(DB.acc.accts.map(a => [a.id, JSON.stringify(a)])); }
const logAcctTxt = r => { if (!r) return ''; const a = accAcct(r.acct), f = a && a.kind === 'pay' ? accAcct(r.fund || a.fund) : null; return a ? a.n + (f ? `（${f.n}）` : '') : ''; };
const logRecTxt = r => `${(r.d || '').slice(5).replace('-', '/')} ${r.payee || String(r.note || '').split('\n')[0].slice(0, 20) || accCat(r).n}　${isPool(r) ? '合資' : {out: '支出', in: '收入', tr: '轉帳', loss: '遺失', loan: '借款'}[r.type] || ''} ${money(r.amt)}`;
function logDiff(b, a) { const L = [], f = (n, x, y) => { if (String(x || '') !== String(y || '')) L.push(`${n}：${x || '（空）'} → ${y || '（空）'}`); };
  f('日期', b.d, a.d); f('時間', b.t, a.t); f('金額', b.amt != null ? money(b.amt) : '', a.amt != null ? money(a.amt) : ''); f('類型', b.type, a.type); f('商家', b.payee, a.payee);
  f(b.type === 'tr' ? '轉出帳戶' : '帳戶', logAcctTxt(b), logAcctTxt(a)); if (b.type === 'tr' || a.type === 'tr') f('轉入帳戶', acctName(b.to), acctName(a.to));
  f('類別', b.cat ? accCat(b).n : '', a.cat ? accCat(a).n : ''); f('誰付的錢', b.payer ? aWho(b.payer).name : '', a.payer ? aWho(a.payer).name : '');
  const sp = r => (r.split || []).map(s => aWho(s.p).name + ' ' + s.amt).join('、'); f('分帳', sp(b), sp(a));
  const st = r => Object.keys(r.settled || {}).map(p => aWho(p).name).join('、'); f('已結清', st(b), st(a));
  const pt = r => Object.keys(r.part || {}).map(p => aWho(p).name + ' 已還 ' + partSum(r, p)).join('、'); f('部分還款', pt(b), pt(a));
  const xf = r => (r.xfer || []).map(x => `${aWho(x.by).name}代${aWho(x.for).name}還${x.amt}`).join('、'); f('代還款', xf(b), xf(a));
  const pl = r => isPool(r) ? `總額 ${money(poolTotal(r))}・${r.pool.mode === 'me' ? '我結帳' : '別人結帳'}${(r.pool.mem || []).length ? '・' + r.pool.mem.map(x => aWho(x.p).name + (+x.amt ? ' ' + x.amt : '')).join('、') : ''}` : ''; f('合資', pl(b), pl(a)); if (poolAdv(b) || poolAdv(a)) f('大家的錢收進', acctName(b.pool && b.pool.into), acctName(a.pool && a.pool.into));
  if (String(b.note || '') !== String(a.note || '')) L.push('備註／消費明細有修改'); if (JSON.stringify(b.items || []) !== JSON.stringify(a.items || [])) L.push('品項有修改');
  if ((b.imgs || []).length !== (a.imgs || []).length || (b.files || []).length !== (a.files || []).length) L.push('圖片・檔案有修改');
  return L; }
function accLogDiff() { if (!DB.acc) return; if (!accSnapR) { accSnap(); return; } const log = DB.acc.log = DB.acc.log || [], now = Date.now(), seen = new Set();
  DB.acc.recs.forEach(r => { seen.add(r.id); const j = JSON.stringify(r), o = accSnapR.get(r.id); if (o === j) return;
    if (o == null) log.push({t: now, k: 'add', id: r.id, s: logRecTxt(r) + (logAcctTxt(r) ? '・' + logAcctTxt(r) : '') + (r.type === 'tr' && r.to ? ' → ' + acctName(r.to) : '')});
    else { const b = JSON.parse(o), L = logDiff(b, r); if (L.length) log.push({t: now, k: 'mod', id: r.id, s: logRecTxt(r), L}); } });
  accSnapR.forEach((o, id) => { if (!seen.has(id)) { const b = JSON.parse(o); log.push({t: now, k: 'del', id, s: logRecTxt(b) + (logAcctTxt(b) ? '・' + logAcctTxt(b) : ''), b: o}); } });
  const seenA = new Set(); DB.acc.accts.forEach(a => { seenA.add(a.id); const j = JSON.stringify(a), o = accSnapA.get(a.id); if (o === j) return;
    if (o == null) { log.push({t: now, k: 'acct', id: a.id, s: `新增帳戶「${a.n}」`, L: [`期初餘額 ${money(+a.bal0 || 0)}`]}); return; } const b = JSON.parse(o), L = [];
    if (b.n !== a.n) L.push(`名稱：${b.n} → ${a.n}`); if (r2(+b.bal0 || 0) !== r2(+a.bal0 || 0)) L.push(`調整餘額：${r2((+a.bal0 || 0) - (+b.bal0 || 0)) > 0 ? '+' : ''}${money(r2((+a.bal0 || 0) - (+b.bal0 || 0)))}（目前餘額 ${money(acctBal(a))}）`); if (b.kind !== a.kind) L.push(`種類：${(AK[b.kind] || [b.kind])[0]} → ${(AK[a.kind] || [a.kind])[0]}`); if ((b.fund || '') !== (a.fund || '')) L.push(`扣款帳戶：${acctName(b.fund) || '（無）'} → ${acctName(a.fund) || '（無）'}`);
    if (L.length) log.push({t: now, k: 'acct', id: a.id, s: `帳戶「${a.n}」`, L}); });
  accSnapA.forEach((o, id) => { if (!seenA.has(id)) log.push({t: now, k: 'acct', id, s: `刪除帳戶「${JSON.parse(o).n}」`, L: []}); });
  if (log.length > 2000) log.splice(0, log.length - 2000); accSnap(); }
/* 🩺 帳務檢查：找出會讓餘額算錯的紀錄 */
function accHealth() { const I = [], has = id => !!accAcct(id), me = accMe();
  DB.acc.recs.forEach(r => { const t = logRecTxt(r);
    if ((r.type === 'out' || r.type === 'in' || r.type === 'loss') && (r.payer || me) === me && !r.acct) I.push({r, t, m: '沒有選帳戶，這筆錢不會從任何帳戶扣（或存進任何帳戶）'});
    else if (r.type === 'out' && (r.payer || me) !== me) { /* 別人付的，不會動到我的帳戶 */ }
    else if (r.acct && !has(r.acct)) I.push({r, t, m: '用的帳戶已經被刪掉了，這筆不會算進任何帳戶'});
    else if (r.acct && accAcct(r.acct).kind === 'pay' && !realAcct(r.acct, r.fund)) I.push({r, t, m: `「${accAcct(r.acct).n}」還沒設定綁定扣款帳戶，這筆錢不會從任何帳戶扣`});
    if (r.type === 'tr') { if (r.to && !has(r.to)) I.push({r, t, m: '轉入的帳戶已經被刪掉了'}); if (!r.settle && !r.partOf && r.acct && r.to && realAcct(r.acct) === realAcct(r.to)) I.push({r, t, m: '轉出和轉入是同一個帳戶'}); if (r.settle && !DB.acc.settles.some(x => x.id === r.settle)) I.push({r, t, m: '這是對帳產生的轉帳，但那次結清紀錄已經不見了'}); }
    if (r.type === 'out' && (r.split || []).length) { const sm = r2(r.split.reduce((a, x) => a + (+x.amt || 0), 0)); if (Math.abs(sm - (+r.amt || 0)) > 0.5) I.push({r, t, m: `分帳加起來 ${money(sm)}，和金額 ${money(r.amt)} 不一樣`}); }
    Object.keys(r.part || {}).forEach(p => { if (partSum(r, p) > Math.abs(accOwe0(r, p)) + 0.5) I.push({r, t, m: `${aWho(p).name} 的部分還款比原本欠的還多`}); });
    if (isPool(r)) { if (+r.pool.total > 0 && (+r.amt || 0) > +r.pool.total + 0.005) I.push({r, t, m: `合資：我出的 ${money(r.amt)} 比總金額 ${money(r.pool.total)} 還多`});
      if (poolAdv(r) && !has(r.pool.into)) I.push({r, t, m: `合資：大家給的 ${money(poolAdv(r))} 沒有選收進哪個帳戶`}); } });
  /* 舊版留下的結清帳差：還款那筆不見了，或結清後金額被改過 */
  (DB.acc.settles || []).forEach(st => { const L = st.recs.map(id => DB.acc.recs.find(x => x.id === id)).filter(Boolean); if (!L.length) return;
    const tr = DB.acc.recs.find(x => x.settle === st.id), sum = r2(L.reduce((a, x) => a + stAmt(st, x), 0)), who = `${st.d.slice(5).replace('-', '/')} 和 ${aWho(st.p).name} 的結清`, add = m => I.push({r: tr || L[0], t: logRecTxt(tr || L[0]), m});
    if (Math.abs(st.amt) >= .005 && !tr) add(`${who}：還款 ${money(Math.abs(st.amt))} 那筆不見了，帳戶沒算到。請到「📜 對帳紀錄」整批還原後重新結清`);
    else if (Math.abs(sum - st.amt) > .5) add(`${who}：結清 ${money(Math.abs(st.amt))}，但紀錄現在是 ${money(Math.abs(sum))}（結清後改過金額）。請到「📜 對帳紀錄」整批還原後重新結清`);
    else if (tr && Math.abs((+tr.amt || 0) - Math.abs(st.amt)) > .5) add(`${who}：結清 ${money(Math.abs(st.amt))}，還款那筆是 ${money(tr.amt)}`); });
  return I; }
/* 看異動紀錄（可以只看某個帳戶）；刪掉的紀錄可以復原 */
function accLogView(acctId) { const sh = sheet({title: acctId ? '📜 異動紀錄・' + (accAcct(acctId) || {}).n : '📜 異動紀錄', full: true}); let q = '';
  const inv = e => { if (!acctId) return true; if (e.k === 'acct') return e.id === acctId; const js = [e.a, e.b].filter(Boolean).map(x => { try { return JSON.parse(x); } catch (er) { return null; } }).filter(Boolean); const cur = DB.acc.recs.find(r => r.id === e.id); if (cur) js.push(cur);
    return js.some(r => realAcct(r.acct, r.fund) === acctId || r.acct === acctId || r.to === acctId || (poolAdv(r) && r.pool.into === acctId)); };
  const draw = () => { const L = (DB.acc.log || []).filter(inv).filter(e => !q || (e.s + ' ' + (e.L || []).join(' ')).includes(q)).slice().reverse(), G = []; L.forEach(e => { const k = ymd(new Date(e.t)); let g = G[G.length - 1]; if (!g || g.k !== k) G.push(g = {k, L: []}); g.L.push(e); });
    const H = acctId ? [] : accHealth();
    sh.body.innerHTML = (acctId ? '' : `<div class="hcBox card ${H.length ? 'bad' : 'ok'}"><b>🩺 帳務檢查：${H.length ? `找到 ${H.length} 筆可能讓餘額算錯的紀錄` : '沒有發現問題 👍'}</b>${H.slice(0, 30).map(h => `<button class="hcR" data-open="${h.r.id}"><span class="grow"><b>${esc(h.t)}</b><small>${esc(h.m)}</small></span><i>›</i></button>`).join('')}</div>`) + `<div class="small muted" style="margin-bottom:.6rem">新增、修改、刪除和調整餘額都記在這裡；刪除的可復原。</div><div class="searchBox" style="margin-bottom:.7rem"><input id="lgQ" type="search" placeholder="搜尋商家、金額…" value="${esc(q)}"></div>`
      + (G.length ? G.map(g => `<div class="lgDay">${+g.k.slice(5, 7)}/${+g.k.slice(8, 10)}（${'日一二三四五六'[ymdDate(g.k).getDay()]}）</div>` + g.L.map(e => { const ic = {add: '➕', mod: '✏️', del: '🗑️', acct: '🏦'}[e.k], tm = new Date(e.t), hh = String(tm.getHours()).padStart(2, '0') + ':' + String(tm.getMinutes()).padStart(2, '0'), gone = e.k === 'del' && !DB.acc.recs.some(r => r.id === e.id);
        return `<div class="lgR card k-${e.k}"><div class="lgH"><span class="lgI">${ic}</span><span class="grow"><b>${{add: '新增', mod: '修改', del: '刪除', acct: '帳戶'}[e.k]}・${esc(e.s)}</b><small>${hh}</small></span></div>${(e.L || []).length ? `<ul class="lgL">${e.L.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
          ${gone ? `<button class="btn sm block" data-undel="${e.t}|${e.id}">↩ 復原這筆</button>` : e.k !== 'acct' && DB.acc.recs.some(r => r.id === e.id) ? `<button class="btn sm block" data-open="${e.id}">打開這筆 ›</button>` : ''}</div>`; }).join('')).join('') : '<div class="empty">還沒有異動紀錄</div>'); };
  draw();
  sh.body.addEventListener('input', debounce(e => { if (e.target.id !== 'lgQ') return; q = e.target.value.trim(); const pos = e.target.selectionStart; draw(); const i = $('#lgQ', sh.body); i.focus(); try { i.setSelectionRange(pos, pos); } catch (er) {} }, 300));
  sh.body.addEventListener('click', async e => { const b = e.target.closest('[data-undel],[data-open]'); if (!b) return; buzz(10);
    if (b.dataset.open) { const r = DB.acc.recs.find(x => x.id === b.dataset.open); if (r) { await accEdit(r); draw(); } return; }
    const [t, id] = b.dataset.undel.split('|'), en = (DB.acc.log || []).find(x => String(x.t) === t && x.id === id); if (!en || !en.b) return; const r = JSON.parse(en.b);
    if (!await ask(`復原這筆紀錄？\n${logRecTxt(r)}`, '復原')) return; DB.acc.recs.push(r); saveAcc(); renderAcc(); if (curTab === 'AccA') renderAccAsset(); toast('↩ 已復原'); draw(); }); }

/* 桌面小工具、通知欄：把本月支出、收入、今天支出交給 App 顯示 */
function accWidgetPush() {
  if (!(IS_APP && NB.widgetData) || !DB.acc) return;
  try { const now = new Date(), ym = ymd(now).slice(0, 7), td = ymd(now); let o = 0, i = 0, t = 0;
    DB.acc.recs.forEach(r => { if (!r.d || r.d.slice(0, 7) !== ym) return; const v = accMine(r);
      if (r.type === 'out' || r.type === 'loss') { o += v; if (r.d === td) t += v; } else if (r.type === 'in') i += v; });
    const show = !(S.wHide) && !AccLock.has(), f = v => show ? money(Math.round(v)) : '$ ••••';
    NB.widgetData(JSON.stringify({m: (now.getMonth() + 1) + '月', out: f(o), inc: f(i), today: f(t), accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#a0562f'}));
  } catch (e) { console.log('widget', e); }
}
/* 從小工具、通知欄、控制中心打開：直接進記帳區開始記一筆 */
const Quick = {async check() { if (!(IS_APP && NB.quickTake)) return; const a = NB.quickTake(); if (!a) return;
  if (a.startsWith('link:')) { recOpenLink(a.slice(5)); return; }   /* 點了食譜連結（ririzb://recipe/…）打開 App */
  while (sheets.length) sheets[sheets.length - 1].close();
  /* 有上鎖：先解鎖才能記帳 */
  if (!S.inAcc) { if (!await enterAcc('Acc')) return; } else { if (!await AccLock.need()) return; showTab('Acc'); } buzz(15);
  setTimeout(() => { if (a === 'in') accEdit(null, {type: 'in'}); else if (a === 'tr') accEdit(null, {type: 'tr'}); else if (a === 'tpl') tplList(); else if (a === 'out') accEdit(null); else if (a.startsWith('plan:')) planView(a.slice(5)); else if (a.startsWith('settle:')) { const p = a.slice(7); if (accPeople().some(u => u.id === p)) accSettle(p); } else if (a.startsWith('tpln:')) { const tp = DB.acc.tpls.find(x => x.id === a.slice(5)); if (tp) toast(`📌 今天記得：${tp.name}`, 3500); } else if (a.startsWith('tplr:')) { const tp = DB.acc.tpls.find(x => x.id === a.slice(5)); if (tp) useTpl(tp); else tplList(); } }, 250); }};
const mkCats = L => L.map(([n, i, subs], k) => ({id: 'p' + k + uid(), n, i, subs: subs.map(([sn, si, opt], j) => Object.assign({id: 'c' + k + j + uid(), n: sn, i: si}, opt ? {opt: 1} : {}))}));
async function loadAcc() {
  const v = await IDB.get('kv', 'acc').catch(() => null);
  DB.acc = Object.assign({v: 2, recs: [], settles: [], cats: {out: mkCats(ACC_OUT2), in: mkCats(ACC_IN2)}, accts: [{id: 'a0' + uid(), n: '現金', i: '💵', kind: 'cash', bal0: 0}], payees: [], tpls: [], me: '', autopay: {}}, v || {});
  const A = DB.acc; ['payees', 'tpls', 'settles', 'recs'].forEach(k => { A[k] = A[k] || []; }); A.autopay = A.autopay || {};
  /* 記帳的「分帳的人」自己一份名單，和日常點餐分開（第一次用時從點餐名單複製，id 不變，舊紀錄照樣對得上） */
  if (!Array.isArray(A.people)) A.people = ((DB.mcfg && DB.mcfg.people) || []).map(u => ({id: u.id, name: u.name, icon: u.icon}));
  /* 預設徽章換成新的顏色（自己改過的不動） */
  A.accts.forEach(a => { if (!String(a.i).startsWith('m:')) return; const t = String(a.i).split(':')[1], P = Object.values(ACCT_PRESET).flat().find(x => x[0] === a.n && x[1] === t && x[2]); if (P) a.i = mono(P[1], P[2], P[3], P[4]); });
  if (v && v.v !== 2) {   /* v1 → v2：平的類別放進母分類；帳戶加上種類 */
    ['out', 'in'].forEach(ty => { const old = (v.cats || {})[ty] || [], base = mkCats(ty === 'out' ? ACC_OUT2 : ACC_IN2);
      old.forEach(c => { let hit = null; base.forEach(P => P.subs.forEach(s => { if (s.n === c.n) hit = s; })); if (hit) hit.id = c.id; else { const P = base.find(x => x.n === c.n) || base[base.length - 1]; P.subs.push({id: c.id, n: c.n, i: c.i}); } });
      A.cats[ty] = base; });
    A.accts = (v.accts || []).map(a => Object.assign({kind: /信用卡|卡/.test(a.n) ? 'card' : /銀行|郵局/.test(a.n) ? 'bank' : /支付|pay/i.test(a.n) ? 'pay' : 'cash', bal0: 0}, a));
    if (!A.accts.length) A.accts = [{id: 'a0' + uid(), n: '現金', i: '💵', kind: 'cash', bal0: 0}];
    A.recs.forEach(r => { if (r.tags && r.tags.length && !r.payee) r.payee = r.tags[0]; }); A.v = 2; saveAcc(); }
}
const accPeople = () => DB.acc.people || (DB.acc.people = []);
/* 同一個人在不同地方用不同綽號：例如日常點餐叫「阿明」、記帳叫「明哥」。same 存「別名 id → 記帳裡的那個人 id」 */
const accSame = () => DB.acc.same || (DB.acc.same = {});
function accPid(id) { const M = accSame(); let n = 0; while (id && M[id] && M[id] !== id && n++ < 6) id = M[id]; return id; }
const mealWho = id => ((DB.mcfg && DB.mcfg.people) || []).find(u => u.id === id);
function accSameName(id) { const u = accPeople().find(x => x.id === id) || mealWho(id); return u ? u : ((DB.acc.sameN || {})[id] ? {id, name: DB.acc.sameN[id], icon: (DB.acc.sameI || {})[id] || '👤'} : null); }
/* 把別名併進主要的人：記帳裡所有用到別名的地方都換成主要的人，別名從記帳名單拿掉 */
/* 合併是整批的：合併後只要有一筆的欠款金額或帳戶餘額對不起來，就整個退回，回傳有問題的紀錄 */
function accLink(alias, main) { if (!alias || !main || alias === main) return [];
  const bak = JSON.stringify(DB.acc), left = (r, p) => (r.settled || {})[p] ? 0 : accOwe(r, p), total = () => DB.acc.accts.reduce((t, a) => t + acctBal(a), 0);
  const want = new Map(DB.acc.recs.map(r => [r.id, r2(left(r, alias) + left(r, main))])), bal = total();
  accLinkDo(alias, main);
  const lost = new Set(); DB.acc.settles.forEach(st => { if (st.p === main) st.recs.forEach(id => { const x = DB.acc.recs.find(y => y.id === id); if (x && (x.settled || {})[main] !== st.id) lost.add(id); }); });   /* 兩邊分別結清過同一筆 */
  const bad = DB.acc.recs.filter(r => want.has(r.id) && (lost.has(r.id) || Math.abs(left(r, main) - want.get(r.id)) > .011 || partSum(r, main) > Math.abs(accOwe0(r, main)) + .011));
  if (!bad.length && Math.abs(total() - bal) <= .011) return [];
  const L = bad.map(logRecTxt); Object.keys(DB.acc).forEach(k => delete DB.acc[k]); Object.assign(DB.acc, JSON.parse(bak)); accSnap(); saveAcc(); return L.length ? L : ['帳戶餘額']; }
const accLinkFail = L => alertBox(`這兩個名字有些紀錄分別結清過、或還款方向相反，合併後金額會對不起來：\n${L.slice(0, 4).join('\n')}${L.length > 4 ? `\n…共 ${L.length} 筆` : ''}\n\n請先到「📜 對帳紀錄」把那幾筆改回未結清（或刪掉部分還款），再合併。`);
function accLinkDo(alias, main) { const A = DB.acc, f = id => id === alias ? main : id, u = accSameName(alias);
  (A.sameN = A.sameN || {})[alias] = u ? u.name : alias; (A.sameI = A.sameI || {})[alias] = u ? u.icon : '👤'; accSame()[alias] = main; Object.keys(accSame()).forEach(k => { if (accSame()[k] === alias) accSame()[k] = main; });
  /* 先把舊結清「當時的金額」記下來，合併後才不會被重新算過 */
  A.settles.forEach(t => { if (t.p === alias || t.p === main) stFill(t); });
  /* 兩個名字同一筆都有欠款、又結清過：結清的部分改記成「已先還」，合併後金額才對得起來 */
  A.recs.slice().forEach(r => { const S = r.settled || {}; if ((S[alias] || S[main]) && accOwe0(r, alias) && accOwe0(r, main)) [alias, main].forEach(p => { if ((r.settled || {})[p]) settleReopen(r, p); }); });
  const fixSplit = L => { const out = []; (L || []).forEach(x => { const p = f(x.p), o = out.find(y => y.p === p); if (o) o.amt = r2((+o.amt || 0) + (+x.amt || 0)); else out.push(Object.assign({}, x, {p})); }); return out; };
  A.recs.forEach(r => { if (r.payer) r.payer = f(r.payer); if (r.lp) r.lp = f(r.lp); if (r.split) r.split = fixSplit(r.split);
    (r.xfer || []).forEach(x => { x.by = f(x.by); x.for = f(x.for); x.to = f(x.to); });
    if (r.part && r.part[alias]) { r.part[main] = (r.part[main] || []).concat(r.part[alias]); delete r.part[alias]; }
    if (r.partOf && r.partOf.p === alias) r.partOf.p = main;
    if (r.pool && r.pool.mem) r.pool.mem = fixSplit(r.pool.mem);
    if (r.settled && r.settled[alias] != null) { if (r.settled[main] == null) r.settled[main] = r.settled[alias]; delete r.settled[alias]; } (r.items || []).forEach(x => { if (x.ppl) x.ppl = [...new Set(x.ppl.map(f))]; }); });
  A.settles.forEach(t => { if (t.p) t.p = f(t.p); }); A.tpls.forEach(t => { tplNoTime(t); if (t.payer) t.payer = f(t.payer); if (t.lp) t.lp = f(t.lp); if (t.split) t.split = fixSplit(t.split); if (t.pool && t.pool.mem) t.pool.mem = fixSplit(t.pool.mem); });
  (A.plans || []).forEach(p => { if (p.ppl) p.ppl = fixSplit(p.ppl); });
  if (A.payRm && A.payRm[alias]) { if (!A.payRm[main]) A.payRm[main] = A.payRm[alias]; delete A.payRm[alias]; }
  if (A.me === alias) A.me = main; A.people = accPeople().filter(x => x.id !== alias); saveAcc(); }
function accUnlink(alias) { delete accSame()[alias]; saveAcc(); }
/* 選「同一個人」：先選記帳裡顯示的名字，再選另一個名字（記帳名單或日常點餐名單） */
async function accLinkAsk(mainId) {
  const pick = (title, L) => new Promise(res => { let done = false; const sh = sheet({title, onClose() { if (!done) res(null); }});
    sh.body.innerHTML = L.length ? `<div class="whoRow pplGrid">${L.map(u => `<button data-id="${esc(u.id)}">${esc(u.icon || '👤')} ${esc(u.name)}${u.tag ? `<small class="muted"> ${esc(u.tag)}</small>` : ''}</button>`).join('')}</div>` : '<div class="empty">沒有可以選的人</div>';
    sh.body.onclick = e => { const b = e.target.closest('[data-id]'); if (!b) return; buzz(10); done = true; sh.close(); res(b.dataset.id); }; });
  const main = mainId || await pick('① 記帳裡要顯示哪個名字？', accPeople()); if (!main) return false; const M = accPeople().find(u => u.id === main);
  const cand = accPeople().filter(u => u.id !== main).map(u => Object.assign({tag: '記帳'}, u)).concat(((DB.mcfg && DB.mcfg.people) || []).filter(u => u.id !== main && !accPeople().some(x => x.id === u.id) && accPid(u.id) !== main).map(u => Object.assign({}, u, {tag: '日常點餐'})));
  const al = await pick(`② 哪個名字其實也是「${M ? M.name : ''}」？`, cand); if (!al) return false; const A = accSameName(al), inAcc = accPeople().some(u => u.id === al);
  if (!await ask(`「${A ? A.name : ''}」和「${M ? M.name : ''}」是同一個人？\n\n${inAcc ? `記帳裡「${A ? A.name : ''}」的紀錄、欠款都會併到「${M ? M.name : ''}」，記帳名單只留「${M ? M.name : ''}」。` : `日常點餐還是叫「${A ? A.name : ''}」，從分帳匯入記帳時會自動變成「${M ? M.name : ''}」。`}`, '是同一個人')) return false;
  const bad = accLink(al, main); if (bad.length) { await accLinkFail(bad); return false; } buzz(30); toast(`🔗 ${A ? A.name : ''} ＝ ${M ? M.name : ''}`); return true; }
/* 從日常設定進來：先選日常的名字，再選記帳裡是誰 */
async function accLinkAskMeal() {
  const pick = (title, L) => new Promise(res => { let done = false; const sh = sheet({title, onClose() { if (!done) res(null); }});
    sh.body.innerHTML = L.length ? `<div class="whoRow pplGrid">${L.map(u => `<button data-id="${esc(u.id)}">${esc(u.icon || '👤')} ${esc(u.name)}</button>`).join('')}</div>` : '<div class="empty">沒有可以選的人</div>';
    sh.body.onclick = e => { const b = e.target.closest('[data-id]'); if (!b) return; buzz(10); done = true; sh.close(); res(b.dataset.id); }; });
  const al = await pick('① 日常點餐裡的哪個名字？', DB.mcfg.people); if (!al) return false; const A = mealWho(al);
  const main = await pick(`② 「${A.name}」在記帳裡是誰？`, accPeople().filter(u => u.id !== al)); if (!main) return false; const M = accPeople().find(u => u.id === main);
  if (!await ask(`「${A.name}」（日常）和「${M.name}」（記帳）是同一個人？\n日常還是顯示「${A.name}」，匯入記帳時算「${M.name}」${accPeople().some(u => u.id === al) ? `；記帳裡原本「${A.name}」的紀錄也會併到「${M.name}」` : ''}。`, '是同一個人')) return false;
  const bad = accLink(al, main); if (bad.length) { await accLinkFail(bad); return false; } buzz(30); toast(`🔗 ${A.name} ＝ ${M.name}`); return true; }
const aWho = id => (id = accPid(id), accPeople().find(u => u.id === id)) || ((DB.mcfg && DB.mcfg.people) || []).find(u => u.id === id) || {id, name: '（已刪除）', icon: '👤'};
const accMe = () => { if (!DB.acc) return '';   /* 開 App 讀資料時記帳還沒載入：不能出錯，不然會中斷整個讀取 */ const P = accPeople(); if (DB.acc.me && P.some(u => u.id === DB.acc.me)) return DB.acc.me; const u = P.find(x => x.name === '我') || P[0]; return u ? u.id : 'me'; };
/* 找類別：回傳 {p: 母分類, s: 子分類} */
function catFind(type, id) { const L = DB.acc.cats[type === 'in' ? 'in' : 'out'] || []; for (const p of L) { if (p.id === id) return {p, s: null}; const s = (p.subs || []).find(x => x.id === id); if (s) return {p, s}; } return {p: null, s: null}; }
/* 提款、存款的圖示（大地色系）：提款＝提款機吐出鈔票；存款＝存錢筒投入硬幣 */
const ICO_WD = `<svg viewBox="0 0 48 48" class="acSvg" aria-label="提款"><rect x="6" y="5" width="36" height="24" rx="5" fill="#5d7f86"/><rect x="11" y="10" width="26" height="8" rx="2" fill="#dfeee9"/><rect x="13" y="22" width="22" height="3" rx="1.5" fill="#2f4a50"/><rect x="15" y="23.5" width="18" height="15" rx="2" fill="#7fa65a" stroke="#4f6e34" stroke-width="1.4"/><circle cx="24" cy="31" r="3.4" fill="none" stroke="#f3f8e9" stroke-width="1.6"/><path d="M24 39.5v4.5m-3-3 3 3 3-3" stroke="#b5653a" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  ICO_DP = `<svg viewBox="0 0 48 48" class="acSvg" aria-label="存款"><ellipse cx="23" cy="30" rx="16" ry="12" fill="#d98b6a"/><circle cx="37" cy="27" r="5" fill="#d98b6a"/><circle cx="39" cy="27" r="1.1" fill="#7a3f27"/><path d="M14 39.5v4M30 39.5v4" stroke="#b56a4d" stroke-width="4" stroke-linecap="round"/><path d="M16 20l-3-6 7 3" fill="#c97857"/><circle cx="18" cy="27" r="1.4" fill="#5a2e1d"/><rect x="19" y="18.5" width="9" height="2.2" rx="1.1" fill="#7a3f27"/><circle cx="23.5" cy="9" r="5.5" fill="#e8b84a" stroke="#b8862a" stroke-width="1.4"/><path d="M23.5 6.5v5" stroke="#b8862a" stroke-width="1.6" stroke-linecap="round"/><path d="M23.5 15.5v2" stroke="#6f7d3c" stroke-width="2" stroke-linecap="round"/></svg>`;
const accCat = r => { if (r.type === 'loss') return {n: '金額遺失', i: '💸'}; if (r.type === 'loan') return {n: r.dir === 'borrow' ? '跟' + aWho(r.lp).name + '借錢' : '借給' + aWho(r.lp).name, i: '💰'}; if (r.type === 'tr') { if (r.from === '' && r.settle) return {n: '收回欠款', i: '🔄'}; const A = accAcct(r.acct), B = accAcct(r.to); /* 從銀行、儲值轉到現金類帳戶（現金、紅包）＝提款 */ if (!r.settle && B && B.kind === 'cash' && A && A.kind !== 'cash') return {n: '提款', i: '🏧', svg: ICO_WD, k: 'wd'}; if (!r.settle && A && A.kind === 'cash' && B && B.kind === 'bank') return {n: '存款', i: '🏦', svg: ICO_DP, k: 'dp'}; return {n: '轉帳', i: '🔄'}; } const f = catFind(r.type, r.cat); return f.s ? {n: f.s.n, i: f.s.i || f.p.i, pn: f.p.n} : f.p ? {n: f.p.n, i: f.p.i, pn: f.p.n} : {n: r.type === 'in' ? '收入' : '支出', i: r.type === 'in' ? '💵' : '📦', pn: '其他'}; };
const accAcct = id => DB.acc.accts.find(a => a.id === id);
const acctName = id => { const a = accAcct(id); return a ? (/^(m|img):/.test(String(a.i)) || a.logo ? (AK[a.kind] || ['', '🏦'])[1] : a.i || (AK[a.kind] || ['', '🏦'])[1]) + ' ' + a.n : ''; };
/* 行動支付本身沒有餘額，實際扣款的是它綁定的銀行／信用卡／儲值帳戶（每筆也可以另外指定） */
const realAcct = (id, fund) => { const a = accAcct(id); if (a && a.kind === 'pay') return fund || a.fund || ''; return id; };
/* 行動支付的紀錄要固定住「當時扣哪個帳戶」，之後改綁定才不會把舊帳搬走 */
function paySnap(r) { [['acct', 'fund'], ['to', 'fund2']].forEach(([k, f]) => { const a = r[k] && accAcct(r[k]); if (a && a.kind === 'pay' && !r[f] && a.fund) r[f] = a.fund; }); }
const firstCat = ty => { const p = DB.acc.cats[ty][0]; return p ? ((p.subs || [])[0] || p).id : ''; };
const r2 = n => Math.round(n * 100) / 100;
/* 一筆分帳裡「誰欠誰多少」：每個人欠付錢的人自己那份；再套上代還款（r.xfer）
   代還款 {by: A, for: B, to: C, amt}：A 幫 B 還給 C → B 不欠 C、改成 B 欠 A */
function accEdges(r) { const E = {}, payer = r.payer || accMe();
  const add = (a, b, v) => { v = r2(+v || 0); if (!v || a === b) return; const k2 = b + '>' + a; if (E[k2]) { const m = Math.min(E[k2], v); E[k2] = r2(E[k2] - m); v = r2(v - m); if (E[k2] < 0.005) delete E[k2]; } if (v > 0.004) E[a + '>' + b] = r2((E[a + '>' + b] || 0) + v); };
  (r.split || []).forEach(s => { if (s.p !== payer) add(s.p, payer, s.amt); });
  (r.xfer || []).forEach(x => { add(x.to, x.for, x.amt); add(x.by, x.to, x.amt); add(x.for, x.by, x.amt); });
  return E; }
/* 原本欠多少（還沒扣部分還款）：正數＝p 欠我，負數＝我欠 p */
/* 借款 r.type='loan'：r.dir='lend' 借給 r.lp（他欠我）／'borrow' 跟 r.lp 借（我欠他） */
const owePpl = r => r.type === 'loan' ? (r.lp ? [r.lp] : []) : r.type === 'out' ? [...new Set((r.split || []).map(s => s.p).concat(r.payer ? [r.payer] : []))] : [];
function accOwe0(r, p) {
  if (r.type === 'loan') return p && p === r.lp ? r2((r.dir === 'borrow' ? -1 : 1) * (+r.amt || 0)) : 0;
  if (r.type !== 'out' || !(r.split || []).length) return 0; const me = accMe(), E = accEdges(r);
  return r2((E[p + '>' + me] || 0) - (E[me + '>' + p] || 0));
}
/* 部分還款 r.part = {人: [{id, d, amt, rec}]}：扣掉已經先還的，剩下的才是還欠多少 */
const partSum = (r, p) => r2(((r.part || {})[p] || []).reduce((s, x) => s + (+x.amt || 0), 0));
function accOwe(r, p) { const o = accOwe0(r, p); if (!o) return 0; const pd = partSum(r, p); if (!pd) return o; return o > 0 ? r2(Math.max(0, o - pd)) : r2(Math.min(0, o + pd)); }
/* 一筆欠款先還一部分：記下哪天還了多少、錢進出哪個帳戶，剩下還欠多少 */
function partPay(rid, p) { const r = DB.acc.recs.find(x => x.id === rid); if (!r) return Promise.resolve(false); const u = aWho(p);
  return new Promise(res => { let into = '', via = '', d = ymd(new Date()), changed = false;
    const sh = sheet({title: `💵 部分還款・${u.icon} ${u.name}`, full: true, foot: '<button class="btn pri block" data-a="ok">記下這次還款</button>', onClose() { res(changed); }});
    const stld = () => !!(r.settled || {})[p];
    const draw = () => { const o0 = accOwe0(r, p), rem = stld() ? 0 : accOwe(r, p), L = (r.part || {})[p] || [], theyOwe = o0 > 0, av = $('#ppA', sh.body) ? $('#ppA', sh.body).value : '';
      sh.body.innerHTML = `<div class="ppHead card"><b>${esc(r.payee || accCat(r).n)}</b><small>${r.d.replace(/-/g, '/')}・總額 ${money(r.amt)}</small>
          <div class="ppNums"><span><small>${theyOwe ? `${esc(u.name)} 原本欠我` : `我原本欠 ${esc(u.name)}`}</small><b>${money(Math.abs(o0))}</b></span><span><small>已先還</small><b class="pos">${money(partSum(r, p))}</b></span><span><small>還欠</small><b class="${rem ? 'neg' : 'pos'}">${rem ? money(Math.abs(rem)) : '已還清 ✓'}</b></span></div></div>
        ${L.length ? `<div class="lbl">還款紀錄</div><div class="ppL">${L.map(x => `<div class="ppR"><span class="grow"><b>${esc(x.d.replace(/-/g, '/'))}</b><small>${theyOwe ? '對方還我' : '我還對方'}${x.acct ? '・' + esc(acctName(x.acct)) : ''}${x.via ? '・' + esc(x.via) : ''}</small></span><b>${money(x.amt)}</b>${stld() ? '' : `<button class="btn sm" data-del="${x.id}">刪除</button>`}</div>`).join('')}</div>` : ''}
        ${rem ? `<div class="lbl">這次${theyOwe ? `${esc(u.name)} 還我` : `我還 ${esc(u.name)}`}多少</div><div class="ppIn"><input id="ppA" inputmode="decimal" placeholder="最多 ${Math.abs(rem)}" value="${esc(av)}"><button class="btn" data-a="dt">📅 ${d.slice(5).replace('-', '/')}</button></div>
          <div class="lbl">${theyOwe ? '錢收進哪個帳戶' : '從哪個帳戶付給他'}<span class="req">必選</span></div><div class="acAccts">${DB.acc.accts.filter(x => x.kind === 'bank' || x.kind === 'cash').map(x => `<button data-acct="${x.id}" class="${x.id === into ? 'on' : ''}">${aIco(x)}<span class="acN ${[...x.n].length > 7 ? 'lg' : ''}">${esc(x.n)}</span></button>`).join('')}</div>
          <div class="lbl">${theyOwe ? '對方怎麼付給我的' : '我怎麼付給他的'}（選填）</div><div class="acAccts">${settleVia().map(v => `<button data-via="${esc(v)}" class="${v === via ? 'on' : ''}">${esc(v)}</button>`).join('')}<button data-a="viaMng" class="add">⚙️ 編輯</button></div>` : '<div class="empty">' + (stld() ? '這筆已經結清了 ✓<br><span class="small">要再修改，請先到「對帳紀錄」改回未結清</span>' : '這筆已經還清了 🎉') + '</div>'}`;
      sh.foot.classList.toggle('hide', !rem); };
    draw();
    sh.body.addEventListener('click', async e => { const b = e.target.closest('[data-acct],[data-via],[data-del],[data-a]'); if (!b) return; buzz(8);
      if (b.dataset.acct) { into = b.dataset.acct; draw(); return; } if (b.dataset.via) { via = via === b.dataset.via ? '' : b.dataset.via; draw(); return; }
      if (b.dataset.a === 'dt') { const v = await datePick(d); if (v) { d = v; draw(); } return; }
      if (b.dataset.a === 'viaMng') { await viaManage(); draw(); return; }
      if (b.dataset.del) { if (stld()) return; const L = r.part[p], x = L.find(y => y.id === b.dataset.del); if (!x || !await ask(`刪除 ${x.d.replace(/-/g, '/')} 這次還款 ${money(x.amt)}？\n（對應的轉帳紀錄也會刪掉）`, '刪除', true)) return;
        r.part[p] = L.filter(y => y !== x); if (!r.part[p].length) delete r.part[p]; if (!Object.keys(r.part).length) delete r.part; DB.acc.recs = DB.acc.recs.filter(y => y.id !== x.rec); saveAcc(); renderAcc(); changed = true; draw(); toast('已刪除這次還款'); } });
    sh.foot.onclick = async e => { if (!e.target.closest('[data-a="ok"]') || stld()) return; const o0 = accOwe0(r, p), rem = accOwe(r, p), a = r2(numP(($('#ppA', sh.body) || {}).value)), theyOwe = o0 > 0;
      if (!(a > 0)) { toast('請輸入金額'); return; } if (a > Math.abs(rem) + 0.005) { toast(`最多還 ${money(Math.abs(rem))}`); return; } const ac = accAcct(into); if (!ac) { toast(theyOwe ? '請選錢收進哪個帳戶' : '請選從哪個帳戶付'); return; }
      buzz(20); const now = new Date(), id = 'q' + uid(), left = r2(Math.abs(rem) - a);
      const tr = {id: 'r' + uid(), d, t: String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0'), type: 'tr', amt: a, acct: theyOwe ? '' : into, to: theyOwe ? into : '', fee: 0, via, partOf: {r: r.id, p, id},
        note: `💵 部分還款：${theyOwe ? `${u.name} 還我` : `我還 ${u.name}`} ${money(a)}\n${r.d.slice(5).replace('-', '/')} ${r.payee || accCat(r).n}（原本 ${money(Math.abs(o0))}，${left ? '還欠 ' + money(left) : '已還清'}）`};
      DB.acc.recs.push(tr); r.part = r.part || {}; (r.part[p] = r.part[p] || []).push({id, d, amt: a, rec: tr.id, acct: into, via}); saveAcc(); renderAcc(); changed = true;
      toast(left ? `✅ 已記下還款 ${money(a)}，還欠 ${money(left)}` : '🎉 已全部還清', 3000); $('#ppA', sh.body) && ($('#ppA', sh.body).value = ''); draw(); }; }); }
/* 代還款：選誰幫誰還 */
function xferEdit(r, sp, payer) { const debt = sp.filter(s => s.p !== payer).map(s => s.p);
  return new Promise(res => { let by = debt[0], fo = debt[1], done = false;
    const sh = sheet({title: '🔁 代還款（幫別人還）', foot: '<button class="btn pri block" data-a="ok">確定</button>', onClose() { if (!done) res(null); }});
    const cur = () => { const E = accEdges({split: sp, payer, xfer: r.xfer || []}); return E[fo + '>' + payer] || 0; };
    const draw = () => { const amt0 = $('#xfA', sh.body) ? $('#xfA', sh.body).value : '';
      sh.body.innerHTML = `<div class="small muted" style="margin-bottom:.7rem"><b>${esc(aWho(by).name)}</b> 幫 <b>${esc(aWho(fo).name)}</b> 把欠 ${esc(aWho(payer).name)} 的錢一起還了：${esc(aWho(fo).name)} 就不欠 ${esc(aWho(payer).name)}，改成欠 ${esc(aWho(by).name)}。之後可以按「還原」回到原本的樣子。</div>
        <div class="lbl">誰幫忙還（先墊錢的人）</div><div class="whoRow pplGrid">${debt.map(p => `<button data-by="${p}" class="${by === p ? 'on' : ''}">${esc(aWho(p).icon)} ${esc(aWho(p).name)}</button>`).join('')}</div>
        <div class="lbl">幫誰還</div><div class="whoRow pplGrid">${debt.filter(p => p !== by).map(p => `<button data-fo="${p}" class="${fo === p ? 'on' : ''}">${esc(aWho(p).icon)} ${esc(aWho(p).name)}</button>`).join('')}</div>
        <div class="field"><label>代還多少（${esc(aWho(fo).name)} 目前欠 ${esc(aWho(payer).name)} ${money(cur())}）</label><input id="xfA" inputmode="decimal" value="${esc(amt0 || cur())}"></div>
        <div class="xfPrev card">${esc(aWho(by).name)} 付給 ${esc(aWho(payer).name)}<br>→ ${esc(aWho(fo).name)} 改成欠 <b>${esc(aWho(by).name)}</b></div>`; };
    draw();
    sh.body.onclick = e => { const b = e.target.closest('[data-by],[data-fo]'); if (!b) return; buzz(8); const keepA = b.dataset.by == null; if (b.dataset.by) { by = b.dataset.by; if (fo === by) fo = debt.find(p => p !== by); } else fo = b.dataset.fo; if (!keepA) $('#xfA', sh.body).value = ''; else $('#xfA', sh.body).value = ''; draw(); };
    sh.foot.onclick = e => { if (!e.target.closest('[data-a="ok"]')) return; const a = r2(numP($('#xfA', sh.body).value)), mx = cur(); if (!(a > 0)) { toast('請輸入金額'); return; } if (a > mx + 0.01) { toast(`${aWho(fo).name} 只欠 ${money(mx)}`); return; }
      buzz(15); done = true; sh.close(); res({id: 'x' + uid(), by, for: fo, to: payer, amt: a, d: ymd(new Date())}); }; }); }
function accDebts() { const per = {}; (DB.acc ? DB.acc.recs : []).forEach(r => owePpl(r).forEach(p => {   /* 付錢的人通常也在分帳名單裡，要去重複，不然會算兩次 */ if (p === accMe() || (r.settled || {})[p]) return; const o = accOwe(r, p); if (o) per[p] = r2((per[p] || 0) + o); })); Object.keys(per).forEach(p => { if (Math.abs(per[p]) < 0.01) delete per[p]; }); return per; }
const accSign = r => r.type === 'in' ? 1 : r.type === 'out' ? -1 : 0;
/* 我自己的那份：有分帳就是分帳裡我的那份；沒分帳但是別人付（他自己一個人的）→ 不是我的支出 */
const accMine = r => r.type === 'in' ? +r.amt || 0 : r.type !== 'out' ? 0 : (r.split || []).length ? ((r.split.find(s => s.p === accMe()) || {}).amt || 0) : r.payer && r.payer !== accMe() ? 0 : +r.amt || 0;
const POOL_C = '#c08a3e';
const recSort = (a, b) => (b.d + (b.t || '')).localeCompare(a.d + (a.t || ''));
/* 合資消費：大家湊錢買東西，我只出一部分。r.type 還是 'out'，r.amt 一律是「我出的錢」（支出、資產都照這個算）。
   r.pool = {total: 店家總金額（0＝沒填）, mode: 'other' 別人結帳｜'me' 我去結帳, into: 大家給的錢收進哪個帳戶, mem: [{p, amt}]} */
const isPool = r => !!(r && r.type === 'out' && r.pool);
const poolTotal = r => isPool(r) && +r.pool.total > 0 ? +r.pool.total : +(r && r.amt) || 0;
const poolAdv = r => isPool(r) && r.pool.mode === 'me' ? Math.max(0, r2(poolTotal(r) - (+r.amt || 0))) : 0;   /* 我先幫大家付、當場收回來的錢 */
const poolSum = L => r2(L.reduce((t, r) => t + (isPool(r) ? accMine(r) : 0), 0));

/* ---------- 進出記帳區 ---------- */
/* ============================================================
   記帳・對帳的上鎖（跟 Terra 瀏覽器同一套）：6～16 位數字密碼（只存加鹽 PBKDF2 雜湊）＋指紋／臉部
   解鎖一次後，直到 App 被關掉或螢幕關閉前都不用再輸入；連續輸錯 5 次起要等待，時間會加倍
   密碼不強制：第一次進記帳時推薦設定；改密碼要先輸入舊密碼、移除密碼要輸入密碼
   ============================================================ */
const AccLock = {
  webOk: false,
  app: () => IS_APP && !!NB.lockHas,
  has() { if (this.app()) return !!NB.lockHas(); try { return !!JSON.parse(localStorage.getItem('accPin') || 'null'); } catch (e) { return false; } },
  open() { return !this.has() || (this.app() ? !!NB.lockSession() : this.webOk); },
  bioOk() { return this.app() && !!NB.lockBioOk && !!NB.lockBioOk() && S.accBio !== false; },
  relock() { if (this.app()) NB.lockRelock(); this.webOk = false; },
  /* 網頁版（沒有 App 時）：瀏覽器裡用 WebCrypto PBKDF2 */
  async webHash(pin, salt) { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
    const b = await crypto.subtle.deriveBits({name: 'PBKDF2', salt: Uint8Array.from(atob(salt), c => c.charCodeAt(0)), iterations: 60000, hash: 'SHA-256'}, k, 256); return btoa(String.fromCharCode(...new Uint8Array(b))); },
  async check(pin) { if (this.app()) { try { return JSON.parse(NB.lockCheck(pin)); } catch (e) { return {ok: false}; } }
    const w = JSON.parse(localStorage.getItem('accPin') || 'null'); if (!w) return {ok: true}; const ok = await this.webHash(pin, w.salt) === w.hash; if (ok) this.webOk = true; return {ok}; },
  len() { if (this.app()) return NB.lockLen() || 0; try { return (JSON.parse(localStorage.getItem('accPin') || 'null') || {}).len || 0; } catch (e) { return 0; } },
  async set(old, pin) { if (this.app()) return NB.lockSet(old || '', pin);
    if (this.has() && !(await this.check(old)).ok) return '舊密碼不正確'; const salt = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
    localStorage.setItem('accPin', JSON.stringify({salt, hash: await this.webHash(pin, salt), len: pin.length})); this.webOk = true; return ''; },
  async clear(pin) { if (this.app()) return NB.lockClear(pin); if (!(await this.check(pin)).ok) return '密碼錯誤'; localStorage.removeItem('accPin'); this.webOk = false; return ''; },
  /* 需要解鎖時呼叫：回傳 Promise<是否解鎖> */
  need(title) { if (this.open()) return Promise.resolve(true); return new Promise(res => accPinPad({title: title || '🔒 解鎖記帳', bio: true, onOk: () => { res(true); this.paint(); }, onCancel: () => res(false)})); },
  /* 原生事件：螢幕關閉 → 馬上上鎖 */
  onNative(d) { try { d = typeof d === 'string' ? JSON.parse(d) : d; } catch (e) { return; } if (d.bio) { (this.bioCb || (() => {}))(d); return; } if (d.relock) { this.webOk = false; this.gate(); } },
  /* 已經在記帳區、但被上鎖了：把記帳畫面蓋住，要求解鎖；取消就回到日日帳本 */
  async gate() { this.paint(); if (!S.inAcc || this.open() || this.gating) return; this.gating = true;
    while (sheets.length) sheets[sheets.length - 1].close(); document.body.classList.add('accLocked');
    const ok = await this.need('🔒 記帳已上鎖'); this.gating = false; if (ok) document.body.classList.remove('accLocked'); this.paint(); },   /* 取消就保持蓋住，點一下再解鎖 */
  /* 設定頁上的鎖頭按鈕 */
  label() { const has = this.has(), op = this.open(); return !has ? '🔓 未設定密碼・點一下設定' : op ? '🔓 已解鎖・點一下上鎖' : '🔒 已上鎖・點一下解鎖'; },
  paint() { $$('[data-lk]').forEach(b => { b.classList.toggle('on', this.has() && !this.open()); b.innerHTML = this.label(); }); },
  async toggle() { if (!this.has()) { if (await ask('還沒有設定密碼。要現在設定嗎？\n之後進記帳要輸入密碼或指紋。', '設定密碼')) await accSetPin(); this.paint(); return; }
    if (this.open()) { this.relock(); this.paint(); buzz(30); toast('🔒 記帳已上鎖'); if (S.inAcc) this.gate(); }
    else if (await this.need()) { buzz(20); toast('🔓 已解鎖'); } this.paint(); }
};
/* 數字鍵盤（像手機鎖屏） */
function accPinPad(o) {
  let pin = '', done = false; const target = o.mode === 'new' ? 0 : AccLock.len(), bio = o.bio && AccLock.bioOk() && o.mode !== 'new';
  const sh = sheet({title: o.title || '輸入密碼', foot: target ? '' : `<button class="btn pri" data-a="ok" style="flex:1">${esc(o.okText || '確定')}</button>`, onClose() { if (!done && o.onCancel) o.onCancel(); }});
  sh.body.innerHTML = `<div class="pinBox"><div class="pinLock">🔒</div><div class="pinDots"></div><div class="pinMsg">${esc(o.msg || (o.mode === 'new' ? '6～16 位數字' : ''))}</div><div class="pinKeys">${['1', '2', '3', '4', '5', '6', '7', '8', '9', 'bio', '0', 'del'].map(k => `<button class="pinKey ${k === 'bio' && !bio ? 'ghost' : ''}" data-k="${k}">${k === 'del' ? '⌫' : k === 'bio' ? (bio ? '👆' : '') : k}</button>`).join('')}</div></div>`;
  const box = $('.pinBox', sh.body), dots = $('.pinDots', sh.body), msg = $('.pinMsg', sh.body);
  const paint = () => { dots.innerHTML = Array.from({length: Math.max(6, pin.length)}, (_, i) => `<i class="${i < pin.length ? 'on' : ''}"></i>`).join(''); };
  const fail = t => { buzz(60); msg.textContent = t; msg.classList.add('err'); box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake'); pin = ''; paint(); };
  const finish = v => { done = true; buzz(25); sh.close(); o.onOk && o.onOk(v); };
  const submit = async () => { if (pin.length < 6) { fail('至少要 6 位數字'); return; } if (o.mode === 'new' || o.raw) { finish(pin); return; }
    const r = await AccLock.check(pin); if (r.ok) { finish(pin); return; }
    if (r.wait) { const sec = Math.ceil(r.wait / 1000); fail('輸錯太多次，請 ' + (sec >= 60 ? Math.ceil(sec / 60) + ' 分鐘' : sec + ' 秒') + '後再試'); return; }
    fail('密碼錯誤' + (r.fails ? `（已錯 ${r.fails} 次${r.fails >= 3 ? '，錯 5 次要等待' : ''}）` : '')); };
  const doBio = () => { if (!bio) return; AccLock.bioCb = d => { AccLock.bioCb = null; if (d.ok) finish(''); }; NB.lockBio(o.title ? o.title.replace(/^🔒\s*/, '') : '解鎖記帳'); };
  sh.body.onclick = e => { const b = e.target.closest('[data-k]'); if (!b) return; const k = b.dataset.k; buzz(10);
    if (k === 'del') { pin = pin.slice(0, -1); paint(); return; } if (k === 'bio') { doBio(); return; } if (pin.length >= 16) return;
    pin += k; paint(); msg.classList.remove('err'); if (target && pin.length === target) setTimeout(submit, 120); };
  if (sh.foot) sh.foot.onclick = e => { if (e.target.closest('[data-a=ok]')) submit(); };
  paint(); if (bio) setTimeout(doBio, 300);
}
/* 設定／更改密碼：輸入兩次；已經有密碼要先輸入舊密碼（不能用指紋） */
function accSetPin() {
  return new Promise(res => { const had = AccLock.has();
    const askNew = old => accPinPad({title: had ? '設定新密碼' : '設定記帳密碼', mode: 'new', msg: '輸入 6～16 位數字', okText: '下一步', onCancel: () => res(false), onOk: p1 =>
      accPinPad({title: '再輸入一次新密碼', mode: 'new', okText: '完成', onCancel: () => res(false), onOk: async p2 => {
        if (p1 !== p2) { toast('兩次輸入的密碼不一樣，請重新設定', 3000); res(false); return; }
        const e = await AccLock.set(old, p1); if (e) { toast('❌ ' + e, 3500); res(false); return; }
        toast(had ? '✓ 已更改密碼' : '✓ 已設定密碼，記帳・對帳已上鎖保護'); AccLock.paint(); res(true); }})});
    if (!had) { askNew(''); return; }
    accPinPad({title: '先輸入目前的密碼', raw: true, okText: '下一步', onCancel: () => res(false), onOk: async old => { const r = await AccLock.check(old); if (!r.ok) { toast(r.wait ? '輸錯太多次，請稍後再試' : '密碼錯誤', 3000); res(false); return; } askNew(old); }}); });
}
async function accClearPin() {
  if (!AccLock.has()) return; if (!await ask('移除密碼後，進入記帳・對帳就不用解鎖。確定要移除嗎？', '移除密碼', true)) return;
  accPinPad({title: '輸入密碼以移除', raw: true, onOk: async p => { const e = await AccLock.clear(p); if (e) { toast('❌ ' + e, 3000); return; } toast('已移除密碼'); AccLock.paint(); renderAccCfg(); }});
}
/* 進入記帳：有密碼要先解鎖；第一次用而且沒有密碼時推薦設定（不強制） */
async function enterAcc(tab) {
  if (!await AccLock.need()) return false;
  S.inAcc = true; document.body.classList.add('mAcc'); showTab(tab || 'Acc');
  if (!AccLock.has() && !S.accPinAsked) { S.accPinAsked = 1; saveS(); setTimeout(async () => {
    if (await ask('建議設 6 位數密碼保護帳務（可用指紋）。\n也可以之後到「設定 → 上鎖」再開。', '設定密碼')) accSetPin(); }, 500); }
  return true;
}
function leaveAcc() { showTab('Set'); }

/* ---------- 帳戶餘額 ---------- */
function acctFlow(r, id) {   /* 這筆紀錄讓帳戶 id 增減多少 */
  const me = accMe(); let v = 0;
  const A = realAcct(r.acct, r.fund), T = realAcct(r.to, r.fund2);
  if (r.type === 'out' && A === id && (r.payer || me) === me) v -= (+r.amt || 0) + poolAdv(r);   /* 我去結帳：先整筆付出去 */
  const adv = poolAdv(r); if (adv && realAcct(r.pool.into) === id) v += adv;   /* 大家給的錢收回來，淨支出＝我出的 */
  if (r.type === 'in' && A === id) v += +r.amt || 0;
  if (r.type === 'loss' && A === id) v -= +r.amt || 0;
  if (r.type === 'loan' && A === id) v += (r.dir === 'borrow' ? 1 : -1) * (+r.amt || 0);
  if (r.type === 'tr') { if (A === id) v -= (+r.amt || 0) + (+r.fee || 0); if (T === id) v += +r.amt || 0; }
  return v;
}
const acctBal = (a, upto) => r2((+a.bal0 || 0) + DB.acc.recs.reduce((s, r) => s + (!upto || r.d <= upto ? acctFlow(r, a.id) : 0), 0));
/* 信用卡自動還款：每月到了還款日，從指定的銀行帳戶把上個月底的欠款轉過去 */
function accAutoPay() {
  const now = new Date(), key = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`; let n = 0;
  DB.acc.accts.filter(a => a.kind === 'card' && +a.payDay && a.payFrom && accAcct(a.payFrom)).forEach(a => {
    /* 還款日 29～31 號遇到小月（例如 2 月、4 月）→ 當月最後一天就算到了，不然那個月永遠不會自動還款 */
    const pd = Math.min(+a.payDay, new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate());
    if (now.getDate() < pd || DB.acc.autopay[a.id] === key) return; DB.acc.autopay[a.id] = key;
    const last = ymd(new Date(now.getFullYear(), now.getMonth(), 0)), owe = -acctBal(a, last) - DB.acc.recs.filter(r => r.type === 'tr' && r.to === a.id && r.d > last).reduce((s, r) => s + (+r.amt || 0), 0);
    if (owe > 0.5) { DB.acc.recs.push({id: 'r' + uid(), d: `${key}-${String(pd).padStart(2, '0')}`, t: '09:00', type: 'tr', amt: r2(owe), acct: a.payFrom, to: a.id, fee: 0, note: a.n + ' 自動還款', auto: 1}); n++; } });
  if (n) { saveAcc(); toast(`💳 已自動記下 ${n} 筆信用卡還款`, 3500); }
}

/* ---------- ① 記帳（月曆） ---------- */
/* 部分還款的轉帳紀錄被刪掉了 → 那次還款也拿掉 */
function partClean() { const ids = new Set(DB.acc.recs.map(x => x.id)); let ch = false; DB.acc.recs.forEach(r => { if (!r.part) return; Object.keys(r.part).forEach(p => { const L = r.part[p].filter(x => !x.rec || ids.has(x.rec)); if (L.length !== r.part[p].length) { ch = true; if (L.length) r.part[p] = L; else delete r.part[p]; } }); if (!Object.keys(r.part).length) delete r.part; }); if (ch) saveAcc(); }
function renderAcc() { if (window.__rep && window.__rep.length) { const L0 = window.__rep; window.__rep = null; setTimeout(() => accSplitRepairShow(L0), 350); }
  const box = $('#accBody'); if (!box || !DB.acc) return; accAutoPay(); partClean(); const now = new Date(); if (!Acc.ym) Acc.ym = [now.getFullYear(), now.getMonth()];
  const [Y, Mo] = Acc.ym, pre = `${Y}-${String(Mo + 1).padStart(2, '0')}`, first = new Date(Y, Mo, 1), nd = new Date(Y, Mo + 1, 0).getDate(), today = ymd(now);
  const mon = DB.acc.recs.filter(r => r.d && r.d.startsWith(pre)), out = mon.reduce((s, r) => s + (r.type === 'out' ? accMine(r) : 0), 0), inc = mon.reduce((s, r) => s + (r.type === 'in' ? +r.amt || 0 : 0), 0);
  const net = {}, trD = {}; mon.forEach(r => { if (r.type !== 'tr') net[r.d] = (net[r.d] || 0) + accSign(r) * accMine(r); else trD[r.d] = 1; });
  let cells = ''; for (let i = 0; i < first.getDay(); i++) cells += '<span class="cd emp"></span>';
  for (let d = 1; d <= nd; d++) { const k = ymd(new Date(Y, Mo, d)), dow = (first.getDay() + d - 1) % 7, v = net[k];
    cells += `<button class="cd ${k === Acc.day ? 'sel' : ''} ${k === today ? 'tdy' : ''} ${dow === 0 || dow === 6 ? 'we' : ''}" data-d="${k}"><b>${d}</b>${v ? (() => { const t = (v > 0 ? '+' : '') + Math.round(v).toLocaleString('en-US'); return `<em class="acN ${v > 0 ? 'pos' : ''} ${t.length >= 10 ? 'n10' : t.length >= 8 ? 'n8' : t.length >= 7 ? 'n7' : ''}">${t}</em>`; })() : trD[k] ? '<em class="acN tr">轉帳</em>' : ''}</button>`; }
  const debts = accDebts(), dIds = pOrder(Object.keys(debts)), lossM = mon.filter(r => r.type === 'loss').reduce((t, r) => t + (+r.amt || 0), 0);
  const L = (Acc.day ? mon.filter(r => r.d === Acc.day) : mon).slice().sort(recSort);
  const days = []; L.forEach(r => { let g = days.find(x => x.d === r.d); if (!g) days.push(g = {d: r.d, L: []}); g.L.push(r); });
  $('#accSub').textContent = `${Mo + 1}月・${mon.length} 筆`;
  box.innerHTML = `<button class="acTplBtn card" data-a="tpls"><span class="acTplI">⭐</span><span class="grow"><b>常用紀錄</b><small>${DB.acc.tpls.length ? `${DB.acc.tpls.length} 個常用紀錄` : '每月房租、手機費…點一下就記好'}</small></span><span class="acDGo">打開 ›</span></button>
    <button class="acTplBtn card" data-a="prules"><span class="acTplI">💳</span><span class="grow"><b>付款方式設定</b><small>${(DB.acc.prules || []).length ? `${new Set(DB.acc.prules.map(x => x.payee)).size} 間店・${DB.acc.prules.length} 種付款方式` : '選商家就自動帶入付款方式'}</small></span><span class="acDGo">打開 ›</span></button>
    <div class="acSum card"><div class="acT out" data-a="outBk"><small>我的支出 ⓘ</small><b>${money(out)}</b></div><div class="acT in" data-a="inBk"><small>收入 ⓘ</small><b>${money(inc)}</b></div><div class="acT bal"><small>結餘</small><b>${money(inc - out - lossM)}</b></div></div>${lossM ? `<div class="acLoss card">💸 這個月遺失 <b>${money(lossM)}</b><small>（另外統計，已算進結餘）</small></div>` : ''}
    ${planCardHtml()}
    ${dIds.length ? `<div class="acDebt card"><div class="acDH"><b>🤝 未結清</b><span class="row" style="gap:.35rem"><button class="btn sm" data-a="settleHist">📚 歷史</button><button class="btn sm" data-a="settleLog">對帳紀錄</button></span></div>${dIds.map(p => { const u = aWho(p), v = debts[p]; return `<button class="acDR" data-settle="${p}"><span class="acDI">${esc(u.icon)}</span><span class="grow"><b>${esc(u.name)}</b><small>${v > 0 ? '欠我' : '我欠他'}</small></span><span class="acDV ${v > 0 ? 'pos' : 'neg'}">${money(Math.abs(v))}</span><span class="acDGo">對帳 ›</span></button>`; }).join('')}</div>` : ''}
    <div class="cal card">${calHead(Y, Mo)}<div class="calWd">${MWD.map((w, i) => `<span class="${i === 0 || i === 6 ? 'we' : ''}">${w}</span>`).join('')}</div><div class="calG acCal">${cells}</div></div>
    ${Acc.day ? `<div class="invDayBar"><span class="grow">📅 只看 ${dayLabel(Acc.day)}</span><button class="btn sm" data-a="allDays">看整個月</button></div>` : ''}
    ${days.map(g => { const s = g.L.reduce((t, r) => t + accSign(r) * accMine(r), 0); return `<div class="acDay"><span>${dayLabel(g.d)}</span>${s ? `<b class="${s > 0 ? 'pos' : 'neg'}">${s > 0 ? '+' : ''}${money(s)}</b>` : ''}</div>${g.L.map(accCard).join('')}`; }).join('')
      || `<div class="empty mealEmpty"><span class="big">📒</span>${Acc.day ? '這天' : '這個月'}還沒有記帳<br><span class="small">按上面的「＋ 記一筆」，或「從分帳匯入」把消費明細帶進來</span></div>`}`;
}
/* 帳戶名稱（只要文字，不要圖示） */
const acctTxt = id => (accAcct(id) || {}).n || '';
function accCard(r) {
  const c = accCat(r), me = accMe(), sp = (r.split || []).filter(s => s.p !== me), payer = r.payer || me;
  /* 第二行：時間＋實際收支的帳戶（文字標籤，名稱很長會自動換行，不會被切掉） */
  const meta = (acc, extra) => `<span class="acMeta">${r.t ? `<span>${esc(r.t)}</span>` : ''}${r.ins ? '<span class="acA">💳 分次</span>' : ''}${[].concat(acc || []).filter(Boolean).map(x => `<span class="acA">${esc(x)}</span>`).join('')}${extra || ''}</span>`;
  /* 行動支付（例如「轉帳」）另外顯示實際扣款的帳戶（例如上海商銀） */
  const tags = (id, fund) => { const a = accAcct(id); if (!a) return []; const F = a.kind === 'pay' ? (fund || a.fund || '') : ''; return F && F !== id && acctTxt(F) ? [a.n, acctTxt(F)] : [a.n]; };
  if (r.type === 'loan') { const bw = r.dir === 'borrow', nm = esc(aWho(r.lp).name), ok = (r.settled || {})[r.lp], rem = Math.abs(accOwe(r, r.lp)), pd = partSum(r, r.lp);
    const st = ok || rem < .01 ? '已還清' : pd ? `已先還 ${money(pd)}，還欠 ${money(rem)}` : '未還款';
    return `<button class="acR card" data-r="${r.id}"><span class="acI loan">💰</span><span class="acM"><b>${bw ? `跟${nm}借錢` : `借給${nm}`}${r.note ? `<em>${esc(String(r.note).split('\n')[0])}</em>` : ''}</b>${meta(tags(r.acct, r.fund))}</span><span class="acV ${bw ? 'pos' : 'neg'}">${bw ? '+' : '-'}${money(r.amt)}</span><span class="acLns"><span class="acLn ${ok || rem < .01 ? 'ok' : bw ? 'neg' : 'wait'}">${bw ? `我欠${nm} ${money(r.amt)}` : `${nm}欠我 ${money(r.amt)}`}，${st}</span></span></button>`; }
  if (r.type === 'loss') return `<button class="acR card" data-r="${r.id}"><span class="acI loss">💸</span><span class="acM"><b>金額遺失${r.note ? `<em>${esc(String(r.note).split('\n')[0])}</em>` : ''}</b>${meta(tags(r.acct, r.fund))}</span><span class="acV neg">-${money(r.amt)}</span></button>`;
  if (r.type === 'tr') { const nl = String(r.note || '').split('\n'), ext = '外部' + (r.via ? `（${r.via}）` : '');
    return `<button class="acR card" data-r="${r.id}"><span class="acI tr ${c.k || ''}">${r.settle ? '🤝' : c.svg || '🔄'}</span><span class="acM"><b>${esc(nl[0] || c.n)}</b>${meta((r.acct ? acctTxt(r.acct) : ext) + ' → ' + (r.to ? acctTxt(r.to) : ext), +r.fee ? `<span>手續費 ${money(r.fee)}</span>` : '')}${nl.length > 1 ? `<span class="acNoteL">${esc(nl.slice(1).join('\n'))}</span>` : ''}</span><span class="acV ${r.settle && r.to ? 'pos' : ''}">${money(r.amt)}</span></button>`; }
  if (isPool(r)) { const T = poolTotal(r), adv = poolAdv(r), ln = (T > +r.amt ? `總額 ${money(T)}，我出 ${money(r.amt)}` : `我出 ${money(r.amt)}`) + (adv ? `（先付整筆，收回 ${money(adv)}）` : '');
    return `<button class="acR card" data-r="${r.id}"><span class="acI">${esc(c.i)}</span><span class="acM"><b>${esc(r.payee || c.n)}<em>合資・${esc(c.n)}</em></b>${meta(tags(r.acct, r.fund))}</span><span class="acV neg">-${money(r.amt)}</span><span class="acLns"><span class="acLn pool">👛 ${ln}</span></span></button>`; }
  /* 分帳：兩行說明（第一行誰墊款、誰消費多少；第二行欠款和還款狀態：未還款＝紅／橘、已還款＝綠） */
  const ST = r.settled || {}, owe = sp.length && payer !== me, mine = accMine(r), payShare = ((r.split || []).find(x => x.p === payer) || {}).amt || 0;
  let lines = '';
  if (sp.length && r.type === 'out') {
    if (owe) { const nm = esc(aWho(payer).name), ok = ST[payer];
      lines = `<span class="acLn">${nm}先墊款 ${money(r.amt)}${payShare ? `，${nm}消費 ${money(payShare)}` : ''}</span><span class="acLn ${ok ? 'ok' : 'neg'}">我的消費 ${money(mine)}，我欠${nm} ${money(-accOwe(r, payer))}，${ok ? '已還款' : '未還款'}</span>`; }
    else lines = `<span class="acLn">我先墊款 ${money(r.amt)}，我的消費 ${money(mine)}</span>` + sp.map(x => `<span class="acLn ${ST[x.p] ? 'ok' : 'wait'}">${esc(aWho(x.p).name)}欠我 ${money(x.amt)}，${ST[x.p] ? '已還款' : '未還款'}</span>`).join('');
  }
  const big = sp.length && r.type === 'out' ? (owe ? mine : r.amt) : r.amt;   /* 我先付：顯示我付出去的總額；別人先付：顯示我那份 */
  return `<button class="acR card" data-r="${r.id}"><span class="acI">${esc(c.i)}</span><span class="acM"><b>${esc(r.payee || c.n)}${r.payee ? `<em>${esc(c.n)}</em>` : ''}</b>${meta(owe ? aWho(payer).name + ' 墊付' : tags(r.acct, r.fund))}</span>
    <span class="acV ${r.type === 'in' ? 'pos' : 'neg'}">${r.type === 'in' ? '+' : '-'}${money(big)}</span>${lines ? `<span class="acLns">${lines}</span>` : ''}</button>`;
}
/* 點常用紀錄：一律先打開「記一筆」讓你確認內容（金額有設就帶入），按儲存才記下 */
/* ---------- 常用紀錄提醒：時間到在通知欄跳出、連續震動五次、不響鈴 ----------
   t.rm = {on, k: 'mon' 每月固定日期 | 'after' 記帳後隔一段時間 | 'auto' 自動算, d: 幾號(0=月底), n, u: 'm' 月 | 'd' 天, hm: '09:00',
           wk: 5|6|0（到期後挑週五／六／日，''=不調整）, pre: {on, hm}（那週一先預告）, chk: {on, hm}（當天晚上還沒記帳就追問）} */
const RM_K = {mon: ['📅', '每月固定日期'], after: ['⏳', '記帳後隔一段時間'], auto: ['🤖', '自動算日期']};
const RM_WD = {5: '週五', 6: '週六', 0: '週日'};
function tplRecs(t) { const ty = t.type || 'out'; if (!t.payee && !t.cat && ty !== 'tr') return [];
  return DB.acc.recs.filter(r => !r.partOf && (r.type || 'out') === ty && (!t.payee || r.payee === t.payee) && (!t.cat || r.cat === t.cat) && (ty !== 'tr' || (r.acct === t.acct && r.to === t.to))).map(r => r.d).filter(Boolean).sort(); }
function rmAuto(t) { const D = [...new Set(tplRecs(t))]; if (D.length < 2) return {n: 0, cnt: D.length, last: D[D.length - 1] || ''};
  const L = D.slice(-7), gaps = []; for (let i = 1; i < L.length; i++) gaps.push((ymdDate(L[i]) - ymdDate(L[i - 1])) / 864e5);
  return {n: Math.max(1, Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length)), cnt: D.length, last: D[D.length - 1]}; }
const rmDays = (y, m) => new Date(y, m + 1, 0).getDate();
const rmAt = (d, hm) => { const [H, Mi] = String(hm || '09:00').split(':').map(Number); return new Date(d.getFullYear(), d.getMonth(), d.getDate(), H || 0, Mi || 0, 0, 0); };
const rmDay0 = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const rmWkOn = m => m.k !== 'mon' && m.wk !== '' && m.wk != null && RM_WD[m.wk] != null;
/* 算出下一個「到期日」：已經記過就往下一期；今天到期但今天的提醒（含晚上追問）都過了也往下一期 */
function rmPlan(t, now = new Date()) { const m = t.rm || {}, today = rmDay0(now), last = (m.k === 'mon' ? '' : rmAuto(t).last);
  const lastD = last ? ymdDate(last) : null, au = rmAuto(t), mon = m.k === 'after' && m.u === 'm', n = m.k === 'auto' ? (au.n || 30) : Math.max(1, +m.n || 1);
  let step, base;
  if (m.k === 'mon') { const pick = (y, mo) => new Date(y, mo, !m.d || m.d > rmDays(y, mo) ? rmDays(y, mo) : m.d); let y = today.getFullYear(), mo = today.getMonth();
    base = pick(y, mo); step = d => { mo++; return pick(y, mo); }; }
  else { const add = d => { if (mon) { const x = new Date(d.getFullYear(), d.getMonth() + n, 1); x.setDate(Math.min(d.getDate(), rmDays(x.getFullYear(), x.getMonth()))); return x; } const x = new Date(d); x.setDate(x.getDate() + n); return x; };
    let cur = add(lastD || today); base = cur; step = () => { cur = add(cur); return cur; }; }
  const shift = d => { if (!rmWkOn(m)) return d; const x = new Date(d), w = +m.wk; while (x.getDay() !== w) x.setDate(x.getDate() + 1); return x; };
  const doneOn = d => tplRecs(t).some(k => k >= ymd(d));   /* 到期日當天或之後已經記過 */
  let due = shift(base), g = 0;
  const lastT = d => Math.max(rmAt(d, m.hm).getTime(), m.chk && m.chk.on !== false ? rmAt(d, m.chk.hm || '22:30').getTime() : 0);
  while (g++ < 400 && (due < today || lastT(due) <= now.getTime() || (m.k === 'mon' && doneOn(due) && ymd(due) <= ymd(today)))) due = shift(step(due));
  const pre = rmWkOn(m) && m.pre && m.pre.on ? (() => { const x = new Date(due); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return ymd(x) === ymd(due) ? null : rmAt(x, m.pre.hm || '08:00'); })() : null;
  return {due, at: rmAt(due, m.hm), pre: pre && pre > now ? pre : null, chk: m.chk && m.chk.on !== false ? rmAt(due, m.chk.hm || '22:30') : null,
    rep: m.k === 'mon' ? {k: 'm', d: m.d || 0} : Object.assign(mon ? {k: 'M', n} : {k: 'd', n}, rmWkOn(m) ? {wd: +m.wk} : {})}; }
const rmNext = (t, now) => rmPlan(t, now);
function rmDesc(t) { const m = t.rm; if (!m || !m.on) return ''; const hm = m.hm || '09:00', wk = rmWkOn(m) ? `的${RM_WD[m.wk]}` : '';
  if (m.k === 'mon') return `每月 ${m.d ? m.d + ' 號' : '月底'} ${hm}`;
  if (m.k === 'after') return `記帳後 ${m.n || 1} ${m.u === 'm' ? '個月' : '天'}${wk} ${hm}`;
  const au = rmAuto(t); return `自動・${au.n ? '約每 ' + au.n + ' 天' : '先用每 30 天'}${wk} ${hm}`; }
const rmWhen = d => `${d.getMonth() + 1}/${d.getDate()}（${MWD[d.getDay()]}）${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const rmMD = d => `${MWD[d.getDay()] === '日' ? '週日' : '週' + MWD[d.getDay()]}（${d.getMonth() + 1}/${d.getDate()}）`;
/* 一個常用紀錄的通知：當天「今天記得」、那週一「這週末要做」、當天晚上「有沒有繳費或消費」 */
function rmItems(t, now = new Date()) { const P = rmPlan(t, now), name = t.name || t.payee || '常用紀錄', what = [t.payee && t.payee !== name ? t.payee : '', +t.amt ? money(t.amt) : ''].filter(Boolean).join(' '), m = t.rm, out = [];
  const chkTxt = P.chk ? `晚上 ${m.chk.hm || '22:30'} 還沒記帳會再提醒你。` : '';
  if (P.at > now) out.push({id: t.id, at: P.at.getTime(), rep: P.rep, open: 'tpln:' + t.id, title: `📌 今天記得：${name}`, text: `今天要「${name}」${what ? '（' + what + '）' : ''}。完成後記得記帳。${chkTxt}`});
  if (P.pre) out.push({id: t.id + '_pre', at: P.pre.getTime(), open: 'tpln:' + t.id, title: `🗓️ 這週末要做：${name}`, text: `${rmMD(P.due)}記得「${name}」${what ? '（' + what + '）' : ''}，先排好時間喔。`});
  if (P.chk && P.chk > now) out.push({id: t.id + '_chk', at: P.chk.getTime(), open: 'tplr:' + t.id, title: `❓ 今天有繳費或消費嗎？`, text: `「${name}」今天還沒記帳。有付款的話點這裡記一筆，確認金額後儲存。`});
  return out; }
let rmLast = '';
function remindSync() { if (!(IS_APP && NB.remindSet) || !DB.acc) return; const L = (DB.acc.tpls || []).filter(t => t.rm && t.rm.on).flatMap(t => rmItems(t)).concat(payRmItems(), planRmItems()), j = JSON.stringify(L.map(x => [x.id, x.at, x.title, x.text]));
  if (j === rmLast) return; rmLast = j; try { NB.remindSet(JSON.stringify(L)); } catch (e) {} }
function remindEdit(t) { return new Promise(res => {
  const m = Object.assign({on: true, k: 'after', d: new Date().getDate(), n: 1, u: 'm', hm: '09:00', wk: '', pre: {on: true, hm: '08:00'}, chk: {on: true, hm: '22:30'}}, JSON.parse(JSON.stringify(t.rm || {})));
  m.pre = Object.assign({on: true, hm: '08:00'}, m.pre || {}); m.chk = Object.assign({on: true, hm: '22:30'}, m.chk || {});
  const sh = sheet({title: '🔔 常用紀錄提醒', full: true, foot: '<button class="btn" data-a="test">🔔 試發一次</button><button class="btn pri" data-a="ok">確定</button>', onClose() { res(null); }});
  const tog = (a, on, txt, sub) => `<button class="rmTog ${on ? 'on' : ''}" data-tg="${a}"><span class="rmCk">${on ? '✓' : ''}</span><span class="grow"><b>${txt}</b><small>${sub}</small></span></button>`;
  const draw = () => { const T = Object.assign({}, t, {rm: m}), au = rmAuto(T), P = m.on ? rmPlan(T) : null, app = IS_APP && NB.remindSet, name = esc(t.name || '常用紀錄');
    sh.body.innerHTML = `<div class="small muted" style="margin:-.2rem 0 .7rem">到期當天跳出「<b>今天記得：${name}</b>」（短震動、不響鈴），晚上沒記帳會再問一次。</div>
      <div class="acType"><button data-on="0" class="${m.on ? '' : 'on'}">🔕 不提醒</button><button data-on="1" class="${m.on ? 'on' : ''}">🔔 提醒</button></div>
      ${m.on ? `<div class="lbl">什麼時候提醒</div><div class="rmK">${Object.entries(RM_K).map(([k, [i, n]]) => `<button data-k="${k}" class="${m.k === k ? 'on' : ''}"><i>${i}</i><span>${n}</span></button>`).join('')}</div>
      ${m.k === 'mon' ? `<div class="lbl">每個月幾號</div><div class="rmDays">${Array.from({length: 31}, (_, i) => i + 1).concat([0]).map(d => `<button data-d="${d}" class="${(m.d || 0) === d ? 'on' : ''}">${d || '月底'}</button>`).join('')}</div><div class="small muted rmNote">沒有 29～31 號的月份，會在那個月的最後一天提醒。</div>`
      : m.k === 'after' ? `<div class="lbl">上次記這筆之後，隔多久提醒</div><div class="rmAfter"><button data-a="nMinus">－</button><input id="rmN" type="number" inputmode="numeric" min="1" max="365" value="${m.n || 1}"><button data-a="nPlus">＋</button><div class="acType"><button data-u="m" class="${m.u === 'm' ? 'on' : ''}">個月</button><button data-u="d" class="${m.u !== 'm' ? 'on' : ''}">天</button></div></div>
        <div class="rmQuick">${[[1, 'm', '1 個月'], [14, 'd', '2 週'], [2, 'm', '2 個月'], [3, 'm', '3 個月']].map(([n, u, l]) => `<button data-qn="${n}" data-qu="${u}" class="${+m.n === n && m.u === u ? 'on' : ''}">${l}</button>`).join('')}</div>
        <div class="small muted rmNote">${au.last ? `最近一次記這筆：${au.last.replace(/-/g, '/')}` : '還沒有記過這筆，先從今天開始算'}</div>`
      : `<div class="rmAuto card"><b>${au.n ? `平均約每 ${au.n} 天記一次` : '紀錄還不夠，先用每 30 天'}</b><small>${au.cnt ? `找到 ${au.cnt} 筆一樣的紀錄（同店家・同分類）${au.last ? '，最近一次 ' + au.last.replace(/-/g, '/') : ''}` : '還沒有一樣的紀錄'}。之後每記一次，日期會自動重新計算。</small></div>`}
      ${m.k !== 'mon' ? `<div class="lbl">到期後改在週末提醒</div><div class="rmWk">${[['', '不調整'], [5, '週五'], [6, '週六'], [0, '週日']].map(([v, l]) => `<button data-wk="${v}" class="${String(m.wk) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>
        <div class="small muted rmNote">${rmWkOn(m) ? `到期後的第一個${RM_WD[m.wk]}才提醒。` : '到期當天就提醒。'}</div>` : ''}
      <div class="lbl">提醒時間</div><button class="btn block rmTime" data-a="time">🕒 當天 ${esc(m.hm || '09:00')}</button>
      <div class="lbl">其他提醒</div>
      ${rmWkOn(m) ? tog('pre', m.pre.on, '🗓️ 那週的星期一先預告', `「這週末要做：${name}」`) + (m.pre.on ? `<button class="btn block rmTime sub" data-a="preT">🕒 星期一 ${esc(m.pre.hm)}</button>` : '') : ''}
      ${tog('chk', m.chk.on, '❓ 當天晚上還沒記帳就追問', '「今天有繳費或消費嗎？」點通知直接記一筆')}${m.chk.on ? `<button class="btn block rmTime sub" data-a="chkT">🕒 當天晚上 ${esc(m.chk.hm)}</button>` : ''}
      <div class="rmNext card">${P ? `${P.pre ? `<div><small>🗓️ 週一預告</small><b>${rmWhen(P.pre)}</b></div>` : ''}<div><small>📌 今天記得</small><b>${rmWhen(P.at)}</b></div>${P.chk ? `<div><small>❓ 晚上追問</small><b>${rmWhen(P.chk)}</b></div>` : ''}` : '<div><small>下一次提醒</small><b>—</b></div>'}</div>
      ${!app ? '<div class="small muted rmNote">⚠️ 通知只有在日日帳本 App 裡才會跳出。</div>' : `${NB.notifOk && !NB.notifOk() ? '<button class="btn block rmPerm" data-a="perm">⚠️ 還沒允許通知，點這裡允許</button>' : ''}${NB.remindExact && !NB.remindExact() ? '<button class="btn block rmPerm" data-a="exact">⏰ 允許「鬧鐘與提醒」，讓提醒準時跳出</button><div class="small muted rmNote">沒有允許的話，手機省電時提醒可能晚幾分鐘。</div>' : ''}`}` : ''}`; };
  const readN = () => { const i = $('#rmN', sh.body); if (i) m.n = Math.min(365, Math.max(1, Math.round(+i.value || 1))); };
  draw();
  sh.body.addEventListener('change', e => { if (e.target.id === 'rmN') { readN(); draw(); } });
  sh.body.addEventListener('click', async e => { const b = e.target.closest('button'); if (!b) return; buzz(8); const d = b.dataset; readN();
    if (d.on != null) m.on = d.on === '1'; else if (d.k) m.k = d.k; else if (d.d != null) m.d = +d.d; else if (d.u) m.u = d.u; else if (d.qn) { m.n = +d.qn; m.u = d.qu; }
    else if (d.wk != null) m.wk = d.wk === '' ? '' : +d.wk; else if (d.tg) m[d.tg].on = !m[d.tg].on;
    else if (d.a === 'nMinus') m.n = Math.max(1, (+m.n || 1) - 1); else if (d.a === 'nPlus') m.n = Math.min(365, (+m.n || 1) + 1);
    else if (d.a === 'time') { const v = await timePick(m.hm); if (v) m.hm = v; } else if (d.a === 'preT') { const v = await timePick(m.pre.hm); if (v) m.pre.hm = v; } else if (d.a === 'chkT') { const v = await timePick(m.chk.hm); if (v) m.chk.hm = v; }
    else if (d.a === 'perm') { NB.notifAsk(); setTimeout(draw, 1500); return; } else if (d.a === 'exact') { NB.remindExactAsk(); return; }
    draw(); });
  document.addEventListener('visibilitychange', function f() { if (sh.closed) { document.removeEventListener('visibilitychange', f); return; } if (!document.hidden) draw(); });
  sh.foot.onclick = e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(10); readN();
    if (b.dataset.a === 'test') { if (!(IS_APP && NB.remindTest)) { toast('通知只有在 App 裡才會跳出'); return; } if (NB.notifOk && !NB.notifOk()) { NB.notifAsk(); return; }
      const T = Object.assign({}, t, {rm: Object.assign({}, m, {on: true})}), far = new Date(Date.now() - 864e5 * 400), L = rmItems(T, far); const x = L.find(y => y.id === t.id) || L[0]; if (x) NB.remindTest(JSON.stringify(Object.assign({}, x, {id: t.id + '_test'}))); toast('已送出一則測試通知（五次短震動）'); return; }
    res(m.on ? JSON.parse(JSON.stringify(m)) : {off: true}); sh.close(); };
}); }
/* 常用紀錄不記時間：明細上的時間在真的記帳時才帶入當下時間 */
const nowHM = () => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
/* 常用紀錄只帶「內容」：還款、結清、發票號碼、附件、里程這些是那一次的事，不能跟著複製到新的一筆 */
const TPL_ONCE = ['settled', 'part', 'partOf', 'settle', 'xfer', 'inv', 'src', 'imgs', 'files', 'items', 'auto', 'ins'];
function tplNoTime(t) { TPL_ONCE.forEach(k => delete t[k]); if (t.car) { delete t.car.odo; delete t.car.L; delete t.car.Lm; } if (t.bill) delete t.bill.time; if (t.note) t.note = t.note.replace(/^(🏪 [^\n]*?)\s+\d{1,2}:\d{2}[ \t]*$/m, '$1'); return t; }
function tplWithTime(t, hm) { if (t.bill) t.bill.time = hm; if (t.note) t.note = t.note.replace(/^(🏪 [^\n]*?)(\s+\d{1,2}:\d{2})?[ \t]*$/m, `$1 ${hm}`); return t; }
async function useTpl(t) {
  const pre = tplWithTime(tplNoTime(JSON.parse(JSON.stringify(t))), nowHM()); delete pre.id; if (pre.car) { const c = carGet(pre.car.id); if (c) pre.car.odo = +c.odo || ''; else delete pre.car; } delete pre.name; delete pre.rm; if (!(+pre.amt > 0)) { pre.amt = 0; pre.split = (pre.split || []).map(x => ({p: x.p, amt: 0})); }
  await accEdit(null, pre);
}
function initAcc() {
  initAccMap(); $('#amCats').onclick = () => { buzz(12); showTab('Fav'); };
  S.inAcc = true; document.body.classList.add('mAcc');   /* 日日帳本和記帳・對帳已經合併成同一個畫面 */
  /* 記帳頁上方：＋記一筆（記一筆／上傳明細）、🍱 記日常（記一餐／購物清單）、記帳／日常／分析切換 */
  document.addEventListener('click', e => { const h = e.target.closest('[data-h],.accVw [data-v]'); if (!h || !h.closest('.accHd')) return; buzz(12);
    if (h.dataset.v) { showTab(h.dataset.v); return; }
    if (h.dataset.h === 'new') accNewMenu(); else if (h.dataset.h === 'daily') dailyMenu(); });
  /* 記帳上鎖時：記帳、資產、分析、地圖的畫面蓋住，點一下就跳出解鎖 */
  document.addEventListener('click', e => { if (!document.body.classList.contains('accLocked') || AccLock.open()) return; const pg = e.target.closest('.page[id^="pgAcc"]'); if (!pg) return; e.preventDefault(); e.stopPropagation(); AccLock.gate(); }, true);
  $('#accFind').onclick = () => { buzz(10); accSearch(); };
  $('#accToday').onclick = () => { buzz(10); const d = new Date(); Acc.ym = [d.getFullYear(), d.getMonth()]; Acc.day = ymd(d); renderAcc(); };
  $('#accSettle').onclick = () => { buzz(10); accPickSettle(); };
  $('#accTr').onclick = () => { buzz(10); accEdit(null, {type: 'tr'}); };
  $('#accBody').addEventListener('click', async e => { const t = e.target.closest('[data-a],[data-d],[data-r],[data-settle],[data-tpl],[data-plan]'); if (!t) return; buzz(8);
    if (t.dataset.plan) { planView(t.dataset.plan); return; }
    if (t.dataset.a === 'planAll') { planList(); return; }
    if (t.dataset.d) { Acc.day = Acc.day === t.dataset.d ? null : t.dataset.d; renderAcc(); return; }
    if (t.dataset.r) { const r = DB.acc.recs.find(x => x.id === t.dataset.r); if (r) accEdit(r); return; }
    if (t.dataset.settle) { accSettle(t.dataset.settle); return; }
    if (t.dataset.tpl) { const tp = DB.acc.tpls.find(x => x.id === t.dataset.tpl); if (tp) useTpl(tp); return; }
    const a = t.dataset.a, [Y, Mo] = Acc.ym;
    if (a === 'pm' || a === 'nm') { const d = new Date(Y, Mo + (a === 'pm' ? -1 : 1), 1); Acc.ym = [d.getFullYear(), d.getMonth()]; Acc.day = null; renderAcc(); }
    else if (a === 'ymY' || a === 'ymM') { const r = await ymPick(Y, Mo, a === 'ymY' ? 'y' : 'm'); if (r) { Acc.ym = r; Acc.day = null; renderAcc(); } }
    else if (a === 'allDays') { Acc.day = null; renderAcc(); }
    else if (a === 'settleLog') accSettleLog(); else if (a === 'settleHist') accSettleHist(); else if (a === 'tpls') tplList(); else if (a === 'prules') { prMigrate(); prList(); } else if (a === 'outBk') accOutBreak(); else if (a === 'inBk') accInBreak(); });
  $('#accABody').addEventListener('click', accAssetClick); $('#accEye').onclick = () => { buzz(15); Acc.showAmt = !Acc.showAmt; renderAccAsset(); };
  $('#accSBody').addEventListener('click', accStatClick);
}

/* ---------- 類別選擇（母分類 → 子分類） ---------- */
function catPickerHtml(type, cur, openP) {
  const L = DB.acc.cats[type], f = catFind(type, cur), P = L.find(p => p.id === openP) || f.p || L[0];
  return `<div class="acPar">${L.map(p => `<button data-par="${p.id}" class="${P && p.id === P.id ? 'on' : ''}"><i>${esc(p.i)}</i>${esc(p.n)}</button>`).join('')}<button data-a="parMng" class="mng">新增・編輯</button></div>
    <div class="acCats">${P ? (P.subs || []).map(c => `<button data-cat="${c.id}" class="${c.id === cur ? 'on' : ''}"><i>${esc(c.i || P.i)}</i><span>${esc(c.n)}</span></button>`).join('') + `<button data-a="catMng" data-p="${P.id}" class="mng"><i>⚙️</i><span>新增・編輯</span></button>` : ''}</div>`;
}
const emojiSplit = s => { const m = String(s).trim().match(/^(\p{Extended_Pictographic}️?(?:‍\p{Extended_Pictographic}️?)*)\s*(.+)$/u); return m ? [m[1], m[2].trim()] : ['', String(s).trim()]; };


/* ---------- 共用：⚙️ 新增・編輯 清單（點一個編輯、按住 ☰ 拖曳排序、下方新增） ---------- */
function listManage(o) { return new Promise(res => {
  const sh = sheet({title: o.title, full: true, foot: `${o.top ? `<button class="btn" data-a="top">${o.topLabel}</button>` : ''}<button class="btn pri" data-a="add">${o.addLabel || '＋ 新增'}</button>`, onClose() { res(); }});
  const draw = () => { const L = o.items(); sh.body.innerHTML = `<div class="small muted" style="margin:-.2rem 0 .7rem">${o.tip || '點一個可以改名稱、換圖示或刪除；按住 ☰ 拖曳排序。'}</div><div class="lmL">${L.map((x, i) => `<div class="lmR" data-i="${i}"><span class="grip"></span><span class="lmI">${o.icon(x)}</span><b class="grow">${esc(o.name(x))}${o.sub && o.sub(x) ? `<small>${esc(o.sub(x))}</small>` : ''}</b>${o.onMove ? `<button class="btn sm lmMv" data-mv="${i}">📂 搬移</button>` : ''}<button class="btn sm" data-e="${i}">✎ 編輯</button></div>`).join('') || '<div class="empty">還沒有項目</div>'}</div>`;
    if (o.onSort) sortable($('.lmL', sh.body), {item: '.lmR', handle: '.grip', scroller: sh.body, onSort(f, t) { o.onSort(f, t); draw(); }}); };
  draw();
  sh.body.addEventListener('click', async e => { const mv = e.target.closest('[data-mv]'); if (mv) { buzz(8); const x = o.items()[+mv.dataset.mv]; if (x) { await o.onMove(x); if (!sh.closed) draw(); } return; }
    const b = e.target.closest('[data-e]') || e.target.closest('.lmR'); if (!b || e.target.closest('.grip')) return; buzz(8); const i = +(b.dataset.e != null ? b.dataset.e : b.dataset.i), x = o.items()[i]; if (x) { await o.onEdit(x); if (!sh.closed) draw(); } });
  sh.foot.onclick = async e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(10); if (b.dataset.a === 'top') await o.top(); else await o.onAdd(); if (!sh.closed) draw(); }; }); }
/* 某個母分類的子分類（早餐、午餐…） */
function catSubManage(type, pid) { const L = DB.acc.cats[type], P = L.find(p => p.id === pid); if (!P) return Promise.resolve();
  return listManage({title: `${P.i} ${P.n}・新增・編輯`, items: () => P.subs = P.subs || [], icon: x => esc(x.i || P.i), name: x => x.n,
    onEdit: async x => { const v = await nameIcon('編輯子分類', x, {del: true, move: `目前在「${P.n}」`}); if (!v) return; if (v.move) { await catSubMove(type, x); return; } if (v.del) { if (!await ask(`刪除「${x.n}」？已經記的帳不會刪除。`, '刪除', true)) return; P.subs.splice(P.subs.indexOf(x), 1); } else Object.assign(x, {n: v.n.slice(0, 10), i: v.i}); saveAcc(); },
    onMove: x => catSubMove(type, x), tip: '點名稱可改或刪；<b>📂</b> 搬移；拖 ☰ 排序。',
    onAdd: async () => { const v = await nameIcon(`在「${P.n}」新增子分類`, {n: '', i: P.i}); if (!v) return; P.subs.push({id: 'c' + uid(), n: v.n.slice(0, 10), i: v.i}); saveAcc(); },
    onSort: (f, t) => { moveItem(P.subs, f, t); saveAcc(); },
    top: async () => { const v = await nameIcon('編輯母分類', P); if (!v) return; Object.assign(P, {n: v.n.slice(0, 10), i: v.i}); saveAcc(); }, topLabel: `✎ 改「${P.n}」本身`, addLabel: '＋ 新增子分類'}); }
/* 子分類搬到同一種（支出／收入）的其他母分類；id 不變，所以已經記的帳、常用紀錄都會跟著過去 */
function catSubMove(type, x) { return new Promise(res => { const L = DB.acc.cats[type], from = L.find(p => (p.subs || []).includes(x)); if (!from) { res(false); return; }
  const others = L.filter(p => p !== from); if (!others.length) { toast('只有一個母分類，先新增一個母分類'); res(false); return; }
  const n = DB.acc.recs.filter(r => r.cat === x.id).length + DB.acc.tpls.filter(t => t.cat === x.id).length;
  const sh = sheet({title: `📂 把「${x.n}」搬到…`, full: true, foot: '<button class="btn" data-a="newP">＋ 新的母分類</button>', onClose() { res(false); }});
  sh.body.innerHTML = `<div class="mvFrom card"><span class="mvI">${esc(x.i || from.i)}</span><span class="grow"><b>${esc(x.n)}</b><small>目前在「${esc(from.i)} ${esc(from.n)}」${n ? `・${n} 筆紀錄會一起搬過去` : ''}</small></span></div><div class="lbl">搬到哪個母分類</div>
    <div class="mvL">${others.map(p => `<button data-to="${p.id}"><span class="mvI">${esc(p.i)}</span><span class="grow"><b>${esc(p.n)}</b><small>${(p.subs || []).length} 個子分類${(p.subs || []).length ? '：' + esc((p.subs || []).slice(0, 3).map(s => s.n).join('、')) : ''}</small></span><span class="chev">›</span></button>`).join('')}</div>`;
  const go = to => { from.subs.splice(from.subs.indexOf(x), 1); (to.subs = to.subs || []).push(x); saveAcc(); toast(`✅「${x.n}」已搬到「${to.n}」`); res(true); sh.close(); };
  sh.body.onclick = e => { const b = e.target.closest('[data-to]'); if (!b) return; buzz(10); go(L.find(p => p.id === b.dataset.to)); };
  sh.foot.onclick = async () => { buzz(10); const v = await nameIcon('新增母分類', {n: '', i: '📁'}); if (!v) return; const p = {id: 'p' + uid(), n: v.n.slice(0, 10), i: v.i, subs: []}; L.push(p); go(p); };
}); }
/* 母分類（吃喝、購物…／工作、投資…） */
function catParManage(type) { const L = DB.acc.cats[type];
  return listManage({title: (type === 'out' ? '📂 支出' : '💰 收入') + '母分類・新增・編輯', items: () => L, icon: p => esc(p.i), name: p => p.n, sub: p => (p.subs || []).length + ' 個子分類：' + (p.subs || []).slice(0, 4).map(x => x.n).join('、'),
    onEdit: async p => { const v = await nameIcon('編輯母分類', p, {del: true}); if (!v) return; if (v.del) { if (L.length <= 1) { toast('至少要留一個'); return; } if (!await ask(`刪除「${p.n}」和它的子分類？已經記的帳不會刪除。`, '刪除', true)) return; L.splice(L.indexOf(p), 1); } else Object.assign(p, {n: v.n.slice(0, 10), i: v.i}); saveAcc(); },
    onAdd: async () => { const v = await nameIcon('新增母分類', {n: '', i: '📁'}); if (!v) return; L.push({id: 'p' + uid(), n: v.n.slice(0, 10), i: v.i, subs: []}); saveAcc(); }, addLabel: '＋ 新增母分類',
    onSort: (f, t) => { moveItem(L, f, t); saveAcc(); }, top: () => new Promise(r => editCatTree(type, r)), topLabel: '🌳 整個分類樹'}); }
/* 某一種帳戶（現金、銀行、信用卡、儲值、行動支付） */
function acctKindManage(kind) { const sub = a => a.kind === 'pay' ? (a.fund ? '扣款：' + (accAcct(a.fund) || {}).n : '⚠️ 還沒設定扣款帳戶') : '餘額 ' + money(acctBal(a));
  return listManage({title: `${AK[kind][1]} ${AK[kind][0]}・新增・編輯`, items: () => DB.acc.accts.filter(a => a.kind === kind), icon: a => aIco(a), name: a => a.n, sub,
    tip: '點一個可以改名稱、圖示、餘額或刪除；按住 ☰ 拖曳排序。', onEdit: a => new Promise(r => editAcct(a, r)), onAdd: () => newAcct(kind), addLabel: `＋ 新增${AK[kind][0]}`,
    onSort: (f, t) => { const L = DB.acc.accts.filter(a => a.kind === kind), A = L[f], B = L[t], ia = DB.acc.accts.indexOf(A), ib = DB.acc.accts.indexOf(B); DB.acc.accts.splice(ia, 1); DB.acc.accts.splice(DB.acc.accts.indexOf(B) + (f < t ? 1 : 0), 0, A); saveAcc(); }}); }
/* 對方怎麼付（LINE Pay、銀行轉帳…）也可以自己改 */
const settleVia = () => DB.acc.via = DB.acc.via || SETTLE_VIA.slice();
function viaManage() { return listManage({title: '💳 付款方式・新增・編輯', items: () => settleVia().map(n => ({n})), icon: () => '💳', name: x => x.n, tip: '還款時的付款方式；點名稱改或刪，拖 ☰ 排序。',
  onEdit: async x => { const L = settleVia(), i = L.indexOf(x.n), v = await askText('付款方式名稱（清空＝刪除）', x.n); if (v == null) return; if (!v.trim()) L.splice(i, 1); else L[i] = v.trim().slice(0, 12); saveAcc(); },
  onAdd: async () => { const v = ((await askText('新增付款方式', '')) || '').trim(); if (v) { settleVia().push(v.slice(0, 12)); saveAcc(); } }, onSort: (f, t) => { moveItem(settleVia(), f, t); saveAcc(); }}); }

/* ---------- 帳戶選擇（種類 → 哪一個） ---------- */
function acctPickerHtml(cur, key, fund) {
  const a = accAcct(cur), kind = (a && a.kind) || (acctPickerHtml.k || {})[key] || 'cash', L = DB.acc.accts.filter(x => x.kind === kind);
  const fk = key === 'to' ? 'fund2' : 'fund', F = a && a.kind === 'pay' ? (fund || a.fund || '') : '';
  return `<div class="dkSeg acKind">${Object.entries(AK).map(([k, [n, i]]) => `<button data-kind="${k}" data-key="${key}" class="${k === kind ? 'on' : ''}"><span>${i}</span><b>${n}</b></button>`).join('')}</div>
    <div class="acAccts">${L.map(x => `<button data-acct="${x.id}" data-key="${key}" class="${x.id === cur ? 'on' : ''}">${aIco(x)}<span class="acN ${[...x.n].length > 7 ? 'lg' : ''}">${esc(x.n)}</span></button>`).join('')}<button data-a="acctMng" data-kind="${kind}" data-key="${key}" class="add">新增・編輯</button></div>
    ${a && a.kind === 'pay' ? `<div class="acFund"><small>實際從哪裡扣款</small><div class="acAccts">${DB.acc.accts.filter(x => x.kind === 'bank' || x.kind === 'card' || x.kind === 'stored').map(x => `<button data-fund="${x.id}" data-fk="${fk}" class="${x.id === F ? 'on' : ''}">${aIco(x)}<span class="acN ${[...x.n].length > 7 ? 'lg' : ''}">${esc(x.n)}</span></button>`).join('') || '<span class="muted small">先新增銀行、信用卡或儲值帳戶</span>'}</div></div>` : ''}`;
}
acctPickerHtml.k = {};
function newAcct(kind) {
  return new Promise(res => { let done = false; const P = (ACCT_PRESET[kind] || []).filter(([n]) => !DB.acc.accts.some(x => x.n === n)), sh = sheet({title: `新增${AK[kind][0]}`, full: true, onClose() { if (!done) res(null); }});
    sh.body.innerHTML = `<button class="btn block" data-a="custom" style="margin-bottom:.8rem">✏️ 自己輸入名稱和圖示</button>${P.length ? `<div class="lbl">常見的${AK[kind][0]}</div><div class="acPre">${P.map(([n, t, c, c2, fg], i) => `<button data-i="${i}">${c ? monoHtml(mono(t, c, c2, fg)) : t}<span>${esc(n)}</span></button>`).join('')}</div>` : ''}
      <div class="small muted" style="margin-top:.7rem">${kind === 'pay' ? '行動支付沒有餘額，是付款方式；新增後請設定它綁定哪個銀行、信用卡或儲值帳戶，記帳時會從那個帳戶扣款。' : kind === 'stored' ? '儲值帳戶（悠遊卡、一卡通、POYA Pay…）有自己的餘額，可以用「轉帳」從銀行儲值。' : '選好之後可以在資產頁點帳戶換圖示。'}</div>`;
    const add = a => { DB.acc.accts.push(a); saveAcc(); done = true; sh.close(); res(a); };
    sh.body.onclick = async e => { const t = e.target.closest('button'); if (!t) return; buzz(8);
      if (t.dataset.i != null) { const [n, tt, c, c2, fg] = P[+t.dataset.i]; add({id: 'a' + uid(), n, i: c ? mono(tt, c, c2, fg) : tt, kind, bal0: 0}); return; }
      if (t.dataset.a === 'custom') { const v = await nameIcon(`新增${AK[kind][0]}`, {n: '', i: AK[kind][1]}, {lib: 'fin', ph: {cash: '例如：錢包', bank: '例如：玉山銀行', card: '例如：CUBE 卡', stored: '例如：悠遊卡', pay: '例如：LINE Pay'}[kind]}); if (v) add({id: 'a' + uid(), n: v.n, i: v.i, kind, bal0: 0}); } }; });
}

/* ---------- 商家／對象 ---------- */
/* ---------- 商家／對象：和收藏的店家整合成同一份清單 ----------
   分類 = 收藏分類（早餐、午餐、量販店…，和購物分帳共用）＋ 只用在記帳的分類（生活繳費：台電、台水…）
   payee = {id, n, g: 分類 id, cat: 記帳類別}；放在收藏分類裡的名稱也會出現在購物分帳的「選擇店家」 */
const payGroups = () => { const A = DB.acc; A.pcats = A.pcats || []; A.gord = A.gord || [];
  const L = DB.cats.map(c => ({id: c.id, name: c.name, icon: c.icon, color: c.color, shop: 1})).concat(A.pcats.map(c => Object.assign({shop: 0}, c)));
  const ix = id => { const i = A.gord.indexOf(id); return i < 0 ? 1e4 + L.findIndex(x => x.id === id) : i; }; return L.sort((x, y) => ix(x.id) - ix(y.id)); };
const isShopG = g => DB.cats.some(c => c.id === g);
const autoCat = (gname, type = 'out') => { let id = ''; (DB.acc.cats[type] || []).forEach(P => (P.subs || []).forEach(sc => { if (!id && sc.n === gname) id = sc.id; })); return id; };
/* 舊的商家名稱（沒有分類）：同名的收藏地點就跟著它，其他依記帳母分類建一個「只用在記帳」的分類 */
function payMigrate() { const A = DB.acc; A.pcats = A.pcats || []; A.iord = A.iord || {}; let ch = 0;
  A.payees.forEach(py => { if (py.g !== undefined) return; const P = (DB.places || []).find(x => x.name === py.n); if (P) { py.g = P.cat || ''; py.dupe = 1; ch++; return; }
    const f = catFind('out', py.cat).p ? catFind('out', py.cat) : catFind('in', py.cat), sameC = f.s && DB.cats.find(c => c.name === f.s.n); if (sameC) { py.g = sameC.id; ch++; return; } const nm = f.p ? f.p.n + (f.p.n === '生活' ? '繳費' : '') : '其他';
    let g = A.pcats.find(x => x.name === nm); if (!g) { g = {id: 'g' + uid(), name: nm, icon: f.p ? f.p.i : '🏷️', color: '#8a6a4a'}; A.pcats.push(g); } py.g = g.id; ch++; });
  const n0 = A.payees.length; A.payees = A.payees.filter(py => !py.dupe); if (ch || A.payees.length !== n0) saveAcc(); }
/* 某個分類裡的所有項目（收藏地點＋自訂名稱），依自訂順序 */
function payItems(g, hit) { const A = DB.acc, ord = (A.iord || {})[g || '_'] || [];
  const seenN = new Set(), pl = (DB.places || []).filter(p => (g ? p.cat === g || (p.cats2 || []).includes(g) : !DB.cats.some(c => c.id === p.cat)) && (!hit || hit(p.name))).filter(p => { if (seenN.has(p.name)) return false; seenN.add(p.name); return true; }).map(p => ({k: 'p:' + p.id, n: p.name, pl: p}));
  const py = A.payees.filter(x => ((x.g || '') === (g || '') || (g && (x.g2 || []).includes(g))) && (!hit || hit(x.n)) && !pl.some(z => z.n === x.n)).map(x => ({k: 'y:' + x.id, n: x.n, py: x}));
  const all = pl.concat(py), ix = it => { const i = ord.indexOf(it.k); return i < 0 ? 1e4 + all.indexOf(it) : i; }; return all.sort((x, y) => ix(x) - ix(y)); }
function payGroupSort(ids) { const A = DB.acc; A.gord = ids.slice(); const order = ids.map(id => DB.cats.find(c => c.id === id)).filter(Boolean), pos = DB.cats.map((c, i) => order.includes(c) ? i : -1).filter(i => i >= 0); pos.forEach((p, i) => { DB.cats[p] = order[i]; }); saveCats(); saveAcc(); }
function payItemSort(g, keys) { const A = DB.acc; A.iord = A.iord || {}; A.iord[g || '_'] = keys.slice(); saveAcc();
  const pids = keys.filter(k => k[0] === 'p').map(k => k.slice(2)), pos = DB.places.map((x, i) => pids.includes(x.id) ? i : -1).filter(i => i >= 0), objs = pids.map(id => DB.places.find(x => x.id === id)); pos.forEach((p, i) => { DB.places[p] = objs[i]; });
  DB.places.forEach((p, i) => { if (p.ord !== i) { p.ord = i; savePlace(p); } }); }
function payListHtml(q, cur, sub, only) {
  const hit = q ? n => n.toLowerCase().includes(q) : null, F0 = S.pyFold = S.pyFold || {}, F = only && !q ? {} : F0, G = payGroups().concat([{id: '', name: '未分類', icon: '📍', color: '#7d6c57', shop: 1}]).filter(g => !only || q || g.id === only).map(g => Object.assign(g, {L: payItems(g.id, hit)})).filter(g => g.L.length || (!q && g.id));   /* only：先選了類別（早餐），只顯示同名分類裡的店家 */
  const allFold = G.length && G.every(g => F[g.id || '_']);
  return {G, html: (G.length && !q && !only ? `<div class="pyTop"><span class="small muted grow">按住 ☰ 拖曳分類、按住名稱拖曳排序</span><button class="btn sm" data-a="foldAll">${allFold ? '⊞ 全部展開' : '⊟ 全部收合'}</button></div>` : '')
    + `<div class="pyCats">${G.map(g => { const k = g.id || '_', shut = !q && F[k]; return `<div class="pyCat ${shut ? 'shut' : ''}" data-g="${k}"><button class="pyCH" data-fold="${k}" style="--c:${g.color}">${q || !g.id || only ? '' : '<span class="grip"></span>'}<span>${esc(g.icon)}</span><b>${esc(g.name)}</b>${g.shop ? '' : '<span class="pyOnly">只用在記帳</span>'}${sub && g.id && !g.shop ? `<span class="pyEd" data-gedit="${g.id}">✎</span>` : ''}<em>${g.L.length}</em></button>${shut ? '' : `<div class="acPyG pyS">${g.L.map(it => `<button class="acPy ${it.n === cur ? 'on' : ''}" data-k="${it.k}">${esc(it.n)}${storeLoc(it.n) ? '<i class="pyLoc" title="已連結地圖">📍</i>' : ''}${sub && it.py ? '<i>✎</i>' : ''}</button>`).join('')}${g.L.length ? '' : `<button class="acPy new" data-addg="${g.id}">＋ 在這裡新增名稱</button>`}</div>`}</div>`; }).join('')}</div>`
    + (G.length ? '' : '<div class="empty">還沒有名稱，按「＋ 新增名稱」建立</div>')};
}
function payBindSort(root, scroller, redraw) {
  sortable(root, {item: '.acPy[data-k]', scope: '.pyS', axis: 'grid', scroller, onSort(f, t, scope) { const keys = $$('.acPy', scope).map(e => e.dataset.k), mv = keys.splice(f, 1)[0]; keys.splice(t, 0, mv); const g = scope.closest('.pyCat').dataset.g; payItemSort(g === '_' ? '' : g, keys); redraw(); }});
  const CW = $('.pyCats', root); if (CW) sortable(CW, {item: '.pyCat', handle: '.grip', handleOnly: true, scroller, onSort(f, t) { const ids = $$('.pyCat', CW).map(e => e.dataset.g).filter(x => x !== '_'), mv = ids.splice(f, 1)[0]; ids.splice(t, 0, mv); payGroupSort(ids); redraw(); }});
}
function payFold(t, root, redraw) { const F = S.pyFold = S.pyFold || {};
  if (t.dataset.fold) { F[t.dataset.fold] = F[t.dataset.fold] ? 0 : 1; saveS(); redraw(); return true; }
  if (t.dataset.a === 'foldAll') { const ks = $$('.pyCat', root).map(e => e.dataset.g), all = ks.every(k => F[k]); ks.forEach(k => { F[k] = all ? 0 : 1; }); saveS(); redraw(); return true; } return false; }
const payFromKey = (k, type) => { if (k[0] === 'p') { const P = DB.places.find(x => x.id === k.slice(2)); if (!P) return null; const gn = (DB.cats.find(c => c.id === P.cat) || {}).name || ''; return {n: P.name, cat: autoCat(gn, type), place: P.id}; } return DB.acc.payees.find(x => x.id === k.slice(2)) || null; };
function pickPayee(type, cur, cat) {
  payMigrate();
  /* 先選了類別（例如早餐）：只列出放在「早餐」分類的店家，按「顯示全部」可以看全部 */
  const OG = payGroupForCat(type, cat), ogOk = OG && payItems(OG.id).length;
  return new Promise(res => { let done = false, q = '', only = ogOk ? OG.id : ''; const sh = sheet({title: '🏪 商家／對象', full: true, onClose() { if (!done) res(undefined); }});
    sh.body.innerHTML = `<div class="searchBox" style="margin-bottom:.6rem"><input id="pyQ" type="search" placeholder="搜尋或直接輸入新名稱"></div><div class="pyBtns"><button class="btn sm" data-a="new">＋ 新增</button><button class="btn sm" data-a="none">不填</button><button class="btn sm" data-a="mng">⚙️ 管理</button><button class="btn sm" data-a="foldAll" id="pyFA">⊟ 收合</button></div><div id="pyL" class="pyPick"></div>`;
    const draw = () => { const r = payListHtml(q, cur, false, only); $('#pyL', sh.body).innerHTML = `${ogOk && !q ? `<div class="pyOnlyBar ${only ? 'on' : ''}"><span class="grow">${only ? `${esc(OG.icon)} 只顯示「<b>${esc(OG.name)}</b>」分類的店家` : '顯示全部分類的店家'}</span><button class="btn sm" data-a="onlyTog">${only ? '顯示全部' : `只看${esc(OG.name)}`}</button></div>` : ''}<div class="pyW">${q && !r.G.some(g => g.L.some(it => it.n.toLowerCase() === q)) ? `<button class="acPy new" data-add="1">＋ 新增「${esc($('#pyQ', sh.body).value.trim())}」</button>` : ''}${r.html}</div>`; if (!q && !only) payBindSort($('.pyW', sh.body), sh.body, draw); const F = S.pyFold || {}, fa = $('#pyFA', sh.body), all = r.G.length && r.G.every(g => F[g.id || '_']); fa.textContent = all ? '⊞ 展開' : '⊟ 收合'; fa.style.visibility = q || !r.G.length || only ? 'hidden' : ''; };
    draw(); $('#pyQ', sh.body).oninput = e => { q = e.target.value.trim().toLowerCase(); draw(); };
    const fin = v => { done = true; sh.close(); res(v); };
    sh.body.addEventListener('click', async e => { const t = e.target.closest('button'); if (!t) return; buzz(8);
      if (t.dataset.a === 'onlyTog') { only = only ? '' : OG.id; draw(); $('#pyL', sh.body).scrollTop = 0; return; }
      if (!only && payFold(t, sh.body, draw)) return;
      if (t.dataset.k) { const v = payFromKey(t.dataset.k, type); if (v) fin(v); return; }
      if (t.dataset.a === 'none') { fin(null); return; }
      if (t.dataset.a === 'mng') { await managePayees(); draw(); return; }
      if (t.dataset.addg) { const py = await editPayee(type, {n: '', g: t.dataset.addg}); if (py) fin(py); else draw(); return; }
      if (t.dataset.add || t.dataset.a === 'new') { const py = await editPayee(type, {n: t.dataset.add ? $('#pyQ', sh.body).value.trim() : ''}); if (py) fin(py); } }); });
}
/* 新分類：可以選要不要也放進收藏分類（購物分帳的店家會用到） */
async function newPayGroup() {
  const v = await nameIcon('新增分類', {n: '', i: '🏷️'}, {ph: '例如：早午餐、生活繳費', extra: `<button class="ckRow on" data-a="shopck" id="pyShopCk"><span class="acCk"></span>也當成收藏地點的分類（購物分帳選店家時看得到）</button><div class="small muted">像台電、台水這種只在記帳用的，就把勾勾拿掉。</div>`, read: b => ({shop: $('#pyShopCk', b).classList.contains('on')})});
  if (!v) return null;
  if (v.shop) { const c = {id: 'c' + uid(), name: v.n, icon: v.i, color: CAT_COLORS.find(x => !DB.cats.some(y => y.color.toLowerCase() === x.toLowerCase())) || CAT_COLORS[DB.cats.length % CAT_COLORS.length]}; DB.cats.push(c); saveCats(); return c.id; }
  const g = {id: 'g' + uid(), name: v.n, icon: v.i, color: '#8a6a4a'}; (DB.acc.pcats = DB.acc.pcats || []).push(g); saveAcc(); return g.id;
}
/* 只用在記帳的分類：改名、換圖示、刪除（裡面的名稱移到「未分類」） */
async function editPayGroup(id) { const A = DB.acc, g = (A.pcats || []).find(x => x.id === id); if (!g) return;
  const v = await nameIcon('編輯分類', {n: g.name, i: g.icon}, {del: true}); if (!v) return;
  if (v.del) { const n = A.payees.filter(x => x.g === id).length; if (!await ask(n ? `刪除分類「${g.name}」？裡面的 ${n} 個名稱會移到「未分類」。` : `刪除分類「${g.name}」？`, '刪除', true)) return;
    A.payees.forEach(x => { if (x.g === id) x.g = ''; }); A.pcats = A.pcats.filter(x => x !== g); A.gord = (A.gord || []).filter(x => x !== id); saveAcc(); toast('已刪除分類'); return; }
  g.name = v.n; g.icon = v.i; saveAcc(); }
document.addEventListener('click', e => { const t = e.target.closest('#pyShopCk'); if (t) { buzz(8); t.classList.toggle('on'); } }, true);
function editPayee(type, p0) {
  return new Promise(res => { const isNew = !p0.id, p = Object.assign({id: 'y' + uid(), n: '', cat: '', g: undefined}, p0); let ty = type, openP = '', done = false;
    if (p.g === undefined) { const G = payGroups(); p.g = (G.find(g => !g.shop) || G[0] || {}).id || ''; }
    const sh = sheet({title: isNew ? '新增商家／對象' : '編輯商家／對象', full: true, foot: `${isNew ? '' : '<button class="btn danger" data-a="del" style="flex:0 0 auto">刪除</button>'}<button class="btn pri" data-a="ok">儲存</button>`, onClose() { if (!done) res(null); }});
    const draw = () => { const G = payGroups(), gs = isShopG(p.g);
      const lc = p.n ? storeLoc(p.n) : null;
      sh.body.innerHTML = `<div class="field"><label>名稱</label><input id="pyN" value="${esc(p.n)}" placeholder="例如：台灣電力公司、好鄰居超市"></div>
        <div class="pyLocR card"><span class="grow">${lc ? `📍 <b>已連結地圖</b><small>${esc(lc.addr || '')}${lc.fav ? '・日日帳本地圖收藏' : ''}</small>` : '📌 <b>還沒有地圖位置</b><small>釘選後會出現在記帳的「地圖」分頁</small>'}</span>${lc && lc.fav ? '' : `<button class="btn sm" data-a="pin">📍 ${lc ? '更改' : '釘選'}</button>`}</div>
        <div class="lbl">放在哪個分類</div><div class="pgPick">${G.map(g => `<button data-g="${g.id}" class="${g.id === p.g ? 'on' : ''}" style="--c:${g.color}">${esc(g.icon)} ${esc(g.name)}${g.shop ? '' : '<small>記帳</small>'}</button>`).join('')}<button data-a="newG" class="add">＋ 新分類</button></div>
        <div class="lbl">也放在這些分類<small class="muted">（可以多選，選商家時這些分類裡也看得到）</small></div><div class="pgPick">${G.filter(g => g.id !== p.g).map(g => `<button data-g2="${g.id}" class="${(p.g2 || []).includes(g.id) ? 'on' : ''}" style="--c:${g.color}">${esc(g.icon)} ${esc(g.name)}${g.shop ? '' : '<small>記帳</small>'}</button>`).join('')}</div>
        <div class="small muted" style="margin:-.2rem 0 .8rem">${gs ? '🛒 這個分類是收藏地點的分類，購物分帳「選擇店家」時也看得到這個名稱。' : '📒 只用在記帳，不會出現在購物分帳。'}</div>
        <div class="lbl">記帳時自動帶入的類別</div><div class="acType"><button data-ty="out" class="${ty === 'out' ? 'on' : ''}">支出</button><button data-ty="in" class="${ty === 'in' ? 'on' : ''}">收入</button></div>${catPickerHtml(ty, p.cat, openP)}`; };
    draw();
    sh.body.addEventListener('click', async e => { const t = e.target.closest('button'); if (!t) return; buzz(8); p.n = $('#pyN', sh.body).value.trim();
      if (t.dataset.g2) { const L2 = p.g2 = (p.g2 || []).slice(), i = L2.indexOf(t.dataset.g2); if (i >= 0) L2.splice(i, 1); else L2.push(t.dataset.g2); if (!L2.length) delete p.g2; draw(); }
      else if (t.dataset.g != null) { p.g = t.dataset.g; if (p.g2) { p.g2 = p.g2.filter(x => x !== p.g); if (!p.g2.length) delete p.g2; } if (!p.cat) { const gn = (payGroups().find(g => g.id === p.g) || {}).name; p.cat = autoCat(gn, ty) || p.cat; } draw(); }
      else if (t.dataset.a === 'newG') { const id = await newPayGroup(); if (id) { p.g = id; draw(); } }
      else if (t.dataset.a === 'pin') { if (!p.n) { toast('請先輸入名稱'); return; } if (await accPinStore(p.n)) draw(); }
      else if (t.dataset.ty) { ty = t.dataset.ty; openP = ''; draw(); } else if (t.dataset.par) { openP = t.dataset.par; draw(); } else if (t.dataset.cat) { p.cat = t.dataset.cat; draw(); } });
    sh.foot.onclick = async e => { const b = e.target.closest('[data-a]'); if (!b) return; p.n = $('#pyN', sh.body).value.trim();
      if (b.dataset.a === 'del') { if (!await ask(`刪除「${p.n}」？`, '刪除', true)) return; DB.acc.payees = DB.acc.payees.filter(x => x.id !== p.id); saveAcc(); done = true; sh.close(); res(null); return; }
      if (!p.n) { toast('請輸入名稱'); return; } const i = DB.acc.payees.findIndex(x => x.id === p.id), oldN = i >= 0 ? DB.acc.payees[i].n : ''; if (i >= 0) DB.acc.payees[i] = p; else DB.acc.payees.push(p); saveAcc(); done = true; sh.close();
      if (oldN && oldN !== p.n && !isShopG(p.g) && (DB.acc.pcats || []).some(c => c.id === p.g)) { DB.acc.recs.forEach(r => { if (r.payee === oldN) r.payee = p.n; }); DB.acc.tpls.forEach(t => { if (t.payee === oldN) t.payee = p.n; }); (DB.acc.prules || []).forEach(x => { if (x.payee === oldN) x.payee = p.n; }); if (DB.acc.locs && DB.acc.locs[oldN]) { DB.acc.locs[p.n] = DB.acc.locs[oldN]; delete DB.acc.locs[oldN]; } saveAcc(); }
      else if (oldN && oldN !== p.n) { const newN = p.n; p.n = oldN; await renameStoreAsk(oldN, newN); p.n = newN; saveAcc(); }
      res(p); }; });
}
/* ---------- 記一筆／編輯 ---------- */
/* ---------- 備註統一：括號用英文字型 ( )、全形空白換成一般空白、油品寫數字（九五→95） ---------- */
const noteNorm = s => noteParen(String(s || '')).replace(/　/g, ' ').replace(/九([二五八])(?=\s*(無鉛|汽油|號))/g, (m, d) => ({二: '92', 五: '95', 八: '98'})[d]);
/* ---------- 還款明細：這次結算的所有紀錄，點一筆可以看當天的記帳（只能看）；確認無誤後鎖住，要改先到對帳紀錄取消確認 ---------- */
const recLockSt = r => r && DB.acc.settles.find(st => st.ok && st.recs.includes(r.id)) || null;
function settleOf(r) { return r && r.settle ? DB.acc.settles.find(st => st.id === r.settle) || null : null; }
function settleView(tr) { return new Promise(res => { const st = settleOf(tr); if (!st) { res(null); return; }
  const sh = sheet({title: '🤝 還款明細', full: true, foot: ' ', onClose() { res(null); }});
  const draw = () => { const u = aWho(st.p), R = st.recs.map(id => DB.acc.recs.find(x => x.id === id)).filter(Boolean).sort((a, b) => (a.d + (a.t || '')).localeCompare(b.d + (b.t || ''))), T = st.amt, inn = T >= 0, me = aWho(accMe());
    const acct = acctName(tr.to || tr.acct), dd = ymdDate(st.d), ds = `${st.d.replace(/-/g, '/')}（${MWD[dd.getDay()]}）`;
    sh.body.innerHTML = `<div class="svHero card ${inn ? 'in' : 'out'}"><span class="svAv">${esc(u.icon)}</span><div class="grow"><small>${inn ? `${esc(u.name)} 還給我` : `我還給 ${esc(u.name)}`}</small><b>${money(Math.abs(T))}</b><em>${st.ok ? '🔒 已確認無誤・內容已鎖住' : '尚未確認・還可以修改'}</em></div></div>
      <div class="svH"><b>這次結算的紀錄</b><small>${R.length} 筆・點一筆看當天的詳細內容</small></div>
      <div class="svL card">${R.map(r => { const c = accCat(r); return `<button class="svR" data-r="${r.id}"><span class="grow"><b>${mdW(r.d)} ${esc(r.payee || c.n)}</b><small>${esc(c.i)} ${esc(c.n)}・總額 ${money(r.amt)}</small></span><b class="${inn ? 'pos' : 'neg'}">${money(Math.abs(stAmt(st, r)))}</b><span class="chev">›</span></button>`; }).join('') || '<div class="empty">這批的紀錄已經刪除</div>'}</div>
      <div class="svSum card">${st.ok ? `<div><span>結算日期</span><b>${ds}${tr.t ? ' ' + esc(tr.t) : ''}</b></div>` : `<div><span>結算日期</span><button class="svEd" data-ed="d">📅 ${ds}</button></div><div><span>時間</span><button class="svEd" data-ed="t">🕒 ${esc(tr.t || '—')}</button></div>`}<div><span>誰付給誰</span><b class="svFlow">${inn ? `${esc(u.icon)} ${esc(u.name)}<i>→</i>${esc(me.icon)} 我` : `${esc(me.icon)} 我<i>→</i>${esc(u.icon)} ${esc(u.name)}`}</b></div>${acct ? `<div><span>${inn ? '收到哪個帳戶' : '從哪個帳戶付'}</span><b>${esc(acct)}</b></div>` : ''}${tr.via ? `<div><span>付款方式</span><b>${esc(tr.via)}</b></div>` : ''}<div class="svTot"><span>合計</span><b class="${inn ? 'pos' : 'neg'}">${money(Math.abs(T))}</b></div></div>
      ${st.ok ? '<div class="svLock">🔒 這批已經確認無誤，紀錄只能看、不能修改。要修改請到「📜 對帳紀錄」按「取消確認」。</div>' : ''}`;
    sh.foot.innerHTML = `<button class="btn" data-a="log">📜 對帳紀錄</button>${st.ok ? '' : '<button class="btn pri" data-a="edit">✎ 編輯這筆還款</button>'}`; };
  draw();
  sh.body.onclick = async e => { const ed = e.target.closest('[data-ed]'); if (ed && !st.ok) { buzz(10); const T = DB.acc.recs.find(x => x.id === tr.id) || tr;
      if (ed.dataset.ed === 'd') { const v = await datePick(st.d); if (v && v !== st.d) { st.d = v; T.d = v; tr.d = v; const L = st.recs.map(id => DB.acc.recs.find(x => x.id === id)).filter(Boolean); if (T.note && /結算\)/.test(T.note)) T.note = settleNote(st, L); saveAcc(); renderAcc(); toast('✅ 已改成 ' + v.replace(/-/g, '/')); } }
      else { const v = await timePick(T.t || '12:00'); if (v) { T.t = v; tr.t = v; saveAcc(); renderAcc(); toast('✅ 已改成 ' + v); } }
      if (!sh.closed) draw(); return; }
    const b = e.target.closest('[data-r]'); if (!b) return; buzz(10); const r = DB.acc.recs.find(x => x.id === b.dataset.r); if (r) await recView(r); if (!sh.closed) draw(); };
  sh.foot.onclick = async e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(10);
    if (b.dataset.a === 'log') { sh.close(); accSettleLog(); return; }
    if (b.dataset.a === 'edit') { sh.close(); const r = DB.acc.recs.find(x => x.id === tr.id); if (r) await accEdit(r, null, {force: true}); renderAcc(); } };
}); }
/* ---------- 部分還款明細：只針對「一筆記帳」的分期還款，顯示原本欠多少、這次還多少、還欠多少，以及每一次的還款 ---------- */
function partView(tr) { return new Promise(res => { const po = tr.partOf || {}, r = DB.acc.recs.find(x => x.id === po.r); if (!r) { res(undefined); return; }
  const sh = sheet({title: '💵 部分還款明細', full: true, foot: ' ', onClose() { res(null); }});
  let cur = tr;
  const draw = () => { const p = po.p, u = aWho(p), me = aWho(accMe()), o0 = accOwe0(r, p), theyOwe = o0 > 0, L = ((r.part || {})[p] || []).slice().sort((a, b) => (a.d + a.id).localeCompare(b.d + b.id)), x = L.find(y => y.rec === cur.id) || {}, n = L.indexOf(x) + 1;
    const paidTo = L.slice(0, n).reduce((s, y) => s + (+y.amt || 0), 0), leftAfter = r2(Math.abs(o0) - paidTo), rem = Math.abs(accOwe(r, p)), all = partSum(r, p), pct = o0 ? Math.min(100, Math.round(all / Math.abs(o0) * 100)) : 0, prevPct = o0 ? Math.min(100, Math.round((paidTo - (+cur.amt || 0)) / Math.abs(o0) * 100)) : 0, thisPct = o0 ? Math.min(100 - prevPct, Math.round((+cur.amt || 0) / Math.abs(o0) * 100)) : 0;
    const c = accCat(r), lock = recLockSt(r) || (r.settled || {})[p], dd = ymdDate(cur.d), acct = acctName(cur.to || cur.acct);
    sh.body.innerHTML = `<div class="svHero card ${theyOwe ? 'in' : 'out'}"><span class="svAv">${esc(u.icon)}</span><div class="grow"><small>${theyOwe ? `${esc(u.name)} 還給我` : `我還給 ${esc(u.name)}`}${n ? `・第 ${n} 次` : ''}</small><span class="svAmtRow"><b>${money(cur.amt)}</b>${lock ? '' : '<button class="svAmtEd" data-amt="1" aria-label="修改金額">✎ 修改</button>'}</span><em>${leftAfter > .005 ? `這次還完還欠 ${money(leftAfter)}` : '這次還完就還清了 🎉'}</em></div></div>
      <div class="svH"><b>還的是哪一筆記帳</b><small>點一下看當天的詳細內容</small></div>
      <div class="svL card"><button class="svR" data-orig="1"><span class="rvCI sm">${esc(c.i)}</span><span class="grow"><b>${mdW(r.d)} ${esc(r.payee || c.n)}</b><small>${esc(c.n)}・總額 ${money(r.amt)}・${theyOwe ? `${esc(u.name)} 原本欠我` : `我原本欠 ${esc(u.name)}`} ${money(Math.abs(o0))}</small></span><span class="chev">›</span></button></div>
      <div class="svH"><b>還款進度</b><small>${rem > .005 ? `目前還欠 ${money(rem)}` : '已經全部還清 ✓'}</small></div>
      <div class="ppvBox card"><div class="ppvBar"><i class="prev" style="width:${prevPct}%"></i><i class="now" style="width:${thisPct}%"></i><i class="later" style="width:${Math.max(0, pct - prevPct - thisPct)}%"></i></div>
        <div class="ppvNums"><span><small>原本欠</small><b>${money(Math.abs(o0))}</b></span><span><small>已還</small><b class="pos">${money(all)}</b></span><span><small>還欠</small><b class="${rem > .005 ? 'neg' : 'pos'}">${rem > .005 ? money(rem) : '已還清'}</b></span></div>
        <div class="ppvL">${L.map((y, i) => `<button class="ppvR ${y.rec === cur.id ? 'on' : ''}" data-rec="${y.rec}"><span class="ppvN">${i + 1}</span><span class="grow"><b>${y.d.replace(/-/g, '/')}${y.rec === cur.id ? '<em>這次</em>' : ''}</b><small>${[acctName(y.acct), y.via].filter(Boolean).map(esc).join('・') || (theyOwe ? '對方還我' : '我還對方')}</small></span><b>${money(y.amt)}</b></button>`).join('')}</div></div>
      <div class="svSum card">${lock ? `<div><span>還款日期</span><b>${cur.d.replace(/-/g, '/')}（${MWD[dd.getDay()]}）${cur.t ? ' ' + esc(cur.t) : ''}</b></div>` : `<div><span>還款日期</span><button class="svEd" data-ed="d">📅 ${cur.d.replace(/-/g, '/')}（${MWD[dd.getDay()]}）</button></div><div><span>時間</span><button class="svEd" data-ed="t">🕒 ${esc(cur.t || '—')}</button></div>`}<div><span>誰付給誰</span><b class="svFlow">${theyOwe ? `${esc(u.icon)} ${esc(u.name)}<i>→</i>${esc(me.icon)} 我` : `${esc(me.icon)} 我<i>→</i>${esc(u.icon)} ${esc(u.name)}`}</b></div>${acct ? `<div><span>${theyOwe ? '收到哪個帳戶' : '從哪個帳戶付'}</span><b>${esc(acct)}</b></div>` : ''}${cur.via ? `<div><span>付款方式</span><b>${esc(cur.via)}</b></div>` : ''}<div class="svTot"><span>這次金額</span><b class="${theyOwe ? 'pos' : 'neg'}">${money(cur.amt)}</b></div></div>
      ${lock ? `<div class="svLock">🔒 原本那筆已經結清，部分還款只能看。要修改請到「📜 對帳紀錄」${recLockSt(r) ? '取消確認' : '改回未結清'}。</div>` : ''}`;
    sh.foot.innerHTML = lock ? '<button class="btn block" data-a="log">📜 對帳紀錄</button>' : '<button class="btn" data-a="orig">📒 原本那筆</button><button class="btn pri" data-a="mng">💵 管理部分還款</button>'; };
  draw();
  sh.body.onclick = async e => { if (e.target.closest('[data-amt]') && !recLockSt(r) && !(r.settled || {})[po.p]) { buzz(10); const x = ((r.part || {})[po.p] || []).find(y => y.rec === cur.id); if (x) await partAmtEdit(r, po.p, x); if (!sh.closed) draw(); return; }
    const ed = e.target.closest('[data-ed]'); if (ed && !recLockSt(r) && !(r.settled || {})[po.p]) { buzz(10); const x = ((r.part || {})[po.p] || []).find(y => y.rec === cur.id);
      if (ed.dataset.ed === 'd') { const v = await datePick(cur.d); if (v && v !== cur.d) { cur.d = v; if (x) x.d = v; saveAcc(); renderAcc(); toast('✅ 已改成 ' + v.replace(/-/g, '/')); } }
      else { const v = await timePick(cur.t || '12:00'); if (v) { cur.t = v; saveAcc(); renderAcc(); toast('✅ 已改成 ' + v); } }
      if (!sh.closed) draw(); return; }
    const b = e.target.closest('[data-orig],[data-rec]'); if (!b) return; buzz(10);
    if (b.dataset.orig) { await recView(r); if (!sh.closed) draw(); return; }
    const t = DB.acc.recs.find(y => y.id === b.dataset.rec); if (t) { cur = t; draw(); sh.body.scrollTop = 0; } };
  sh.foot.onclick = async e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(10);
    if (b.dataset.a === 'log') { sh.close(); accSettleLog(); return; }
    if (b.dataset.a === 'orig') { await recView(r); if (!sh.closed) draw(); return; }
    if (b.dataset.a === 'mng') { await partPay(r.id, po.p); if (!DB.acc.recs.some(y => y.id === cur.id)) { const L = ((r.part || {})[po.p] || []); const nx = L.length && DB.acc.recs.find(y => y.id === L[L.length - 1].rec); if (nx) cur = nx; else { sh.close(); return; } } if (!sh.closed) draw(); } };
}); }
/* 一筆記帳的詳細內容（只能看） */
function recView(r) { return new Promise(res => { const st = recLockSt(r), c = accCat(r), me = accMe();
  const sh = sheet({title: (st ? '🔒 ' : isPool(r) ? '👛 ' : '📒 ') + (isPool(r) ? '合資明細' : '記帳明細'), full: true, foot: st ? '<button class="btn block" data-a="log">📜 到對帳紀錄取消確認</button>' : '<button class="btn" data-a="close">關閉</button><button class="btn pri" data-a="edit">✎ 編輯</button>', onClose() { res(null); }});
  const dd = ymdDate(r.d), sp = (r.split || []).filter(x => +x.amt), tc = r.type === 'in' ? 'pos' : r.type === 'out' || r.type === 'loss' ? 'neg' : '';
  sh.body.innerHTML = `${st ? `<div class="svLock top">🔒 這筆已經在 ${st.d.replace(/-/g, '/')} 和 ${esc(aWho(st.p).name)} 結算並確認無誤，只能看、不能修改。</div>` : ''}
    <div class="rvHero card"><span class="rvCI">${esc(c.i)}</span><div class="grow"><b>${esc(r.payee || c.n)}</b><small>${esc(c.n)}・${r.d.replace(/-/g, '/')}（${MWD[dd.getDay()]}）${r.t ? ' ' + esc(r.t) : ''}</small></div><b class="rvAmt ${tc}">${money(r.amt)}</b></div>
    <div class="svSum card">${isPool(r) ? `<div><span>店家總金額</span><b>${+r.pool.total > 0 ? money(r.pool.total) : '沒有填'}</b></div><div><span>我出</span><b>${money(r.amt)}</b></div><div><span>誰結帳</span><b>${r.pool.mode === 'me' ? '我' : '別人'}</b></div>${poolAdv(r) ? `<div><span>大家的 ${money(poolAdv(r))} 收進</span><b>${esc(acctName(r.pool.into) || '—')}</b></div>` : ''}${(r.pool.mem || []).length ? `<div><span>一起合資</span><b>${esc(r.pool.mem.map(x => aWho(x.p).name + (+x.amt ? ' ' + money(+x.amt) : '')).join('、'))}</b></div>` : ''}` : ''}${r.type === 'tr' ? `<div><span>轉出</span><b>${esc(acctName(r.acct) || '外部')}</b></div><div><span>轉入</span><b>${esc(acctName(r.to) || '外部')}</b></div>` : `<div><span>${r.type === 'in' ? '收到哪個帳戶' : '付款帳戶'}</span><b>${esc(acctName(r.acct) || '—')}</b></div>`}${r.way ? `<div><span>消費方式</span><b>${esc(r.way)}</b></div>` : ''}${sp.length ? `<div><span>誰付的錢</span><b>${esc(aWho(r.payer || me).icon)} ${esc(aWho(r.payer || me).name)}</b></div>` : ''}${r.inv ? `<div><span>發票</span><b>${esc(r.inv)}</b></div>` : ''}</div>
    ${sp.length ? `<div class="svH"><b>分帳</b><small>${sp.length} 人</small></div><div class="svL card">${sp.map(x => `<div class="svR"><span class="grow"><b>${esc(aWho(x.p).icon)} ${esc(aWho(x.p).name)}</b></span><b>${money(x.amt)}</b></div>`).join('')}</div>` : ''}
    ${r.note ? `<div class="svH"><b>備註／消費明細</b></div><div class="rvNote card">${esc(noteNorm(r.note))}</div>` : ''}
    ${(r.imgs || []).length || (r.files || []).length ? `<div class="small muted" style="margin-top:.6rem">📎 ${(r.imgs || []).length + (r.files || []).length} 個圖片・檔案</div>` : ''}`;
  sh.foot.onclick = async e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(10);
    if (b.dataset.a === 'log') { while (sheets.length) sheets[sheets.length - 1].close(); accSettleLog(); return; }
    if (b.dataset.a === 'close') { sh.close(); return; }
    if (b.dataset.a === 'edit') { sh.close(); await accEdit(r, null, {force: true}); } };
}); }
/* ---------- v3.73 修復：v3.59～v3.72 儲存「支出」時分帳被清空、誰付的錢被改成自己的問題
   從異動紀錄（分帳：A 100、B 50 → 空）、這一餐的點餐內容、消費明細的品項找回原本的分帳 ---------- */
const SPLIT_BUG_T = Date.UTC(2026, 11, 6, 3, 20);
function accSplitRepair() { if (!DB.acc || DB.acc.fix373) return null; const me = accMe(), P = accPeople(), byName = n => (P.find(u => u.name === n) || {}).id, out = [];
  const log = DB.acc.log || [], tOf = r => { const t = parseInt(String(r.id).slice(1, 9), 36); return isFinite(t) ? t : 0; };
  const ok = (sp, r) => sp && sp.length && sp.some(x => x.p !== me) && Math.abs(sp.reduce((t, x) => t + x.amt, 0) - (+r.amt || 0)) <= Math.max(1, sp.length);
  DB.acc.recs.forEach(r => { if (r.type !== 'out' || r.pool || (r.split || []).length) return;
    const L = log.filter(e => e.id === r.id && e.t >= SPLIT_BUG_T); if (!(tOf(r) >= SPLIT_BUG_T || L.length)) return;
    let sp = null, payer = null, how = '';
    /* ① 異動紀錄 */
    for (let i = L.length - 1; i >= 0 && !sp; i--) { const ln = (L[i].L || []).find(x => /^分帳：.+ → （空）$/.test(x)); if (!ln) continue;
      const parts = ln.replace(/^分帳：/, '').replace(/ → （空）$/, '').split('、').map(x => { const m = x.match(/^(.+) (-?[\d.]+)$/); return m ? {p: byName(m[1]), amt: +m[2]} : null; });
      if (parts.every(x => x && x.p)) { sp = parts; how = '異動紀錄'; const pl = (L[i].L || []).find(x => /^誰付的錢：.+ → /.test(x)); if (pl) { const n = pl.replace(/^誰付的錢：/, '').split(' → ')[0]; if (byName(n)) payer = byName(n); } } }
    /* ② 這一餐的點餐內容 */
    if (!ok(sp, r) && r.src && r.src.meal) { let m = null; Object.values(DB.days || {}).forEach(A => (A || []).forEach(x => { if (x.id === r.src.meal) m = x; })); if (m && typeof mealBillObj === 'function') { const b = mealBillObj(m); if (b) { const x = billToAccRec(billOnly(b, r.src.inc || null), r.d); sp = x.split; how = '點餐內容'; } } }
    /* ③ 消費明細 */
    if (!ok(sp, r) && r.bill && (r.bill.items || []).some(x => (x.ppl || []).length)) { sp = billToAccRec(r.bill, r.d).split; how = '消費明細'; }
    if (!ok(sp, r) && (r.items || []).some(x => (x.ppl || []).length)) { const per = {}; r.items.forEach(x => { const ids = x.ppl && x.ppl.length ? x.ppl : [me]; ids.forEach(id => { per[id] = r2((per[id] || 0) + (+x.amt || 0) / ids.length); }); }); sp = Object.keys(per).map(p => ({p, amt: per[p]})); how = '品項'; }
    if (!ok(sp, r)) return;
    const diff = r2((+r.amt || 0) - sp.reduce((t, x) => t + x.amt, 0)); if (Math.abs(diff) >= .01) { const tg = sp.find(x => x.p === me) || sp[0]; tg.amt = r2(tg.amt + diff); }
    r.split = sp; if (payer) r.payer = payer; out.push({r, how}); });
  DB.acc.fix373 = 1; return out; }
function accSplitRepairShow(L) { if (!L || !L.length) return; const sh = sheet({title: '🛠️ 分帳已修復', full: true, foot: '<button class="btn pri block" data-a="ok">我知道了</button>'});
  sh.body.innerHTML = `<div class="svLock top">舊版儲存時分帳會被清掉，已找回下面 ${L.length} 筆，請確認金額。</div>
    <div class="svL card">${L.map(({r, how}) => `<button class="svR" data-r="${r.id}"><span class="grow"><b>${r.d.slice(5).replace('-', '/')} ${esc(r.payee || accCat(r).n)}</b><small>${esc(r.split.map(x => aWho(x.p).name + ' ' + money(x.amt)).join('、'))}・${r.payer && r.payer !== accMe() ? esc(aWho(r.payer).name) + ' 付的・' : ''}從${how}找回</small></span><b>${money(r.amt)}</b><span class="chev">›</span></button>`).join('')}</div>`;
  sh.body.onclick = async e => { const b = e.target.closest('[data-r]'); if (!b) return; buzz(10); const r = DB.acc.recs.find(x => x.id === b.dataset.r); if (r) await accEdit(r); };
  sh.foot.onclick = () => { buzz(10); sh.close(); }; }
function accEdit(r0, preset, opt = {}) { accMigVia();
  { const db = r0 && !opt.tpl && DB.acc.recs.find(x => x.id === r0.id); if (db && recLockSt(db)) return recView(db); }
  if (r0 && !opt.tpl && !opt.force && DB.acc.recs.includes(r0)) { if (r0.settle && settleOf(r0)) return settleView(r0); if (r0.partOf && DB.acc.recs.some(x => x.id === r0.partOf.r)) return partView(r0); if (recLockSt(r0)) return recView(r0); }
  return new Promise(res => {
    const isNew = !r0, me = accMe(), now = new Date(), TPL = !!opt.tpl;
    const r = JSON.parse(JSON.stringify(r0 || Object.assign({id: 'r' + uid(), d: Acc.day || ymd(now), t: String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0'), type: 'out', amt: 0, cat: '', acct: (DB.acc.accts[0] || {}).id || '', to: '', fee: 0, note: '', payee: '', payer: me, split: [], items: [], imgs: []}, preset || {})));
    if (!r.d) r.d = Acc.day || ymd(now); if (!r.t) r.t = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
    r.imgs = r.imgs || []; if (!r.cat && (r.type === 'out' || r.type === 'in')) r.cat = firstCat(r.type);
    let expr = r.amt ? String(r.amt) : '', openP = '', mode = (r.split || []).length && r.split.some((s, i, A) => Math.abs(s.amt - A[0].amt) > 0.011) ? 'custom' : 'even', saved = false;
    let catOn = !!r0 || !!(preset && preset.cat), wayOn = !!r.way;   /* 這次有沒有自己選過類別／消費方式（選商家時用來篩選） */
    let who = (r.split || []).map(s => s.p), custom = {}; (r.split || []).forEach(s => { custom[s.p] = s.amt; });
    const sh = sheet({title: TPL ? (isNew ? '⭐ 新增常用紀錄' : '⭐ 編輯常用紀錄') : r.pool && r.type === 'out' ? (isNew ? '👛 合資消費' : '👛 編輯合資消費') : isNew ? '📒 記一筆' : '📒 編輯記帳', full: true, foot: TPL ? `<div class="tplFoot ${isNew ? 'new' : ''}">${isNew ? '' : '<button class="btn danger" data-a="del">🗑 刪除</button><button class="btn" data-a="saveAs">＋ 另存常用</button>'}<button class="btn pri" data-a="ok">✓ ${isNew ? '儲存常用紀錄' : '儲存'}</button></div>` : `${isNew ? '' : '<button class="btn danger" data-a="del" style="flex:0 0 auto">刪除</button>'}<button class="btn" data-a="tpl" style="flex:0 0 auto">⭐ 存成常用</button><button class="btn pri" data-a="ok">儲存</button>`, onClose() { if (!saved) res(null); }});
    const evalX = e2 => { try { const s2 = String(e2).replace(/×/g, '*').replace(/÷/g, '/').replace(/[^\d.+\-*/]/g, '').replace(/[+\-*/.]+$/, ''); if (!s2) return 0; const v = Function('"use strict";return (' + s2 + ')')(); return isFinite(v) ? r2(v) : 0; } catch (e) { return 0; } };
    const calc = () => evalX(expr);
    const amtBox = (A, label) => `<div class="acAmt ${r.type}"><span class="acCur">${label}</span><b id="acA">${expr ? esc(expr) : '0'}</b>${/[+\-×÷]/.test(expr) ? `<small>= ${money(A)}</small>` : ''}</div>
        <div class="acKeys">${['AC', '⌫', '÷', '×', '7', '8', '9', '−', '4', '5', '6', '+', '1', '2', '3', '=', '00', '0', '.'].map(k => `<button data-k="${k}" class="${/[⌫+−×÷]|AC/.test(k) ? 'op' : k === '=' ? 'eq' : ''}">${k}</button>`).join('')}</div>`;
    const dateRow = () => `<div class="acRow2 ${TPL ? 'hide' : ''}"><button class="btn" data-a="date">📅 ${r.d.replace(/-/g, '/')}（${MWD[ymdDate(r.d).getDay()]}）</button><button class="btn" data-a="time">🕒 ${esc(r.t || '時間')}</button></div>`;
    const tplRows = () => TPL ? `<div class="field"><label>常用紀錄名稱</label><input id="acTn" value="${esc(r.name || '')}" placeholder="例如：房租、手機月租"></div><button class="btn block rmBtn ${r.rm && r.rm.on ? 'on' : ''}" data-a="rmEdit"><span>🔔</span><span class="grow"><b>${r.rm && r.rm.on ? '提醒：' + esc(rmDesc(r)) : '設定提醒（選填）'}</b><small>${r.rm && r.rm.on ? '下一次 ' + rmWhen(rmNext(r).at) : '到期跳通知提醒你記帳'}</small></span><span class="chev">›</span></button>` : '';
    const payeeSec = () => `<div class="lbl">商家／對象</div><button class="acPayee" data-a="payee">${r.payee ? `<b>${esc(r.payee)}</b>` : '<span class="muted">選擇店名或自訂名稱</span>'}<i>›</i></button>${r.payee && !isPcatPayee(r.payee) && r.type !== 'tr' ? (storeLoc(r.payee) ? `<div class="pyLocT on">📍 已連結地圖${storeLoc(r.payee).addr ? '・' + esc(storeLoc(r.payee).addr) : ''}</div>` : '<button class="pyLocT" data-a="pinP">📌 這個地點還沒有地圖位置，點這裡釘選</button>') : ''}`;
    const noteSec = () => { const tr = r.type === 'tr'; return `<div class="field" style="margin-top:.7rem"><label class="row" style="gap:.4rem"><span class="grow">${r.type === 'loan' ? '備註（例如：借錢原因、約定什麼時候還）' : '備註／消費明細'}</span></label>${tr || r.type === 'loan' ? '' : `<div class="acRow3"><button class="btn" data-a="billEd">${r.bill && (r.bill.items || []).length ? '編輯品項' : '輸入品項'}</button><button class="btn" data-a="upBill">上傳照片</button><button class="btn" data-a="accExp">匯出</button></div>`}<textarea id="acNote" rows="${Math.min(10, Math.max(3, String(r.note || '').split('\n').length + 1))}" placeholder="${r.type === 'loan' ? '例如：\n繳房租週轉，月底還' : '例如：\n鮮奶 ×2  $95\n雞蛋  $60'}">${esc(r.note || '')}</textarea></div>`; };
    const imgSec = () => `<div class="lbl">圖片・檔案</div><div class="acImgs">${r.imgs.map((id, i) => `<span class="acImg"><img data-img="${id}" data-i="${i}" alt=""><button data-rmimg="${i}" aria-label="移除">✕</button></span>`).join('')}${(r.files || []).map((f, i) => `<span class="acImg acFile k-${docKind(f)}"><button class="acFO" data-fopen="${i}" title="${esc(f.name)}" aria-label="${esc(f.name)}">${fileIcon(f)}</button><button data-rmfile="${i}" aria-label="移除">✕</button></span>`).join('')}<button class="acImgAdd" data-a="addImg">＋<small>加入</small></button></div>`;
    const itemSec = () => (r.items || []).length ? `<div class="lbl">品項明細</div><div class="acItems card">${r.items.map(x => `<div class="acIt"><span class="grow">${esc(x.n)}${x.o ? `<small class="ihO">${esc(x.o)}</small>` : ''}</span><small>${(x.ppl || []).map(p => esc(aWho(p).name)).join('、')}</small><b>${money(x.amt)}</b></div>`).join('')}</div>` : '';
    const loadImgs = () => $$('img[data-img]', sh.body).forEach(async im => { im.src = await imgURL(im.dataset.img); });
    /* ---- 合資消費畫面 ---- */
    const poolBanks = () => DB.acc.accts.filter(x => x.kind === 'cash' || x.kind === 'bank' || x.kind === 'stored');
    /* 其他人只剩一個沒填金額時，自動把剩下的帶給他；autoMem 裡的是自動帶的（別處一改就重算）。skip = 正在打字的那格，不幫他填 */
    const autoMem = new Set(); let poolTouched = false;   /* 打開舊紀錄時不自動改，動過金額或人才帶入 */
    const poolFill = skip => { if (!isPool(r)) return; const M = r.pool.mem || [], T = r2(+r.pool.total || 0), A = calc();
      M.forEach(m => { if (autoMem.has(m.p)) m.amt = ''; }); autoMem.clear();
      const empty = M.filter(m => m.amt === '' || m.amt == null), rest = r2(T - A - M.reduce((s, m) => s + (+m.amt || 0), 0));
      if (T > 0 && A > 0 && empty.length === 1 && empty[0].p !== skip && rest > 0.005) { empty[0].amt = rest; autoMem.add(empty[0].p); }
      $$('[data-pamt]', sh.body).forEach(i => { const m = M.find(x => x.p === i.dataset.pamt); if (!m) return; if (i.dataset.pamt !== skip) i.value = +m.amt ? m.amt : ''; i.classList.toggle('auto', autoMem.has(m.p)); }); };
    const poolInfo = () => { if (!isPool(r)) return; const A = calc(), T = +r.pool.total > 0 ? r2(+r.pool.total) : 0, mem = r.pool.mem || [], ms = r2(mem.reduce((s, m) => s + (+m.amt || 0), 0)), rest = r2(T - A);
      const i1 = $('#acPinfo', sh.body); if (i1) i1.innerHTML = !T ? '' : rest < -0.005 ? `<div class="blWarn">⚠️ 你出的比總金額多 ${money(-rest)}</div>` : `<div class="poolSum"><span>其他人出 <b>${money(rest)}</b></span><span>你出 <b>${T ? Math.round(A / T * 100) : 0}%</b></span></div>`;
      const i2 = $('#acMinfo', sh.body); if (i2) { const left = r2(rest - ms); const au = mem.find(m => autoMem.has(m.p));
        i2.innerHTML = au ? `<small class="good">✓ 剩下的 ${money(au.amt)} 自動帶給 ${esc(aWho(au.p).name)}</small>` : !mem.length || !ms ? '' : !T ? `<small class="muted">已填金額合計 ${money(ms)}</small>` : Math.abs(left) < 0.01 ? '<small class="good">✓ 其他人出的金額都分好了</small>' : left > 0 ? `<small class="muted">還有 ${money(left)} 沒有分配（不影響記帳）</small>` : `<small class="bad">⚠️ 其他人的金額加起來多了 ${money(-left)}</small>`; }
      const i3 = $('#acAdvT', sh.body); if (i3) i3.textContent = T && rest > 0.005 ? `大家的 ${money(rest)} 收進哪個帳戶` : '大家給的錢收進哪個帳戶';
      const i4 = $('[data-a="poolEven"]', sh.body); if (i4) { i4.hidden = !(T && A > 0 && rest > 0.005 && mem.length); i4.textContent = `扣掉我的，剩 ${money(Math.max(0, rest))} 平均分`; } };
    /* 點餐名單裡、記帳名單還沒有的人，也要能點選 */
    const poolExtra = () => [...new Set((r.items || []).flatMap(x => x.ppl || []).concat((r.pool.mem || []).map(m => m.p)).map(accPid))].filter(id => id && id !== me && id !== '_' && !accPeople().some(u => u.id === id)).map(id => Object.assign({}, aWho(id), {id}));
    const drawPool = () => { const A = calc(), P = r.pool, mine = P.mode === 'me', T = +P.total > 0 ? r2(+P.total) : 0, mem = P.mem || (P.mem = []), top = sh.body.scrollTop;
      sh.body.innerHTML = `<div class="poolSeg"><button data-pm="other" class="${mine ? '' : 'on'}"><b>🧾 別人結帳</b><small>我只拿出我的部分</small></button><button data-pm="me" class="${mine ? 'on' : ''}"><b>🙋 我去結帳</b><small>我先付整筆，再收錢</small></button></div>
        ${amtBox(A, '我出 NT$')}
        ${tplRows()}${dateRow()}
        <div class="field poolTot"><label>店家總金額 ${mine ? '<span class="req">必填</span>' : '<small class="muted">（選填）</small>'}</label><input id="acPt" inputmode="decimal" value="${T || ''}" placeholder="整筆多少錢"></div><div id="acPinfo"></div>
        <div class="acWay">${wayBox(r.way || (r.bill && r.bill.way) || '')}</div>
        <div class="lbl">類別</div>${catPickerHtml('out', r.cat, openP)}
        ${payeeSec()}
        <div class="lbl">${mine ? '用哪個帳戶結帳' : '我的錢從哪個帳戶出'}</div>${acctPickerHtml(r.acct, 'acct', r.fund)}
        ${mine ? `<div class="lbl" id="acAdvT"></div><div class="acAccts">${poolBanks().map(x => `<button data-into="${x.id}" class="${x.id === P.into ? 'on' : ''}">${aIco(x)}<span class="acN ${[...x.n].length > 7 ? 'lg' : ''}">${esc(x.n)}</span></button>`).join('') || '<span class="small muted">先到「資產」新增現金或銀行帳戶</span>'}</div>` : ''}
        <div class="acSplit poolMem card"><div class="acSH"><b>👥 一起合資的人</b><small>選填，不算欠款</small></div>
          <div class="whoRow pplGrid">${accPeople().filter(x => x.id !== me).concat(poolExtra()).map(u => `<button data-pmem="${u.id}" class="${mem.some(m => m.p === u.id) ? 'on' : ''}">${esc(u.icon)} ${esc(u.name)}</button>`).join('')}<button data-a="pplMng" class="mng">新增・編輯</button></div>
          ${mem.length ? `<div class="acShares">${mem.map(m => `<div class="acShR"><span>${esc(aWho(m.p).icon)} ${esc(aWho(m.p).name)}</span><input data-pamt="${m.p}" value="${+m.amt ? m.amt : ''}" inputmode="decimal" placeholder="金額（選填）"></div>`).join('')}</div><div id="acMinfo"></div><button class="btn sm block" data-a="poolEven" hidden></button>` : ''}
          <small class="muted poolTip">還沒拿到對方的錢？請改用「記一筆」的分帳。</small></div>
        ${noteSec()}
        ${accInvHtml(r)}
        ${imgSec()}
        ${itemSec()}
        <button class="btn block poolOff" data-a="poolOff">↩ 改回一般支出</button>`;
      if (poolTouched || autoMem.size) poolFill(); sh.body.scrollTop = top; poolInfo(); loadImgs(); };
    const shares = () => { const A = calc(); if (!who.length) return []; if (mode === 'custom') return who.map(p => ({p, amt: r2(+custom[p] || 0)}));
      const base = Math.floor(A / who.length * 100) / 100; let rest = r2(A - base * who.length); return who.map(p => { let v = base; if (rest > 0.001) { v = r2(v + 0.01); rest = r2(rest - 0.01); } return {p, amt: v}; }); };
    const planBtn = () => TPL || r.type !== 'out' || (r.payer && r.payer !== me) || (r.src && r.src.meal) || r.settle || r.xfer || Object.keys(r.settled || {}).length || Object.keys(r.part || {}).length ? '' : r.ins && planOf(r.ins) ? '<button class="btn block plBtn" data-a="planOpen">💳 分次付款的其中一次・看明細</button>' : '<button class="btn block plBtn" data-a="plan">💳 分次付款（訂金）</button>';
    const draw = () => { if (isPool(r)) return drawPool(); const A = calc(), sp = shares(), sumSp = r2(sp.reduce((s, x) => s + x.amt, 0)), payer = r.payer || me, top = sh.body.scrollTop, tr = r.type === 'tr';
      sh.body.innerHTML = `<div class="acType five"><button data-ty="out" class="${r.type === 'out' ? 'on' : ''}">支出</button><button data-ty="in" class="${r.type === 'in' ? 'on' : ''}">收入</button><button data-ty="tr" class="${tr ? 'on' : ''}">轉帳</button><button data-ty="loan" class="${r.type === 'loan' ? 'on' : ''}">借款</button><button data-ty="loss" class="${r.type === 'loss' ? 'on' : ''}">遺失</button></div>
        ${amtBox(A, 'NT$')}
        ${TPL ? '<div class="small muted" style="margin:-.5rem 0 .8rem">常用紀錄的金額可以留 0（例如每期不一樣的電費），點常用紀錄時會打開「記一筆」讓你輸入金額再儲存。</div>' : ''}
        ${tplRows()}${dateRow()}
        ${planBtn()}
        ${tr && r.settle ? (() => { const inn = !r.acct, k = inn ? 'to' : 'acct'; return `<div class="lbl">${inn ? '從哪裡轉進來' : '轉給對方'}</div><div class="acExt">🌐 外部（對方的帳戶／支付）</div><div class="lbl">付款方式</div><div class="acAccts">${settleVia().map(v => `<button data-via="${esc(v)}" class="${v === r.via ? 'on' : ''}">${esc(v)}</button>`).join('')}<button data-a="viaMng" class="add">⚙️ 編輯</button></div><div class="lbl">${inn ? '收進我的哪個帳戶' : '從我的哪個帳戶付'}</div><div class="acAccts">${DB.acc.accts.filter(x => x.kind === 'bank' || x.kind === 'cash').map(x => `<button data-sacct="${k}:${x.id}" class="${x.id === r[k] ? 'on' : ''}">${aIco(x)}<span class="acN ${[...x.n].length > 7 ? 'lg' : ''}">${esc(x.n)}</span></button>`).join('')}</div>`; })() : tr ? `<div class="lbl">從哪個帳戶轉出</div>${acctPickerHtml(r.acct, 'acct', r.fund)}<div class="lbl">轉入哪個帳戶</div>${acctPickerHtml(r.to, 'to', r.fund2)}<div class="field" style="margin-top:.6rem"><label>手續費（沒有就留空）</label><input id="acFee" value="${+r.fee ? r.fee : ''}" inputmode="decimal" placeholder="0"></div>`
        : r.type === 'loan' ? (() => { const bw = r.dir === 'borrow', u = r.lp ? aWho(r.lp) : null, rem = r0 && r.lp && r0.type === 'loan' ? Math.abs(accOwe(r0, r.lp)) : A, pd = r0 && r.lp ? partSum(r, r.lp) : 0;
            return `<div class="dkSeg lnDir"><button data-ldir="lend" class="${bw ? '' : 'on'}">💸 借給別人</button><button data-ldir="borrow" class="${bw ? 'on' : ''}">🙏 跟別人借</button></div>
            <div class="lbl">${bw ? '跟誰借' : '借給誰'}<span class="req">必選</span></div><div class="whoRow pplGrid">${accPeople().filter(x => x.id !== me).map(x => `<button data-lp="${x.id}" class="${r.lp === x.id ? 'on' : ''}">${esc(x.icon)} ${esc(x.name)}</button>`).join('')}<button data-a="pplMng" class="mng">新增・編輯</button></div>
            <div class="lbl">${bw ? '借來的錢放進哪個帳戶' : '錢從哪個帳戶借出去'}<span class="req">必選</span></div>${acctPickerHtml(r.acct, 'acct', r.fund)}
            <div class="lnInfo card ${bw ? 'bw' : ''}"><b>${u ? (bw ? `我欠 ${esc(u.name)} ${money(A)}` : `${esc(u.name)} 欠我 ${money(A)}`) : '選好對象後，會列進未結清'}</b><small>${bw ? '錢會加進上面的帳戶' : '錢會從上面的帳戶扣掉'}，不算在支出、收入裡。會列在「🤝 對帳」的未結清，${bw ? '還錢時' : '對方還錢時'}可以和其他欠款一起結清，也可以分次「💵 部分還款」。${pd ? `<br>目前已先還 ${money(pd)}，還欠 ${money(rem)}。` : ''}</small></div>`; })()
        : r.type === 'loss' ? `<div class="lbl">從哪裡遺失的（現金、銀行、卡片…）</div>${acctPickerHtml(r.acct, 'acct', r.fund)}<div class="small muted" style="margin:.2rem 0 .4rem">💸 金額遺失會從這個帳戶扣掉，另外統計，不算在支出裡。</div>`
        : `${r.type === 'out' && !TPL ? `<div class="acWay">${wayBox(r.way || (r.bill && r.bill.way) || '')}</div>` : ''}<div class="lbl">類別</div>${catPickerHtml(r.type, r.cat, openP)}${!TPL ? carSecHtml(r) : ''}
        ${payeeSec()}
        <div class="lbl">${r.type === 'in' ? '收進哪個帳戶' : '付款帳戶'}</div>${r.type === 'out' && payer !== me && sp.length ? `<div class="acOther">👤 這筆是 <b>${esc(aWho(payer).name)}</b> 先付的，<b>不扣你的帳戶</b>。<small>還錢時到「🤝 對帳」選帳戶和方式。</small></div>` : acctPickerHtml(r.acct, 'acct', r.fund)}`}
        ${r0 && Object.keys(r.settled || {}).length ? `<div class="acSetl">${Object.keys(r.settled).map(p => `<div class="row" style="gap:.5rem"><span class="grow">✓ 已和 ${esc(aWho(p).name)} 結清</span><button class="btn sm" data-unst="${p}">改回未結清</button></div>`).join('')}</div>` : ''}
        ${noteSec()}
        ${tr || r.type === 'loan' ? '' : accInvHtml(r)}
        ${imgSec()}
        ${r.type === 'out' ? '<button class="btn block poolOn" data-a="poolOn">👛 改成合資消費</button>' : ''}
        ${r.type === 'out' ? `<div class="acSplit card"><div class="acSH"><b>🤝 分帳</b><small>${who.length ? '選了 ' + who.length + ' 人分' : '不分帳就不用選'}</small></div>
          <div class="lbl">誰付的錢</div><div class="whoRow pplGrid">${accPeople().map(u => `<button data-payer="${u.id}" class="${payer === u.id ? 'on' : ''}">${esc(u.icon)} ${esc(u.name)}</button>`).join('')}</div>
          <div class="lbl">誰要分（點選）</div><div class="whoRow pplGrid">${accPeople().map(u => `<button data-who="${u.id}" class="${who.includes(u.id) ? 'on' : ''}">${esc(u.icon)} ${esc(u.name)}</button>`).join('')}<button data-a="pplMng" class="mng">新增・編輯</button></div>
          ${who.length ? `<div class="dkSeg acMode"><button data-mode="even" class="${mode === 'even' ? 'on' : ''}">平均分</button><button data-mode="custom" class="${mode === 'custom' ? 'on' : ''}">自訂金額</button></div>
            <div class="acShares">${sp.map(s => `<div class="acShR"><span>${esc(aWho(s.p).icon)} ${esc(aWho(s.p).name)}</span>${mode === 'custom' ? `<input data-cu="${s.p}" value="${custom[s.p] != null ? custom[s.p] : ''}" inputmode="decimal" placeholder="0">` : `<b>${money(s.amt)}</b>`}</div>`).join('')}</div>
            ${mode === 'custom' && Math.abs(sumSp - A) > 0.01 ? `<div class="blWarn">⚠️ 分攤合計 ${money(sumSp)}，和金額 ${money(A)} 差 ${money(A - sumSp)}</div>` : ''}
            ${(() => { const X = (r.xfer || []).filter(x => x.to === payer && sp.some(s => s.p === x.by) && sp.some(s => s.p === x.for)), E = accEdges({split: sp, payer, xfer: X}), ks = Object.keys(E), nd = sp.filter(s => s.p !== payer).length;
              return `<div class="acOwe">${ks.map(k => { const [a, b] = k.split('>'), via = X.filter(x => (x.for === a && x.by === b) || (x.by === a && x.to === b)); const cp = a === me ? b : b === me ? a : '', pd = cp && r0 ? partSum(r, cp) : 0; return `<div class="owR"><div class="owL"><span class="grow">${esc(aWho(a).name)} → ${esc(aWho(b).name)}</span><b>${money(E[k])}</b></div>${via.length ? `<small class="xfTag">${via.map(x => x.for === a ? `${esc(aWho(x.by).name)}代墊` : `含代 ${esc(aWho(x.for).name)} 還 ${money(x.amt)}`).join('・')}</small>` : ''}${pd ? `<small class="xfTag pp">已先還 ${money(pd)}・還欠 ${money(Math.max(0, r2(E[k] - pd)))}</small>` : ''}${cp && r0 && !(r.settled || {})[cp] ? `<button class="btn sm block ppBtn" data-pp="${cp}">💵 部分還款</button>` : ''}</div>`; }).join('') || '<span class="muted">只有付錢的人自己，沒有欠款</span>'}</div>
                ${X.length ? `<div class="xfL">${X.map(x => `<div class="xfR"><span class="grow">🔁 ${esc(aWho(x.by).name)} 幫 ${esc(aWho(x.for).name)} 還 ${esc(aWho(x.to).name)} <b>${money(x.amt)}</b><small>${esc((x.d || '').replace(/-/g, '/'))}</small></span><button class="btn sm" data-unx="${x.id}">還原</button></div>`).join('')}</div>` : ''}
                ${nd >= 2 ? '<button class="btn sm block xfBtn" data-a="xfer">🔁 代還款（幫別人還）</button>' : ''}`; })()}` : ''}</div>` : ''}
        ${itemSec()}`;
      sh.body.scrollTop = top; loadImgs(); };
    draw();
    /* 付款方式設定：商家是從別的地方帶進來的（記一餐／分帳明細匯入、上傳圖片 AI 辨識）也要自動帶出付款方式 */
    const prAuto = async () => { if (TPL || r.type !== 'out' || !r.payee) return; if (await prOnPayee(r, wayOn)) { wayOn = true; draw(); } };
    if (isNew && !TPL && r.payee) setTimeout(prAuto, 350);
    const keep = () => { const n = $('#acNote', sh.body), f = $('#acFee', sh.body), tn2 = $('#acTn', sh.body); if (n) r.note = noteNorm(n.value.replace(/\s+$/, '')); if (f) r.fee = r2(numP(f.value)); if (tn2) r.name = tn2.value.trim(); try { carSecKeep(r, sh.body); } catch (e) {}
      if (r.pool) { const pt = $('#acPt', sh.body); if (pt) r.pool.total = pt.value.trim() === '' ? 0 : r2(numP(pt.value)); $$('[data-pamt]', sh.body).forEach(i => { const m = (r.pool.mem || []).find(x => x.p === i.dataset.pamt); if (m) m.amt = i.value.trim() === '' ? '' : r2(numP(i.value)); }); } };
    sh.body.addEventListener('input', e => { const c = e.target.dataset.cu; if (c) custom[c] = e.target.value.replace(/[^\d.]/g, ''); if (r.pool && (e.target.id === 'acPt' || e.target.dataset.pamt)) { const who0 = e.target.dataset.pamt; if (who0) autoMem.delete(who0); poolTouched = true; keep(); poolFill(who0); poolInfo(); } });
    sh.body.addEventListener('change', e => { if (e.target.dataset.cu) { keep(); draw(); } });
    sh.body.addEventListener('click', async e => { const im = e.target.closest('img[data-img]'); if (im) { Viewer.open(r.imgs.map((id, i) => ({id, label: `圖片 ${i + 1}/${r.imgs.length}`})), +im.dataset.i, r.payee || '記帳圖片'); return; }
      const t = e.target.closest('button'); if (!t) return; buzz(8); keep(); const d = t.dataset;
      if (!TPL && carSecClick(r, t)) { draw(); return; }
      if (d.k) { const k = d.k, op = {'+': '+', '−': '-', '×': '×', '÷': '÷'}[k];
        if (k === 'AC') expr = ''; else if (k === '⌫') expr = expr.slice(0, -1); else if (k === '=') { const v = calc(); expr = v ? String(v) : ''; }
        else if (op) { if (expr && /[+\-×÷]$/.test(expr)) expr = expr.slice(0, -1) + op; else if (expr) expr += op; else if (op === '-') expr = ''; }
        else if (k === '.') { if (!/\./.test(expr.split(/[+\-×÷]/).pop() || '')) expr += (expr && !/[+\-×÷]$/.test(expr) ? '' : '0') + '.'; } else if (expr.replace(/[^\d]/g, '').length < 12) expr = (expr === '0' ? '' : expr) + k; if (r.pool) poolTouched = true; draw(); return; }
      if (d.via) { r.via = r.via === d.via ? '' : d.via; draw(); return; }
      if (d.sacct) { const [k, id] = d.sacct.split(':'); r[k] = id; draw(); return; }
      if (d.pp) { const db = DB.acc.recs.find(x => x.id === r.id); if (!db) return; await partPay(r.id, d.pp); if (db.part) r.part = JSON.parse(JSON.stringify(db.part)); else delete r.part; draw(); return; }
      if (d.a === 'xfer') { const sp2 = shares(), py = r.payer || me; const x = await xferEdit(r, sp2, py); if (x) { r.xfer = (r.xfer || []).concat([x]); toast(`✅ ${aWho(x.for).name} 改成欠 ${aWho(x.by).name} ${money(x.amt)}，按「儲存」才會生效`, 3500); } draw(); return; }
      if (d.unx) { const x = (r.xfer || []).find(y => y.id === d.unx); if (!x) return;
        if (!await ask(`還原這筆代還款？\n${aWho(x.by).name} 幫 ${aWho(x.for).name} 還 ${aWho(x.to).name} ${money(x.amt)}\n\n還原後回到原本的樣子：${aWho(x.for).name} 欠 ${aWho(x.to).name}，不再欠 ${aWho(x.by).name}。`, '還原')) return;
        if (!await ask(`再確認一次：真的要還原嗎？\n（若已照代還款還完錢，欠款會對不上）`, '確定還原', true)) return;
        r.xfer = (r.xfer || []).filter(y => y.id !== d.unx); if (!r.xfer.length) delete r.xfer; toast('已還原，按「儲存」才會生效'); draw(); return; }
      if (d.unst) { if (!await ask(`把這筆改回和 ${aWho(d.unst).name} 未結清？那次結清的還款金額會跟著減少。`, '改回未結清')) return; const db = DB.acc.recs.find(x => x.id === r.id); if (db) unsettleRec(db, d.unst); delete r.settled[d.unst]; r.settled = Object.assign({}, r.settled); renderAcc(); toast('已改回未結清'); draw(); return; }
      if (d.ty) { if (r.type !== d.ty) { r.type = d.ty; openP = ''; if (d.ty === 'out' || d.ty === 'in') r.cat = firstCat(d.ty); if (d.ty === 'loan' && !r.dir) r.dir = 'lend'; } draw(); return; }
      if (d.ldir) { r.dir = d.ldir; draw(); return; } if (d.lp) { r.lp = d.lp; draw(); return; }
      if (d.par) { openP = d.par; const P = DB.acc.cats[r.type].find(p => p.id === d.par); if (P && !(P.subs || []).length) { r.cat = P.id; catOn = true; } draw(); return; }
      if (d.cat) { r.cat = d.cat; catOn = true; draw(); return; }
      if (d.kind && !d.a) { acctPickerHtml.k[d.key] = d.kind; const L = DB.acc.accts.filter(x => x.kind === d.kind); r[d.key] = L.length === 1 ? L[0].id : (L.some(x => x.id === r[d.key]) ? r[d.key] : ''); if (!L.length) { const a = await newAcct(d.kind); if (a) r[d.key] = a.id; } draw(); return; }
      if (d.acct) { r[d.key] = d.acct; const ac = accAcct(d.acct); if (ac && ac.kind === 'pay') r[d.key === 'to' ? 'fund2' : 'fund'] = ac.fund || ''; draw(); return; }
      if (d.fund) { r[d.fk] = d.fund; draw(); return; }
      if (d.rmfile != null) { if (!await ask('從這筆記帳移除這個檔案？', '移除', true)) return; const f = r.files.splice(+d.rmfile, 1)[0]; if (f && (!r0 || !(r0.files || []).some(x => x.id === f.id))) imgDel(f.id); draw(); return; }
      if (d.fopen != null) { const f = r.files[+d.fopen]; if (f) fileView(f); return; }
      if (d.rmimg != null) { if (!await ask('從這筆記帳移除這張圖片？', '移除', true)) return; const id = r.imgs.splice(+d.rmimg, 1)[0]; if (!r0 || !(r0.imgs || []).includes(id)) imgDel(id); draw(); return; }
      if (d.payer) { r.payer = d.payer; if (!who.includes(d.payer) && who.length) who.push(d.payer); draw(); return; }
      if (d.who) { const i = who.indexOf(d.who); if (i >= 0) who.splice(i, 1); else who.push(d.who); who = sortIds(who); draw(); return; }
      if (d.a === 'planOpen') { planView(r.ins); return; }
      if (d.a === 'plan') { const A = build(); if (!(A > 0)) { await alertBox('先輸入這筆的總金額，再按分次付款'); draw(); return; }
        if (await planNew({r: Object.assign({}, r), total: A, isNew})) { saved = true; sh.close(); res(null); } return; }
      if (d.mode) { mode = d.mode; if (mode === 'custom') shares().forEach(s => { if (custom[s.p] == null || custom[s.p] === '') custom[s.p] = s.amt; }); draw(); return; }
      if (d.pm) { r.pool.mode = d.pm; if (d.pm === 'me' && !accAcct(r.pool.into)) r.pool.into = (poolBanks().find(x => x.kind === 'cash') || poolBanks()[0] || {}).id || ''; draw(); return; }
      if (d.into) { r.pool.into = d.into; draw(); return; }
      if (d.pmem) { const M = r.pool.mem || (r.pool.mem = []), i = M.findIndex(x => x.p === d.pmem); if (i >= 0) M.splice(i, 1); else M.push({p: d.pmem, amt: ''}); const O = sortIds(M.map(x => x.p)); M.sort((x, y) => O.indexOf(x.p) - O.indexOf(y.p)); autoMem.delete(d.pmem); poolTouched = true; draw(); return; }
      const a = d.a;
      if (a === 'poolEven') { const M = r.pool.mem || [], rest = r2((+r.pool.total || 0) - calc()); if (!M.length || !(rest > 0)) return; const unit = Number.isInteger(rest) ? 1 : 0.01, n = Math.round(rest / unit), base = Math.floor(n / M.length); M.forEach((m, i) => { m.amt = r2((base + (i < n - base * M.length ? 1 : 0)) * unit); }); autoMem.clear(); draw(); return; }
      if (a === 'poolOn') { if (Object.keys(r.settled || {}).length || Object.keys(r.part || {}).some(p => partSum(r, p))) { await alertBox('這筆已經有還款或結清紀錄，不能改成合資消費'); return; }
        const sp0 = shares(), py0 = r.payer || me, A0 = calc(), others = sp0.filter(x => x.p !== me);
        if (others.length && !await ask('改成合資會拿掉分帳欠款，只記我出的部分，確定嗎？', '改成合資')) return;
        const mineAmt = others.length ? r2((sp0.find(x => x.p === me) || {}).amt || 0) : A0;
        r.pool = {total: A0 || 0, mode: py0 === me ? (others.length ? 'me' : 'other') : 'other', mem: others.map(x => ({p: x.p, amt: x.amt || ''}))};
        if (r.pool.mode === 'me') r.pool.into = (poolBanks().find(x => x.kind === 'cash') || poolBanks()[0] || {}).id || '';
        expr = mineAmt ? String(mineAmt) : ''; r.payer = me; r.split = []; who = []; custom = {}; delete r.xfer; delete r.car; sh.title(isNew ? '👛 合資消費' : '👛 編輯合資消費'); sh.body.scrollTop = 0; draw(); if (!others.length && A0) toast('上面的金額請改成「你實際出的」', 3000); return; }
      if (a === 'poolOff') { delete r.pool; sh.title(TPL ? '⭐ 編輯常用紀錄' : isNew ? '📒 記一筆' : '📒 編輯記帳'); sh.body.scrollTop = 0; draw(); toast('已改回一般支出（金額保留你出的部分）', 2600); return; }
      if (a === 'date') { const k = await datePick(r.d); if (k) { r.d = k; draw(); } }
      else if (a === 'time') { const v = await timePick(r.t); if (v) { r.t = v; draw(); } }
      else if (a === 'pinP') { if (await accPinStore(r.payee)) draw(); }
      else if (a === 'payee') { const p = await pickPayee(r.type, r.payee, catOn ? r.cat : ''); if (p === undefined) return; r.payee = p ? p.n : ''; const c0 = r.cat; if (p && p.cat && catFind(r.type, p.cat).p && !catOn) r.cat = p.cat; openP = '';
        if (!TPL && p && await prOnPayee(r, wayOn)) wayOn = true; else if (catOn) r.cat = c0; draw(); }   /* 先選了類別就不被商家預設類別蓋掉；有付款方式設定就整組帶入 */
      else if (a === 'addAcct') { const ac = await newAcct(d.kind); if (ac) { r[d.key] = ac.id; draw(); } }
      else if (a === 'acctMng') { const n0 = DB.acc.accts.length; await acctKindManage(d.kind); if (DB.acc.accts.length > n0 && !accAcct(r[d.key])) r[d.key] = DB.acc.accts[DB.acc.accts.length - 1].id; if (r[d.key] && !accAcct(r[d.key])) r[d.key] = ''; draw(); }
      else if (a === 'rmEdit') { keep(); const v = await remindEdit(r); if (v) { if (v.off) delete r.rm; else r.rm = v; } draw(); }
      else if (a === 'parMng') { await catParManage(r.type); if (!DB.acc.cats[r.type].some(p => p.id === openP)) openP = ''; if (r.cat && !catFind(r.type, r.cat).p) r.cat = firstCat(r.type); draw(); }
      else if (a === 'catMng') { await catSubManage(r.type, d.p); if (r.cat && !catFind(r.type, r.cat).s && !catFind(r.type, r.cat).p) r.cat = firstCat(r.type); openP = d.p; { const f = catFind(r.type, r.cat); if (f.s && f.p && f.p.id !== d.p) openP = f.p.id; } draw(); }
      else if (a === 'pplMng') { await accPeopleEdit(); who = who.filter(id => accPeople().some(u => u.id === id)); draw(); }
      else if (a === 'viaMng') { await viaManage(); draw(); }
      else if (a === 'addImg') { const fs = await pickDocs(true); if (!fs.length) return; busy('加入中…'); try { const o = await storePicked(fs, 2000); r.imgs.push(...o.imgs); r.files = (r.files || []).concat(o.files); } catch (er) { toast('❌ ' + er.message, 5000); } finally { busy(false); } draw(); }
      else if (a === 'addSub') { const P = DB.acc.cats[r.type].find(p => p.id === d.p), v = await nameIcon(`在「${P.n}」新增子分類`, {n: '', i: P.i}); if (!v) return; const c = {id: 'c' + uid(), n: v.n.slice(0, 10), i: v.i}; P.subs = P.subs || []; P.subs.push(c); r.cat = c.id; openP = P.id; saveAcc(); draw(); }
      else if (a === 'addP') { const n = ((await askText('新增人員名字', '')) || '').trim(); if (!n) return; const u = {id: 'u' + uid(), name: n.slice(0, 10), icon: PERSON_EMOJI[accPeople().length % PERSON_EMOJI.length]}; accPeople().push(u); saveAcc(); who.push(u.id); draw(); }
      else if (a === 'accExp') { r.note = ($('#acNote', sh.body) || {}).value ?? r.note; if (!isPool(r) && r.bill && (r.bill.items || []).length) accExport(r); else accNoteExport(r); }
      else if (a === 'upBill') { if (r.bill && (r.bill.items || []).length && !await ask('這筆已經有品項明細，上傳照片會用 AI 讀到的品項取代，要繼續嗎？', '上傳')) return; const fs = await pickDocs(true); if (!fs.length) return; busy('存入檔案中…'); let im = [], fl = []; try { ({imgs: im, files: fl} = await storePicked(fs)); } catch (er) { busy(false); toast('❌ ' + er.message, 5000); return; }
        const b = {id: 'x' + uid(), place: '', pname: r.payee || '', way: '', time: r.t || '', items: [], disc: [], odisc: [], fees: [], total: '', imgs: im, docs: fl}; r.files = (r.files || []).concat(fl); busy('🤖 AI 讀取明細中…'); let jj = null; try { jj = await runReceipt(b); } catch (er) { if (!er.cancel) toast('❌ 明細辨識失敗：' + aiErrText(er), 5000); } busy(false);
        if (jj && jj.sal && isPool(r)) { r.imgs = (r.imgs || []).concat(im); draw(); toast('這張是薪資單，合資消費用不到；請改用「記一筆」記收入', 4500); return; }
        if (jj && jj.sal) { r.imgs = (r.imgs || []).concat(im); r.type = 'in'; r.note = salNote(jj); if (jj.store) r.payee = jj.store; const c = salCat(); if (c) r.cat = c; expr = String(jj.sal.net || ''); draw(); toast('✅ 讀到薪資單，已用薪資模板整理'); return; }   /* 薪資單 */
        if (jj && jj.util) { r.imgs = (r.imgs || []).concat(im); r.note = utilNote(jj); r.util = jj.util; if (jj.store) r.payee = jj.store; if (isPool(r)) r.pool.total = +jj.total || r.pool.total; else expr = String(jj.total || ''); let c = ''; DB.acc.cats.out.forEach(p => (p.subs || []).forEach(s2 => { if (!c && (s2.n === jj.util.kind || (jj.util.kind === '電話費' && /電話|網路|手機|電信/.test(s2.n)))) c = s2.id; })); if (c) r.cat = c; draw(); toast(`✅ 讀到${jj.util.kind}帳單，已用帳單模板整理`); setTimeout(prAuto, 2100); return; }   /* 水費、電費、電話費帳單 */
        await nameFixAsk(b); r.imgs = (r.imgs || []).concat(im); r.bill = b; $('[data-a="billEd"]', sh.body) && $('[data-a="billEd"]', sh.body).click(); }
      else if (a === 'way') { r.way = t.dataset.w; wayOn = true; if (!TPL) prOnChange(r); if (r.bill) { r.bill.way = r.way; if (r.note) r.note = r.note.replace(/🛒 (購物|消費)方式：.*/, '🛒 消費方式：' + r.way); } draw(); }
      else if (a === 'wayAdd') { r.note = ($('#acNote', sh.body) || {}).value ?? r.note; const v = await wayManage(); if (WAY_REN[r.way]) r.way = WAY_REN[r.way]; if (v) r.way = v; if (r.bill && r.way) r.bill.way = r.way; draw(); }
      else if (a === 'billEd') { const b = r.bill ? JSON.parse(JSON.stringify(r.bill)) : {id: 'x' + uid(), place: '', pname: r.payee || '', way: '', time: r.t || '', items: [], disc: [], odisc: [], fees: [], total: '', imgs: []};
        b.pname = r.payee || b.pname; b.way = r.way || b.way || ''; b.time = r.t || b.time; b.total = ''; window.__carCtx = !TPL && r.car && carGet(r.car.id) && carCatKind(r) ? {sh, k: carGet(r.car.id).k, mt: r.car.k !== 'fuel' ? r.car.k : ''} : null;   /* 店家、消費方式、時間都用外面記一筆的 */
        editBill(b, {detached: true, lite: true, pool: isPool(r), onDone(bb) { if (!(bb.items || []).length && !(bb.fees || []).length) { delete r.bill; draw(); return; } const x = billToAccRec(bb, r.d);
          if (isPool(r)) { r.bill = bb; r.note = poolNote(bb); r.items = x.items; const p0 = r.payee; r.payee = billStore(bb) || r.payee; if (!r.cat) r.cat = x.cat; if (bb.way && !wayOn) r.way = bb.way; if (x.amt > 0) r.pool.total = x.amt; draw(); toast('品項已寫入，總金額已帶入；「我出」請自己填', 3000); if (r.payee && (r.payee !== p0 || isNew)) setTimeout(prAuto, 3100); return; } r.bill = bb; r.note = x.note;  r.items = x.items; const py0 = r.payee; r.payee = billStore(bb) || r.payee; if (!r.cat) r.cat = x.cat; if (bb.way && !wayOn) { r.way = bb.way; }   /* 已經選好的類別不改 */
          if (x.split.length) { r.split = x.split; who = x.split.map(s2 => s2.p); custom = {}; x.split.forEach(s2 => { custom[s2.p] = s2.amt; }); mode = x.split.some((s2, i, A2) => Math.abs(s2.amt - A2[0].amt) > 0.011) ? 'custom' : 'even'; }
          expr = String(x.amt || ''); draw(); toast('已用模板二寫入備註'); if (r.payee && (r.payee !== py0 || isNew)) setTimeout(prAuto, 2100); }}); }
      else if (a === 'invPick') { const v = await pickInvForAcc(r); if (!v) return; accLinkInv(r, v.no);
        const iv = (v.items || []).filter(x => +x.amt > 0), had = (r.items || []).length || (r.bill && (r.bill.items || []).length);
        if (iv.length && had) { const ch = await accChoose('品項名稱要以哪個為主？', [['mine', '用我輸入的名稱', '發票只拿來對號碼、時間'], ['inv', '用發票上的名稱', '依順序把品項名稱換成發票上的'], ['edit', '我自己編輯', '先帶入發票資訊，再打開明細讓你改']]);
          if (ch === 'inv') accInvNames(r, iv); else if (ch === 'edit') { draw(); sh.body.querySelector('[data-a="billEd"]').click(); return; } }
        else if (iv.length && !String(r.note || '').trim()) { r.note = `${invSeller(v)}${v.time ? ' ' + v.time : ''}\n` + iv.map(x => `${x.n}${x.q > 1 ? ' ×' + x.q : ''}　${money(x.amt)}`).join('\n'); }
        if (isPool(r)) { if (+v.total > 0) r.pool.total = r2(+v.total); if (!r.payee && invSeller(v)) r.payee = invSeller(v); } else if (!(+r.amt > 0) && +v.total > 0) expr = String(v.total); draw(); toast('🧾 已帶入發票 ' + v.no); return; }
      else if (a === 'invNo') { const v = ((await askText('發票號碼（例如 AB12345678）', r.inv || '')) || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (!v) return; if (!/^[A-Z]{2}\d{8}$/.test(v)) { await alertBox('發票號碼是 2 個英文字母加 8 個數字，例如 AB12345678。'); return; } accLinkInv(r, v); draw(); return; }
      else if (a === 'invRm') { if (!await ask('拿掉這筆記帳的發票號碼？（發票本身不會刪除）', '拿掉', true)) return; const v = (DB.invs || {})[r.inv]; if (v && v.acc === r.id) { delete v.acc; saveInvs(); } r.inv = ''; draw(); return; }
      else if (a === 'invQr') { accInvQr(r); return; }
      else if (a === 'invOpen') { const v = (DB.invs || {})[r.inv]; if (v) openInvDetail(v.no); return; }
      else if (a === 'fromBill') { const pick = await pickBillForAcc(); if (!pick) return; const x = billToAccRec(pick.b, pick.k);
        /* 原本已經自己輸入了明細：讓你選要保留自己的品項名稱，還是改用分帳（發票）的 */
        const had = (r.items || []).length || (r.bill && (r.bill.items || []).length) || String(r.note || '').trim();
        if (had) { const ch = await accChoose('這筆已經有你自己輸入的明細', [['keep', '保留我的明細', '只帶入發票號碼、日期時間' + (x.inv ? '' : '（這筆分帳沒有發票）')], ['bill', '改用分帳的明細', '品項名稱、金額、分帳都換成分帳那筆的']]); if (!ch) return;
          if (ch === 'keep') { if (x.inv) accLinkInv(r, x.inv); else { r.d = x.d; if (x.t) r.t = x.t; } r.src = Object.assign({}, r.src || {}, {bill: pick.b.id}); pick.b.acc = r.id; saveBills(); draw(); toast(x.inv ? '已帶入發票資訊，明細保留你原本的' : '已帶入日期時間'); return; } }
        x.imgs = await copyImgs(pick.b.imgs); if (x.inv) accLinkInv(r, x.inv);
        Object.assign(r, {d: x.d, t: x.t || r.t, type: 'out', cat: x.cat, payee: x.payee, note: x.note, items: x.items, split: x.split, payer: me, src: x.src}); r.imgs = r.imgs.concat(x.imgs); expr = String(x.amt);
        who = x.split.map(s => s.p); custom = {}; x.split.forEach(s => { custom[s.p] = s.amt; }); mode = x.split.length && x.split.some((s, i, A2) => Math.abs(s.amt - A2[0].amt) > 0.011) ? 'custom' : 'even'; pick.b.acc = r.id; saveBills(); draw(); toast('已帶入分帳明細'); } });
    const build = () => { if (r.type !== 'out') delete r.pool; if (isPool(r)) { delete r.car; delete r._carOff; delete r._carShow; delete r._carCat; } else if (!TPL) { if (r.type !== 'out') delete r.car; carSecBuild(r); } else { delete r.car; delete r._carOff; delete r._carShow; } const A = calc(); r.amt = A;
      if (isPool(r)) { const P = r.pool; P.total = +P.total > 0 ? r2(+P.total) : 0; P.mem = (P.mem || []).map(x => ({p: x.p, amt: +x.amt > 0 ? r2(+x.amt) : ''})); if (P.mode !== 'me') { P.mode = 'other'; delete P.into; } r.payer = me; r.split = []; delete r.xfer; return A; }
      if (r.type === 'out') { r.split = shares(); if (r.split.length === 1 && r.split[0].p === (r.payer || me)) r.split = []; } if (r.type === 'out') { if (r.xfer) { const py = r.payer || me; r.xfer = r.xfer.filter(x => x.to === py && (r.split || []).some(s2 => s2.p === x.by) && (r.split || []).some(s2 => s2.p === x.for)); if (!r.xfer.length) delete r.xfer; } } else { r.split = []; r.payer = me; delete r.xfer; } if (r.type === 'tr' || r.type === 'loss' || r.type === 'loan') { r.cat = ''; r.payee = ''; } if (r.type !== 'loan') { delete r.lp; delete r.dir; } else { r.dir = r.dir === 'borrow' ? 'borrow' : 'lend'; delete r.bill; } return A; };
    sh.foot.onclick = async e => { const b = e.target.closest('[data-a]'); if (!b) return; keep(); buzz(10);
      if (TPL) { if (b.dataset.a === 'del') { if (!await ask('刪除這個常用紀錄？', '刪除', true)) return; DB.acc.tpls = DB.acc.tpls.filter(x => x.id !== r.id); saveAcc(); saved = true; sh.close(); res(null); return; }
        const A = build(); if (A < 0) { toast('金額不正確'); return; } if (!r.name) { toast('請輸入常用紀錄名稱'); return; } if (r.type === 'tr' && (!r.to || r.to === r.acct)) { toast('請選擇不同的轉出、轉入帳戶'); return; }
        const t = tplNoTime(JSON.parse(JSON.stringify(r))); ['d', 't', 'settled', 'imgs', 'src', 'items'].forEach(k => delete t[k]); if (!t.id || t.id[0] !== 'T') t.id = 'T' + uid(); t.name = t.name.slice(0, 20);
        /* 另存常用：原本那筆不動，存成一筆新的（放在原本那筆後面） */
        if (b.dataset.a === 'saveAs') { const orig = DB.acc.tpls.find(x => x.id === t.id); t.id = 'T' + uid(); if (orig && orig.name === t.name) t.name = (t.name + '（複製）').slice(0, 20);
          const at = DB.acc.tpls.indexOf(orig); if (at >= 0) DB.acc.tpls.splice(at + 1, 0, t); else DB.acc.tpls.push(t); saveAcc(); saved = true; sh.close(); toast('⭐ 已另存成新的常用紀錄'); res(t); return; }
        const i = DB.acc.tpls.findIndex(x => x.id === t.id); if (i >= 0) DB.acc.tpls[i] = t; else DB.acc.tpls.push(t); saveAcc(); saved = true; sh.close(); toast('⭐ 已儲存常用紀錄'); res(t); return; }
      if (b.dataset.a === 'del') { if (!await recDelete(r.id)) return; saved = true; sh.close(); renderAcc(); toast('已刪除'); res(null); return; }
      const A = build(); if (!(A > 0) && b.dataset.a !== 'tpl') { await alertBox('還沒有輸入金額，請先輸入這筆的金額再儲存。'); return; }
      if (r.type === 'tr' && !r.settle && (!r.to || r.to === r.acct)) { toast('請選擇不同的轉出、轉入帳戶'); return; }
      if (r.type === 'loan') { if (!r.lp || r.lp === me) { await alertBox(r.dir === 'borrow' ? '請選跟誰借的錢' : '請選借給誰'); return; } if (!accAcct(r.acct)) { await alertBox(r.dir === 'borrow' ? '請選借來的錢放進哪個帳戶' : '請選錢從哪個帳戶借出去'); return; }
        const pd = partSum(r, r.lp); if (pd > A + 0.005) { await alertBox(`這筆已經先還了 ${money(pd)}，借款金額不能比它少`); return; } if (r0 && r0.type === 'loan' && r0.lp !== r.lp && (partSum(r0, r0.lp) || (r0.settled || {})[r0.lp])) { await alertBox('已有還款紀錄，要先刪除或取消結清才能改對象'); return; } }
      if (r.type === 'tr' && r.settle && !(r.to || r.acct)) { await alertBox('請選擇收進哪個帳戶（銀行或現金）'); return; }
      if (b.dataset.a === 'tpl') { const nm = ((await askText('常用紀錄的名稱（例如：房租、手機月租）', r.payee || accCat(r).n)) || '').trim(); if (!nm) return;
        /* 常用紀錄可以不填金額：每次使用時再輸入（例如電費） */
        const t = tplNoTime(JSON.parse(JSON.stringify(r))); if (!(+t.amt > 0)) { t.amt = 0; t.split = (t.split || []).map(x => ({p: x.p, amt: 0})); } ['id', 'd', 't', 'settled', 'imgs', 'src', 'items'].forEach(k => delete t[k]); t.id = 'T' + uid(); t.name = nm.slice(0, 20); DB.acc.tpls.push(t); saveAcc(); toast(`⭐ 已存成常用「${t.name}」，在記帳頁「常用紀錄」點一下就會記帳`); return; }
      if (mode === 'custom' && r.split.length && Math.abs(r.split.reduce((s, x) => s + x.amt, 0) - A) > 0.01 && !await ask('分攤金額加起來和總金額不一樣，還是要儲存嗎？', '儲存')) return;
      if (isPool(r)) { const P = r.pool, T = P.total, rest = r2(T - A), ms = r2((P.mem || []).reduce((s, x) => s + (+x.amt || 0), 0));
        if (T > 0 && rest < -0.005) { await alertBox(`你出的 ${money(A)} 比店家總金額 ${money(T)} 還多，請確認金額`); return; }
        if (P.mode === 'me') { if (!(T > 0)) { await alertBox('我去結帳：請填「店家總金額」'); return; }
          if (rest > 0.005) { if (!accAcct(r.acct)) { await alertBox('請選你用哪個帳戶結帳'); return; } if (!accAcct(P.into)) { await alertBox('請選大家給的錢收進哪個帳戶'); return; } } }
        if (T > 0 && ms > Math.max(0, rest) + 0.005 && !await ask(`其他人的金額合計 ${money(ms)}，比「總金額－我出」的 ${money(Math.max(0, rest))} 多，還是要儲存嗎？`, '儲存')) return; }
      paySnap(r);
      let back = []; { const prev = DB.acc.recs.find(x => x.id === r.id); if (prev) { back = await settleGuard(prev, r); if (back === false) return; } }
      const i = DB.acc.recs.findIndex(x => x.id === r.id); if (i >= 0) DB.acc.recs[i] = r; else DB.acc.recs.push(r);
      back.forEach(p => settleReopen(r, p));
      if (r0) (r0.imgs || []).filter(id => !r.imgs.includes(id)).forEach(id => imgDel(id));
      saveAcc(); buzz(25); const d0 = ymdDate(r.d); Acc.ym = [d0.getFullYear(), d0.getMonth()]; saved = true; sh.close(); if (curTab === 'Acc') renderAcc(); else if (curTab === 'AccA') renderAccAsset(); toast(isNew ? '✅ 已記帳' : '✅ 已儲存'); res(r); };
  });
}
async function copyImgs(ids) { const out = []; for (const id of ids || []) { const r = await IDB.get('imgs', id).catch(() => null); if (!r) continue; const nid = 'i' + uid(); await IDB.put('imgs', nid, Object.assign({}, r)); out.push(nid); } return out; }

/* ---------- 對帳 ---------- */
function accPickSettle() {
  const d = accDebts(), ids = pOrder(Object.keys(d)); const others = accPeople().filter(u => u.id !== accMe() && !ids.includes(u.id));
  const sh = sheet({title: '🤝 要跟誰對帳？', html: `<button class="btn block" data-hist="1" style="margin-bottom:.6rem">📚 對帳還款歷史（已完成／未完成）</button><div class="actList">${ids.map(p => `<button data-p="${p}">${esc(aWho(p).icon)} ${esc(aWho(p).name)}　<b class="${d[p] > 0 ? 'pos' : 'neg'}">${d[p] > 0 ? '欠我' : '我欠'} ${money(Math.abs(d[p]))}</b></button>`).join('')}${others.map(u => `<button data-p="${u.id}">${esc(u.icon)} ${esc(u.name)}　<span class="muted">沒有未結清</span></button>`).join('')}</div>`});
  sh.body.onclick = e => { if (e.target.closest('[data-hist]')) { buzz(10); sh.close(); accSettleHist(); return; } const t = e.target.closest('[data-p]'); if (!t) return; buzz(10); sh.close(); accSettle(t.dataset.p); };
}
/* 對帳：每一筆可以勾選要不要這次結清（有的先還、有的之後還），勾選的這幾筆可以選錢進出哪個帳戶；結清後畫面留著，剩下的可以再選別的帳戶結清 */
const SETTLE_VIA = ['LINE Pay', '台灣 Pay', '街口支付', '銀行轉帳', '現金支付', '其他'];
function alertBox(msg) { setTimeout(() => buzz(40), 60); return new Promise(res => { let done = false; const w = el(`<div class="shWrap center"><div class="shBg"></div><div class="dlg warn"><b class="dlgT">⚠️ 提醒</b><p></p><div class="row"><button class="btn pri" style="flex:1">知道了</button></div></div></div>`);
  $('p', w).textContent = msg; const me = {el: w, closed: false, close() { if (done) return; done = true; me.closed = true; const i = sheets.indexOf(me); if (i >= 0) sheets.splice(i, 1); w.classList.remove('on'); setTimeout(() => w.remove(), 220); res(); }};
  $('.shBg', w).onclick = () => me.close(); $('button', w).onclick = () => me.close(); document.body.append(w); w.offsetHeight; w.classList.add('on'); sheets.push(me); }); }
/* 結清的備註：日期、店家、欠款多少，合計和結算日期 */
function settleNote(st, L, u) { u = u || aWho(st.p); const T = st.amt;
  return ([`${T >= 0 ? u.name + ' 還款' : '還給 ' + u.name} (${st.d.replace(/-/g, '/')} 結算)`].concat(L.map(r => `・${r.d.slice(5).replace('-', '/')} ${r.payee || accCat(r).n}  ${money(Math.abs(stAmt(st, r)))}`)).concat([`合計：${money(Math.abs(T))}`]).join('\n')).replace(/（/g, '(').replace(/）/g, ')').replace(/\u3000/g, ' '); }
/* 一筆紀錄在某次結清裡「當時」結了多少（之後改了金額也不會跟著變） */
const stAmt = (st, r) => st.amts && st.amts[r.id] != null ? +st.amts[r.id] : accOwe(r, st.p);
function stFill(st) { if (st.amts) return; st.amts = {}; st.recs.forEach(id => { const x = DB.acc.recs.find(y => y.id === id); if (x) st.amts[id] = accOwe(x, st.p); }); }
/* 已結清的紀錄改了金額、多出來的差額：原本結的那部分記成「已先還」，剩下的回到未結清 */
function settleReopen(r, p) { const st = DB.acc.settles.find(x => x.id === (r.settled || {})[p]); if (!st) return;
  const done = stAmt(st, r), tr = DB.acc.recs.find(x => x.settle === st.id), acct = tr ? tr.to || tr.acct : '';
  unsettleRec(r, p);
  if (Math.abs(done) < .005 || !acct) return;
  const id = 'q' + uid(), t2 = {id: 'r' + uid(), d: st.d, t: tr.t || '12:00', type: 'tr', amt: Math.abs(done), acct: done > 0 ? '' : acct, to: done > 0 ? acct : '', fee: 0, via: tr.via || '', partOf: {r: r.id, p, id}, note: ''};
  DB.acc.recs.push(t2); r.part = r.part || {}; (r.part[p] = r.part[p] || []).push({id, d: st.d, amt: Math.abs(done), rec: t2.id, acct, via: tr.via || ''}); partNotes(r, p); saveAcc(); }
/* 儲存前檢查：改動會不會讓結清、還款的數字對不起來。回傳 false＝不能存；陣列＝存好後要改回未結清的人 */
async function settleGuard(prev, r) {
  if (prev.settle && settleOf(prev)) { if (r.type !== 'tr' || Math.abs((+r.amt || 0) - (+prev.amt || 0)) > .005) { await alertBox('這是結清的還款，金額不能直接改。要調整請到「📜 對帳紀錄」改回未結清。'); return false; } return []; }
  const stl = Object.keys(prev.settled || {}), parted = Object.keys(prev.part || {}).filter(p => partSum(prev, p) > .005);
  if (!stl.length && !parted.length) return [];
  if (r.type !== prev.type) { await alertBox('這筆已經有還款或結清紀錄，不能改類型。'); return false; }
  for (const p of parted) { const pd = partSum(prev, p), o = accOwe0(prev, p), n = accOwe0(r, p);
    if (Math.sign(n) !== Math.sign(o) || Math.abs(n) < pd - .005) { await alertBox(`${aWho(p).name} 這筆已經先還 ${money(pd)}，改完會對不起來。請先修改或刪除部分還款。`); return false; } }
  const back = [];
  for (const p of stl) { const st = DB.acc.settles.find(x => x.id === prev.settled[p]); if (!st) continue; stFill(st);
    const done = stAmt(st, prev), now = accOwe(r, p); if (Math.abs(now - done) < .005) continue;
    const u = aWho(p);
    if (Math.abs(done) > .005 && Math.abs(now) > .005 && Math.sign(now) !== Math.sign(done)) { await alertBox(`和 ${u.name} 這筆已經結清過，改完欠款方向會反過來。請先到「📜 對帳紀錄」改回未結清再修改。`); return false; }
    if (Math.abs(now) > Math.abs(done) && (!done || Math.sign(now) === Math.sign(done))) { if (await ask(`和 ${u.name} 這筆已結清 ${money(Math.abs(done))}，改完是 ${money(Math.abs(now))}。\n差的 ${money(r2(Math.abs(now) - Math.abs(done)))} 要記成未結清嗎？\n（取消＝維持已結清）`, '記成未結清')) back.push(p); }
    else await alertBox(`和 ${u.name} 這筆已結清 ${money(Math.abs(done))}，改完只有 ${money(Math.abs(now))}。\n多的錢請自行退還（或收回），結清紀錄維持原樣。`); }
  return back; }
/* 刪除一筆記帳：連帶的還款、結清一起處理，帳才不會對不起來。回傳是否真的刪了 */
async function recDelete(id) { const x = DB.acc.recs.find(y => y.id === id); if (!x) return true;
  if (x.settle && settleOf(x)) { const st = settleOf(x); if (!await ask(`刪除這筆還款？\n那次結清的 ${st.recs.length} 筆會改回未結清。`, '刪除', true)) return false; undoSettle(st); return true; }
  if (x.partOf) { const o = DB.acc.recs.find(y => y.id === x.partOf.r); if (o) { if ((o.settled || {})[x.partOf.p]) { await alertBox('原本那筆已經結清，要先到「📜 對帳紀錄」改回未結清，才能刪這次部分還款。'); return false; }
      if (!await ask('刪除這次部分還款？欠款會加回來。', '刪除', true)) return false; DB.acc.recs = DB.acc.recs.filter(y => y !== x); partClean(); saveAcc(); return true; } }
  const stl = Object.keys(x.settled || {}).filter(p => DB.acc.settles.some(s => s.id === x.settled[p])), kids = DB.acc.recs.filter(y => y.partOf && y.partOf.r === x.id);
  if (!await ask((x.type === 'loan' ? '確定要刪除這筆借款嗎？' : '確定要刪除這筆記帳嗎？') + (stl.length ? `\n已和 ${stl.map(p => aWho(p).name).join('、')} 結清的金額，會從那次還款扣掉。` : '') + (kids.length ? '\n部分還款紀錄也會一起刪掉。' : ''), '刪除', true)) return false;
  stl.forEach(p => { const st = DB.acc.settles.find(s => s.id === x.settled[p]); if (st) { stFill(st); unsettleRec(x, p); } });
  DB.acc.recs = DB.acc.recs.filter(y => y !== x && !(y.partOf && y.partOf.r === x.id)); for (const i of x.imgs || []) imgDel(i); saveAcc(); return true; }
/* 單獨把一筆改回未結清：從那次結清拿掉，還款金額跟著調整 */
function unsettleRec(r, p) {
  const st = DB.acc.settles.find(x => x.id === (r.settled || {})[p]); delete r.settled[p]; if (!st) { saveAcc(); return; }
  const mine = st.amts && st.amts[r.id] != null ? +st.amts[r.id] : null; st.recs = st.recs.filter(id => id !== r.id); const L = st.recs.map(id => DB.acc.recs.find(x => x.id === id)).filter(Boolean);
  st.amt = mine != null ? r2(st.amt - mine) : r2(L.reduce((t, x) => t + accOwe(x, p), 0)); if (st.amts) delete st.amts[r.id];
  const tr = DB.acc.recs.find(x => x.settle === st.id);
  if (!L.length) { DB.acc.settles = DB.acc.settles.filter(x => x !== st); DB.acc.recs = DB.acc.recs.filter(x => x !== tr); }
  else if (!tr) { if (Math.abs(st.amt) >= .005) { L.forEach(x => { if (x.settled) delete x.settled[p]; }); DB.acc.settles = DB.acc.settles.filter(x => x !== st); toast('那次結清是互相抵銷的，其他筆也一起改回未結清', 3500); } }   /* 沒有金流可以調整：少了一筆帳就對不起來，整批退回 */
  else if (Math.abs(st.amt) < .005) { DB.acc.recs = DB.acc.recs.filter(x => x !== tr); delete st.rec; }
  else { const a = tr.to || tr.acct; tr.amt = Math.abs(st.amt); tr.acct = st.amt >= 0 ? '' : a; tr.to = st.amt >= 0 ? a : ''; tr.note = settleNote(st, L); }   /* 拿掉一筆後可能從「他還我」變成「我還他」 */
  saveAcc();
}
/* 部分還款：重新整理每一次的備註（金額改了之後「還欠」要跟著變） */
function partNotes(r, p) { const u = aWho(p), o0 = accOwe0(r, p), theyOwe = o0 > 0, L = ((r.part || {})[p] || []).slice().sort((a, b) => (a.d + a.id).localeCompare(b.d + b.id)); let paid = 0;
  L.forEach(x => { paid = r2(paid + (+x.amt || 0)); const t = DB.acc.recs.find(y => y.id === x.rec); if (!t) return; const left = r2(Math.abs(o0) - paid); t.amt = x.amt;
    t.note = `💵 部分還款：${theyOwe ? `${u.name} 還我` : `我還 ${u.name}`} ${money(x.amt)}\n${r.d.slice(5).replace('-', '/')} ${r.payee || accCat(r).n}(原本 ${money(Math.abs(o0))}，${left > .005 ? '還欠 ' + money(left) : '已還清'})`; }); }
/* 修改這次部分還款的金額 */
function partAmtEdit(r, p, x) { return new Promise(res => { if ((r.settled || {})[p]) { toast('這筆已結清，請先到「對帳紀錄」改回未結清'); res(false); return; } const o0 = Math.abs(accOwe0(r, p)), others = r2(partSum(r, p) - (+x.amt || 0)), max = r2(o0 - others);
  const sh = sheet({title: '✎ 修改這次還款金額', foot: '<button class="btn" data-a="no">取消</button><button class="btn pri" data-a="ok">儲存</button>', onClose() { res(false); }});
  sh.body.innerHTML = `<div class="paE card"><div class="paRow"><span>原本欠</span><b>${money(o0)}</b></div><div class="paRow"><span>其他次已還</span><b>${money(others)}</b></div><div class="paRow"><span>這次最多</span><b class="pos">${money(max)}</b></div></div>
    <div class="lbl">這次還款金額</div><div class="paIn"><span>$</span><input id="paA" inputmode="decimal" value="${x.amt}"></div>
    <div class="paQ"><button data-q="${max}">剛好還清 ${money(max)}</button><button data-q="${x.amt}">維持 ${money(x.amt)}</button></div>`;
  setTimeout(() => { const i = $('#paA', sh.body); if (i) { i.focus(); i.select(); } }, 250);
  sh.body.onclick = e => { const b = e.target.closest('[data-q]'); if (!b) return; buzz(8); $('#paA', sh.body).value = b.dataset.q; };
  sh.foot.onclick = e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(10); if (b.dataset.a === 'no') { sh.close(); return; }
    const a = r2(numP($('#paA', sh.body).value)); if (!(a > 0)) { toast('請輸入金額'); return; } if (a > max + .005) { toast(`這次最多 ${money(max)}`); return; }
    x.amt = a; partNotes(r, p); saveAcc(); renderAcc(); toast('✅ 已改成 ' + money(a)); res(true); sh.close(); }; }); }
/* ---------- 還款・收款提醒：在對帳畫面設定哪天幾點提醒（DB.acc.payRm = {人: {at}}） ---------- */
const payOwe = p => r2(DB.acc.recs.filter(r => !(r.settled || {})[p]).reduce((s, r) => s + accOwe(r, p), 0));
function payRmItems(now = Date.now()) { const R = DB.acc.payRm || {}, out = []; Object.keys(R).forEach(p => { const at = +R[p].at; if (!(at > now)) { delete R[p]; return; } const T = payOwe(p), u = aWho(p); if (Math.abs(T) < .01) { delete R[p]; return; }
    out.push({id: 'pay_' + p, at, open: 'settle:' + p, title: T < 0 ? `💸 記得還錢給 ${u.name}` : `💰 記得跟 ${u.name} 收錢`, text: T < 0 ? `目前我欠 ${u.name} ${money(-T)}。點這裡打開對帳，還完記得按「結清」。` : `${u.name} 目前欠我 ${money(T)}。點這裡打開對帳，收到後記得按「結清」。`}); }); return out; }
function payRmEdit(p) { return new Promise(res => { const u = aWho(p), T = payOwe(p), R = DB.acc.payRm = DB.acc.payRm || {}, cur = R[p] && +R[p].at > Date.now() ? new Date(+R[p].at) : null;
  const n0 = new Date(); let d = cur ? ymd(cur) : ymd(n0), t = cur ? `${String(cur.getHours()).padStart(2, '0')}:${String(cur.getMinutes()).padStart(2, '0')}` : '21:00';
  const sh = sheet({title: `⏰ ${T < 0 ? '還款' : '收款'}提醒・${u.icon} ${u.name}`, full: true, foot: `${cur ? '<button class="btn" data-a="off">取消提醒</button>' : ''}<button class="btn pri" data-a="ok">設定提醒</button>`, onClose() { res(false); }});
  const Q = () => { const a = new Date(), td = ymd(a), tm = new Date(a); tm.setDate(a.getDate() + 1); const sat = new Date(a); sat.setDate(a.getDate() + ((6 - a.getDay() + 7) % 7 || 7)); const nm = new Date(a.getFullYear(), a.getMonth() + 1, 1);
    return [['🌙', '今晚', td, '21:00'], ['☀️', '明天早上', ymd(tm), '09:00'], ['🗓️', '這週六', ymd(sat), '10:00'], ['📆', '下個月 1 號', ymd(nm), '09:00']].filter(q => new Date(q[2] + 'T' + q[3]) > a); };
  if (!cur) { const q = Q()[0]; if (q) { d = q[2]; t = q[3]; } }
  const draw = () => { const at = new Date(d + 'T' + t), dd = ymdDate(d), app = IS_APP && NB.remindSet, QQ = Q();
    sh.body.innerHTML = `<div class="svHero card ${T < 0 ? 'out' : 'in'}"><span class="svAv">${esc(u.icon)}</span><div class="grow"><small>${T < 0 ? `我欠 ${esc(u.name)}` : `${esc(u.name)} 欠我`}</small><b>${money(Math.abs(T))}</b><em>到時候在通知欄跳出提醒・連續五次短震動</em></div></div>
      <div class="lbl">快速選</div><div class="prQ n${QQ.length}">${QQ.map(q => `<button data-qd="${q[2]}" data-qt="${q[3]}" class="${d === q[2] && t === q[3] ? 'on' : ''}"><i>${q[0]}</i><b>${q[1]}</b><small>${q[2].slice(5).replace('-', '/')} ${q[3]}</small></button>`).join('')}</div>
      <div class="lbl">自訂日期時間</div><div class="prC"><button class="btn" data-a="d">📅 ${d.replace(/-/g, '/')}（${MWD[dd.getDay()]}）</button><button class="btn" data-a="t">🕒 ${t}</button></div>
      <div class="rmNext card"><div><small>會在這時候提醒</small><b>${at > new Date() ? rmWhen(at) : '⚠️ 時間已經過了'}</b></div></div>
      ${!app ? '<div class="small muted rmNote">⚠️ 通知只有在日日帳本 App 裡才會跳出。</div>' : `${NB.notifOk && !NB.notifOk() ? '<button class="btn block rmPerm" data-a="perm">⚠️ 還沒允許通知，點這裡允許</button>' : ''}${NB.remindExact && !NB.remindExact() ? '<button class="btn block rmPerm" data-a="exact">⏰ 允許「鬧鐘與提醒」，讓提醒準時跳出</button>' : ''}`}`; };
  draw();
  sh.body.onclick = async e => { const b = e.target.closest('[data-qd],[data-a]'); if (!b) return; buzz(8);
    if (b.dataset.qd) { d = b.dataset.qd; t = b.dataset.qt; } else if (b.dataset.a === 'd') { const v = await datePick(d); if (v) d = v; } else if (b.dataset.a === 't') { const v = await timePick(t); if (v) t = v; }
    else if (b.dataset.a === 'perm') { NB.notifAsk(); setTimeout(draw, 1500); return; } else if (b.dataset.a === 'exact') { NB.remindExactAsk(); return; }
    draw(); };
  sh.foot.onclick = e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(12);
    if (b.dataset.a === 'off') { delete R[p]; saveAcc(); toast('已取消提醒'); res(true); sh.close(); return; }
    const at = new Date(d + 'T' + t); if (!(at > new Date())) { toast('這個時間已經過了，請選之後的時間'); return; }
    R[p] = {at: at.getTime()}; saveAcc(); toast(`⏰ 會在 ${rmWhen(at)} 提醒你`, 3000); res(true); sh.close(); }; }); }
function accSettle(p) {
  const u = aWho(p), pend = () => DB.acc.recs.filter(r => !(r.settled || {})[p] && accOwe(r, p)).sort((a, b) => (a.d + (a.t || '')).localeCompare(b.d + (b.t || '')));
  if (!pend().length) { toast(`和 ${u.name} 沒有還沒結清的帳`); return; }
  let from = pend()[0].d, to = ymd(new Date()), open = new Set(), into = '', off = new Set(), via = '', lastSt = null, prevR = null;
  const sh = sheet({title: `🤝 和 ${u.icon} ${u.name} 對帳`, full: true, foot: '<div class="stFoot"><button class="btn" data-a="copy">📋 複製</button><button class="btn" data-a="csv">📤 CSV</button><button class="btn pri" data-a="ok">✅ 結清</button></div>'});
  const list = () => pend().filter(r => r.d >= from && r.d <= to), picked = () => list().filter(r => !off.has(r.id));
  const sum = L => r2(L.reduce((s, r) => s + accOwe(r, p), 0));
  const draw = () => { const L = list(), P = picked(), T = sum(L), TP = sum(P), top = sh.body.scrollTop;
    const undoBar = lastSt && DB.acc.settles.includes(lastSt) ? `<div class="stUndo"><span>✅ 剛剛結清 ${lastSt.recs.length} 筆・${money(Math.abs(lastSt.amt))}</span><button class="btn sm" data-a="undoLast">↩ 整批還原</button></div>` : '';
    if (!pend().length) { sh.body.innerHTML = undoBar + `<div class="empty mealEmpty"><span class="big">🎉</span>和 ${esc(u.name)} 的帳都結清了</div>`; sh.foot.classList.add('hide'); return; }
    sh.foot.classList.remove('hide'); sh.body.innerHTML = undoBar + `<div class="acStH ${T >= 0 ? 'pos' : 'neg'}"><small>${from.replace(/-/g, '/')} ～ ${to.replace(/-/g, '/')}・${L.length} 筆</small><b>${T >= 0 ? `${esc(u.name)} 欠我` : `我欠 ${esc(u.name)}`}</b><strong>${money(Math.abs(T))}</strong>${P.length !== L.length ? `<small>這次勾選 ${P.length} 筆：${TP >= 0 ? '他還我' : '我還他'} <b>${money(Math.abs(TP))}</b></small>` : ''}</div>
      <div class="acRow2"><button class="btn" data-a="from">從 ${from.replace(/-/g, '/')}</button><button class="btn" data-a="to">到 ${to.replace(/-/g, '/')}</button></div>
      <div class="stSel"><button class="btn sm" data-a="all">全選</button><button class="btn sm" data-a="none">全不選</button><button class="btn sm ${from === ymd(new Date()) && to === ymd(new Date()) ? 'pri' : ''}" data-a="today">📅 今日</button><button class="btn sm ${(DB.acc.payRm || {})[p] && +DB.acc.payRm[p].at > Date.now() ? 'pri' : ''}" data-a="payRm">⏰ 提醒</button></div>${(DB.acc.payRm || {})[p] && +DB.acc.payRm[p].at > Date.now() ? `<button class="stRmBar" data-a="payRm"><span>⏰</span><span class="grow"><b>${rmWhen(new Date(+DB.acc.payRm[p].at))} 提醒我${T < 0 ? '還款' : '收款'}</b><small>點這裡修改或取消</small></span><span class="chev">›</span></button>` : ''}
      <div class="acStL card">${L.map(r => { const c = accCat(r), o = accOwe(r, p), on = !off.has(r.id), its = (r.items || []).filter(x => (x.ppl || []).includes(p) || (r.payer === p && (x.ppl || []).includes(accMe()))); return `<div class="acStR v2 ${on ? '' : 'dim'}"><button class="acCk2 ${on ? 'on' : ''}" data-ck="${r.id}" aria-label="勾選"></button><div class="acStM"><div class="acStT" data-o="${r.id}"><b class="acStN"><span class="acStIc">${esc(c.i)}</span>${esc(r.payee || c.n)}</b><b class="acStA ${o >= 0 ? 'pos' : 'neg'}">${o >= 0 ? '' : '-'}${money(Math.abs(o))}</b></div>${partSum(r, p) ? `<div class="acStP">原本 ${money(Math.abs(accOwe0(r, p)))}・已先還 ${money(partSum(r, p))}・還欠 <b>${money(Math.abs(o))}</b></div>` : ''}
        <div class="acStS"><span class="grow">${mdW(r.d)}・總額 ${money(r.amt)}・${r.type === 'loan' ? (r.dir === 'borrow' ? esc(u.name) + ' 借給我' : '我借給 ' + esc(u.name)) : r.payer === p ? esc(u.name) + ' 付' : r.payer && r.payer !== accMe() ? esc(aWho(r.payer).name) + ' 付' + ((r.xfer || []).some(x => x.for === p && x.by === accMe()) ? '・我代墊' : '') : '我付'}</span></div>
        <div class="acStB3 ${its.length ? 'n3' : 'n2'}">${its.length ? `<button class="stDet ${open.has(r.id) ? 'on' : ''}" data-o="${r.id}">${its.length} 個品項</button>` : ''}<button class="stDet" data-pp="${r.id}">💵 部分還款</button><button class="stDet" data-det="${r.id}">明細 ›</button></div>
        ${open.has(r.id) && its.length ? `<div class="acStIt">${its.map(x => `<span>${esc(x.n)}<em>${money(x.amt * pFrac(x, p))}</em></span>`).join('')}</div>` : ''}</div></div>`; }).join('') || '<div class="empty">這段期間沒有紀錄</div>'}</div>
      <div class="lbl" style="margin-top:.8rem">勾選的這 ${P.length} 筆：${TP >= 0 ? '錢收進哪個帳戶' : '從哪個帳戶付給他'}<span class="req">必選</span></div>
      <div class="acAccts">${DB.acc.accts.filter(x => x.kind === 'bank' || x.kind === 'cash').map(x => `<button data-acct="${x.id}" class="${x.id === into ? 'on' : ''}">${aIco(x)}<span class="acN ${[...x.n].length > 7 ? 'lg' : ''}">${esc(x.n)}</span></button>`).join('')}<button data-a="acctMng" data-kind="bank" class="add">新增・編輯</button></div>
      <div class="lbl">${TP >= 0 ? '對方怎麼付給我的' : '我怎麼付給他的'}（選填）</div><div class="acAccts">${settleVia().map(v => `<button data-via="${esc(v)}" class="${v === via ? 'on' : ''}">${esc(v)}</button>`).join('')}<button data-a="viaMng" class="add">⚙️ 編輯</button></div>
      <div class="small muted" style="margin-top:.6rem">勾選的結清，沒勾的保留；可在「對帳紀錄」取消。</div>`;
    sh.body.scrollTop = top; };
  const text = () => { const L = picked(), T = sum(L); return [`🤝 ${u.name} 對帳（${from.replace(/-/g, '/')}～${to.replace(/-/g, '/')}）`, ''].concat(L.map(r => { const c = accCat(r), o = accOwe(r, p), its = (r.items || []).filter(x => (x.ppl || []).includes(p)); return `${r.d.slice(5).replace('-', '/')} ${r.payee || c.n}　${o >= 0 ? '' : '-'}${money(Math.abs(o))}` + (its.length ? '\n' + its.map(x => `　・${x.n} ${money(x.amt / ((x.ppl || []).length || 1))}`).join('\n') : ''); })).concat(['', T >= 0 ? `合計：${u.name} 欠我 ${money(T)}` : `合計：我欠 ${u.name} ${money(-T)}`]).join('\n'); };
  draw();
  sh.body.addEventListener('click', async e => { const t = e.target.closest('[data-pp],[data-det],[data-a],[data-o],[data-ck],[data-acct],[data-kind],[data-fund],[data-via]'); if (!t) return; buzz(8); const d = t.dataset;
    if (d.pp) { await partPay(d.pp, p); if (document.body.contains(sh.body)) draw(); return; }
    if (d.det) { const r = DB.acc.recs.find(x => x.id === d.det); if (r) { await accEdit(r); if (document.body.contains(sh.body)) draw(); } return; }   /* 看明細：關掉後回到對帳 */
    if (d.a === 'undoLast') { sh.foot.onclick({target: t}); return; }
    if (d.via) { via = via === d.via ? '' : d.via; draw(); return; }
    if (d.ck) { if (off.has(d.ck)) off.delete(d.ck); else off.add(d.ck); draw(); return; }
    if (d.o) { if (open.has(d.o)) open.delete(d.o); else open.add(d.o); draw(); return; }
    if (d.acct) { into = d.acct; draw(); return; }
    if (d.kind && !d.a) { acctPickerHtml.k.into = d.kind; draw(); return; }
    if (d.a === 'addAcct') { const a = await newAcct(d.kind); if (a) { into = a.id; draw(); } return; }
    if (d.a === 'acctMng') { await acctKindManage(d.kind); if (into && !accAcct(into)) into = ''; draw(); return; }
    if (d.a === 'viaMng') { await viaManage(); draw(); return; }
    if (d.a === 'payRm') { await payRmEdit(p); if (!sh.closed) draw(); return; }
    if (d.a === 'today') { const td = ymd(new Date()); if (from === td && to === td && prevR) { [from, to] = prevR; prevR = null; } else { if (!(from === td && to === td)) prevR = [from, to]; from = td; to = td; } off.clear(); draw(); return; }   /* 今日：只看今天的欠款，再按一次回到原本的日期 */
    if (d.a === 'all') { off.clear(); draw(); return; } if (d.a === 'none') { list().forEach(r => off.add(r.id)); draw(); return; }
    const pd = new Set(pend().map(r => r.d)), dot = k => pd.has(k);   /* 月曆紅點＝和這個人還沒結清的記帳 */
    if (d.a === 'from') { const k = await datePick(from, dot); if (k) { from = k; draw(); } } else if (d.a === 'to') { const k = await datePick(to, dot); if (k) { to = k; draw(); } } });
  sh.foot.onclick = async e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(10); const a = b.dataset.a, L = picked(), T = sum(L);
    if (a === 'copy') copyText(text());
    else if (a === 'csv') { const rows = [['日期', '類別', '商家／對象', '總額', '誰付', '欠款', '品項']].concat(L.map(r => [r.d, accCat(r).n, r.payee || '', r.amt, r.payer === p ? u.name : '我', accOwe(r, p), (r.items || []).filter(x => (x.ppl || []).includes(p)).map(x => x.n + ' ' + r2(x.amt / ((x.ppl || []).length || 1))).join('；')])).concat([[], [T >= 0 ? `${u.name} 欠我` : `我欠 ${u.name}`, '', '', '', '', Math.abs(T)]]);
      await saveCsv(`對帳_${u.name}_${from}_${to}.csv`, rows); }
    else if (a === 'ok') { if (!L.length) { await alertBox('請先勾選要結清的紀錄'); return; } const ac = accAcct(into); if (!ac) { await alertBox(`請先選擇${T >= 0 ? '錢收進哪個帳戶' : '從哪個帳戶付給他'}（銀行或現金），一次結清只能選一個帳戶。`); return; }
      if (!await ask(`${T >= 0 ? `${u.name} 還我` : `我還 ${u.name}`} ${money(Math.abs(T))}（${L.length} 筆），${T >= 0 ? '收進' : '從'}「${ac.n}」${via ? '（' + via + '）' : ''}，標記為已結清？`, '結清')) return;
      const st = {id: 's' + uid(), p, d: ymd(new Date()), from: L[0].d, to: L[L.length - 1].d, amt: T, recs: L.map(r => r.id), amts: Object.fromEntries(L.map(r => [r.id, accOwe(r, p)]))}; DB.acc.settles.push(st); L.forEach(r => { r.settled = r.settled || {}; r.settled[p] = st.id; });
      if (Math.abs(T) > 0) { const now = new Date(), rr = {id: 'r' + uid(), d: st.d, t: String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0'), type: 'tr', amt: Math.abs(T), acct: T >= 0 ? '' : into, to: T >= 0 ? into : '', fee: 0, note: settleNote(st, L, u), via, settle: st.id}; DB.acc.recs.push(rr); st.rec = rr.id; }
      Acc.day = null; Acc.ym = null; saveAcc(); renderAcc(); buzz(40); off.clear(); into = ''; via = ''; lastSt = st; draw(); toastUndo(`✅ 已結清 ${L.length} 筆`, () => { undoSettle(st); lastSt = null; draw(); toast('↩ 已整批還原'); }); }
    else if (a === 'undoLast') { if (!lastSt) return; if (!await ask(`把剛剛結清的 ${lastSt.recs.length} 筆整批還原成未結清？那筆還款也會刪除。`, '整批還原', true)) return; undoSettle(lastSt); lastSt = null; sh.foot.classList.remove('hide'); draw(); toast('↩ 已整批還原'); } };
}
/* 整批還原一次結清：那次勾選的紀錄全部回到未結清，還款那筆也刪掉 */
function undoSettle(st) { if (!st) return 0; const n = st.recs.length; DB.acc.recs.forEach(r => { if (r.settled && r.settled[st.p] === st.id) delete r.settled[st.p]; });
  DB.acc.recs = DB.acc.recs.filter(r => r.settle !== st.id); DB.acc.settles = DB.acc.settles.filter(x => x !== st); saveAcc(); renderAcc(); return n; }
/* 對帳紀錄清理：記帳裡已經刪掉的紀錄從結清裡拿掉；一筆都不剩的結清就移除（還款那筆照樣留在記帳，只是不再算是結清） */
function accPruneSettles() { const A = DB.acc, ids = new Set(A.recs.map(r => r.id)); let ch = false;
  A.settles = A.settles.filter(st => { const k = st.recs.filter(id => ids.has(id)); if (k.length !== st.recs.length) { st.recs = k; ch = true; }
    if (k.length) return true; A.recs.forEach(r => { if (r.settle === st.id) delete r.settle; }); ch = true; return false; });
  return ch; }
function accSettleLog() {
  if (accPruneSettles()) saveAcc();
  let showOk = false; const sh = sheet({title: '📜 對帳紀錄', full: true}), open = new Set(); const draw = () => { const all = DB.acc.settles.slice().reverse(), L = all.filter(st => showOk || !st.ok), nOk = all.filter(st => st.ok).length;
    sh.body.innerHTML = (L.map(st => { const R = st.recs.map(id => DB.acc.recs.find(x => x.id === id)).filter(Boolean), tr = DB.acc.recs.find(x => x.settle === st.id);
      return `<div class="acLog card col ${st.ok ? 'ok' : ''}"><button class="acLogT" data-o="${st.id}"><span class="acDI">${esc(aWho(st.p).icon)}</span><span class="grow"><b>${esc(aWho(st.p).name)}・${st.amt >= 0 ? '他還我' : '我還他'}</b><b class="amt">${money(Math.abs(st.amt))}</b><small>${st.d} 結清・${R.length} 筆${tr && acctName(tr.to || tr.acct) ? '・' + esc(acctName(tr.to || tr.acct)) : ''}${tr && tr.via ? '・' + esc(tr.via) : ''}</small></span></button>
        ${open.has(st.id) ? `<div class="acLogL">${R.map(r => `<div class="acIt"><span class="grow">${r.d.slice(5).replace('-', '/')} ${esc(r.payee || accCat(r).n)}</span><b>${money(Math.abs(stAmt(st, r)))}</b>${st.ok ? '' : `<button class="btn sm" data-x="${st.id}:${r.id}">改回未結清</button>`}</div>`).join('')}</div>` : ''}
        <div class="acLogB">${st.ok ? `<span class="okTag">✓ 已確認無誤</span><button class="btn sm" data-k="${st.id}">取消確認</button>` : `<button class="btn sm" data-u="${st.id}">↩ 整批還原</button><button class="btn sm pri" data-k="${st.id}">✓ 確認無誤</button>`}</div></div>`; }).join('') || `<div class="empty">${nOk ? '每一批都確認過了 👍' : '還沒有對帳紀錄'}</div>`)
      + (nOk ? `<button class="btn block acLogMore" data-a="showOk">${showOk ? '隱藏已確認的' : `顯示已確認的 ${nOk} 批`}</button>` : ''); };
  draw(); sh.body.onclick = async e => { const t = e.target.closest('[data-u],[data-o],[data-x],[data-k],[data-a]'); if (!t) return; buzz(8);
    if (t.dataset.a === 'showOk') { showOk = !showOk; draw(); return; }
    if (t.dataset.k) { const st = DB.acc.settles.find(x => x.id === t.dataset.k); if (!st) return;
      if (!st.ok && !await ask('確認這批結清無誤？之後收在「顯示已確認的」。', '確認無誤')) return;
      st.ok = !st.ok; saveAcc(); buzz(20); toast(st.ok ? '✓ 已確認，這批不再顯示' : '已取消確認'); draw(); return; }
    if (t.dataset.o) { if (open.has(t.dataset.o)) open.delete(t.dataset.o); else open.add(t.dataset.o); draw(); return; }
    if (t.dataset.x) { const [sid, rid] = t.dataset.x.split(':'), st = DB.acc.settles.find(x => x.id === sid), r = DB.acc.recs.find(x => x.id === rid); if (!st || !r) return; if (!await ask(`把「${r.payee || accCat(r).n}」改回未結清？這次結清的還款金額會跟著減少。`, '改回未結清')) return; unsettleRec(r, st.p); draw(); renderAcc(); toast('已改回未結清'); return; }
    if (!await ask('整批還原？紀錄回到「未結清」，還款一併刪除。', '整批還原', true)) return;
    const st = DB.acc.settles.find(x => x.id === t.dataset.u); undoSettle(st); draw(); toast('↩ 已整批還原'); renderAcc(); };
}

/* ---------- 從分帳匯入 ---------- */
function accGuessCat(b) {
  const P = (DB.places || []).find(x => x.id === b.place), cn = P ? (DB.cats.find(c => c.id === P.cat) || {}).name || '' : '', py = DB.acc.payees.find(x => x.n === billStore(b));
  let hit = ''; const find = n => { DB.acc.cats.out.forEach(p => (p.subs || []).forEach(s => { if (!hit && s.n === n) hit = s.id; })); return hit; };
  if ((b.items || []).some(x => x.u === 'L') || /加油站|中油|台塑石化|全國加油|台亞|福懋|山隆/.test(cn + billStore(b))) { const f = find('加油'); if (f) return f; hit = ''; }   /* 加油明細 → 交通・加油 */
  if (py && py.cat) return py.cat;
  return find(cn) || (/超市|量販|全聯|家樂福|大全聯|好市多/.test(cn + billStore(b)) ? find('食材生鮮') : '') || (/超商|便利/.test(cn) ? find('日用品') : '') || (/外送|foodpanda|uber/i.test((b.way || '') + cn) ? find('晚餐') : '') || find('日用品') || firstCat('out');
}
/* 分帳明細 → 備註（日常「模板二」的寫法：每個人列自己的品項和小計；平台費、包材費、整單折扣照分帳方式分攤） */
function accNoteFromBill(b) {
  const c = billCalc(b), ids = pOrder(Object.keys(c.per)), out = [`🏪 ${billStore(b) || '消費明細'}${b.time ? ' ' + b.time : ''}`, `🛒 消費方式：${b.way || '現場消費'}`, ''];
  if (ids.length) { const L = billBlock(b); out.push(...L.slice(1)); return noteParen(out.join('\n')); }
  (b.items || []).forEach(x => { const unit = numP(x.amt) / (x.q || 1); out.push(`${tn(x.n)}${x.o ? '(' + x.o + ')' : ''}[${ntd(unit)}]×${x.q || 1}${x.u || ''}`); }); discNoteLines(b).forEach(t => out.push(t));
  (b.odisc || []).forEach(d => out.push(`${d.n}：-${ntd(d.amt)}`)); (b.fees || []).forEach(d => out.push(`${d.n}：${ntd(d.amt)}`)); out.push(`合計：${ntd(c.computed)}`); return noteParen(out.join('\n'));
}
/* 合資的備註：品項全部列出，有指定誰的就加註（指定是選填） */
function poolNote(b) {
  const c = billCalc(b), out = [`🏪 ${billStore(b) || '消費明細'}${b.time ? ' ' + b.time : ''}`, `🛒 消費方式：${b.way || '現場消費'}`, ''];
  (b.items || []).forEach(x => { const unit = numP(x.amt) / (x.q || 1), who = (x.ppl || []).map(id => mWho(id).name).join('、'); out.push(`${tn(x.n)}${x.o ? '(' + x.o + ')' : ''}[${ntd(unit)}]×${x.q || 1}${x.u || ''}${who ? ' → ' + who : ''}`); });
  discNoteLines(b).forEach(t => out.push(t));
  (b.odisc || []).forEach(d => out.push(`${d.n}：-${ntd(d.amt)}`)); (b.fees || []).forEach(d => out.push(`${d.n}：${ntd(d.amt)}`)); out.push(`合計：${ntd(c.total != null ? c.total : c.computed)}`); return noteParen(out.join('\n'));
}
/* 記帳的分帳明細 → 匯出（和日常點餐的匯出一樣：三種模板、加上金額、複製文字、Excel） */
function accBillMeal(r) { const b = r.bill || {}, its = b.items || [], ids = sortIds([...new Set(its.flatMap(x => x.ppl || []))]);
  const items = its.map(x => { const q = +x.q || 1, P = x.ppl && x.ppl.length ? x.ppl : ids, it = {id: x.id, n: x.n, q, p: Math.round((+x.amt || 0) / q * 100) / 100};
    if (P.length > 1) { it.who = SHARE; it.share = sortIds(P); } else it.who = P[0] || '_'; return it; });
  return {id: 'acc_' + r.id, type: '__acc', place: b.place || '', pname: r.payee || b.pname || '', items, t: b.time || r.t || ''}; }
/* 沒有品項明細時（例如帳單）：匯出備註文字 */
function accNoteExport(r) { const txt = [`${r.d.replace(/-/g, '/')}${r.t ? ' ' + r.t : ''}　${r.payee || accCat(r).n}　${isPool(r) ? `總額 ${money(poolTotal(r))}，我出 ${money(r.amt)}` : money(r.amt)}`, r.note || ''].filter(Boolean).join('\n');
  const sh = sheet({title: '📤 匯出', foot: '<button class="btn pri block" data-a="copy">📋 複製文字</button>'}); sh.body.innerHTML = `<div class="lbl">文字（可以直接貼到 LINE）</div><textarea id="exT" class="exT" rows="10">${esc(txt)}</textarea>`;
  sh.foot.onclick = e => { if (e.target.closest('[data-a="copy"]')) { buzz(12); copyText($('#exT', sh.body).value); } }; }
function accExport(r) {
  const m = accBillMeal(r), b = r.bill, k = r.d || ymd(new Date()); let amt = false, tpl = [1, 2, 3].includes(S.exTpl) ? S.exTpl : 1;
  const sh = sheet({title: '📤 匯出明細', full: true, foot: '<button class="btn" data-a="xlsx">📊 匯出 Excel</button><button class="btn pri" data-a="copy">📋 複製文字</button>'});
  const C = billCalc(b), extra = C.sumDisc || C.sumOd || C.sumFee || C.rdiff, nm = r.payee || storeName(m) || '消費明細';
  const text = () => { const fm = tpl === 1 ? money : ntd, out = [dayLabel(k) + (m.t ? ' ' + m.t : ''), nm];
    out.push(...(tpl === 3 ? itemTotals(m, amt, fm) : tpl === 2 ? personBlock(m, amt) : personLines(m, amt, fm)));
    if (amt) { if (extra) { const L = []; if (C.sumDisc || C.sumOd) L.push(`折扣 -${fm(C.sumDisc + C.sumOd)}`); if (C.sumFee) L.push(`費用 +${fm(C.sumFee)}`); out.push('', (L.length ? L.join('、') + '，' : '') + '每人實付：', ...Object.keys(C.per).sort((x, y) => DB.mcfg.people.findIndex(u => u.id === x) - DB.mcfg.people.findIndex(u => u.id === y)).map(id => `${mWho(id).name}：${fm(C.per[id])}`)); }
      out.push(`合計：${fm(isPool(r) ? poolTotal(r) : r.amt != null && r.amt !== '' ? +r.amt : C.computed)}`); if (isPool(r)) out.push(`我出（合資）：${fm(+r.amt || 0)}`); }
    return out.join('\n').replace(/（/g, '(').replace(/）/g, ')'); };
  const draw = () => { sh.body.innerHTML = `<div class="lbl">格式</div><div class="tplRow">${[['模板一', '一人一行'], ['模板二', '逐項含價格'], ['模板三', '品項總數']].map(([a, c], i) => `<button data-tpl="${i + 1}" class="${tpl === i + 1 ? 'on' : ''}"><b>${a}</b><small>${c}</small></button>`).join('')}</div>
      <label class="chk"><input type="checkbox" id="exAmt" ${amt ? 'checked' : ''}> 加上金額（每人小計、合計${extra ? '、折扣後實付' : ''}）</label>
      <div class="lbl" style="margin-top:.7rem">統整文字（可以直接複製貼到 LINE）</div><textarea id="exT" class="exT" rows="12">${esc(text())}</textarea>`;
    $('#exAmt', sh.body).onchange = e => { buzz(8); amt = e.target.checked; draw(); }; };
  draw();
  sh.body.addEventListener('click', e => { const t = e.target.closest('[data-tpl]'); if (!t) return; buzz(10); tpl = +t.dataset.tpl; S.exTpl = tpl; saveS(); draw(); });
  sh.foot.addEventListener('click', async e => { const t = e.target.closest('[data-a]'); if (!t) return; buzz(12);
    if (t.dataset.a === 'copy') copyText($('#exT', sh.body).value);
    else { try { const f = `明細_${k.replace(/-/g, '')}_${String(nm).replace(/[\\/:*?"<>|\s]+/g, '').slice(0, 20)}.xlsx`; const p = await saveFile(f, mealXlsx(k, [m])); toast(IS_APP ? '已匯出到「下載」資料夾：' + p : '已下載 ' + f, 4000); } catch (er) { toast('❌ 匯出失敗：' + er.message, 4000); } } });
}
function billToAccRec(b, k) {
  const c = billCalc(b), me = accMe(), tot = r2(c.total != null ? c.total : c.computed), per = c.per, ids = pOrder(Object.keys(per));
  let split = []; ids.forEach(p0 => { const p = accPid(p0), o = split.find(x => x.p === p); if (o) o.amt = r2(o.amt + r2(per[p0])); else split.push({p, amt: r2(per[p0])}); }); const diff = r2(tot - split.reduce((s, x) => s + x.amt, 0)); if (split.length && (diff > 0 || Math.abs(diff) < 1 + split.length)) { let tg = split.find(x => x.p === me); if (!tg && diff > 0) split.push(tg = {p: me, amt: 0}); tg = tg || split[split.length - 1]; tg.amt = r2(tg.amt + diff); }   /* 小數點進位／捨去造成的差額、還沒選誰買的品項，都算在自己（付錢的人）身上，分攤合計才會等於總額 */
  if (split.length === 1 && split[0].p === me) split = [];
  const items = (b.items || []).map(x => Object.assign({n: x.n, amt: r2(numP(x.amt) - (c.itemDisc[x.id] || 0)), ppl: [...new Set((x.ppl || []).map(accPid))], q: x.q || 1}, x.o ? {o: x.o} : {}));
  const note = accNoteFromBill(b);
  return {id: 'r' + uid(), d: k, t: b.time || '', type: 'out', amt: tot, cat: accGuessCat(b), acct: (DB.acc.accts[0] || {}).id || '', note, payee: billStore(b) || '', way: b.way || '', payer: me, split, items, imgs: [], src: {bill: b.id}, inv: b.inv || ''};
}
function pickBillForAcc() {
  const all = []; Object.keys(DB.bills || {}).sort().reverse().forEach(k => DB.bills[k].forEach(b => all.push({k, b})));
  return new Promise(res => { let done = false; const sh = sheet({title: '📥 選一筆分帳明細', full: true, onClose() { if (!done) res(null); }});
    sh.body.innerHTML = all.slice(0, 120).map(({k, b}, i) => `<button class="acImp card" data-i="${i}"><span class="grow"><b>${esc(billStore(b) || '消費明細')}</b><small>${dayLabel(k)}・${(b.items || []).length} 項${(b.imgs || []).length ? '・🖼️' + b.imgs.length : ''}${b.acc ? '・已匯入過' : ''}</small></span><b>${money(billCalc(b).total != null ? billCalc(b).total : billCalc(b).computed)}</b></button>`).join('') || '<div class="empty">分帳裡還沒有明細</div>';
    sh.body.onclick = e => { const t = e.target.closest('[data-i]'); if (!t) return; buzz(10); done = true; sh.close(); res(all[+t.dataset.i]); }; });
}
async function billToAcc(b) { toast('以前的分帳明細只保留資料，不再匯入記帳'); return;   /* v3.46：以前的分帳不列入記帳金額 */
  const k = billKey(b), old = DB.acc.recs.find(r => r.src && r.src.bill === b.id);
  if (old) { toast('這筆明細已經匯入過了，不會重複匯入'); accEdit(old); return; }
  const x = billToAccRec(b, k); x.imgs = await copyImgs(b.imgs); const r = await accEdit(null, x); if (r) { b.acc = r.id; saveBills(); } else for (const id of x.imgs) if (!DB.acc.recs.some(rr => (rr.imgs || []).includes(id))) imgDel(id);
}
function accImportBills() {
  const done = new Set(DB.acc.recs.filter(r => r.src && r.src.bill).map(r => r.src.bill)), all = [];
  Object.keys(DB.bills || {}).sort().reverse().forEach(k => DB.bills[k].forEach(b => { if (!done.has(b.id)) all.push({k, b}); }));
  if (!all.length) { toast('分帳裡的明細都已經匯入過了，不會重複匯入'); return; }
  const sel = new Set();   /* 預設全不選 */
  const sh = sheet({title: '📥 從分帳匯入', full: true, foot: '<button class="btn" data-a="all">全選</button><button class="btn pri" data-a="ok">匯入</button>'});
  const draw = () => { sh.body.innerHTML = `<div class="small muted" style="margin:-.2rem 0 .7rem">勾選要匯入的明細；付錢的人預設是「${esc(aWho(accMe()).name)}」。</div>` + all.map(({k, b}) => { const c = billCalc(b), ids = pOrder(Object.keys(c.per)); return `<button class="acImp card ${sel.has(b.id) ? 'on' : ''}" data-b="${b.id}"><span class="acCk"></span><span class="grow"><b>${esc(billStore(b) || '消費明細')}</b><small>${dayLabel(k)}・${(b.items || []).length} 項${(b.imgs || []).length ? '・🖼️' + b.imgs.length : ''}${ids.length ? '・' + ids.map(p => esc(aWho(p).name) + ' ' + money(c.per[p])).join('、') : ''}</small></span><b>${money(c.total != null ? c.total : c.computed)}</b></button>`; }).join('');
    sh.foot.querySelector('[data-a="ok"]').textContent = `匯入 ${sel.size} 筆`; };
  draw(); sh.body.onclick = e => { const t = e.target.closest('[data-b]'); if (!t) return; buzz(8); const id = t.dataset.b; if (sel.has(id)) sel.delete(id); else sel.add(id); draw(); };
  sh.foot.onclick = async e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(10);
    if (b.dataset.a === 'all') { if (sel.size === all.length) sel.clear(); else all.forEach(x => sel.add(x.b.id)); draw(); return; }
    if (!sel.size) { toast('請先勾選'); return; } busy('匯入中…'); let n = 0;
    try { for (const {k, b: bb} of all) { if (!sel.has(bb.id) || DB.acc.recs.some(r => r.src && r.src.bill === bb.id)) continue; const r = billToAccRec(bb, k); r.imgs = await copyImgs(bb.imgs); DB.acc.recs.push(r); bb.acc = r.id; n++; } } finally { busy(false); }
    saveAcc(); saveBills(); sh.close(); renderAcc(); toast(`✅ 已匯入 ${n} 筆`); };
}

/* ---------- 搜尋 ---------- */
function accSearch() {
  let q = '', only = false; const sh = sheet({title: '🔍 搜尋記帳', full: true});
  sh.body.innerHTML = `<div class="searchBox" style="margin-bottom:.6rem"><input id="aq" type="search" placeholder="搜尋商家、備註、金額"></div><div class="whoRow" style="margin-bottom:.6rem"><button data-a="only">🤝 只看未結清</button></div><div id="aqS"></div><div id="aqL"></div>`;
  const draw = () => { const me = accMe(), L = DB.acc.recs.filter(r => { if (only && !owePpl(r).some(p => p !== me && !(r.settled || {})[p] && accOwe(r, p))) return false; if (!q) return true;
      const c = accCat(r), s = [c.n, c.pn, r.payee, r.note, String(r.amt), acctName(r.acct), ...(isPool(r) ? ['合資', String(poolTotal(r)), ...(r.pool.mem || []).map(x => aWho(x.p).name)] : []), ...(r.split || []).map(x => aWho(x.p).name), ...(r.items || []).map(x => x.n)].join(' ').toLowerCase(); return s.includes(q); }).sort(recSort);
    const o = L.reduce((s, r) => s + (r.type === 'out' ? accMine(r) : 0), 0), i = L.reduce((s, r) => s + (r.type === 'in' ? +r.amt || 0 : 0), 0);
    $('#aqS', sh.body).innerHTML = `<div class="acSum card sm"><div class="acT out"><small>支出</small><b>${money(o)}</b></div><div class="acT in"><small>收入</small><b>${money(i)}</b></div><div class="acT bal"><small>${L.length} 筆</small><b>${money(i - o)}</b></div></div>`;
    $('#aqL', sh.body).innerHTML = L.slice(0, 200).map(r => `<div class="acDay"><span>${dayLabel(r.d)}</span></div>` + accCard(r)).join('') || '<div class="empty">找不到符合的紀錄</div>'; $('[data-a="only"]', sh.body).classList.toggle('on', only); };
  draw(); $('#aq', sh.body).oninput = e => { q = e.target.value.trim().toLowerCase(); draw(); };
  sh.body.addEventListener('click', e => { const t = e.target.closest('[data-a],[data-r]'); if (!t) return; buzz(8); if (t.dataset.a === 'only') { only = !only; draw(); } else if (t.dataset.r) { const r = DB.acc.recs.find(x => x.id === t.dataset.r); if (r) accEdit(r).then(() => draw()); } });
}

/* ---------- ② 資產 ---------- */
function renderAccAsset() {
  akApply(); const box = $('#accABody'), M = v => Acc.showAmt ? money(v) : (v < 0 ? '-' : '') + '$ ••••'; if (!box || !DB.acc) return; accAutoPay();
  const A = DB.acc.accts.filter(a => a.kind !== 'pay').map(a => ({a, b: acctBal(a)})), pos = A.filter(x => x.a.kind !== 'card').reduce((s, x) => s + x.b, 0), neg = A.filter(x => x.a.kind === 'card').reduce((s, x) => s + Math.min(0, x.b), 0);
  const debts = accDebts(), lend = Object.values(debts).reduce((s, v) => s + (v > 0 ? v : 0), 0), borrow = Object.values(debts).reduce((s, v) => s + (v < 0 ? -v : 0), 0);
  $('#accASub').textContent = `${DB.acc.accts.length} 個帳戶・按住拖曳排序`; const eye = $('#accEye'); eye.classList.toggle('on', !!Acc.showAmt); eye.innerHTML = Acc.showAmt ? '<svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg><span>隱藏</span>' : '<svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path d="M4 4l16 16"/></svg><span>顯示金額</span>';
  const nextPay = a => { const now = new Date(); let d = new Date(now.getFullYear(), now.getMonth(), Math.min(+a.payDay, 28)); if (DB.acc.autopay[a.id] === `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}` || d < new Date(now.getFullYear(), now.getMonth(), now.getDate())) d = new Date(now.getFullYear(), now.getMonth() + 1, Math.min(+a.payDay, 28)); return d; };
  const row = a => { const b = a.kind === 'pay' ? null : acctBal(a), sub = a.kind === 'card' ? (+a.payDay && a.payFrom ? `每月 ${a.payDay} 號由 ${esc(acctName(a.payFrom))} 自動還款・下次 ${(d => `${d.getMonth() + 1}/${d.getDate()}`)(nextPay(a))}` : '⚠️ 還沒設定還款日和扣款帳戶') : a.kind === 'pay' ? (a.fund ? `扣款：${esc(acctName(a.fund))}` : '⚠️ 還沒設定扣款帳戶') : '';
    return `<div class="asR card" data-ac="${a.id}"><span class="asI">${aIco(a)}</span><span class="grow"><b>${esc(a.n)}</b>${sub ? `<small>${sub}</small>` : ''}</span>${b == null ? '<span class="asPay">付款方式</span>' : `<b class="asV ${b < 0 ? 'neg' : ''}">${M(b)}</b>`}</div>`; };
  box.innerHTML = `<div class="asW"><div class="asNet card"><small>淨資產</small><strong>${M(pos + neg + lend - borrow)}</strong><div class="asNetG"><span><small>資產</small><b class="pos">${M(pos)}</b></span><span><small>負債（信用卡）</small><b class="neg">${M(-neg)}</b></span><span><small>別人欠我</small><b>${M(lend)}</b></span><span><small>我欠別人</small><b>${M(borrow)}</b></span></div></div>
    ${Object.entries(AK).map(([k, [n, i]]) => { const L = DB.acc.accts.filter(x => x.kind === k), s = k === 'pay' ? null : L.reduce((t, x) => t + acctBal(x), 0); return `<div class="asGrp" data-k="${k}"><div class="asGH"><b>${i} ${n}</b>${s == null ? '<span class="muted small">不計餘額</span>' : `<span class="${s < 0 ? 'neg' : ''}">${M(s)}</span>`}<button class="btn sm asMng" data-a="kindMng" data-kind="${k}">新增・編輯</button></div>
      ${L.map(row).join('') || `<div class="asEmpty">還沒有${n}帳戶</div>`}</div>`; }).join('')}
    <button class="btn block asKindBtn" data-a="akMng">🗂️ 編輯帳戶種類（名稱・圖示・順序）</button>
    <div class="small muted" style="margin-top:.4rem">餘額＝期初＋收入－我付的支出±轉帳</div></div>`;
  sortable($('.asW', box), {item: '.asR', scope: '.asGrp', scroller: $('#pgAccA .pgBody'), onSort(f, t, scope) { const ids = $$('.asR', scope).map(e => e.dataset.ac), mv = ids.splice(f, 1)[0]; ids.splice(t, 0, mv);
    const pos2 = DB.acc.accts.map((x, i) => ids.includes(x.id) ? i : -1).filter(i => i >= 0), objs = ids.map(id => accAcct(id)); pos2.forEach((p, i) => { DB.acc.accts[p] = objs[i]; }); saveAcc(); renderAccAsset(); }});
}
async function accAssetClick(e) {
  const t = e.target.closest('[data-a],[data-ac]'); if (!t) return; buzz(8);
  if (t.dataset.a === 'add') { const a = await newAcct(t.dataset.kind); if (a) { renderAccAsset(); editAcct(a); } return; }
  if (t.dataset.a === 'kindMng') { await acctKindManage(t.dataset.kind); renderAccAsset(); return; }
  if (t.dataset.a === 'akMng') { await akManage(); renderAccAsset(); return; }
  if (t.dataset.ac) editAcct(accAcct(t.dataset.ac));
}
function editAcct(a, done) {
  if (!a) { done && done(); return; } let kind = a.kind, pf = a.payFrom || '', fund = a.fund || '', ic = a.i, logo = a.logo || '';
  const sh = sheet({title: '編輯帳戶', full: true, foot: '<button class="btn danger" data-a="del" style="flex:0 0 auto">刪除</button><button class="btn pri" data-a="ok">儲存</button>', onClose() { done && done(); }});
  let flows = [], payUse = [], bal0Shown = null; const reload = () => { flows = DB.acc.recs.filter(r => acctFlow(r, a.id)).sort(recSort); payUse = DB.acc.recs.filter(r => r.acct === a.id).sort(recSort); }; reload();
  /* 收支明細依月份分組，可以收合；預設只打開最新的月份 */
  const moOpen = new Set(); { const f = (flows[0] || payUse[0]); if (f) moOpen.add(f.d.slice(0, 7)); }
  const draw = () => { const cur = acctBal(a); bal0Shown = String(cur); sh.body.innerHTML = `<div class="niRow"><button class="niIc" data-a="ic">${aIco({i: ic, logo, kind})}<small>換圖示</small></button><div class="field grow" style="margin:0"><label>名稱</label><input id="eaN" value="${esc(a.n)}"></div></div>
    <div class="lbl">種類</div><div class="dkSeg acKind">${Object.entries(AK).map(([k, [n, i]]) => `<button data-k="${k}" class="${kind === k ? 'on' : ''}"><span>${i}</span><b>${n}</b></button>`).join('')}</div>
    ${kind === 'pay' ? `<div class="lbl" style="margin-top:.8rem">綁定哪個帳戶扣款（記帳時預設從這裡扣）</div><div class="acAccts">${DB.acc.accts.filter(x => x.kind === 'bank' || x.kind === 'card' || x.kind === 'stored').map(x => `<button data-fd="${x.id}" class="${fund === x.id ? 'on' : ''}">${aIco(x)}<span class="acN ${[...x.n].length > 7 ? 'lg' : ''}">${esc(x.n)}</span></button>`).join('') || '<span class="muted small">先新增銀行、信用卡或儲值帳戶</span>'}</div>`
      : `<div class="field" style="margin-top:.8rem"><label>目前餘額${kind === 'card' ? '（信用卡欠款請填負數，例如 -3500）' : ''}</label><input id="eaB" value="${cur}" inputmode="decimal"></div>`}
    ${kind === 'card' ? `<div class="field"><label>每月幾號還款（1～28）</label><input id="eaD" value="${a.payDay || ''}" inputmode="numeric" placeholder="例如 5"></div><div class="lbl">從哪個帳戶自動扣款還款</div><div class="acAccts">${DB.acc.accts.filter(x => x.kind === 'bank').map(x => `<button data-pf="${x.id}" class="${pf === x.id ? 'on' : ''}">${aIco(x)}<span class="acN ${[...x.n].length > 7 ? 'lg' : ''}">${esc(x.n)}</span></button>`).join('') || '<span class="muted small">先在「銀行」新增帳戶</span>'}</div>` : ''}
    <div class="lbl" style="margin-top:1rem">${kind === 'pay' ? '用這個付款方式的紀錄' : '收支明細'}</div><button class="btn sm block" data-a="alog" style="margin-bottom:.5rem">📜 這個帳戶的異動紀錄</button>${(() => { const L = kind === 'pay' ? payUse : flows, val = r => kind === 'pay' ? -((+r.amt || 0) + poolAdv(r)) : acctFlow(r, a.id); if (!L.length) return '<div class="card"><div class="empty" style="padding:.8rem">還沒有紀錄</div></div>';
      const G = []; L.forEach(r => { const k = r.d.slice(0, 7); let g = G[G.length - 1]; if (!g || g.k !== k) G.push(g = {k, L: []}); g.L.push(r); }); const allOpen = G.every(g => moOpen.has(g.k));
      return `<div class="moBar"><span class="muted small">共 ${L.length} 筆・${G.length} 個月</span><button class="btn sm" data-a="moAll">${allOpen ? '⊟ 全部收合' : '⊞ 全部展開'}</button></div>` + G.map(g => { const op = moOpen.has(g.k), inn = g.L.reduce((t, r) => t + Math.max(0, val(r)), 0), out = g.L.reduce((t, r) => t + Math.min(0, val(r)), 0);
        return `<div class="moG card ${op ? 'on' : ''}"><button class="moH" data-mo="${g.k}"><b>${+g.k.slice(0, 4)}年${+g.k.slice(5)}月</b><small>${g.L.length} 筆</small><span class="grow"></span>${inn ? `<em class="pos">+${money(inn)}</em>` : ''}${out ? `<em class="neg">${money(out)}</em>` : ''}</button>
          ${op ? `<div class="moB">${g.L.map(r => { const v = val(r); return `<button class="acIt" data-rid="${r.id}"><span class="grow">${r.d.slice(5).replace('-', '/')} ${esc(r.payee || String(r.note || '').split('\n')[0] || accCat(r).n)}</span><b class="${v > 0 ? 'pos' : 'neg'}">${v > 0 ? '+' : ''}${money(v)}</b></button>`; }).join('')}</div>` : ''}</div>`; }).join(''); })()}`; };
  draw();
  const keepN = () => { const n = $('#eaN', sh.body); if (n) a._n = n.value; const bb = $('#eaB', sh.body); if (bb) a._b = bb.value; const dd = $('#eaD', sh.body); if (dd) a._d = dd.value; };
  sh.body.onclick = async e => { const t = e.target.closest('button'); if (!t) return; buzz(8); keepN();
    if (t.dataset.mo) { const k = t.dataset.mo; moOpen.has(k) ? moOpen.delete(k) : moOpen.add(k); }
    else if (t.dataset.a === 'moAll') { const ks = [...new Set((kind === 'pay' ? payUse : flows).map(r => r.d.slice(0, 7)))], all = ks.every(k => moOpen.has(k)); ks.forEach(k => all ? moOpen.delete(k) : moOpen.add(k)); }
    else if (t.dataset.rid) { const r = DB.acc.recs.find(x => x.id === t.dataset.rid); if (!r) return; await accEdit(r); if (!document.body.contains(sh.body)) return; reload(); const bb = $('#eaB', sh.body), edited = bb && bb.value !== bal0Shown; draw(); if (edited && a._b != null && $('#eaB', sh.body)) $('#eaB', sh.body).value = a._b; return; }   /* 改完那筆記帳回來：明細和目前餘額重新計算（沒手動改過餘額就用新的） */
    else if (t.dataset.a === 'alog') { accLogView(a.id); return; }
    else if (t.dataset.a === 'ic') { const v = await iconPick(ic, 'fin'); if (v) { ic = v; logo = ''; } }
    else if (t.dataset.k) kind = t.dataset.k; else if (t.dataset.pf) pf = t.dataset.pf; else if (t.dataset.fd) fund = t.dataset.fd; else return;
    draw(); if (a._n != null) $('#eaN', sh.body).value = a._n; if (a._b != null && $('#eaB', sh.body)) $('#eaB', sh.body).value = a._b; if (a._d != null && $('#eaD', sh.body)) $('#eaD', sh.body).value = a._d; };
  sh.foot.onclick = async e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(10); keepN(); delete a._n; delete a._b; delete a._d;
    if (b.dataset.a === 'del') { const used = DB.acc.recs.some(r => r.acct === a.id || r.to === a.id || (poolAdv(r) && r.pool.into === a.id)); if (!await ask(used ? `「${a.n}」有記帳紀錄，刪除後它們會沒有帳戶，確定嗎？` : `刪除「${a.n}」？`, '刪除', true)) return; DB.acc.accts = DB.acc.accts.filter(x => x !== a); saveAcc(); sh.close(); renderAccAsset(); return; }
    const nm = $('#eaN', sh.body).value.trim(); if (!nm) { toast('請輸入名稱'); return; }
    const wasPay = a.kind === 'pay', isPay = kind === 'pay';
    if (wasPay !== isPay && DB.acc.recs.some(r => r.acct === a.id || r.to === a.id)) { await alertBox('這個帳戶已經有記帳紀錄，不能改成（或改掉）行動支付，餘額會對不起來。請另外新增一個帳戶。'); return; }
    if (wasPay) DB.acc.recs.forEach(paySnap);   /* 改綁定前，舊紀錄先固定原本的扣款帳戶 */
    a.n = nm.slice(0, 16); a.i = ic || AK[kind][1]; a.logo = logo; a.kind = kind;
    if (kind === 'pay') { a.fund = fund; a.bal0 = 0; } else { const want = parseFloat(String($('#eaB', sh.body).value).replace(/[^\d.\-]/g, '')); const bbv = $('#eaB', sh.body).value; if (!isNaN(want) && bbv.trim() !== bal0Shown && Math.abs(want - acctBal(a)) > 0.004) a.bal0 = r2((+a.bal0 || 0) + want - acctBal(a)); }   /* 只有手動改了「目前餘額」才調整，避免畫面上的舊數字蓋掉 */
    if (kind === 'card') { a.payDay = Math.max(0, Math.min(28, parseInt($('#eaD', sh.body).value) || 0)); a.payFrom = pf; }
    saveAcc(); sh.close(); renderAccAsset(); toast('✅ 已儲存'); };
}

/* ---------- ③ 消費分析 ---------- */
const PAL = ['#b5653a', '#6f7d3c', '#c08a3e', '#8a6a4a', '#5d7f86', '#a8472f', '#9a8a3a', '#7a5c8a', '#4f7a5a', '#b58a6a', '#6a6a6a', '#c27a5a'];
/* 期間：日 d／週 w／月 m／半年 h／年 y。Acc.sp = {u, a: 錨點日期 'YYYY-MM-DD'} */
const SPU = [['d', '日'], ['w', '週'], ['m', '月'], ['h', '半年'], ['y', '年']];
function spRange(u, a) { const d = new Date(a + 'T00:00:00'), Y = d.getFullYear(), M = d.getMonth();
  if (u === 'd') return {s: ymd(d), e: ymd(d), lab: `${M + 1}月${d.getDate()}日（${'日一二三四五六'[d.getDay()]}）`, days: 1};
  if (u === 'w') { const s0 = new Date(d); s0.setDate(d.getDate() - (d.getDay() + 6) % 7); const e0 = new Date(s0); e0.setDate(s0.getDate() + 6); return {s: ymd(s0), e: ymd(e0), lab: `${s0.getMonth() + 1}/${s0.getDate()} – ${e0.getMonth() + 1}/${e0.getDate()}`, days: 7, s0}; }
  if (u === 'm') { const n = new Date(Y, M + 1, 0).getDate(); return {s: ymd(new Date(Y, M, 1)), e: ymd(new Date(Y, M, n)), lab: `${Y}年${M + 1}月`, days: n}; }
  if (u === 'h') { const h = M < 6 ? 0 : 6, s0 = new Date(Y, h, 1), e0 = new Date(Y, h + 6, 0); return {s: ymd(s0), e: ymd(e0), lab: `${Y}年${h ? '下' : '上'}半年（${h + 1}–${h + 6}月）`, days: Math.round((e0 - s0) / 864e5) + 1, h}; }
  const e0 = new Date(Y, 12, 0); return {s: `${Y}-01-01`, e: `${Y}-12-31`, lab: `${Y}年`, days: Math.round((e0 - new Date(Y, 0, 1)) / 864e5) + 1}; }
function spShift(u, a, k) { const d = new Date(a + 'T00:00:00'); if (u === 'd') d.setDate(d.getDate() + k); else if (u === 'w') d.setDate(d.getDate() + 7 * k); else if (u === 'm') { d.setDate(1); d.setMonth(d.getMonth() + k); } else if (u === 'h') { d.setDate(1); d.setMonth(d.getMonth() + 6 * k); } else { d.setDate(1); d.setFullYear(d.getFullYear() + k); } return ymd(d); }
const kMoney = v => { v = Math.round(v); const a = Math.abs(v); return a >= 1e4 ? (v / 1e4).toFixed(a >= 1e5 ? 0 : 1) + '萬' : a >= 1000 ? (v / 1000).toFixed(1) + 'k' : String(v); };
/* 甜甜圈圖：G = [{n, i, v, c}] */
function donut(G, tot, title, sz = 180) { const R = sz * .39, r0 = sz * .25, c = sz / 2; let ang = -Math.PI / 2; const P = (an, rr) => [c + rr * Math.cos(an), c + rr * Math.sin(an)].map(n => n.toFixed(2)).join(' ');
  const arcs = G.filter(g => g.v > 0).map(g => { const a = g.v / (tot || 1) * Math.PI * 2, a2 = ang + a, big = a > Math.PI ? 1 : 0;
    const d = a > Math.PI * 2 - .001 ? `M ${c} ${c - R} A ${R} ${R} 0 1 1 ${c - .01} ${c - R} L ${c - .01} ${c - r0} A ${r0} ${r0} 0 1 0 ${c} ${c - r0} Z` : `M ${P(ang, R)} A ${R} ${R} 0 ${big} 1 ${P(a2, R)} L ${P(a2, r0)} A ${r0} ${r0} 0 ${big} 0 ${P(ang, r0)} Z`; ang = a2; return `<path d="${d}" fill="${g.c}" stroke="var(--surface)" stroke-width="1.5"/>`; }).join('');
  return `<svg viewBox="0 0 ${sz} ${sz}" class="stSvg">${arcs || `<circle cx="${c}" cy="${c}" r="${(R + r0) / 2}" fill="none" stroke="var(--border-soft)" stroke-width="${R - r0}"/>`}<text x="${c}" y="${c - 4}" text-anchor="middle" class="stC1">${esc(title)}</text><text x="${c}" y="${c + 15}" text-anchor="middle" class="stC2">${money(tot)}</text></svg>`; }
function renderAccStat() {
  const box = $('#accSBody'); if (!box || !DB.acc) return; if (!Acc.sp) Acc.sp = {u: 'm', a: ymd(new Date())};
  const {u, a} = Acc.sp, Rg = spRange(u, a), Pg = spRange(u, spShift(u, a, -1)), inR = (r, g) => r.d && r.d >= g.s && r.d <= g.e;
  const isOpt = r => { const f = catFind('out', r.cat); return f.s ? !!f.s.opt : f.p ? !!f.p.opt : false; };
  const outs = DB.acc.recs.filter(r => r.type === 'out' && inR(r, Rg)), ins = DB.acc.recs.filter(r => r.type === 'in' && inR(r, Rg));
  const tot = outs.reduce((t, r) => t + accMine(r), 0), inc = ins.reduce((t, r) => t + (+r.amt || 0), 0), last = DB.acc.recs.filter(r => r.type === 'out' && inR(r, Pg)).reduce((t, r) => t + accMine(r), 0);
  /* 合資消費另外統計，不算必要也不算非必要 */
  const poolL = outs.filter(isPool), soloL = outs.filter(r => !isPool(r)), pool = poolSum(poolL), base = r2(tot - pool);
  const optL = soloL.filter(isOpt), essL = soloL.filter(r => !isOpt(r)), opt = r2(optL.reduce((t, r) => t + accMine(r), 0)), ess = r2(base - opt);
  /* 依母分類分組（含子分類） */
  const grp = L => { const by = {}; L.forEach(r => { const f = catFind('out', r.cat), k = f.p ? f.p.id : '_'; const g = by[k] = by[k] || {id: k, n: f.p ? f.p.n : '其他', i: f.p ? f.p.i : '📦', v: 0, cnt: 0, subs: {}}; const v = accMine(r); g.v += v; g.cnt++; const sk = f.s ? f.s.id : '_'; const sg = g.subs[sk] = g.subs[sk] || {n: f.s ? f.s.n : g.n, i: f.s ? f.s.i || '' : g.i, v: 0}; sg.v += v; });
    return Object.values(by).filter(g => g.v > 0).sort((x, y) => y.v - x.v).map((g, i) => Object.assign(g, {c: PAL[i % PAL.length]})); };
  const G = grp(soloL), GE = grp(essL), GO = grp(optL);
  if (pool > 0) { const subs = {}; poolL.forEach(r => { const c = accCat(r), k = r.cat || '_', s = subs[k] = subs[k] || {n: c.n, i: c.i, v: 0}; s.v += accMine(r); }); G.push({id: 'pool', n: '合資', i: '👛', v: pool, cnt: poolL.length, subs, c: POOL_C}); G.sort((x, y) => y.v - x.v); const P2 = PAL.filter(c => c !== POOL_C); let k = 0; G.forEach(g => { if (g.id !== 'pool') g.c = P2[k++ % P2.length]; }); }
  /* 趨勢：每一格分必要／非必要 */
  const B = []; const bk = (lab, s, e, tip) => { const L = outs.filter(r => r.d >= s && r.d <= e), o = L.filter(r => !isPool(r) && isOpt(r)).reduce((t, r) => t + accMine(r), 0), p = poolSum(L), all = L.reduce((t, r) => t + accMine(r), 0); B.push({lab, tip, e: r2(all - o - p), o, p, v: all, inc: ins.filter(r => r.d >= s && r.d <= e).reduce((t, r) => t + (+r.amt || 0), 0)}); };
  if (u === 'w' || u === 'm') { const d0 = new Date(Rg.s + 'T00:00:00'); for (let k = 0; k < Rg.days; k++) { const d = new Date(d0); d.setDate(d0.getDate() + k); const x = ymd(d); bk(u === 'w' ? '一二三四五六日'[k] : (k === 0 || (k + 1) % 5 === 0 ? String(k + 1) : ''), x, x, `${d.getMonth() + 1}/${d.getDate()}（${'日一二三四五六'[d.getDay()]}）`); } }
  else if (u === 'h' || u === 'y') { const Y = +Rg.s.slice(0, 4), m0 = +Rg.s.slice(5, 7) - 1, n = u === 'h' ? 6 : 12; for (let k = 0; k < n; k++) { const m = m0 + k, s0 = ymd(new Date(Y, m, 1)), e0 = ymd(new Date(Y, m + 1, 0)); bk(`${m + 1}月`, s0, e0, `${Y}年${m + 1}月`); } }
  const bmx = Math.max(1, ...B.map(x => x.v));
  /* 星期幾 */
  const WD = [0, 0, 0, 0, 0, 0, 0]; outs.forEach(r => { WD[(new Date(r.d + 'T00:00:00').getDay() + 6) % 7] += accMine(r); }); const wmx = Math.max(1, ...WD);
  const byPy = {}; outs.forEach(r => { const n = r.payee || accCat(r).n; const o = byPy[n] = byPy[n] || {v: 0, c: 0}; o.v += accMine(r); o.c++; }); const PY = Object.entries(byPy).sort((x, y) => y[1].v - x[1].v).slice(0, 8);
  const big = outs.slice().sort((x, y) => accMine(y) - accMine(x)).slice(0, 5), chg = last ? (tot - last) / last * 100 : 0, uN = {d: '天', w: '週', m: '月', h: '半年', y: '年'}[u], pN = {d: '昨天', w: '上週', m: '上個月', h: '上個半年', y: '去年'}[u];
  /* 自動分析重點 */
  const tips = []; if (tot) { if (G[0]) tips.push(`花最多的是 <b>${esc(G[0].i)} ${esc(G[0].n)}</b>，${money(G[0].v)}，佔 ${(G[0].v / tot * 100).toFixed(0)}%`);
    if (last) tips.push(`比${pN}${chg > 0 ? '多' : '少'}花 <b>${money(Math.abs(tot - last))}</b>（${chg > 0 ? '▲' : '▼'} ${Math.abs(chg).toFixed(0)}%）`);
    tips.push(opt ? `非必要消費 ${money(opt)}，佔 ${(opt / (base || 1) * 100).toFixed(0)}%${GO[0] ? `，最多的是 ${esc(GO[0].i)} ${esc(GO[0].n)}` : ''}${opt / (base || 1) > .3 ? '；超過三成了，可以從這類開始減少' : ''}` : '這段期間沒有非必要消費 👍'); if (pool) tips.push(`👛 合資 ${poolL.length} 次，我出 ${money(pool)}`);
    if (u !== 'd' && Rg.days > 1) tips.push(`平均每天 ${money(Math.round(tot / Rg.days))}，每筆平均 ${money(Math.round(tot / outs.length))}`);
    if (u !== 'd' && u !== 'w') { const w = WD.indexOf(Math.max(...WD)); tips.push(`星期${'一二三四五六日'[w]}花最多（${money(WD[w])}）`); }
    if (inc) tips.push(`收入 ${money(inc)}，${inc >= tot ? `存下 <b class="pos">${money(inc - tot)}</b>（儲蓄率 ${((inc - tot) / inc * 100).toFixed(0)}%）` : `<b class="neg">超支 ${money(tot - inc)}</b>`}`); }
  /* 收支總覽：實際付出（含幫別人付的）、結餘、總資產 */
  const me = accMe(), today = ymd(new Date()), endD = Rg.e < today ? Rg.e : today, preD = ymd(new Date(new Date(Rg.s + 'T00:00:00').getTime() - 864e5));
  const paid = DB.acc.recs.filter(r => (r.type === 'out' || r.type === 'loss') && inR(r, Rg) && (r.payer || me) === me).reduce((t, r) => t + (+r.amt || 0), 0);
  const lossR = DB.acc.recs.filter(r => r.type === 'loss' && inR(r, Rg)).reduce((t, r) => t + (+r.amt || 0), 0), bal = inc - tot - lossR, cash = inc - paid;
  const hasA = DB.acc.accts.some(a => a.kind !== 'pay'), aNowP = hasA && Rg.s <= today ? assetPt(endD) : null, aNow = aNowP && !aNowP.no ? aNowP.v : null, aPreP = assetPt(preD), aPre = aPreP.v;
  const ovHtml = u === 'd' ? '' : `<div class="stLbl">💼 收支總覽</div><div class="stKpi stKpi2"><div class="card"><small>實際收支</small><b class="${cash < 0 ? 'neg' : 'pos'}">${cash < 0 ? '-' : '+'}${money(Math.abs(cash))}</b><em>${!paid && !inc ? '—' : cash < 0 ? '支出大於收入' : '收入大於支出'}</em></div>
      <div class="card"><small>結餘</small><b class="${bal < 0 ? 'neg' : 'pos'}">${money(bal)}</b><em>${inc ? (bal >= 0 ? `存下 ${(bal / inc * 100).toFixed(0)}%` : `超支 ${money(-bal)}`) : tot ? '沒有收入' : '—'}</em></div>
      <div class="card"><small>總資產</small><b class="${aNow < 0 ? 'neg' : ''}">${aNow == null ? '—' : money(aNow)}</b><em class="${aNow - aPre < 0 ? 'neg' : 'pos'}">${aNow == null ? (!hasA ? '還沒有帳戶' : aNowP && aNowP.no ? '還沒有紀錄' : '還沒到') : aPreP.no ? '記帳第一期' : `${aNow - aPre < 0 ? '▼' : '▲'} ${money(Math.abs(aNow - aPre))}`}</em></div></div>
    <div class="stNote small muted">實際收支＝收入－實付（${money(paid)}）；結餘＝收入－我的支出${lossR ? '－遺失' : ''}；總資產＝帳戶餘額。</div>`;
  const legend = (L, T, key) => L.map(g => `<button class="stL" data-sp="${key}:${g.id}"><i style="background:${g.c}"></i><span class="grow">${esc(g.i)} ${esc(g.n)}<small class="muted"> ${g.cnt} 筆</small></span><b>${money(g.v)}</b><em>${(g.v / (T || 1) * 100).toFixed(0)}%</em></button>
      ${Acc.statOpen === key + ':' + g.id ? `<div class="stSubs">${Object.values(g.subs).sort((x, y) => y.v - x.v).map(sb => `<div><span class="grow">${esc(sb.i)} ${esc(sb.n)}</span><b>${money(sb.v)}</b><em class="muted">${(sb.v / g.v * 100).toFixed(0)}%</em><span class="stBar"><i style="width:${(sb.v / g.v * 100).toFixed(1)}%;background:${g.c}"></i></span></div>`).join('')}</div>` : ''}`).join('');
  const sel = Acc.bk != null && B[Acc.bk] ? B[Acc.bk] : null;
  /* 全部消費紀錄：這段期間每一筆，依日期分段（日／週／月＝每天一段，半年／年＝每月一段），每段可以收合 */
  const allRecsHtml = () => { const L = DB.acc.recs.filter(r => r.type !== 'tr' && r.type !== 'loan' && inR(r, Rg));   /* 借款不是消費，不列在這裡 */ if (!L.length) return '';
    const asc = !!Acc.agAsc, byM = u === 'h' || u === 'y', gk = r => byM ? r.d.slice(0, 7) : r.d, G = {};
    L.forEach(r => (G[gk(r)] = G[gk(r)] || []).push(r)); const keys = Object.keys(G).sort(); if (!asc) keys.reverse();
    const op = Acc.agOpen = Acc.agOpen || {}, isOp = k => op[k] != null ? op[k] : u === 'd';
    const lab = k => byM ? `${+k.slice(0, 4)}年${+k.slice(5, 7)}月` : `${+k.slice(5, 7)}/${+k.slice(8, 10)}（${'日一二三四五六'[new Date(k + 'T00:00:00').getDay()]}）`;
    const row = r => { const c = accCat(r), out = r.type === 'out' || r.type === 'loss', mine = r.type === 'loss' ? +r.amt || 0 : out ? accMine(r) : +r.amt || 0, tot = +r.amt || 0;
      return `<button class="stAR" data-r="${r.id}"><span class="stARi">${esc(c.i)}</span><span class="grow"><b>${esc(r.payee || c.n)}${isPool(r) ? ' <small class="optTag pool">合資</small>' : out && isOpt(r) ? ' <small class="optTag">非必要</small>' : ''}</b><small>${byM ? r.d.slice(5).replace('-', '/') + ' ' : ''}${esc(r.t || '')}${r.t || byM ? '・' : ''}${esc(c.n)}${r.type === 'loss' ? '・遺失' : ''}${isPool(r) ? (poolTotal(r) - mine > .005 ? `・總額 ${money(poolTotal(r))}` : '') : out && Math.abs(mine - tot) > .005 ? `・總額 ${money(tot)}` : ''}</small></span><b class="${out ? 'neg' : 'pos'}">${out ? '-' : '+'}${money(mine)}</b></button>`; };
    return `<div class="stCard card"><div class="stH"><b>📋 全部紀錄<small class="muted" style="font-weight:600;white-space:nowrap"> ${L.length} 筆</small></b><span class="stAGb"><button class="btn sm" data-a="agSort">${asc ? '舊→新' : '新→舊'}</button>${keys.length > 1 ? `<button class="btn sm" data-a="agAll">${keys.every(isOp) ? '全部收合' : '全部展開'}</button>` : ''}</span></div>
      ${keys.map(k => { const R = G[k].slice().sort((x, y) => (x.d + (x.t || '')).localeCompare(y.d + (y.t || '')) * (asc ? 1 : -1)), o = R.filter(r => r.type === 'out' || r.type === 'loss').reduce((t, r) => t + (r.type === 'loss' ? +r.amt || 0 : accMine(r)), 0), i = R.filter(r => r.type === 'in').reduce((t, r) => t + (+r.amt || 0), 0);
        return `<div class="stAG ${isOp(k) ? 'on' : ''}"><button class="stAGh" data-ag="${k}"><span class="grow"><b>${lab(k)}</b><small>${R.length} 筆</small></span><span class="stAGt">${o ? `<b class="neg">-${money(o)}</b>` : ''}${i ? `<b class="pos">+${money(i)}</b>` : ''}</span></button>${isOp(k) ? `<div class="stAGl">${R.map(row).join('')}</div>` : ''}</div>`; }).join('')}</div>`; };
  box.innerHTML = `<div class="spSeg">${SPU.map(([k, n]) => `<button data-u="${k}" class="${u === k ? 'on' : ''}">${n}</button>`).join('')}</div>
    <div class="spNav"><button class="btn" data-a="sp-">◀</button><button class="btn spLab" data-a="spPick">${Rg.lab}</button><button class="btn" data-a="sp+">▶</button></div>
    <div class="stKpi"><div class="card"><small>我的支出</small><b class="neg">${money(tot)}</b><em class="${chg > 0 ? 'neg' : 'pos'}">${last ? `${chg > 0 ? '▲' : '▼'} ${Math.abs(chg).toFixed(0)}% vs ${pN}` : `${pN}沒有資料`}</em></div>
      <div class="card"><small>收入</small><b class="pos">${money(inc)}</b><em>${inc || tot ? `結餘 ${money(inc - tot)}` : '—'}</em></div>
      <div class="card"><small>${u === 'd' ? '筆數' : '平均每天'}</small><b>${u === 'd' ? outs.length + ' 筆' : money(Math.round(tot / Rg.days))}</b><em>${outs.length} 筆支出</em></div></div>
    ${ovHtml}
    ${tips.length ? `<div class="stCard card"><div class="stH"><b>💡 分析重點</b></div><ul class="stTips">${tips.map(t => `<li>${t}</li>`).join('')}</ul></div>` : ''}
    ${assetHistHtml(u, Rg, endD)}
    ${B.length ? `<div class="stCard card"><div class="stH"><b>📊 ${u === 'w' ? '這週每天' : u === 'm' ? '每天' : '每個月'}支出</b><span class="stKey"><i class="ess"></i>必要 <i class="opt"></i>非必要${pool ? ' <i class="pool"></i>合資' : ''}</span></div>
      <div class="stBars n${B.length > 12 ? 'm' : ''}">${B.map((x, k) => `<button class="stBk ${Acc.bk === k ? 'on' : ''}" data-bk="${k}">${B.length <= 12 && x.v ? `<small class="stV">${kMoney(x.v)}</small>` : ''}<span class="stCol"><span class="stStk" style="height:${(x.v / bmx * 100).toFixed(1)}%"><i class="pool" style="flex:${x.p}"></i><i class="opt" style="flex:${x.o}"></i><i class="ess" style="flex:${x.e}"></i></span></span><em>${x.lab}</em></button>`).join('')}</div>
      <div class="stSel">${sel ? `<b>${sel.tip}</b>　支出 ${money(sel.v)}（必要 ${money(sel.e)}・非必要 ${money(sel.o)}${sel.p ? `・合資 ${money(sel.p)}` : ''}）${u === 'h' || u === 'y' ? `・收入 ${money(sel.inc)}` : ''}` : '<span class="muted">點長條看當天／當月的金額</span>'}</div>
      ${u === 'h' || u === 'y' ? `<div class="stTbl"><div class="th"><span>月份</span><span>支出</span><span>非必要</span><span>收入</span><span>結餘</span></div>${B.map(x => `<div><span>${x.lab}</span><span class="neg">${kMoney(x.v)}</span><span>${kMoney(x.o)}</span><span class="pos">${kMoney(x.inc)}</span><span class="${x.inc - x.v < 0 ? 'neg' : 'pos'}">${kMoney(x.inc - x.v)}</span></div>`).join('')}</div>` : ''}
      <div class="small muted">最高 ${money(Math.max(0, ...B.map(x => x.v)))}・平均每${u === 'h' || u === 'y' ? '月' : '天'} ${money(Math.round(tot / B.length))}</div></div>` : ''}
    ${G.length ? `<div class="stPie card"><div class="stH"><b>🍩 支出分類</b></div>${donut(G, tot, '支出')}<div class="stLeg">${legend(G, tot, 'a')}</div></div>` : `<div class="empty mealEmpty"><span class="big">📊</span>這段期間還沒有支出紀錄</div>`}
    <div class="stCard card"><div class="stH"><b>🧭 必要／非必要</b><button class="btn sm" data-a="optCfg">設定</button></div>
      <div class="stOpt"><div class="stOptBar"><i style="width:${base ? (ess / base * 100).toFixed(1) : 100}%"></i></div><div class="stOptL"><span><i class="ess"></i>必要 <b>${money(ess)}</b>（${base ? (ess / base * 100).toFixed(0) : 0}%）</span><span><i class="opt"></i>非必要 <b>${money(opt)}</b>（${base ? (opt / base * 100).toFixed(0) : 0}%）</span></div></div>
      ${pool ? `<div class="small muted">合資 ${money(pool)} 另外統計，不在這裡。</div>` : ''}
      ${base ? `<div class="stTwo"><div><div class="lbl">✅ 必要消費的分類佔比</div>${GE.length ? donut(GE, ess, '必要', 150) + `<div class="stLeg">${legend(GE, ess, 'e')}</div>` : '<div class="small muted">沒有必要消費</div>'}</div>
        <div><div class="lbl">🎈 非必要消費的分類佔比</div>${GO.length ? donut(GO, opt, '非必要', 150) + `<div class="stLeg">${legend(GO, opt, 'o')}</div>` : '<div class="small muted">沒有非必要消費 👍</div>'}</div></div>` : ''}
      ${opt ? `<div class="stTip">💡 如果非必要消費少一半，這個${uN}可以多存 <b>${money(Math.round(opt / 2))}</b>${u !== 'y' ? `，一年大約 <b>${money(Math.round(opt / 2 / Rg.days * 365))}</b>` : ''}。</div>` : ''}</div>
    ${poolL.length ? (() => { const withT = poolL.filter(r => +r.pool.total > 0), tSum = r2(withT.reduce((t, r) => t + poolTotal(r), 0)), mSum = r2(withT.reduce((t, r) => t + accMine(r), 0)), who = {};
      poolL.forEach(r => (r.pool.mem || []).forEach(m => { who[m.p] = (who[m.p] || 0) + 1; }));
      return `<div class="stCard card poolCard"><div class="stH"><b>👛 合資消費</b></div><div class="poolKpi"><span><small>我出合計</small><b class="neg">${money(pool)}</b></span><span><small>次數</small><b>${poolL.length} 次</b></span><span><small>消費總額</small><b>${tSum ? money(tSum) : '—'}</b></span><span><small>我的負擔比例</small><b>${tSum ? Math.round(mSum / tSum * 100) + '%' : '—'}</b></span></div>
        ${Object.keys(who).length ? `<div class="small muted poolWho">一起合資：${Object.entries(who).sort((x, y) => y[1] - x[1]).map(([p, n]) => `${esc(aWho(p).name)} ${n} 次`).join('、')}</div>` : ''}
        ${poolL.slice().sort(recSort).slice(0, 10).map(r => `<div class="acIt" data-r="${r.id}"><span class="grow">${r.d.slice(5).replace('-', '/')} ${esc(accCat(r).i)} ${esc(r.payee || accCat(r).n)}${+r.pool.total > 0 ? `<small class="muted">總額 ${money(poolTotal(r))}</small>` : ''}</span><b class="neg">${money(accMine(r))}</b></div>`).join('')}${poolL.length > 10 ? `<div class="small muted">還有 ${poolL.length - 10} 筆，看上面的「全部紀錄」</div>` : ''}</div>`; })() : ''}
    ${u !== 'd' && u !== 'w' && tot ? `<div class="stCard card"><div class="stH"><b>📆 星期幾花最多</b></div><div class="stWd">${WD.map((v, k) => `<div><small class="stV">${v ? kMoney(v) : ''}</small><span><i style="height:${(v / wmx * 100).toFixed(1)}%"></i></span><em>${'一二三四五六日'[k]}</em></div>`).join('')}</div></div>` : ''}
    ${allRecsHtml()}
    ${big.length ? `<div class="stCard card"><div class="stH"><b>🔝 最大筆的支出</b></div>${big.map(r => `<div class="acIt" data-r="${r.id}"><span class="grow">${r.d.slice(5).replace('-', '/')} ${esc(accCat(r).i)} ${esc(r.payee || accCat(r).n)}${isPool(r) ? ' <small class="optTag pool">合資</small>' : isOpt(r) ? ' <small class="optTag">非必要</small>' : ''}</span><b class="neg">${money(accMine(r))}</b></div>`).join('')}</div>` : ''}
    ${PY.length ? `<div class="stCard card"><div class="stH"><b>🏪 最常花錢的地方</b></div>${PY.map(([n, o]) => `<div class="stPy"><span class="grow">${esc(n)}<small class="muted"> ${o.c} 次</small></span><b>${money(o.v)}</b><span class="stBar"><i style="width:${(o.v / PY[0][1].v * 100).toFixed(1)}%"></i></span></div>`).join('')}</div>` : ''}
    ${(() => { const LL = DB.acc.recs.filter(r => r.type === 'loss'), lm = LL.filter(r => inR(r, Rg)); if (!LL.length) return ''; const byA = {}; lm.forEach(r => { const k = acctName(r.acct) || '未指定'; byA[k] = (byA[k] || 0) + (+r.amt || 0); });
      return `<div class="stCard card"><div class="stH"><b>💸 金額遺失</b></div><div class="stLossG"><span><small>這個${uN}</small><b class="neg">${money(lm.reduce((t, r) => t + (+r.amt || 0), 0))}</b></span><span><small>全部</small><b class="neg">${money(LL.reduce((t, r) => t + (+r.amt || 0), 0))}</b></span></div>
        ${Object.keys(byA).length ? Object.entries(byA).map(([k, v]) => `<div class="acIt"><span class="grow">${esc(k)}</span><b class="neg">${money(v)}</b></div>`).join('') : '<div class="small muted">這段期間沒有遺失 👍</div>'}</div>`; })()}`;
  $('#accSSub').textContent = Rg.lab;
}
async function accStatClick(e) {
  const t = e.target.closest('[data-a],[data-sp],[data-r],[data-u],[data-bk],[data-ag],[data-ahu],[data-ah]'); if (!t) return; buzz(8); const a = t.dataset.a, sp = Acc.sp;
  if (t.dataset.ah != null) { const k = +t.dataset.ah; Acc.ahSel = Acc.ahSel === k ? null : k; renderAccStat(); return; }
  if (t.dataset.ag) { const k = t.dataset.ag, op = Acc.agOpen = Acc.agOpen || {}; const cur = op[k] != null ? op[k] : sp.u === 'd'; op[k] = !cur; renderAccStat(); return; }
  if (a === 'agSort') { Acc.agAsc = !Acc.agAsc; renderAccStat(); return; }
  if (a === 'agAll') { const op = Acc.agOpen = Acc.agOpen || {}, hs = [...document.querySelectorAll('#accSBody [data-ag]')].map(x => x.dataset.ag), all = hs.every(k => op[k] != null ? op[k] : sp.u === 'd'); hs.forEach(k => { op[k] = !all; }); renderAccStat(); return; }
  if (t.dataset.u) { sp.u = t.dataset.u; Acc.bk = null; Acc.ahSel = null; renderAccStat(); return; }
  if (t.dataset.bk != null) { const k = +t.dataset.bk; Acc.bk = Acc.bk === k ? null : k; renderAccStat(); return; }
  if (t.dataset.sp) { Acc.statOpen = Acc.statOpen === t.dataset.sp ? '' : t.dataset.sp; renderAccStat(); return; }
  if (t.dataset.r) { const r = DB.acc.recs.find(x => x.id === t.dataset.r); if (r) accEdit(r).then(renderAccStat); return; }
  if (a === 'sp-' || a === 'sp+') { sp.a = spShift(sp.u, sp.a, a === 'sp-' ? -1 : 1); Acc.bk = null; Acc.ahSel = null; renderAccStat(); }
  else if (a === 'spPick') { const d = new Date(sp.a + 'T00:00:00'); if (sp.u === 'd' || sp.u === 'w') { const v = await datePick(sp.a); if (v) { sp.a = v; renderAccStat(); } }
    else { const r = await ymPick(d.getFullYear(), d.getMonth(), sp.u === 'm' ? 'm' : 'y'); if (r) { sp.a = ymd(new Date(r[0], r[1], 1)); Acc.bk = null; renderAccStat(); } } }
  else if (a === 'optCfg') optCfg();
}
function optCfg() {
  const sh = sheet({title: '🧭 哪些算非必要消費？', full: true}); const draw = () => sh.body.innerHTML = `<div class="small muted" style="margin:-.2rem 0 .7rem">點一下切換，亮起＝「非必要」。</div>` + DB.acc.cats.out.map(p => `<div class="lbl">${esc(p.i)} ${esc(p.n)}</div><div class="acCfgL">${(p.subs || []).map(s => `<button data-o="${s.id}" class="${s.opt ? 'on' : ''}">${esc(s.i || '')} ${esc(s.n)}</button>`).join('')}</div>`).join('');
  draw(); sh.body.onclick = e => { const t = e.target.closest('[data-o]'); if (!t) return; buzz(8); const f = catFind('out', t.dataset.o); if (f.s) { f.s.opt = f.s.opt ? 0 : 1; saveAcc(); draw(); renderAccStat(); } };
}

/* ---------- ④ 設定 ---------- */
/* ---------- 記帳區的地點地圖：只顯示店名、地址、位置和消費紀錄；跟日日帳本的地圖分開，只共用店名 ----------
   位置來源：日日帳本地圖上的收藏（同名就算連結）＞ 在記帳這邊自己釘選的位置 DB.acc.locs[店名] */
const AM = {map: null, marks: [], q: '', f: 'all', area: null, sel: '', tw: new Map(), me: null, res: [], rMarks: [], gseq: 0};
/* 收合狀態記在 S.amFold（沒記過的分類預設收合） */
const amFolded = k => { const F = S.amFold || {}; return F[k] !== false; };
function storeLoc(n) { n = String(n || '').trim(); if (!n) return null; const p = (DB.places || []).find(x => x.name === n && x.lat != null);
  if (p) return {lat: p.lat, lon: p.lon, addr: p.addr || '', fav: true, pid: p.id}; const l = (DB.acc.locs || {})[n]; return l ? Object.assign({own: true}, l) : null; }
/* 記帳的消費統計（依店名） */
function accStoreStats() { const m = {}; DB.acc.recs.forEach(r => { const n = (r.payee || '').trim(); if (!n || r.type === 'tr') return; const o = m[n] = m[n] || {cnt: 0, sum: 0, last: ''}; o.cnt++; o.sum += r.type === 'out' || r.type === 'loss' ? accMine(r) : 0; if (r.d > o.last) o.last = r.d; }); return m; }
/* 地圖上的店：日日帳本所有收藏 ＋ 記帳裡出現過、但不在收藏裡的店（台電這類只用在記帳的不算） */
function accStores() { const A = DB.acc, st = accStoreStats(), out = [], seen = new Set();
  (DB.places || []).forEach(p => { if (seen.has(p.name)) return; seen.add(p.name); out.push({n: p.name, place: p, cat: pCats(p)[0], cats: pCats(p), loc: p.lat != null ? {lat: p.lat, lon: p.lon, addr: p.addr || '', fav: true} : null, st: st[p.name]}); });
  const add = n => { n = (n || '').trim(); if (!n || seen.has(n) || isPcatPayee(n)) return; seen.add(n); const l = (A.locs || {})[n]; out.push({n, cat: '_acc', loc: l ? Object.assign({own: true}, l) : null, st: st[n]}); };
  A.recs.forEach(r => { if (r.type !== 'tr') add(r.payee); }); A.payees.forEach(y => { if (isShopG(y.g)) add(y.n); });
  return out; }
function amTown(o) { if (!o.loc || !TW.ready) return null; const k = o.loc.lat + ',' + o.loc.lon; let t = AM.tw.get(k); if (t === undefined) { const tw = TW.townAt(o.loc.lon, o.loc.lat); t = tw ? {c: tw.county, t: tw.name} : null; AM.tw.set(k, t); } return t; }
const amInArea = o => { const a = AM.area; if (!a) return true; const ok = t => !!t && t.c === a.c && (!a.t || t.t === a.t); if (o.place && isTruck(o.place)) return tkSpots(o.place).some(s => ok(amTown({loc: s}))); return ok(amTown(o)); };
const amCat = id => id === '_acc' ? {id, name: '記帳商家', icon: '📒', color: '#8a6d4b'} : catOf(id);
async function renderAccMap() {
  TW.init(); const all = accStores(), q = AM.q.toLowerCase();
  const inQ = o => !q || o.n.toLowerCase().includes(q) || (o.loc && (o.loc.addr || '').toLowerCase().includes(q));
  const base = all.filter(o => amInArea(o) && inQ(o)), cnt = k => base.filter(o => k === 'all' || (o.cats || [o.cat]).includes(k)).length;
  if (AM.f !== 'all' && !cnt(AM.f)) AM.f = 'all';
  const V = base.filter(o => AM.f === 'all' || (o.cats || [o.cat]).includes(AM.f)), pinned = all.filter(o => o.loc).length;
  $('#accMSub').textContent = `${all.length} 個地點・${pinned} 個在地圖上`;
  const co = DB.acc.amCord || [], cats0 = DB.cats.map(c => c.id).concat(['', '_acc']), cats = cats0.map((k, i) => [k, co.indexOf(k) < 0 ? 1e4 + i : co.indexOf(k)]).sort((a, b) => a[1] - b[1]).map(x => x[0]).filter(k => cnt(k));
  const ordOf = k => ((DB.acc.amOrd || {})[k]) || [], anyOpen = AM.f === 'all' && cats.some(k => !amFolded(k));
  const towns = AM.area && TW.counties[AM.area.c] ? TW.counties[AM.area.c].towns : [];
  const chX = ($('#accMList .amChips') || {}).scrollLeft || 0;   /* 重畫時保留分類列的捲動位置，不要每次跳回最前面 */
  $('#accMList').innerHTML = `<div class="amChips">${[['all', '🗺️ 全部', '']].concat(cats.map(k => { const c = amCat(k); return [k, `${c.icon} ${c.name}`, c.color]; })).map(([k, t, c]) => `<button class="chip ${AM.f === k ? 'on' : ''}" data-f="${k}" ${c ? `style="--c:${c}"` : ''}>${esc(t)} <span class="n">${cnt(k)}</span></button>`).join('')}<button class="chip mng" data-a="pcatMng">新增・編輯</button></div>`;
  /* 縣市／鄉鎮篩選放在地圖裡、搜尋框下面 */
  AM.areaHtml = TW.ready ? `<div class="amArea"><select id="amC" aria-label="選擇縣市"><option value="">全部縣市</option>${TW.names.map(n => `<option ${AM.area && AM.area.c === n ? 'selected' : ''}>${n}</option>`).join('')}</select><select id="amT" aria-label="選擇鄉鎮市區" ${AM.area ? '' : 'disabled'}><option value="">全部鄉鎮市區</option>${towns.map(t => `<option ${AM.area && AM.area.t === t.name ? 'selected' : ''}>${t.name}</option>`).join('')}</select>${AM.area ? '<button class="ic amArX" data-a="arX" aria-label="清除地區">✕</button>' : ''}</div>` : '';
  { const ch = $('#accMList .amChips'); if (ch) { ch.scrollLeft = chX; const on = $('.chip.on', ch); if (on && (on.offsetLeft < ch.scrollLeft || on.offsetLeft + on.offsetWidth > ch.scrollLeft + ch.clientWidth)) ch.scrollLeft = on.offsetLeft - ch.clientWidth / 2 + on.offsetWidth / 2; } }
  amFitH(); await accMapInit(); amAreaDraw(); accMapMarks(V);
}
/* 地圖高度：下方和分頁列之間的距離＝上方和分類列之間的距離（上下對稱） */
function amFitH() { const box = $('#accMBody .amMapBox'), tb = $('#tabbar'), ch = $('#accMList .chip') || $('#accMList'); if (!box || !tb || box.classList.contains('full') || !$('#pgAccM.on')) return;
  const top = box.getBoundingClientRect().top, gap = Math.max(8, top - (ch ? ch.getBoundingClientRect().bottom : top - 12)), h = Math.round(tb.getBoundingClientRect().top - top - gap);
  if (h > 280) { box.style.setProperty('height', h + 'px', 'important'); if (AM.map) AM.map.resize(); } }
addEventListener('resize', () => setTimeout(amFitH, 80));
function amAreaDraw() { const box = $('#amAreaBox'); if (!box) return; box.innerHTML = AM.areaHtml || '';
  const cs = $('#amC'), ts = $('#amT'); if (cs) { cs.onchange = () => { AM.area = cs.value ? {c: cs.value, t: ''} : null; AM.fit = true; buzz(10); renderAccMap(); }; ts.onchange = () => { AM.area = cs.value ? {c: cs.value, t: ts.value} : null; AM.fit = true; buzz(10); renderAccMap(); }; }
  const x = $('[data-a="arX"]', box); if (x) x.onclick = () => { buzz(10); AM.area = null; AM.fit = true; renderAccMap(); }; }
function initAccMap() {
  $('#accMList').addEventListener('click', async e => { const t = e.target.closest('[data-f],[data-fold],[data-pin],[data-st],[data-a]'); if (!t) return; buzz(8); const d = t.dataset;
    if (d.f != null) { AM.f = d.f; AM.fit = true; renderAccMap(); return; }
    if (d.a === 'pcatMng') { await placeCatManage(); renderAccMap(); return; }
    if (d.a === 'arX') { AM.area = null; AM.fit = true; renderAccMap(); return; }
    if (d.fold != null) { if (AM.f !== 'all' || AM.q) return; S.amFold = S.amFold || {}; S.amFold[d.fold] = !amFolded(d.fold); saveS(); renderAccMap(); return; }
    if (d.a === 'foldAll') { const ks = $$('#amSecs .amSec').map(e => e.dataset.k), open = ks.some(k => !amFolded(k)); S.amFold = S.amFold || {}; ks.forEach(k => { S.amFold[k] = open; }); saveS(); renderAccMap(); return; }
    if (d.pin) { e.stopPropagation(); if (await accPinStore(d.pin)) { AM.sel = d.pin; renderAccMap(); } return; }
    if (d.st) accMapSelect(d.st, true); });
}
async function accMapInit() {
  if (AM.map || !window.maplibregl) { if (AM.map) AM.map.resize(); return; }
  try { const st = await mapStyle(), v = S.view || {c: [120.96, 23.75], z: 6.6};
    AM.map = new maplibregl.Map({container: 'accMap', style: st, center: v.c, zoom: Math.min(v.z, 12), attributionControl: false, dragRotate: false, pitchWithRotate: false, localIdeographFontFamily: '"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif', fadeDuration: 0});
    AM.map.on('error', () => {}); AM.fit = true;
    if (S.amNorth !== false) AM.map.touchZoomRotate.disableRotation();
    AM.map.on('rotate', () => { const n = $('#amNorth i'); if (n) n.style.transform = `rotate(${-AM.map.getBearing()}deg)`; });
    $('.amMapBox').insertAdjacentHTML('beforeend', `<div class="amFabs l"><button class="fab glass" data-m="in" aria-label="放大"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button><button class="fab glass" data-m="out" aria-label="縮小"><svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg></button><button class="fab glass txt" data-m="3d" id="am3d" aria-label="2D／3D 切換">${S.am3d ? '2D' : '3D'}</button></div><div class="amFabs"><button class="fab glass ${S.amNorth !== false ? 'on' : ''}" data-m="north" id="amNorth" aria-label="固定朝北"><i><svg viewBox="0 0 24 24"><path d="M12 3l4 9H8z" fill="currentColor"/><path d="M12 21l-4-9h8z"/></svg></i></button><button class="fab glass" data-m="me" id="amMe" aria-label="目前位置"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg></button><button class="fab glass" data-m="full" id="amFull" aria-label="全螢幕地圖"><svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button></div>`);
    $('.amMapBox').addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b) return; buzz(10); const m = b.dataset.m, M2 = AM.map;
      if (m === 'in') M2.zoomIn({duration: 250}); else if (m === 'out') M2.zoomOut({duration: 250});
      else if (m === 'north') { S.amNorth = S.amNorth === false; saveS(); b.classList.toggle('on', S.amNorth); M2.easeTo({bearing: 0, pitch: 0, duration: 400}); if (S.amNorth) M2.touchZoomRotate.disableRotation(); else M2.touchZoomRotate.enableRotation(); toast(S.amNorth ? '🧭 固定朝北' : '可以用兩指旋轉地圖'); }
      else if (m === 'me') accMapLocate();
      else if (m === '3d') { S.am3d = !S.am3d; saveS(); b.textContent = S.am3d ? '2D' : '3D'; M2.easeTo({pitch: S.am3d ? 55 : 0, duration: 500}); }
      else if (m === 'full') amFull(); });
    if (S.am3d) AM.map.once('load', () => AM.map.easeTo({pitch: 55, duration: 0}));
    accGSInit(); AM.map.on('click', () => { const b = $('#amGR'); if (b) b.classList.add('hide'); const i = $('#amGQ'); if (i) i.blur(); });
    /* 一進到記帳的地圖就定位到現在的位置 */
    AM.map.once('load', () => accMapLocate('entry'));
  } catch (e) { $('#accMap').innerHTML = '<div class="empty">這台裝置不支援地圖</div>'; }
}
/* 地圖滿版：整個手機螢幕都是地圖；再按一次或按返回鍵回來 */
function amFull(on) { const bx = $('.amMapBox'); if (!bx) return; on = on == null ? !bx.classList.contains('full') : on; bx.classList.toggle('full', on); document.body.classList.toggle('amFullOn', on); if (on) bx.style.removeProperty('height'); else setTimeout(amFitH, 30);
  const b = $('#amFull'); if (b) b.innerHTML = on ? '<svg viewBox="0 0 24 24"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
  setTimeout(() => AM.map && AM.map.resize(), 60); setTimeout(() => AM.map && AM.map.resize(), 320); }
function accMapMarks(L) { if (!AM.map) return; AM.marks.forEach(m => m.remove()); AM.marks = [];
  const P = L.filter(o => o.loc), pts = [];
  P.forEach(o => { const c = amCat(o.cat), tk = o.place && isTruck(o.place) ? tkSpots(o.place) : null;
    (tk && tk.length ? tk.map((s, i) => ({lat: s.lat, lon: s.lon, i, s})) : [{lat: o.loc.lat, lon: o.loc.lon, i: 0}]).forEach(q => {
      const e = el(tk ? `<button class="amPin truck ${q.i ? 'old' : ''} ${AM.sel === o.n ? 'sel' : ''}" style="--c:${c.color}"><span><i>🚚</i></span><b>${esc(o.n)}</b><em>${esc(q.s.note || q.s.place || (q.i ? '曾經在這' : '最近在這'))}${q.s.seen ? '・' + tkMd(q.s.seen) : ''}</em></button>` : `<button class="amPin ${AM.sel === o.n ? 'sel' : ''}" style="--c:${c.color}"><span><i>${esc(c.icon)}</i></span><b>${esc(o.n)}</b></button>`);
      e.onclick = ev => { ev.stopPropagation(); buzz(10); accMapSelect(o.n, false); };
      const mk = new maplibregl.Marker({element: e, anchor: 'bottom'}).setLngLat([q.lon, q.lat]).addTo(AM.map); mk._n = o.n; AM.marks.push(mk); pts.push([q.lon, q.lat]); }); });
  if (AM.fit && pts.length) { AM.fit = false; const bb = new maplibregl.LngLatBounds(); pts.forEach(x => bb.extend(x)); setTimeout(() => { try { AM.map.resize(); AM.map.fitBounds(bb, {padding: 50, maxZoom: 15, duration: 500}); } catch (e) {} }, 60); } }
/* 目前位置：沿用日日帳本的定位（已經在定位就直接飛過去） */
function accMapLocate(auto) { if (!AM.map) return; Loc.start(); const b = $('#amMe'); b && b.classList.add('locating'); let n = 0;
  const go = () => { const L = Loc.last; if (L && Date.now() - L.t < 120000) { b && b.classList.remove('locating');
      if (!AM.me) { const e = el('<div class="meWrap"><div class="meDot"></div></div>'); AM.me = new maplibregl.Marker({element: e}).setLngLat([L.lon, L.lat]).addTo(AM.map); } else AM.me.setLngLat([L.lon, L.lat]);
      /* 依目前位置自動選縣市、鄉鎮市區，直接顯示那一區的收藏 */
      const tw = TW.init() && TW.townAt(L.lon, L.lat);
      if (auto !== true && tw && !(AM.area && AM.area.c === tw.county && AM.area.t === tw.name)) { AM.area = {c: tw.county, t: tw.name}; AM.f = 'all'; AM.q = ''; S.amFold = S.amFold || {}; Object.keys(S.amFold).forEach(k => { S.amFold[k] = false; }); DB.cats.map(c => c.id).concat(['', '_acc']).forEach(k => { S.amFold[k] = false; }); saveS(); AM.fit = false; renderAccMap(); if (!auto) toast(`📍 ${tw.county} ${tw.name}`); }
      AM.map.flyTo({center: [L.lon, L.lat], zoom: Math.max(AM.map.getZoom(), 15.5), duration: 700}); return; }
    if (++n > 30 || Loc.err === 'denied' || Loc.err === 'off') { b && b.classList.remove('locating'); if (!auto) toast(Loc.err === 'denied' ? '請允許定位權限才能顯示你的位置' : Loc.err === 'off' ? '手機的定位功能是關閉的' : '暫時抓不到位置，請到室外或確認已開啟定位', 3500); return; }
    setTimeout(go, 500); };
  go(); }
/* 記帳地圖的搜尋：像 Google 地圖一樣，輸入店名或「停車場」這類關鍵字，所有結果都標在地圖上，點了就能加入收藏 */
function accGSInit() { const box = $('.amMapBox'); if (!box || $('#amGQ')) return;
  box.insertAdjacentHTML('beforeend', `<div class="amGS"><div class="searchBox"><input id="amGQ" type="search" enterkeyhint="search" placeholder="搜尋地點"><button class="amGX hide" id="amGX" aria-label="清除">✕</button><button class="amTk" id="amTk" aria-label="新增移動餐車">🚚</button></div><div id="amAreaBox"></div><div class="amGR hide" id="amGR"></div></div>`);
  const inp = $('#amGQ'), x = $('#amGX'), R = $('#amGR');
  inp.addEventListener('input', () => { x.classList.toggle('hide', !inp.value); if (!inp.value.trim()) accGSClear(); });
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); accGSearch(inp.value); } });
  inp.addEventListener('focus', () => { if (R.innerHTML) R.classList.remove('hide'); });
  x.onclick = () => { buzz(8); inp.value = ''; x.classList.add('hide'); accGSClear(); };
  $('#amTk').onclick = () => { buzz(10); truckEdit(null, p => { AM.sel = p.name; AM.fit = false; renderAccMap().then(() => { const s = tkSpots(p)[0]; if (s && AM.map) AM.map.flyTo({center: [s.lon, s.lat], zoom: Math.max(AM.map.getZoom(), 15), duration: 600}); }); }); };
  R.addEventListener('click', e => { if (e.target.closest('[data-addr]')) { buzz(10); R.classList.add('hide'); addrPlace(isAddrQ(AM.lastQ || '') ? AM.lastQ : '', p => { AM.sel = p.name; AM.fit = false; renderAccMap().then(() => { accGSMarks(false); accGSList(); R.classList.add('hide'); setTimeout(() => accMapSelect(p.name, true), 250); }); }); return; }
    const t = e.target.closest('[data-i]'); if (!t) return; buzz(10); const r = AM.res[+t.dataset.i]; if (!r) return;
    if (e.target.closest('[data-add]')) { accGSAdd(r); return; } R.classList.add('hide'); AM.map.flyTo({center: [r.lon, r.lat], zoom: Math.max(AM.map.getZoom(), 16), duration: 600}); accGSCard(r); }); }
function accGSClear() { AM.gseq++; AM.res = []; AM.rMarks.forEach(m => m.remove()); AM.rMarks = []; const R = $('#amGR'); if (R) { R.innerHTML = ''; R.classList.add('hide'); } }
async function accGSearch(q) { q = (q || '').trim(); if (q.length < 2 || !AM.map) return; AM.lastQ = q; const seq = ++AM.gseq, R = $('#amGR'); R.innerHTML = '<div class="resNote">搜尋中…</div>'; R.classList.remove('hide');
  try { const c = [AM.map.getCenter().lat, AM.map.getCenter().lng]; let r = S.gkey ? await gPlaces(q, c, searchOpt(AM.map, AM.area)) : await nomSearch(q, c, areaGeo(AM.area)); if (seq !== AM.gseq) return;
    AM.res = r; accGSMarks(true); accGSList(); R.classList.remove('hide');
  } catch (e) { if (seq === AM.gseq) R.innerHTML = `<div class="resNote">❌ ${esc(e.message)}</div>` + addrRowHtml(q, 'data-addr="1"'); } }
function accGSList() { const R = $('#amGR'), r = AM.res; if (!R) return;
    R.innerHTML = r.map((x, i) => { const has = accGSHas(x); return `<div class="amGRow" data-i="${i}"><span class="rIc">📍</span><span class="grow"><b>${esc(x.name)}</b><small>${x.tag ? esc(x.tag) + ' · ' : ''}${esc(x.addr || '')}</small></span>${has ? '<span class="amGHas">已收藏</span>' : '<button class="btn sm pri" data-add="1">＋ 收藏</button>'}</div>`; }).join('') || `<div class="resNote">${AM.area ? esc(AM.area.c + (AM.area.t ? ' ' + AM.area.t : '')) + ' 裡' : ''}找不到符合的地點，換個關鍵字試試</div>`;
    R.insertAdjacentHTML(isAddrQ(AM.lastQ || '') ? 'afterbegin' : 'beforeend', addrRowHtml(AM.lastQ || '', 'data-addr="1"'));
    if (!S.gkey) R.insertAdjacentHTML('beforeend', '<div class="resNote">目前用 OpenStreetMap 搜尋；填 Google 金鑰店家較齊。</div>'); }
const accGSHas = x => (DB.places || []).some(p => (x.gid && p.gid === x.gid) || (p.name === x.name && Math.abs(p.lat - x.lat) < 3e-4 && Math.abs(p.lon - x.lon) < 3e-4));
function accGSMarks(fit) { AM.rMarks.forEach(m => m.remove()); AM.rMarks = []; const r = AM.res; if (!AM.map || !r.length) return;
  r.forEach(x => { const e = el(`<button class="amPin res ${accGSHas(x) ? 'has' : ''}"><span><i>📍</i></span><b>${esc(x.name)}</b></button>`);
    e.onclick = ev => { ev.stopPropagation(); buzz(10); const R = $('#amGR'); R && R.classList.add('hide'); accGSCard(x); };
    AM.rMarks.push(new maplibregl.Marker({element: e, anchor: 'bottom'}).setLngLat([x.lon, x.lat]).addTo(AM.map)); });
  if (fit) { if (r.length > 1) { const bb = new maplibregl.LngLatBounds(); r.forEach(x => bb.extend([x.lon, x.lat])); AM.map.fitBounds(bb, {padding: {top: 70, bottom: 40, left: 40, right: 40}, maxZoom: 16, duration: 700}); } else AM.map.flyTo({center: [r[0].lon, r[0].lat], zoom: 16, duration: 600}); } }
function accGSCard(r) { const has = accGSHas(r);
  const sh = sheet({title: '📍 ' + (r.name || '地點'), html: `<div class="amInfo card">${r.tag ? `<div><b>🏷️ 類型</b><span>${esc(r.tag)}</span></div>` : ''}<div><b>📍 地址</b><span>${esc(r.addr || '（沒有地址）')}</span></div>${has ? '<div><b>⭐ 收藏</b><span>已經在收藏裡</span></div>' : ''}</div>`,
    foot: `<div class="amGFoot">${has ? '' : '<button class="btn pri" data-a="add">＋ 加入收藏</button>'}<button class="btn olive" data-a="nav">🧭 導航</button><button class="btn" data-a="gm">Google 地圖</button></div>`});
  sh.foot.onclick = e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(10); const a = b.dataset.a;
    if (a === 'add') { sh.close(); accGSAdd(r); } else if (a === 'nav') navTo(r); else if (a === 'gm') openUrl(gmUrl(r)); }; }
function accGSAdd(r) { addDraft(Object.assign({}, r), p => { AM.sel = p.name; AM.fit = false; renderAccMap().then(() => { accGSMarks(false); accGSList(); const R = $('#amGR'); if (R) R.classList.add('hide'); setTimeout(() => accMapSelect(p.name, false), 250); }); }); }
/* 選一間店：地圖上標出來（標籤放大），再打開店家卡片 */
function accMapSelect(n, fly, noCard) { AM.sel = n; AM.marks.forEach(m => m.getElement().classList.toggle('sel', m._n === n)); $$('#accMList .amR').forEach(r => r.classList.toggle('sel', r.dataset.st === n));
  const lc = storeLoc(n); if (lc && AM.map && fly !== false) { $('#pgAccM .pgBody').scrollTo({top: 0, behavior: 'smooth'}); AM.map.flyTo({center: [lc.lon, lc.lat], zoom: Math.max(AM.map.getZoom(), 16), duration: 650}); }
  if (noCard) return; const P = (DB.places || []).find(x => x.name === n); if (P) openPlace(P.id); else accStoreCard(n); }   /* 收藏的地點：打開地點頁（菜單＋消費紀錄）；只有記帳的商家：打開商家卡片 */
/* 從其他地方（例如商家名單）跳到記帳的地圖，標出這間店 */
function accMapFocus(n) { while (sheets.length) sheets[sheets.length - 1].close(); AM.f = 'all'; AM.q = ''; AM.area = null; AM.sel = n;
  (async () => { if (!S.inAcc) { if (!await enterAcc('AccM')) return; } else showTab('AccM'); setTimeout(() => accMapSelect(n, true, true), 350); })(); }
/* 一間店：店名、地址、位置、記帳明細；可以改店名（同步到所有區） */
function accStoreCard(n) {
  const P0 = (DB.places || []).find(x => x.name === n);
  const sh = sheet({title: '🏪 ' + n, foot: `${P0 ? '<button class="btn pri" data-a="detail">📋 詳細・菜單</button>' : ''}<button class="btn" data-a="ren">✎ 改名稱</button><button class="btn" data-a="pin">📍 ${storeLoc(n) ? '改位置' : '釘選位置'}</button>`});
  const draw = () => { const lc = storeLoc(n), R = DB.acc.recs.filter(r => (r.payee || '').trim() === n && r.type !== 'tr').sort((a, b) => (b.d + (b.t || '')).localeCompare(a.d + (a.t || ''))), sum = R.reduce((t, r) => t + (r.type === 'out' || r.type === 'loss' ? accMine(r) : 0), 0);
    const P = (DB.places || []).find(x => x.name === n), tw = lc ? amTown({loc: lc}) : null;
    sh.el.querySelector('.shH b, .shT, h2') && (sh.el.querySelector('.shH b, .shT, h2').textContent = '🏪 ' + n);
    sh.body.innerHTML = `<div class="amInfo card"><div><b>📍 地址</b><span>${lc ? esc(lc.addr || '（沒有地址）') : '還沒有位置'}</span></div>${tw ? `<div><b>🏙️ 地區</b><span>${esc(tw.c + ' ' + tw.t)}</span></div>` : ''}<div><b>🗂️ 分類</b><span>${P ? esc(catOf(P.cat).icon + ' ' + catOf(P.cat).name) + '（日日帳本收藏）' : lc ? '記帳商家（在記帳這邊釘選）' : '記帳店家'}</span></div><div><b>🧾 記帳</b><span>${R.length} 筆・我的支出 ${money(sum)}</span></div>${lc && lc.own ? '<div><b></b><span><button class="lnk" data-a="unpin">取消釘選</button></span></div>' : ''}</div>
      <div class="lbl">記帳明細</div>${R.map(accCard).join('') || '<div class="empty">還沒有記帳紀錄</div>'}`; };
  draw();
  sh.body.onclick = async e => { const t = e.target.closest('[data-a],[data-r]'); if (!t) return; buzz(8);
    if (t.dataset.a === 'unpin') { if (!await ask(`取消「${n}」在地圖上的位置？`, '取消釘選', true)) return; delete DB.acc.locs[n]; saveAcc(); sh.close(); renderAccMap(); return; }
    if (t.dataset.r) { const r = DB.acc.recs.find(x => x.id === t.dataset.r); if (r) { await accEdit(r); draw(); renderAccMap(); } } };
  sh.foot.onclick = async e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(10);
    if (b.dataset.a === 'detail') { const P = (DB.places || []).find(x => x.name === n); if (P) openPlace(P.id); return; }
    if (b.dataset.a === 'pin') { if (await accPinStore(n)) { sh.close(); renderAccMap(); } return; }
    if (b.dataset.a === 'ren') { const nv = ((await askText('店家名稱（會同步到地圖、日常、分帳、發票、記帳）', n)) || '').trim(); if (!nv || nv === n) return;
      const P = (DB.places || []).find(x => x.name === n), c = storeRefs(n), onlyAcc = !c.map && !c.meal && !c.list && !c.bill && !c.inv;
      if (P) { P.name = nv; await savePlace(P); (DB.places || []).forEach(x => { if (x !== P && x.name === n) { x.name = nv; savePlace(x); } }); await renameStoreAsk(n, nv); refreshAll(); }
      else if (onlyAcc) await renameStoreAll(n, nv); else await renameStoreAsk(n, nv);
      AM.sel = nv; sh.close(); renderAccMap(); setTimeout(() => accMapSelect(nv, false), 200); toast('✅ 已改名'); } }; }
/* 幫店家在地圖上釘選位置：優先用 Google 地圖搜尋，沒有金鑰就用 OpenStreetMap */
function accPinStore(n) {
  return new Promise(res => { let done = false, R = []; const sh = sheet({title: '📍 釘選「' + n + '」的位置', full: true, onClose() { if (!done) res(false); }});
    sh.body.innerHTML = `<div class="searchBox" style="margin-bottom:.5rem"><input id="apQ" type="search" value="${esc(n)}" placeholder="店名或地址"></div><button class="btn block pri" data-a="go" style="border-radius:6px;margin-bottom:.4rem">🔍 用 ${S.gkey ? 'Google 地圖' : 'OpenStreetMap'} 搜尋</button>
      ${S.gkey ? '' : '<div class="small muted" style="margin-bottom:.5rem">填入 Google Maps 金鑰後就能用 Google 地圖的方式搜尋（設定 → 地圖）。</div>'}<div id="apR"></div>`;
    const go = async () => { const q = $('#apQ', sh.body).value.trim(); if (q.length < 2) return; const box = $('#apR', sh.body); box.innerHTML = '<div class="empty">搜尋中…</div>';
      try { const c = AM.map ? [AM.map.getCenter().lat, AM.map.getCenter().lng] : (S.view ? [S.view.c[1], S.view.c[0]] : null); R = S.gkey ? await gPlaces(q, c) : await nomSearch(q, c);
        box.innerHTML = R.map((r, i) => `<button class="res card" data-i="${i}"><span class="rIc">📍</span><span class="grow"><b>${esc(r.name)}</b><small>${r.tag ? esc(r.tag) + ' · ' : ''}${esc(r.addr || '')}</small></span></button>`).join('') || '<div class="empty">找不到，換個關鍵字試試（例如加上地區）</div>';
      } catch (er) { box.innerHTML = `<div class="empty">❌ ${esc(er.message)}</div>`; } };
    $('#apQ', sh.body).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    sh.body.onclick = e => { const t = e.target.closest('[data-a],[data-i]'); if (!t) return; buzz(8); if (t.dataset.a === 'go') { go(); return; }
      const r = R[+t.dataset.i]; if (!r) return; DB.acc.locs = DB.acc.locs || {}; DB.acc.locs[n] = {lat: r.lat, lon: r.lon, addr: r.addr || '', gid: r.gid || '', gname: r.name}; saveAcc(); AM.fit = false;
      done = true; sh.close(); toast('📍 已釘選'); buzz(25); res(true); if (AM.map) setTimeout(() => AM.map.flyTo({center: [r.lon, r.lat], zoom: 16, duration: 600}), 300); };
    setTimeout(go, 50); });
}

/* ---------- 店家名稱同步：在任何一區改店名，地圖、日常、分帳、發票、記帳一起改 ----------
   記帳裡「只用在記帳」的分類（台灣電力公司、自來水公司這類）不跟著改。
   改過的名稱記在 DB.scfg.alias（舊名 → 新名），之後匯入的發票、明細也會自動換成新名稱。 */
const isPcatPayee = n => { const A = DB.acc; if (!A) return false; const py = A.payees.find(x => x.n === n); return !!(py && py.g && (A.pcats || []).some(c => c.id === py.g)); };
function storeRefs(name) { const n = String(name || '').trim(), c = {map: 0, meal: 0, list: 0, bill: 0, inv: 0, acc: 0}; if (!n) return c;
  (DB.places || []).forEach(p => { if (p.name === n) c.map++; });
  Object.values(DB.days || {}).forEach(L => L.forEach(m => { if (!m.place && m.pname === n) c.meal++; }));
  Object.values(DB.lists || {}).forEach(L => L.forEach(l => { if (!l.place && l.pname === n) c.list++; }));
  Object.values(DB.bills || {}).forEach(L => L.forEach(b => { if (!b.place && b.pname === n) c.bill++; }));
  invList().forEach(v => { if (invSeller(v) === n) c.inv++; });
  if (DB.acc && !isPcatPayee(n)) DB.acc.recs.forEach(r => { if (r.payee === n) c.acc++; });
  return c; }
const storeRefText = c => [['map', '地圖收藏'], ['meal', '日常'], ['list', '購物清單'], ['bill', '分帳'], ['inv', '發票'], ['acc', '記帳']].filter(([k]) => c[k]).map(([k, n]) => `${n} ${c[k]}`).join('、');
/* 真的去改：回傳改了幾筆 */
async function renameStoreAll(oldN, newN, opt = {}) {
  oldN = String(oldN || '').trim(); newN = String(newN || '').trim(); if (!oldN || !newN || oldN === newN) return 0;
  let n = 0; const pc = isPcatPayee(oldN);
  for (const p of (DB.places || [])) if (p.name === oldN && !opt.skipMap) { p.name = newN; await savePlace(p); n++; }
  Object.values(DB.days || {}).forEach(L => L.forEach(m => { if (!m.place && m.pname === oldN) { m.pname = newN; n++; } })); saveDays();
  Object.values(DB.lists || {}).forEach(L => L.forEach(l => { if (!l.place && l.pname === oldN) { l.pname = newN; n++; } })); saveLists();
  Object.values(DB.bills || {}).forEach(L => L.forEach(b => { if (!b.place && b.pname === oldN) { b.pname = newN; n++; } })); saveBills();
  const S2 = DB.scfg.sellers || {}; Object.keys(S2).forEach(id => { if (S2[id] === oldN) S2[id] = newN; });
  invList().forEach(v => { if (v.seller === oldN || (!v.seller && S2[v.sellerId] === newN)) { v.seller = newN; n++; } }); saveInvs();
  const custom = (DB.mcfg && DB.mcfg.custom) || []; custom.forEach(x => { if (x.pname === oldN) x.pname = newN; }); saveMcfg();
  if (DB.acc && !pc) { const A = DB.acc; A.recs.forEach(r => { if (r.payee === oldN) { r.payee = newN; n++; } }); A.tpls.forEach(t => { if (t.payee === oldN) t.payee = newN; }); (A.prules || []).forEach(x => { if (x.payee === oldN) x.payee = newN; });
    A.payees.forEach(y => { if (y.n === oldN) y.n = newN; }); if (A.locs && A.locs[oldN]) { A.locs[newN] = A.locs[newN] || A.locs[oldN]; delete A.locs[oldN]; } saveAcc(); }
  const al = DB.scfg.alias = DB.scfg.alias || {}; Object.keys(al).forEach(k => { if (al[k] === oldN) al[k] = newN; }); al[oldN] = newN; delete al[newN]; saveScfg();
  invChanged && invChanged(); return n; }
/* 改名前問要不要同步其他區 */
async function renameStoreAsk(oldN, newN) { oldN = String(oldN || '').trim(); newN = String(newN || '').trim(); if (!oldN || !newN || oldN === newN) return 0;
  if (isPcatPayee(oldN)) return 0; const c = storeRefs(oldN), tx = storeRefText(c); if (!tx) { await renameStoreAll(oldN, newN); return 0; }
  if (!await ask(`「${oldN}」改成「${newN}」\n其他地方也有用到這個店名：${tx}\n要一起改嗎？`, '一起改')) return 0;
  const n = await renameStoreAll(oldN, newN); toast(`✅ 已同步更新 ${n} 筆`); refreshAll && refreshAll(); return n; }
const storeAlias = n => { const al = (DB.scfg && DB.scfg.alias) || {}; let x = String(n || '').trim(), i = 0; while (al[x] && i++ < 5) x = al[x]; return x; };
/* 記帳的「分帳的人」名單：新增、改名、換圖示、刪除、排序 */
function accPeopleEdit() {
  return new Promise(res => { const sh = sheet({title: '👥 分帳的人', full: true, foot: '<button class="btn pri" data-a="add">＋ 新增人員</button>', onClose: res});
    const used = id => DB.acc.recs.some(r => r.payer === id || (r.split || []).some(x => x.p === id)) || DB.acc.settles.some(x => x.p === id);
    const draw = () => { sh.body.innerHTML = `<div class="small muted" style="margin:-.2rem 0 .7rem">只用在記帳；拖 ☰ 排序。</div><div id="apL">${accPeople().map(u => `<div class="apR card" data-u="${u.id}"><span class="grip"></span><span class="apI">${esc(u.icon)}</span><b class="grow">${esc(u.name)}${accMe() === u.id ? '<small>我</small>' : ''}</b><button class="ic" data-ed="${u.id}" aria-label="編輯">✎</button></div>`).join('') || '<div class="empty">還沒有人</div>'}</div>`;
      sortable($('#apL', sh.body), {item: '.apR', handle: '.grip', scroller: sh.body, onSort(f, t) { const L = accPeople(), m = L.splice(f, 1)[0]; L.splice(t, 0, m); saveAcc(); draw(); }}); };
    draw();
    sh.body.onclick = async e => { const b = e.target.closest('[data-ed]'); if (!b) return; buzz(8); const u = accPeople().find(x => x.id === b.dataset.ed); if (!u) return;
      const v = await nameIcon('編輯人員', {n: u.name, i: u.icon}, {del: true, ph: '名字'}); if (!v) return;
      if (v.del) { if (used(u.id) && !await ask(`「${u.name}」有分帳紀錄，刪除後顯示「（已刪除）」，確定嗎？`, '刪除', true)) return;
        DB.acc.people = accPeople().filter(x => x !== u); if (DB.acc.me === u.id) DB.acc.me = ''; saveAcc(); draw(); return; }
      u.name = v.n.slice(0, 10) || u.name; u.icon = v.i || u.icon; saveAcc(); draw(); };
    sh.foot.onclick = async () => { buzz(10); const v = await nameIcon('新增人員', {n: '', i: PERSON_EMOJI[accPeople().length % PERSON_EMOJI.length]}, {ph: '名字'}); if (!v || !v.n) return;
      accPeople().push({id: 'u' + uid(), name: v.n.slice(0, 10), icon: v.i}); saveAcc(); draw(); }; });
}
function renderAccCfg() {
  const box = $('#accCBody'); if (!box || !DB.acc) return; const pc = S.pc || {}; setTimeout(() => window.GDR && GDR.draw(), 0);
  const bk = $('#bkBody'); if (bk) bk.innerHTML = `<div class="setG"><h3>備份與換機</h3><div class="bkWhat">📦 備份${BACKUP_WHAT}（登入與密碼除外）</div><div class="setC">
      <div class="gdBox gdIn"></div>
      <div class="setR col"><div class="t"><b>☁️ pCloud</b><small>${pc.auth ? '帳戶：' + esc(pc.email || '') + '・資料夾：' + esc((pc.folder || {}).path || '/日日帳本備份') + (pc.last ? '・上次備份 ' + new Date(pc.last).toLocaleString('zh-TW') : '') : '還沒登入'}</small></div>
        <div class="acRow2"><button class="btn pri" data-a="pUp">⬆️ 上傳備份</button><button class="btn" data-a="pDown">⬇️ 從雲端還原</button></div><div class="acRow2"><button class="btn sm" data-a="pFolder">📁 選擇資料夾</button>${pc.auth ? '<button class="btn sm" data-a="pOut">登出 pCloud</button>' : '<button class="btn sm" data-a="pIn">🌐 登入 pCloud</button>'}</div></div>
      <div class="setR col"><div class="t"><b>📱 手機內建儲存</b><small>存到手機「下載」資料夾</small></div>
        <div class="acRow2"><button class="btn" data-a="lUp">💾 備份到手機</button><button class="btn" data-a="lDown">📂 從手機還原</button></div></div>
      <div class="setR col"><div class="t"><b>📲 快速換機（QR Code）</b><small>同一個 Wi-Fi，掃 QR 直接傳</small></div>
        <div class="acRow2"><button class="btn" data-a="xSend">📤 顯示 QR Code</button><button class="btn" data-a="xRecv">📷 掃描接收</button></div></div>
      <div class="setR col"><div class="t"><b>🔎 從備份找回收藏</b><small>只補回不見的收藏和被改的分類</small></div>
        <div class="acRow2"><button class="btn pri" data-a="rescue">🔎 選備份比對</button></div></div>
      <div class="setR col"><div class="t"><small>還原後圖片會回到原本的那一筆。</small></div></div></div></div>`;
  box.innerHTML = `<div class="setG"><h3>上鎖</h3><div class="setC">
      <button class="setR" data-a="lkSet" style="width:100%;text-align:left"><span class="gRi">🔑</span><div class="t"><b>${AccLock.has() ? '更改密碼' : '設定密碼'}</b><small>${AccLock.has() ? '要先輸入目前的密碼' : '6～16 位數字；不設定也可以使用'}</small></div><span class="chev">›</span></button>
      ${AccLock.has() ? `${AccLock.app() && NB.lockBioOk && NB.lockBioOk() ? `<button class="setR" data-a="lkBio" style="width:100%;text-align:left"><span class="gRi">👆</span><div class="t"><b>可以用指紋／臉部解鎖</b><small>解鎖時自動跳出指紋，也可以改用密碼；關掉要先驗證密碼</small></div><span class="sw2 ${S.accBio !== false ? 'on' : ''}"></span></button>` : ''}
      <div class="setR" style="cursor:default"><span class="gRi">🛡️</span><div class="t"><b>自動上鎖</b><small>螢幕關閉或滑掉 App 就上鎖；連錯 5 次要等待。</small></div></div>
      <div class="accLkRow in"><button class="lkBtn ${!AccLock.open() ? 'on' : ''}" data-lk data-a="lkTog">${AccLock.label()}</button><button class="btn sm" data-a="lkDel">移除密碼</button></div>` : ''}
      ${IS_APP && NB.guardOn ? `<button class="setR" data-a="guard" style="width:100%;text-align:left"><span class="gRi">🧷</span><div class="t"><b>防止誤刪 App</b><small>要先停用保護才能解除安裝${AccLock.has() ? '。在這裡關閉要先輸入記帳密碼' : ''}</small></div><span class="sw2 ${NB.guardOn() ? 'on' : ''}"></span></button>` : ''}</div></div>
    ${IS_APP && NB.widgetData ? `<div class="setG"><h3>快速記帳</h3><div class="setC">
      <button class="setR" data-a="qNotif" style="width:100%;text-align:left"><span class="gRi">🔔</span><div class="t"><b>通知欄快速記帳</b><small>通知欄常駐三顆按鈕（＋支出／＋收入／⭐常用），跟桌面小工具一樣</small></div><span class="sw2 ${S.qNotif ? 'on' : ''}"></span></button>
      <button class="setR" data-a="wHide" style="width:100%;text-align:left"><span class="gRi">👁</span><div class="t"><b>小工具和通知顯示金額</b><small>關掉後桌面小工具、通知只顯示 $ ••••</small></div><span class="sw2 ${S.wHide ? '' : 'on'}"></span></button>
      <div class="setR" style="cursor:default"><span class="gRi">📱</span><div class="t"><b>桌面小工具、控制中心按鈕</b><small>桌面長按空白處→小工具；控制中心按編輯拖入。</small></div></div></div></div>` : ''}
    <div class="setG"><h3>分帳的人</h3><div class="setC"><div class="setR col"><div class="t"><b>我是誰</b><small>分帳、對帳時的「我」</small></div><div class="whoRow pplGrid">${accPeople().map(u => `<button data-me="${u.id}" class="${accMe() === u.id ? 'on' : ''}">${esc(u.icon)} ${esc(u.name)}</button>`).join('')}</div></div>
      <div class="setR col"><div class="t"><b>🔗 同一個人，不同綽號</b><small>日常和記帳的綽號對到同一人</small></div>
        ${Object.keys(accSame()).length ? `<div class="sameL">${Object.keys(accSame()).map(k => { const a = accSameName(k), m = aWho(k); return `<div class="sameR"><span>${esc((a && a.icon) || '👤')} ${esc(a ? a.name : (DB.acc.sameN || {})[k] || k)}${mealWho(k) ? '<small>日常</small>' : ''}</span><b>＝</b><span>${esc(m.icon)} ${esc(m.name)}<small>記帳</small></span><button class="ic" data-unlink="${esc(k)}" aria-label="取消">✕</button></div>`; }).join('')}</div>` : ''}
        <button class="btn block" data-a="link">🔗 設定同一個人</button></div>
      <button class="setR" data-a="people" style="width:100%;text-align:left"><span class="gRi">👥</span><div class="t"><b>管理名單</b><small>新增、改名、換圖示、刪除、拖曳排序</small></div><span class="chev">›</span></button>
      <button class="setR" data-a="billCfg" style="width:100%;text-align:left"><span class="gRi">🧾</span><div class="t"><b>分帳明細設定</b><small>小數點進位、費用、折扣名稱</small></div><span class="chev">›</span></button></div></div>
    <div class="setG"><h3>記帳分類</h3><div class="setC">
      <button class="setR" data-a="cats" data-ty="out" style="width:100%;text-align:left"><span class="gRi">📂</span><div class="t"><b>支出分類</b><small>${DB.acc.cats.out.slice(0, 4).map(p => p.n).join('、')}${DB.acc.cats.out.length > 4 ? ` 等 ${DB.acc.cats.out.length} 類` : ''}</small></div><span class="chev">›</span></button>
      <button class="setR" data-a="cats" data-ty="in" style="width:100%;text-align:left"><span class="gRi">💰</span><div class="t"><b>收入分類</b><small>${DB.acc.cats.in.slice(0, 4).map(p => p.n).join('、')}${DB.acc.cats.in.length > 4 ? ` 等 ${DB.acc.cats.in.length} 類` : ''}</small></div><span class="chev">›</span></button>
      <button class="setR" data-a="opt" style="width:100%;text-align:left"><span class="gRi">🧭</span><div class="t"><b>非必要消費</b><small>分析頁「必要／非必要」用</small></div><span class="chev">›</span></button></div></div>
    <div class="setG"><h3>商家・帳戶・常用</h3><div class="setC"><button class="setR" data-a="phones" style="width:100%;text-align:left"><span class="gRi">📱</span><div class="t"><b>我的手機號碼</b><small>${(DB.acc.phones || []).length ? `已記 ${(DB.acc.phones || []).length} 支號碼` : "電信帳單遮住的門號用這裡對出完整號碼"}</small></div><span class="chev">›</span></button>
      <button class="setR" data-a="payees" style="width:100%;text-align:left"><span class="gRi">🏪</span><div class="t"><b>商家／對象名稱</b><small>${DB.acc.payees.length ? DB.acc.payees.length + ' 個・' : ''}例如台灣自來水公司，各自歸到分類</small></div><span class="chev">›</span></button>
      <button class="setR" data-a="alogAll" style="width:100%;text-align:left"><span class="gRi">📜</span><div class="t"><b>異動紀錄</b><small>每一次新增、修改、刪除記帳和調整餘額</small></div><span class="chev">›</span></button>
      <button class="setR" data-a="accts" style="width:100%;text-align:left"><span class="gRi">🏦</span><div class="t"><b>帳戶</b><small>${DB.acc.accts.length} 個・現金、銀行、信用卡、行動支付</small></div><span class="chev">›</span></button>
      <button class="setR" data-a="tpls" style="width:100%;text-align:left"><span class="gRi">⭐</span><div class="t"><b>常用紀錄</b><small>${DB.acc.tpls.length ? `${DB.acc.tpls.length} 筆常用紀錄` : '在「記一筆」按「⭐ 存成常用」建立'}</small></div><span class="chev">›</span></button></div></div>
    <div class="setG"><h3>匯出</h3><div class="setC"><button class="setR" data-a="csv" style="width:100%;text-align:left"><span class="gRi">📤</span><div class="t"><b>匯出 CSV</b><small>依日期匯出消費和資產明細</small></div><span class="chev">›</span></button></div></div>
`;
}
async function accCfgClick(e) {
  const t = e.target.closest('[data-a],[data-me],[data-unlink]'); if (!t) return; buzz(8); const a = t.dataset.a;
  if (t.dataset.me) { DB.acc.me = t.dataset.me; saveAcc(); renderAccCfg(); return; }
  if (t.dataset.unlink) { const k = t.dataset.unlink, a = accSameName(k); if (!await ask(`取消「${a ? a.name : (DB.acc.sameN || {})[k] || ''}」＝「${aWho(k).name}」？\n舊紀錄不會拆開，之後匯入的才分開。`, '取消連結', true)) return; buzz(15); accUnlink(k); renderAccCfg(); return; }
  if (a === 'billCfg') { openShopSettings(); return; }
  if (a === 'alogAll') { accLogView(); return; }
  if (a === 'phones') { phoneManage(); return; }
  if (a === 'oldBillBtn') { S.accOldBill = !S.accOldBill; saveS(); buzz(15); const w = t.querySelector('.sw2'); if (w) w.classList.toggle('on', !!S.accOldBill); toast(S.accOldBill ? '已顯示「從以前的分帳帶入」按鈕' : '已隱藏「從以前的分帳帶入」按鈕'); return; }
  if (a === 'people') { await accPeopleEdit(); renderAccCfg(); return; }
  if (a === 'link') { if (await accLinkAsk()) renderAccCfg(); return; }
  if (a === 'guard') { if (!NB.guardOn()) { Guard.asked = 1; NB.guardEnable(); return; }
    if (!await ask('關閉後 App 可直接解除安裝（資料一併刪除），確定嗎？', '關閉保護', true)) return;
    if (AccLock.has() && !await new Promise(r => accPinPad({title: '關閉防誤刪要先驗證', onOk: () => r(true), onCancel: () => r(false)}))) return;
    NB.guardDisable(); setTimeout(renderAccCfg, 300); toast('已關閉防止誤刪'); return; }
  if (a === 'leave') leaveAcc(); else if (a === 'guide') openGuide('acc'); else if (a === 'lkSet') { await accSetPin(); renderAccCfg(); } else if (a === 'lkTog') { await AccLock.toggle(); renderAccCfg(); } else if (a === 'lkDel') { await accClearPin(); } else if (a === 'lkBio') { if (S.accBio !== false) { const ok = await new Promise(r => accPinPad({title: '關閉指紋解鎖要先驗證', onOk: () => r(true), onCancel: () => r(false)})); if (!ok) return; S.accBio = false; } else S.accBio = true; saveS(); renderAccCfg(); } else if (a === 'qNotif') { S.qNotif = !S.qNotif; saveS(); NB.quickNotif(!!S.qNotif); accWidgetPush(); renderAccCfg(); toast(S.qNotif ? '🔔 已開啟通知欄快速記帳' : '已關閉通知欄快速記帳'); } else if (a === 'wHide') { S.wHide = !S.wHide; saveS(); accWidgetPush(); renderAccCfg(); } else if (a === 'cats') editCatTree(t.dataset.ty); else if (a === 'opt') optCfg(); else if (a === 'payees') managePayees(); else if (a === 'accts') enterAcc('AccA'); else if (a === 'tpls') manageTpls(); else if (a === 'csv') accCsv();
  else if (a === 'pFolder') pPickFolder(); else if (a === 'pIn') pLogin(); else if (a === 'lUp') localBackup(); else if (a === 'lDown') localRestore(); else if (a === 'xSend') xferSend(); else if (a === 'xRecv') xferRecv();
  else if (a === 'rescue') rescueStart();
  else if (a === 'pUp') cloudUp('p'); else if (a === 'pDown') cloudDown('p');
  else if (a === 'pOut') { S.pc = {}; saveS(); renderAccCfg(); }
}
function editCatTree(ty, done) {
  const sh = sheet({title: ty === 'out' ? '📂 支出分類' : '💰 收入分類', full: true, foot: '<button class="btn pri" data-a="addP">＋ 新增母分類</button>', onClose() { if (done) done(); }});
  const L = DB.acc.cats[ty]; const draw = () => { sh.body.innerHTML = `<div class="small muted" style="margin:-.2rem 0 .7rem">點名稱可改或刪；按住拖曳排序，可拖到別的母分類。</div><div id="ctL">${L.map(p => `<div class="ctP card" data-pid="${p.id}"><div class="ctH"><span class="grip"></span><button class="ctN" data-ep="${p.id}"><i>${esc(p.i)}</i><b>${esc(p.n)}</b></button><button class="btn sm" data-as="${p.id}">＋ 子分類</button></div><div class="acCfgL ctS">${(p.subs || []).map(s => `<button class="ctSub" data-es="${p.id}:${s.id}">${esc(s.i || '')} ${esc(s.n)}</button>`).join('')}</div></div>`).join('')}</div>`;
    sortable($('#ctL', sh.body), {item: '.ctP', handle: '.grip', handleOnly: true, scroller: sh.body, onSort(f, to) { moveItem(L, f, to); saveAcc(); draw(); }});
    sortable($('#ctL', sh.body), {item: '.ctSub', groups: '.ctS', axis: 'grid', scroller: sh.body, onSort(f, to, gF, gT) { const pF = L.find(p => p.id === gF.closest('.ctP').dataset.pid), pT = L.find(p => p.id === gT.closest('.ctP').dataset.pid); const it = pF.subs.splice(f, 1)[0]; (pT.subs = pT.subs || []).splice(to, 0, it); saveAcc(); draw(); }}); };
  draw();
  sh.body.addEventListener('click', async e => { const t = e.target.closest('button'); if (!t) return; buzz(8); const d = t.dataset;
    if (d.ep) { const p = L.find(x => x.id === d.ep), v = await nameIcon('編輯母分類', p, {del: true}); if (!v) return; if (v.del) { if (L.length <= 1) { toast('至少要留一個'); return; } if (!await ask(`刪除「${p.n}」和它的子分類？已經記的帳不會刪除。`, '刪除', true)) return; L.splice(L.indexOf(p), 1); } else Object.assign(p, {n: v.n.slice(0, 10), i: v.i}); saveAcc(); draw(); }
    else if (d.as) { const p = L.find(x => x.id === d.as), v = await nameIcon(`在「${p.n}」新增子分類`, {n: '', i: p.i}); if (!v) return; (p.subs = p.subs || []).push({id: 'c' + uid(), n: v.n.slice(0, 10), i: v.i}); saveAcc(); draw(); }
    else if (d.es) { const [pid, sid] = d.es.split(':'), p = L.find(x => x.id === pid), sc = p.subs.find(x => x.id === sid), v = await nameIcon('編輯子分類', sc, {del: true, move: `目前在「${p.n}」`}); if (!v) return; if (v.move) { await catSubMove(ty, sc); draw(); return; } if (v.del) { if (!await ask(`刪除「${sc.n}」？已經記的帳不會刪除。`, '刪除', true)) return; p.subs.splice(p.subs.indexOf(sc), 1); } else Object.assign(sc, {n: v.n.slice(0, 10), i: v.i}); saveAcc(); draw(); } });
  sh.foot.onclick = async () => { const v = await nameIcon('新增母分類', {n: '', i: '📁'}); if (!v) return; L.push({id: 'p' + uid(), n: v.n.slice(0, 10), i: v.i, subs: []}); saveAcc(); draw(); };
}
function managePayees() {
  payMigrate();
  return new Promise(res => { const sh = sheet({title: '🏪 商家／對象名稱', full: true, foot: '<button class="btn" data-a="newG">＋ 新分類</button><button class="btn pri" data-a="add">＋ 新增名稱</button>', onClose() { res(); }});
    const draw = () => { const r = payListHtml('', '', true); sh.body.innerHTML = `<div class="small muted" style="margin:-.2rem 0 .6rem">點名稱設定分類（可多選），點分類可收合。</div><div class="pyW">${r.html}</div>`; payBindSort($('.pyW', sh.body), sh.body, draw); };
    draw(); sh.body.onclick = async e => { const ge = e.target.closest('[data-gedit]'); if (ge) { e.stopPropagation(); buzz(8); await editPayGroup(ge.dataset.gedit); draw(); return; }
      const t = e.target.closest('button'); if (!t) return; buzz(8); if (payFold(t, sh.body, draw)) return;
      if (t.dataset.k && t.dataset.k[0] === 'y') { const p = DB.acc.payees.find(x => x.id === t.dataset.k.slice(2)); await editPayee(catFind('in', p.cat).p && !catFind('out', p.cat).p ? 'in' : 'out', p); draw(); }
      else if (t.dataset.addg) { await editPayee('out', {n: '', g: t.dataset.addg}); draw(); }
      else if (t.dataset.k) { const pl = (DB.places || []).find(x => x.id === t.dataset.k.replace(/^p:?/, '')); if (pl) { await placeCatEdit(pl); if (!sh.closed) draw(); } } };
    sh.foot.onclick = async e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(10);
      if (b.dataset.a === 'newG') { const id = await newPayGroup(); draw(); if (id) { const el = $(`.pyCat[data-g="${id}"]`, sh.body); if (el) { el.scrollIntoView({block: 'center', behavior: 'smooth'}); el.classList.add('flash'); toast('✅ 已新增分類'); } } return; }
      await editPayee('out', {n: ''}); draw(); }; });
}
function manageTpls() { tplList(); }
/* 常用紀錄完整清單：支出／收入／轉帳，依分類排列；長按拖曳排序 */
const tpFolded = k => !!(S.tpFold || {})[k];
function tplList() {
  let ty = 'out'; const sh = sheet({title: '⭐ 常用紀錄', full: true, foot: '<button class="btn pri" data-a="new">＋ 新增常用紀錄</button>'});
  const groups = () => { const L = DB.acc.tpls.filter(t => (t.type || 'out') === ty), G = [];
    if (ty === 'tr') { if (L.length) G.push({k: 'tr', n: '🔄 轉帳', L}); return G; }
    DB.acc.cats[ty].forEach(p => [{id: p.id, n: p.n, i: p.i}].concat(p.subs || []).forEach(sc => { const M = L.filter(t => t.cat === sc.id); if (M.length) G.push({k: sc.id, n: (sc.i || p.i) + ' ' + (sc.id === p.id ? p.n : p.n + '・' + sc.n), L: M}); }));
    const rest = L.filter(t => !G.some(g => g.L.includes(t))); if (rest.length) G.push({k: '_', n: '📦 其他', L: rest});
    const ord = ((DB.acc.tgord || {})[ty]) || [], at = k => { const i = ord.indexOf(k); return i < 0 ? 1e6 : i; };
    return G.map((g, i) => [g, i]).sort((a, b) => at(a[0].k) - at(b[0].k) || a[1] - b[1]).map(x => x[0]); };
  const draw = () => { const G = groups(), n = k => DB.acc.tpls.filter(t => (t.type || 'out') === k).length;
    sh.body.innerHTML = `<div class="acType three"><button data-ty="out" class="${ty === 'out' ? 'on' : ''}">支出 ${n('out') || ''}</button><button data-ty="in" class="${ty === 'in' ? 'on' : ''}">收入 ${n('in') || ''}</button><button data-ty="tr" class="${ty === 'tr' ? 'on' : ''}">轉帳 ${n('tr') || ''}</button></div>
      <div class="tpTop"><span class="small muted">點一下記帳；✎ 編輯；按住拖曳排序。</span>${G.length ? `<button class="btn sm" data-fa="1">${G.every(g => tpFolded(g.k)) ? '⊞ 全部展開' : '⊟ 全部收合'}</button>` : ''}</div>
      <div id="tpL">${G.map(g => `<div class="tpG ${tpFolded(g.k) ? 'fold' : ''}" data-g="${g.k}"><div class="tpGH" data-fg="${g.k}">${G.length > 1 ? '<span class="grip"></span>' : ''}<span class="lbl">${esc(g.n)}</span><em>${g.L.length}</em></div>${(tpFolded(g.k) ? [] : g.L).map(t => `<div class="tpR card" data-t="${t.id}"><span class="grip"></span><button class="tpUse" data-use="${t.id}"><b>${esc(t.name)}</b><small>${esc([t.payee, t.type === 'tr' ? acctName(t.acct) + ' → ' + acctName(t.to) : acctName(t.acct), (t.split || []).length ? '分帳 ' + t.split.length + ' 人' : ''].filter(Boolean).join('・'))}</small>${t.rm && t.rm.on ? `<small class="tpRm">🔔 ${esc(rmDesc(t))}・<span class="nw">下次 ${rmWhen(rmNext(t).at)}</span></small>` : ''}<span class="tpV ${!+t.amt ? '' : t.type === 'in' ? 'pos' : t.type === 'out' ? 'neg' : ''}">${+t.amt ? money(t.amt) : '💬 每次輸入金額'}</span></button><button class="ic" data-ed="${t.id}" aria-label="編輯">✎</button></div>`).join('')}</div>`).join('') || '<div class="empty">這一類還沒有常用紀錄<br><span class="small">按下面「＋ 新增常用紀錄」，或在記一筆時按「⭐ 存成常用」</span></div>'}</div>`;
    sortable($('#tpL', sh.body), {item: '.tpR', scope: '.tpG', scroller: sh.body, onSort(f, t, scope) { const ids = $$('.tpR', scope).map(e => e.dataset.t), mv = ids.splice(f, 1)[0]; ids.splice(t, 0, mv);
      const pos = DB.acc.tpls.map((x, i) => ids.includes(x.id) ? i : -1).filter(i => i >= 0), objs = ids.map(id => DB.acc.tpls.find(x => x.id === id)); pos.forEach((p, i) => { DB.acc.tpls[p] = objs[i]; }); saveAcc(); draw(); renderAcc(); }});
    /* 分類整組上下移動 */
    if (G.length > 1) sortable($('#tpL', sh.body), {item: '.tpG', handle: '.tpGH', handleOnly: true, scroller: sh.body, onSort(f, t) { const ks = G.map(g => g.k), mv = ks.splice(f, 1)[0]; ks.splice(t, 0, mv);
      DB.acc.tgord = DB.acc.tgord || {}; DB.acc.tgord[ty] = ks; saveAcc(); draw(); renderAcc(); }}); };
  draw();
  sh.body.addEventListener('click', async e => { const fg = e.target.closest('[data-fg]'); if (fg && !e.target.closest('button')) { buzz(8); const k = fg.dataset.fg; S.tpFold = S.tpFold || {}; S.tpFold[k] = !tpFolded(k); saveS(); draw(); return; }
    const t = e.target.closest('button'); if (!t) return; buzz(8); const d = t.dataset;
    if (d.fa) { const G = groups(), all = G.every(g => tpFolded(g.k)); S.tpFold = S.tpFold || {}; G.forEach(g => { S.tpFold[g.k] = !all; }); saveS(); draw(); return; }
    if (d.ty) { ty = d.ty; draw(); return; }
    if (d.use) { const tp = DB.acc.tpls.find(x => x.id === d.use); sh.close(); useTpl(tp); return; }
    if (d.ed) { const tp = DB.acc.tpls.find(x => x.id === d.ed); await accEdit(tp, null, {tpl: true}); draw(); renderAcc(); } });
  sh.foot.onclick = async () => { buzz(10); await accEdit(null, {type: ty}, {tpl: true, isNew: true}); draw(); renderAcc(); };
}

/* ---------- 匯出 CSV ---------- */
const csvCell = v => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
async function saveCsv(name, rows) { const blob = new Blob(['﻿' + rows.map(r => r.map(csvCell).join(',')).join('\r\n')], {type: 'text/csv'}); try { const p = await saveFile(name, blob); toast(IS_APP ? '已匯出到「下載」資料夾：' + p : '已下載 ' + name, 4000); } catch (e) { toast('匯出失敗：' + e.message); } }
function accCsv() {
  const now = new Date(); let from = ymd(new Date(now.getFullYear(), now.getMonth(), 1)), to = ymd(now);
  const sh = sheet({title: '📤 匯出 CSV', foot: '<button class="btn" data-a="asset">資產明細</button><button class="btn pri" data-a="rec">消費明細</button>'});
  const draw = () => { const n = DB.acc.recs.filter(r => r.d >= from && r.d <= to).length; sh.body.innerHTML = `<div class="lbl">日期區間</div><div class="acRow2"><button class="btn" data-a="from">從 ${from.replace(/-/g, '/')}</button><button class="btn" data-a="to">到 ${to.replace(/-/g, '/')}</button></div><div class="whoRow" style="margin:.6rem 0">${[['本月', 0], ['上個月', 1], ['今年', 2], ['全部', 3]].map(([t, k]) => `<button data-q="${k}">${t}</button>`).join('')}</div><div class="small muted">這段期間 ${n} 筆。消費明細＝每筆內容；資產明細＝各帳戶期初、期末。</div>`; };
  draw(); sh.body.onclick = async e => { const t = e.target.closest('button'); if (!t) return; buzz(8); const d = t.dataset;
    if (d.a === 'from') { const k = await datePick(from); if (k) { from = k; draw(); } } else if (d.a === 'to') { const k = await datePick(to); if (k) { to = k; draw(); } }
    else if (d.q != null) { const q = +d.q; if (q === 0) { from = ymd(new Date(now.getFullYear(), now.getMonth(), 1)); to = ymd(now); } else if (q === 1) { from = ymd(new Date(now.getFullYear(), now.getMonth() - 1, 1)); to = ymd(new Date(now.getFullYear(), now.getMonth(), 0)); } else if (q === 2) { from = `${now.getFullYear()}-01-01`; to = ymd(now); } else { from = DB.acc.recs.map(r => r.d).sort()[0] || ymd(now); to = ymd(now); } draw(); } };
  sh.foot.onclick = async e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(10); const L = DB.acc.recs.filter(r => r.d >= from && r.d <= to).sort((a, c) => (a.d + (a.t || '')).localeCompare(c.d + (c.t || '')));
    if (b.dataset.a === 'rec') { const T = {out: '支出', in: '收入', tr: '轉帳', loss: '遺失', loan: '借款'};
      const rows = [['日期', '時間', '種類', '母分類', '子分類', '金額', '我的部分', '帳戶', '轉入帳戶', '手續費', '商家／對象', '誰付', '分帳', '欠款狀態', '備註／明細', '品項', '圖片數']].concat(L.map(r => { const f = catFind(r.type, r.cat), me = accMe();
        return [r.d, r.t || '', isPool(r) ? '合資' : T[r.type], f.p ? f.p.n : '', f.s ? f.s.n : '', isPool(r) ? poolTotal(r) : r.amt, r.type === 'out' ? accMine(r) : r.type === 'in' ? r.amt : '', acctName(r.acct).replace(/^\S+\s/, ''), r.type === 'tr' ? acctName(r.to).replace(/^\S+\s/, '') : '', +r.fee || '', r.payee || '', r.type === 'out' ? aWho(r.payer || me).name : '',
          isPool(r) ? '合資：' + (r.pool.mem || []).map(x => aWho(x.p).name + (+x.amt ? ' ' + x.amt : '')).join('；') : (r.split || []).map(s => aWho(s.p).name + ' ' + s.amt).join('；'), (r.split || []).filter(s => s.p !== me && accOwe(r, s.p)).map(s => aWho(s.p).name + ((r.settled || {})[s.p] ? ' 已結清' : ' 未結清')).join('；'), r.note || '', (r.items || []).map(x => x.n + ' ' + x.amt + ((x.ppl || []).length ? '（' + x.ppl.map(p => aWho(p).name).join('、') + '）' : '')).join('；'), (r.imgs || []).length]; }));
      await saveCsv(`記帳明細_${from}_${to}.csv`, rows); }
    else { const pd = ymd(new Date(ymdDate(from).getTime() - 864e5)); const rows = [['帳戶', '種類', `期初餘額（${pd}）`, `期末餘額（${to}）`, '這段期間收入', '這段期間支出', '信用卡還款日', '扣款帳戶']];
      DB.acc.accts.forEach(a => { const fl = L.map(r => acctFlow(r, a.id)); rows.push([a.n, AK[a.kind][0], acctBal(a, pd), acctBal(a, to), r2(fl.filter(v => v > 0).reduce((s, v) => s + v, 0)), r2(-fl.filter(v => v < 0).reduce((s, v) => s + v, 0)), a.kind === 'card' ? a.payDay || '' : '', a.kind === 'card' ? acctName(a.payFrom).replace(/^\S+\s/, '') : '']); });
      rows.push([], ['日期', '帳戶', '金額變動', '種類', '說明']); L.forEach(r => DB.acc.accts.forEach(a => { const v = acctFlow(r, a.id); if (v) rows.push([r.d, a.n, v, isPool(r) ? '合資' : {out: '支出', in: '收入', tr: '轉帳', loss: '遺失', loan: '借款'}[r.type], r.payee || String(r.note || '').split('\n')[0] || accCat(r).n]); }));
      await saveCsv(`資產明細_${from}_${to}.csv`, rows); } };
}

/* 防止誤刪：原生回報「裝置管理員」開關結果 */
var Guard = {asked: 0, onNative(j) { let o = {}; try { o = JSON.parse(j); } catch (e) {} const a = this.asked; this.asked = 0;
  if (o.on && a) { buzz(20); toast('🧷 已開啟防止誤刪，要刪除得先到手機設定停用保護', 3500); } else if (a && !o.on) toast(o.err ? '這支手機不支援防止誤刪' : '防止誤刪沒有開啟', 3000); if (typeof renderAccCfg === 'function') renderAccCfg(); }};

/* ===== 記帳裡的發票：號碼、日期時間、賣方，並可產生像紙本發票一樣的左右兩個 QR Code ===== */
function accChoose(title, opts) { return new Promise(res => { let done = false; const sh = sheet({title, onClose() { if (!done) res(null); }});
  sh.body.innerHTML = `<div class="chooseL">${opts.map(([k, t, d]) => `<button class="card" data-k="${k}"><b>${esc(t)}</b>${d ? `<small>${esc(d)}</small>` : ''}</button>`).join('')}</div>`;
  sh.body.onclick = e => { const b = e.target.closest('[data-k]'); if (!b) return; buzz(10); done = true; sh.close(); res(b.dataset.k); }; }); }
/* 連結發票：寫入號碼，日期、時間改成發票上的（發票比較準） */
function accMigVia() { if (accMigVia.done) return; accMigVia.done = 1; try { (DB.acc.recs || []).forEach(r => { if (r.via === '現金面交') r.via = '現金支付'; (r.note && r.note.includes('（現金面交）')) && (r.note = r.note.split('（現金面交）').join('（現金支付）')); if (r.note) r.note = noteNorm(r.note); if (r.bill && r.bill.items) r.bill.items.forEach(x => { if (x.n) x.n = noteNorm(x.n); }); }); (DB.acc.tpls || []).forEach(t => { if (t.note) t.note = noteNorm(t.note); }); } catch (e) {} }
function accLinkInv(r, no) { r.inv = no; const v = (DB.invs || {})[no]; if (!v) return; if (v.date) r.d = v.date;
  /* 電子發票 QR Code 沒有時間、店名常常只有統編：發票缺的用記帳的補上；發票有的就以發票為準 */
  if (v.time) r.t = String(v.time).slice(0, 5); else if (/^\d{1,2}:\d{2}/.test(r.t || '')) v.time = String(r.t).slice(0, 5);
  if (!v.seller && !((DB.scfg || {}).sellers || {})[v.sellerId] && r.payee) v.seller = r.payee;
  v.acc = r.id; saveInvs(); }
/* 用發票上的品項名稱：數量一樣就照順序換名字；記帳原本沒有品項就整份帶入。備註裡的舊名稱也一起換 */
function accInvNames(r, iv) { const L = (r.bill && (r.bill.items || []).length ? r.bill.items : r.items) || [];
  if (L.length === iv.length) L.forEach((x, i) => { const old = x.n; x.n = iv[i].n; if (old && r.note) r.note = r.note.split(old).join(iv[i].n); });
  else { r.items = iv.map(x => ({n: x.n, amt: +x.amt || 0, q: x.q || 1, ppl: []})); }
  if (r.bill && r.items && r.items.length === r.bill.items.length) r.items.forEach((x, i) => { x.n = r.bill.items[i].n; }); }
function pickInvForAcc(r) { const L = Object.values(DB.invs || {}).filter(v => !v.acc || v.acc === r.id), A = poolTotal(r);
  const sc = v => (v.date === r.d ? 6 : Math.abs(new Date(v.date) - new Date(r.d)) < 3 * 864e5 ? 3 : 0) + (A && Math.abs(numP(v.total) - A) < .5 ? 5 : 0) + (r.payee && sameSeller(invSeller(v), r.payee) ? 3 : 0);
  L.sort((x, y) => sc(y) - sc(x) || String(y.date).localeCompare(String(x.date)));
  return new Promise(res => { let done = false; const sh = sheet({title: '🧾 選一張發票', full: true, onClose() { if (!done) res(null); }});
    sh.body.innerHTML = L.length ? `<div class="small muted" style="margin-bottom:.5rem">日期、金額、店家相近的排在前面</div>` + L.slice(0, 150).map((v, i) => `<button class="acImp card" data-i="${i}"><span class="grow"><b>${esc(invSeller(v))}</b><small>${esc(v.no)}・${dayLabel(v.date)}${v.time ? ' ' + v.time : ''}・${(v.items || []).length} 項${sc(v) >= 8 ? '・⭐ 很可能是這張' : ''}</small></span><b>${money(numP(v.total))}</b></button>`).join('') : '<div class="empty">發票區還沒有發票，可以先掃描或匯入，或按「手動輸入號碼」</div>';
    sh.body.onclick = e => { const t = e.target.closest('[data-i]'); if (!t) return; buzz(10); done = true; sh.close(); res(L[+t.dataset.i]); }; }); }
function accInvHtml(r) { const v = r.inv ? (DB.invs || {})[r.inv] : null;
  if (!r.inv) return `<div class="lbl">🧾 發票</div><div class="acInv card empty2"><span class="small muted">還沒有發票號碼；發票之後才收到也可以回來補上</span><div class="acRow2" style="margin:.5rem 0 0"><button class="btn" data-a="invPick">🎫 選擇發票</button><button class="btn" data-a="invNo">✎ 手動輸入號碼</button></div></div>`;
  return `<div class="lbl">🧾 發票</div><div class="acInv card"><div class="acInvH"><b class="invNo">${esc(r.inv.slice(0, 2))}-${esc(r.inv.slice(2))}</b>${v ? `<span class="chip">${(v.items || []).length} 項</span>` : '<span class="chip">只有號碼</span>'}</div>
    <div class="acInvG">${v ? `<span>日期</span><b>${dayLabel(v.date)}${v.time ? ' ' + esc(v.time) : ''}</b><span>賣方</span><b>${esc(invSeller(v))}</b>${v.rnd ? `<span>隨機碼</span><b>${esc(v.rnd)}</b>` : ''}<span>總計</span><b>${money(numP(v.total))}</b>` : `<span>日期</span><b>${dayLabel(r.d)}${r.t ? ' ' + esc(r.t) : ''}</b>`}</div>
    <div class="acInvB"><button class="btn pri" data-a="invQr">🔳 發票 QR Code</button>${v ? '<button class="btn" data-a="invOpen">查看發票</button>' : ''}<button class="btn" data-a="invPick">換一張</button><button class="btn danger" data-a="invRm">拿掉</button></div></div>`; }
/* 依財政部電子發票 QR Code 格式產生左右兩個碼：左邊放發票號碼、日期、隨機碼、金額、統編和前幾個品項，右邊放剩下的品項。
   加密驗證欄位只有開立發票的店家能產生，這裡填 0，所以只給「日日帳本」或一般掃描讀取資料用，不能拿去對獎或歸戶。 */
/* 發票上的折扣：寫出套用的品項（組合價看得出是哪幾項） */
function invDiscRows(v, r) { const src = (v.disc || []).length || (v.odisc || []).length || (v.fees || []).length ? v : (r && r.bill) || {}, its = (src.items || []).length ? src.items : (v.items || []);
  const nm = d => { const L = its.filter(x => (d.items || []).includes(x.id)).map(x => tn(x.n)); return `${d.n}${L.length ? `(${L.join('+')})` : ''}：${d.kind === 'bundle' ? `組合價$${d.val}` : d.kind === 'pct' ? `${d.val > 10 ? d.val / 10 : d.val}折` : `折$${r2(+d.amt || 0)}`}`; };
  return (src.disc || []).map(d => ({n: nm(d), amt: -(+d.amt || 0)})).concat((src.odisc || []).map(d => ({n: d.n, amt: -(+d.amt || 0)})), (src.fees || []).map(d => ({n: d.n, amt: +d.amt || 0}))).filter(x => x.amt); }
/* 發票 QR：水費、電費、加油、保養維修、電話費這類模板產生的備註也放進去；手機號碼中間遮起來 */
const invMask = t => String(t || '').replace(/(09\d{2})[-\s]?(\d{3})[-\s]?(\d{3})/g, '$1-***-$3').replace(/(\+?886)[-\s]?9(\d{2})[-\s]?\d{3}[-\s]?(\d{3})/g, '$1-9$2-***-$3');
function invTplNote(v, r) { const t = String((v && v.note) || (r && r.note) || '').trim(); if (!t) return ''; const L1 = t.split('\n')[0];
  return /^(💧|⚡|🔥|⛽|🔧|🛠️|🛠|📱|☎️|📞|🚗|🛵)/u.test(t) || /水費|電費|瓦斯費|電話費|電信|加油|保養|維修/.test(L1) ? invMask(t) : ''; }
function invQrStrings(r) { const v = (DB.invs || {})[r.inv] || {}, no = r.inv, d = new Date((v.date || r.d) + 'T00:00:00');
  const roc = String(d.getFullYear() - 1911).padStart(3, '0') + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
  const tot = Math.round(numP(v.total) || +r.amt || 0), hx = n => n.toString(16).toUpperCase().padStart(8, '0');
  const nO = x => x.n + (x.o ? '(' + x.o + ')' : '');   /* 備註寫在品名後面的括號裡 */
  let items = (v.items || []).filter(x => +x.amt > 0).map(x => ({n: nO(x), q: x.q || 1, p: x.p != null ? x.p : r2((+x.amt || 0) / (x.q || 1))}));
  if (!items.length) items = ((r.bill && r.bill.items) || r.items || []).map(x => ({n: nO(x), q: x.q || 1, p: r2((+x.amt || 0) / (x.q || 1))}));
  const clean = (t, n) => String(t).replace(/[:\n\r]/g, ' ').trim().slice(0, n || 30), seg = items.map(x => `${clean(x.n, 80)}:${x.q}:${x.p}`).concat(invDiscRows(v, r).map(x => `${clean(x.n, 60)}:1:${r2(x.amt)}`));   /* 折扣也寫進 QR（負的金額） */
  const head = `${no}${roc}${(v.rnd || '0000').slice(0, 4).padStart(4, '0')}${hx(tot)}${hx(tot)}00000000${/^\d{8}$/.test(v.sellerId || '') ? v.sellerId : '00000000'}${'0'.repeat(24)}`;
  const enc = new TextEncoder(); let left = [], used = enc.encode(head).length + 30; for (const g of seg) { const n = enc.encode(g).length + 1; if (left.length && used + n > 230) break; left.push(g); used += n; }
  const right = seg.slice(left.length), tn = invTplNote(v, r); if (tn) right.push(`備註 ${tn.split('\n').map(x => x.trim()).filter(Boolean).join(' / ').replace(/[:：]/g, ' ')}`.slice(0, 600) + ':1:0');
  return {L: `${head}:**********:${left.length}:${seg.length}:1:${left.join(':')}`, R: '**' + (right.length ? right.join(':') : ''), n: seg.length}; }
function qrSvgStr(t, sz = 240) { const q = qrcode(0, 'L'); q.addData(unescape(encodeURIComponent(t))); q.make(); const n = q.getModuleCount(), c = sz / (n + 4); let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${((x + 2) * c).toFixed(2)} ${((y + 2) * c).toFixed(2)}h${c.toFixed(2)}v${c.toFixed(2)}h-${c.toFixed(2)}z`;
  return `<svg viewBox="0 0 ${sz} ${sz}" class="qrSvg"><rect width="${sz}" height="${sz}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`; }
function accInvQr(r) { invQrCard(r.inv, r); }
/* 發票證明聯卡片：QR Code＋購物明細條列，可以存成 PNG。記帳、發票區、分帳都能打開（r 可省略，直接用發票資料） */
function invQrData(no, r) { const v = (DB.invs || {})[no] || {}; r = r || {inv: no, d: v.date || ymd(new Date()), t: v.time || '', amt: numP(v.total) || 0, payee: v.seller ? invSeller(v) : '', items: []};
  const its = ((v.items || []).length ? v.items : ((r.bill && r.bill.items) || r.items || [])).map(x => ({n: x.n, o: x.o || '', q: x.q || 1, amt: +x.amt || 0}));
  const ds = invDiscRows(v, r);
  const d = new Date((v.date || r.d) + 'T00:00:00'), y = d.getFullYear() - 1911, m = d.getMonth() + 1, a = m % 2 ? m : m - 1;
  return {note: invTplNote(v, r), v, r, its, ds, per: `${y}年${String(a).padStart(2, '0')}-${String(a + 1).padStart(2, '0')}月`, dt: `${v.date || r.d}${v.time || r.t ? ' ' + (v.time || r.t) : ''}`, tot: Math.round(numP(v.total) || +r.amt || 0), seller: v.seller ? invSeller(v) : r.payee || '', Q: invQrStrings(r)}; }
function invCardHtml(D) { const {v, r, its, ds, Q} = D, f = n => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n * 100) / 100).toLocaleString('en-US');
  return `<div class="einv"><div class="einvT">電子發票證明聯</div><div class="einvP">${D.per}</div><div class="einvNo">${esc(r.inv.slice(0, 2))}-${esc(r.inv.slice(2))}</div>
    <div class="einvD"><span>${esc(D.dt)}</span></div><div class="einvD"><span>隨機碼：${esc(v.rnd || '----')}</span><span>總計：${D.tot}</span></div>
    <div class="einvD"><span>賣方：${esc(v.sellerId || '—')}</span><span>${esc(D.seller)}</span></div>
    <div class="einvQ">${qrSvgStr(Q.L)}${qrSvgStr(Q.R)}</div><div class="einvF">左：發票資訊＋前段品項　右：其餘品項（共 ${Q.n} 項）</div>
    ${its.length ? `<div class="einvL"><div class="einvLH"><span>品名</span><span>數量</span><span>金額</span></div>${its.map(x => `<div class="einvLR ${x.amt < 0 ? 'neg' : ''}"><span>${esc(x.n)}${x.o ? `<small class="einvO">${esc(x.o)}</small>` : ''}</span><span>${x.q}</span><span>${f(x.amt)}</span></div>`).join('')}
      ${ds.map(x => `<div class="einvLR ${x.amt < 0 ? 'neg' : ''}"><span>${esc(x.n)}</span><span></span><span>${f(x.amt)}</span></div>`).join('')}<div class="einvLT"><span>總計</span><span>${f(D.tot)}</span></div></div>` : ''}${D.note ? `<div class="einvN"><b>📝 備註</b><div>${esc(D.note)}</div></div>` : ''}</div>`; }
const INV_CARD_CSS = `body{margin:0;background:#fff;font-family:"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif}.wrap{padding:28px 0;display:flex;justify-content:center}
.einv{width:480px;background:#fff;color:#111;border:1px solid #ddd;border-radius:10px;padding:26px 26px 22px;box-sizing:border-box}.einvT{text-align:center;font-size:26px;font-weight:900;letter-spacing:.1em}.einvP{text-align:center;font-size:28px;font-weight:900;margin:2px 0}
.einvNo{text-align:center;font-size:34px;font-weight:900;letter-spacing:.04em;margin-bottom:8px}.einvD{display:flex;justify-content:space-between;gap:8px;font-size:16px;margin:3px 0}
.einvQ{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:14px}.einvQ svg{width:100%;height:auto;display:block}.einvF{text-align:center;font-size:13px;color:#666;margin-top:8px}
.einvL{margin-top:16px;border-top:2px dashed #999;padding-top:10px;font-size:15px}.einvLH,.einvLR,.einvLT{display:grid;grid-template-columns:1fr 44px 84px;gap:8px;padding:4px 0}.einvLH{color:#777;font-size:13px;border-bottom:1px solid #ddd}
.einvLH span:nth-child(n+2),.einvLR span:nth-child(n+2){text-align:right}.einvLR.neg{color:#a8472f}.einvO{display:block;font-size:12px;color:#666;line-height:1.35}.einvLT{grid-template-columns:1fr 100px;font-weight:900;font-size:17px;border-top:1px solid #ccc;margin-top:4px;padding-top:8px}.einvLT span:last-child{text-align:right}.einvN{margin-top:12px;border-top:2px dashed #999;padding-top:10px;font-size:14px;line-height:1.55}.einvN b{display:block;font-size:13px;color:#777;margin-bottom:4px}.einvN div{white-space:pre-wrap;overflow-wrap:anywhere}`;
async function invCardPng(D) { try { busy('產生圖片…');
    const html = `<!doctype html><html><head><meta charset="utf-8"><style>${INV_CARD_CSS}</style></head><body><div class="wrap">${invCardHtml(D)}</div></body></html>`, [c] = await renderPages(html, false);
    /* 只留卡片那一塊（去掉左右空白） */
    const W = c.width, k = W / 794, cw = Math.round(540 * k), x0 = Math.round((W - cw) / 2), o = document.createElement('canvas'); o.width = cw; o.height = c.height; o.getContext('2d').drawImage(c, x0, 0, cw, c.height, 0, 0, cw, c.height);
    const name = `發票_${D.r.inv}.png`, url = o.toDataURL('image/png'); busy(false);
    if (IS_APP && NB.shareImg) { const ok = NB.shareImg(url.split(',')[1], name, '', false); toast(ok ? '🖼️ 已存到相簿（圖片／日日帳本）' : '存檔失敗', 3500); return; }
    await saveFile(name, await (await fetch(url)).blob()); } catch (e) { busy(false); toast('❌ 產生圖片失敗：' + e.message, 3500); } }
function invQrCard(no, r) { const D = invQrData(no, r), v = D.v;
  const sh = sheet({title: '🔳 發票 QR Code', full: true, foot: '<button class="btn pri" data-a="png">🖼️ 存成圖片（PNG）</button>'});
  sh.body.innerHTML = invCardHtml(D) + `<div class="einvSw"><button class="btn" data-q="plain">📷 一般相機版（掃了直接看到明細文字）</button></div><div id="einvPlain"></div>
    <div class="blWarn" style="margin-top:.7rem">只供讀取號碼和品項，不能兌獎或歸戶。</div>`;
  sh.foot.onclick = e => { if (e.target.closest('[data-a="png"]')) { buzz(10); invCardPng(D); } };
  /* 一般手機相機掃 QR 只會顯示原始文字：另外做一個「易讀版」，掃了直接看到發票號碼、店家、品項和金額 */
  sh.body.addEventListener('click', e => { const b = e.target.closest('[data-q="plain"]'); if (!b) return; buzz(10); const box = $('#einvPlain', sh.body); if (box.innerHTML) { box.innerHTML = ''; return; }
    const fm = n => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n * 100) / 100); const L = D.its.filter(x => x.amt).map(x => `${x.n}${x.o ? '(' + x.o + ')' : ''} ×${x.q}  ${fm(x.amt)}`).concat(D.ds.filter(x => x.amt).map(x => `${x.n}  ${fm(x.amt)}`));   /* 折扣、整單折扣、費用也一起寫進去 */
    const t = [`電子發票 ${no.slice(0, 2)}-${no.slice(2)}`, D.dt, D.seller, ...L, `總計 $${D.tot}`].concat(D.note ? ['', '備註：', D.note] : []).filter(x => x != null).join('\n').replace(/\n{3,}/g, '\n\n');
    box.innerHTML = `<div class="einv" style="margin-top:.7rem"><div class="einvT" style="font-size:1rem">一般相機版</div><div style="max-width:15rem;margin:.5rem auto">${qrSvgStr(t, 300)}</div><pre class="einvTxt">${esc(t)}</pre></div>`; }); }

/* ===== 對帳還款歷史：未完成（還沒結清的每一筆）／已完成（每一次結清還款），可以依人或依時間分類、篩選某個人 ===== */
function accSettleHist() {
  if (accPruneSettles()) saveAcc();
  let st = 'done', by = 'p', who = '', open = new Set(), first = true; const sh = sheet({title: '📚 對帳還款歷史', full: true}), me = accMe();
  const moL = k => `${+k.slice(0, 4)}年${+k.slice(5, 7)}月`;
  /* 未完成：每一筆還沒結清的分帳（對每個人各算一筆） */
  const pend = () => { const out = []; DB.acc.recs.forEach(r => { owePpl(r).forEach(p => { if (p === me || (r.settled || {})[p]) return; const o = accOwe(r, p); if (Math.abs(o) >= .01 && !out.some(x => x.r === r && x.p === p)) out.push({p, d: r.d, amt: o, r}); }); }); return out; };
  /* 已完成：整批還款＋部分還款已經還清（或剩下的已經整批結清）的那幾筆 */
  const done = () => { const out = DB.acc.settles.map(x => ({p: x.p, d: x.d, amt: x.amt, st: x}));
    DB.acc.recs.forEach(r => { if ((r.type !== 'out' && r.type !== 'loan') || !r.part) return; Object.keys(r.part).forEach(p => { const L = r.part[p] || []; if (!L.length || p === me) return; const fin = (r.settled || {})[p] || Math.abs(accOwe(r, p)) < .01; if (!fin) return;
      const sg = accOwe0(r, p) >= 0 ? 1 : -1, last = L.slice().sort((a, b) => (a.d + a.id).localeCompare(b.d + b.id)).pop(); out.push({p, d: last.d, amt: r2(sg * partSum(r, p)), pt: {r, L, last, viaSt: !!(r.settled || {})[p]}}); }); });
    return out; };
  const draw = () => { const all = st === 'done' ? done() : pend(), ppl = pOrder([...new Set(done().concat(pend()).map(x => x.p))]), L = all.filter(x => !who || x.p === who).sort((a, b) => b.d.localeCompare(a.d));
    const sum = L => L.reduce((t, x) => t + x.amt, 0), groups = [];
    if (by === 'p') pOrder([...new Set(L.map(x => x.p))]).forEach(p => { const LL = L.filter(x => x.p === p), M = []; LL.forEach(x => { const k = x.d.slice(0, 7); let g = M.find(m => m.k === k); if (!g) M.push(g = {k, L: []}); g.L.push(x); }); groups.push({k: 'p:' + p, t: `${aWho(p).icon} ${aWho(p).name}`, L: LL, M}); });
    else { const M = []; L.forEach(x => { const k = x.d.slice(0, 7); let g = M.find(m => m.k === k); if (!g) M.push(g = {k, L: []}); g.L.push(x); }); M.forEach(m => groups.push({k: 'm:' + m.k, t: moL(m.k), L: m.L, M: null})); }
    if (first) { groups.slice(0, 1).forEach(g => { open.add(g.k); if (g.M && g.M[0]) open.add(g.k + '|' + g.M[0].k); }); first = false; }
    const amtTxt = v => st === 'done' ? (v >= 0 ? `他還我 ${money(v)}` : `我還他 ${money(-v)}`) : (v >= 0 ? `欠我 ${money(v)}` : `我欠 ${money(-v)}`);
    const row = x => { if (st === 'done' && x.pt) { const {r, L, last, viaSt} = x.pt;
        return `<button class="shR shP" data-pt="${last.rec}"><span class="grow"><b>${mdW(x.d)} ${by === 'm' ? esc(aWho(x.p).icon + ' ' + aWho(x.p).name) + '・' : ''}${esc(r.payee || accCat(r).n)}</b><small>💵 部分還款 ${L.length} 次・${viaSt ? '剩下的已整批結清' : '已還清 ✓'}</small></span><b class="${x.amt >= 0 ? 'pos' : 'neg'}">${money(Math.abs(x.amt))}</b></button>`; }
      if (st === 'done') { const S = x.st, R = S.recs.map(id => DB.acc.recs.find(y => y.id === id)).filter(Boolean), tr = DB.acc.recs.find(y => y.settle === S.id), ok = open.has('s:' + S.id);
        return `<div class="shR"><button class="shRT" data-o="s:${S.id}"><span class="grow"><b>${S.d.slice(5).replace('-', '/')} ${by === 'm' ? esc(aWho(S.p).icon + ' ' + aWho(S.p).name) + '・' : ''}${R.length} 筆</b><small>${tr && acctName(tr.to || tr.acct) ? esc(acctName(tr.to || tr.acct)) : ''}${tr && tr.via ? '・' + esc(tr.via) : ''}${S.ok ? '・✓ 已確認' : ''}</small></span><b class="${S.amt >= 0 ? 'pos' : 'neg'}">${money(Math.abs(S.amt))}</b></button>
          ${ok ? `<div class="shRL">${R.map(r => `<button class="acIt" data-r="${r.id}"><span class="grow">${r.d.slice(5).replace('-', '/')} ${esc(r.payee || accCat(r).n)}</span><b>${money(Math.abs(accOwe(r, S.p)))}</b></button>`).join('') || '<div class="small muted">這批的紀錄已經刪除</div>'}</div>` : ''}</div>`; }
      return `<button class="shR shP" data-r="${x.r.id}"><span class="grow"><b>${mdW(x.d)} ${by === 'm' ? esc(aWho(x.p).icon + ' ' + aWho(x.p).name) + '・' : ''}${esc(x.r.payee || accCat(x.r).n)}</b><small>${esc(accCat(x.r).i)} ${esc(accCat(x.r).n)}・總額 ${money(x.r.amt)}${partSum(x.r, x.p) ? `・原本 ${money(Math.abs(accOwe0(x.r, x.p)))}，已先還 ${money(partSum(x.r, x.p))}` : ''}</small></span><span class="shAmt">${partSum(x.r, x.p) ? '<small>還欠</small>' : ''}<b class="${x.amt >= 0 ? 'pos' : 'neg'}">${money(Math.abs(x.amt))}</b></span></button>`; };
    sh.body.innerHTML = `<div class="spSeg two"><button data-st="pend" class="${st === 'pend' ? 'on' : ''}">⏳ 未完成</button><button data-st="done" class="${st === 'done' ? 'on' : ''}">✅ 已完成</button></div>
      <div class="dkSeg shBy"><button data-by="p" class="${by === 'p' ? 'on' : ''}">👥 依人分類</button><button data-by="m" class="${by === 'm' ? 'on' : ''}">📅 依時間分類</button></div>
      ${ppl.length ? `<div class="whoRow pplGrid shWho"><button data-w="" class="${!who ? 'on' : ''}">全部</button>${ppl.map(p => `<button data-w="${p}" class="${who === p ? 'on' : ''}">${esc(aWho(p).icon)} ${esc(aWho(p).name)}</button>`).join('')}</div>` : ''}
      <div class="shSum card"><span>${st === 'done' ? `${L.length} 次還款` : `${L.length} 筆還沒結清`}</span><b class="${sum(L) >= 0 ? 'pos' : 'neg'}">${L.length ? (st === 'done' ? `結餘 ${sum(L) >= 0 ? '+' : '−'}${money(Math.abs(sum(L)))}` : amtTxt(sum(L))) : '—'}</b>${groups.length > 1 ? `<button class="btn sm" data-fa="1">${groups.every(g => open.has(g.k)) ? '⊟ 全部收合' : '⊞ 全部展開'}</button>` : ''}</div>
      ${groups.map(g => { const op = open.has(g.k); return `<div class="shG card ${op ? 'on' : ''}"><button class="shGH" data-o="${g.k}"><b>${esc(g.t)}</b><small>${g.L.length} ${st === 'done' ? '次' : '筆'}</small><span class="grow"></span><em class="${sum(g.L) >= 0 ? 'pos' : 'neg'}">${amtTxt(sum(g.L))}</em></button>
        ${op ? (g.M ? g.M.map(m => { const k2 = g.k + '|' + m.k, o2 = open.has(k2); return `<div class="shM"><button class="shMH" data-o="${k2}"><span>${moL(m.k)}</span><small>${m.L.length} ${st === 'done' ? '次' : '筆'}・${amtTxt(sum(m.L))}</small></button>${o2 ? m.L.map(row).join('') : ''}</div>`; }).join('') : g.L.map(row).join(''))
          + (st === 'pend' && by === 'p' ? `<button class="btn sm block" data-settle="${g.k.slice(2)}" style="margin:.4rem 0 .2rem">🤝 和${esc(aWho(g.k.slice(2)).name)}對帳</button>` : '') : ''}</div>`; }).join('') || `<div class="empty">${st === 'done' ? '還沒有對帳還款的紀錄' : '沒有還沒結清的欠款 👍'}</div>`}`; };
  draw();
  sh.body.onclick = async e => { const t = e.target.closest('[data-st],[data-by],[data-w],[data-o],[data-r],[data-fa],[data-settle],[data-pt]'); if (!t) return; buzz(8); const d = t.dataset;
    if (d.pt) { const tr = DB.acc.recs.find(y => y.id === d.pt); if (tr) await partView(tr); if (!sh.closed) draw(); return; }
    if (d.st) { st = d.st; open = new Set(); first = true; draw(); return; }
    if (d.by) { by = d.by; open = new Set(); first = true; draw(); return; }
    if (d.w != null) { who = d.w; open = new Set(); first = true; draw(); return; }
    if (d.fa) { const gs = [...sh.body.querySelectorAll('.shGH')].map(b => b.dataset.o), all = gs.every(k => open.has(k)); if (all) open = new Set(); else { gs.forEach(k => open.add(k)); draw(); sh.body.querySelectorAll('.shMH').forEach(b => open.add(b.dataset.o)); } draw(); return; }
    if (d.o) { open.has(d.o) ? open.delete(d.o) : open.add(d.o); draw(); return; }
    if (d.settle) { sh.close(); accSettle(d.settle); return; }
    if (d.r) { const r = DB.acc.recs.find(x => x.id === d.r); if (r) { await accEdit(r); draw(); } } };
}

/* 「支出（我的）」怎麼算的：分帳的紀錄只算我自己那一份，別人先付、我欠的也只算我那份 */
/* 支出明細裡的欠款標籤：部分還款後顯示「還欠多少」 */
function oweChip(r, p) { const o0 = accOwe0(r, p); if (!o0) return ''; const they = o0 > 0, ok = (r.settled || {})[p], rem = accOwe(r, p), done = ok || !rem;
  return `<span class="acChip ${done ? 'ok' : they ? 'wait' : 'neg'}">${they ? `${esc(aWho(p).name)} 欠我` : `我欠 ${esc(aWho(p).name)}`} ${money(Math.abs(o0))}・${ok ? (they ? '已收 ✓' : '已還 ✓') : !rem ? '已還清 ✓' : partSum(r, p) ? '還欠 ' + money(Math.abs(rem)) : they ? '未收' : '未還'}</span>`; }
function accOutBreak() { const [Y, Mo] = Acc.ym, pre = `${Y}-${String(Mo + 1).padStart(2, '0')}`, me = accMe();
  const L = DB.acc.recs.filter(r => r.d && r.d.startsWith(pre) && r.type === 'out' && accMine(r)).sort((a, b) => (a.d + (a.t || '')).localeCompare(b.d + (b.t || '')));
  const tot = L.reduce((s, r) => s + accMine(r), 0), days = [];
  L.forEach(r => { let g = days.find(x => x.d === r.d); if (!g) days.push(g = {d: r.d, L: []}); g.L.push(r); });
  sheet({title: `支出（我的）${Mo + 1} 月 ${money(tot)}`, full: true, html: `<div class="small muted" style="margin-bottom:.7rem">分帳只算<b>你那一份</b>；欠款另外列，不重複計算。</div>`
    + days.map(g => `<div class="obD"><span>${esc(g.d.slice(5).replace('-', '/'))}</span><b>${money(g.L.reduce((s, r) => s + accMine(r), 0))}</b></div>` + g.L.map(r => { const sp = (r.split || []).length, payer = r.payer || me;
      return `<div class="obR"><span class="grow"><b>${esc(r.payee || accCat(r).n)}</b><small>${sp ? `總額 ${money(r.amt)}・${payer === me ? '我付' : esc(aWho(payer).name) + ' 付'}・${sp} 人分` : isPool(r) ? `👛 合資・總額 ${money(poolTotal(r))}` : '自己的'}</small>${sp ? (payer === me ? owePpl(r).filter(p => p !== me) : [payer]).map(p => oweChip(r, p)).join('') : ''}</span><b>${money(accMine(r))}</b></div>`; }).join('')).join('')
    + `<div class="obD tot"><span>合計</span><b>${money(tot)}</b></div>`}); }

function accInBreak() { const [Y, Mo] = Acc.ym, pre = `${Y}-${String(Mo + 1).padStart(2, '0')}`;
  const L = DB.acc.recs.filter(r => r.d && r.d.startsWith(pre) && r.type === 'in' && +r.amt).sort((a, b) => (a.d + (a.t || '')).localeCompare(b.d + (b.t || '')));
  const tot = L.reduce((s, r) => s + (+r.amt || 0), 0), days = [], byC = {};
  L.forEach(r => { let g = days.find(x => x.d === r.d); if (!g) days.push(g = {d: r.d, L: []}); g.L.push(r); const c = accCat(r), k = c.i + ' ' + c.n; byC[k] = (byC[k] || 0) + (+r.amt || 0); });
  const C = Object.entries(byC).sort((a, b) => b[1] - a[1]);
  sheet({title: `收入 ${Mo + 1} 月 ${money(tot)}`, full: true, html: L.length ? `<div class="small muted" style="margin-bottom:.4rem">點一筆可以修改。</div>`
    + (C.length > 1 ? `<div class="obD"><span>依分類</span><b></b></div>` + C.map(([k, v]) => `<div class="obR"><span class="grow"><b>${esc(k)}</b><small>佔 ${(v / tot * 100).toFixed(0)}%</small></span><b class="pos">${money(v)}</b></div>`).join('') : '')
    + days.map(g => `<div class="obD"><span>${esc(g.d.slice(5).replace('-', '/'))}（${'日一二三四五六'[new Date(g.d + 'T00:00:00').getDay()]}）</span><b>${money(g.L.reduce((s, r) => s + (+r.amt || 0), 0))}</b></div>` + g.L.map(r => { const c = accCat(r);
      return `<button class="obR obRb" data-r="${r.id}"><span class="grow"><b>${esc(r.payee || c.n)}</b><small>${esc(c.i)} ${esc(c.n)}${r.acct ? '・存入 ' + esc(acctName(r.acct)) : ''}${r.t ? '・' + esc(r.t) : ''}</small></span><b class="pos">${money(r.amt)}</b></button>`; }).join('')).join('')
    + `<div class="obD tot"><span>合計</span><b class="pos">${money(tot)}</b></div>` : `<div class="empty mealEmpty"><span class="big">💰</span>這個月還沒有收入紀錄</div>`}).body.onclick = e => { const b = e.target.closest('[data-r]'); if (!b) return; buzz(8); const r = DB.acc.recs.find(x => x.id === b.dataset.r); if (r) accEdit(r).then(renderAcc); }; }

/* 資產成長史：在某一天結束時，所有帳戶（不含付款方式）餘額加總；信用卡欠款是負數 */
const assetAt = d => r2(DB.acc.accts.filter(a => a.kind !== 'pay').reduce((s, a) => s + acctBal(a, d), 0));
/* 開始記帳的第一天：這天以前沒有資料，總資產當作 0、點了顯示「還沒有記帳紀錄」 */
const accStart = () => DB.acc.recs.reduce((m, r) => r.d && (!m || r.d < m) ? r.d : m, '');
const assetPt = d => { const s0 = accStart(); return !s0 || d < s0 ? {v: 0, no: true} : {v: assetAt(d), no: false}; };
/* 資產成長史：跟著上方的期間走。日＝當天總資產；週＝每天；月＝每週；半年、年＝每個月。第一個點是「期初」（前一天結束時） */
function assetHistHtml(u, Rg, endD) {
  const H = t => `<div class="stCard card"><div class="stH"><b>📈 資產成長史</b></div>${t}</div>`;
  if (!DB.acc.accts.some(a => a.kind !== 'pay')) return H('<div class="small muted">先到「資產」新增帳戶，這裡就有走勢圖。</div>');
  const today = ymd(new Date()); if (Rg.s > today) return H('<div class="small muted">這段期間還沒到。</div>');
  const D = x => new Date(x + 'T00:00:00'), md = x => `${+x.slice(5, 7)}/${+x.slice(8, 10)}`, wd = x => '日一二三四五六'[D(x).getDay()], add = (x, n) => { const d = D(x); d.setDate(d.getDate() + n); return ymd(d); };
  if (u === 'd') { const c = assetPt(Rg.s > today ? today : Rg.s), b = assetPt(add(Rg.s, -1)), dv = c.v - b.v;
    return H(c.no ? '<div class="ahDay muted">這天還沒有記帳紀錄</div>' : `<div class="ahDay"><small>${md(Rg.s)}（${wd(Rg.s)}）結束時的總資產</small><strong class="${c.v < 0 ? 'neg' : ''}">${money(c.v)}</strong>${b.no ? '<em class="muted">記帳的第一天</em>' : `<em class="${dv < 0 ? 'neg' : 'pos'}">${dv < 0 ? '▼' : '▲'} ${money(Math.abs(dv))}　比前一天</em>`}</div>`); }
  const P = [{d: add(Rg.s, -1), lab: '期初', tip: `期初（${md(add(Rg.s, -1))} 結束時）`}];
  if (u === 'w') for (let k = 0; k < 7; k++) { const x = add(Rg.s, k); P.push({d: x, lab: wd(x), tip: `${md(x)}（${wd(x)}）`}); }
  else if (u === 'm') { const nd = D(Rg.e).getDate(), W7 = [[1, 7], [8, 14], [15, 21], [22, 28]]; if (nd > 28) { if (nd - 28 >= 3) W7.push([29, nd]); else W7[3][1] = nd; }
    W7.forEach(([a, b], k) => { const s0 = Rg.s.slice(0, 8) + String(a).padStart(2, '0'), e0 = Rg.s.slice(0, 8) + String(b).padStart(2, '0'); P.push({d: e0, lab: `第${k + 1}週`, tip: `第${k + 1}週（${md(s0)}～${md(e0)}）`}); }); }
  else { const Y = +Rg.s.slice(0, 4), m0 = +Rg.s.slice(5, 7) - 1, n = u === 'h' ? 6 : 12; for (let k = 0; k < n; k++) { const e0 = ymd(new Date(Y, m0 + k + 1, 0)); P.push({d: e0, lab: `${new Date(Y, m0 + k, 1).getMonth() + 1}月`, tip: `${new Date(Y, m0 + k, 1).getFullYear()}年${new Date(Y, m0 + k, 1).getMonth() + 1}月底`}); } }
  const L = P.filter(p => p.d <= today || p === P[0]).map(p => { if (p.d > today) p.d = today; return Object.assign(p, assetPt(p.d)); });
  if (P.length > L.length && L.length < P.length) { const nx = P[L.length]; if (nx && nx.d > today && L[L.length - 1].d < today) { const c = Object.assign({}, nx, {d: today}, assetPt(today)); c.tip = /底$/.test(c.tip) ? c.tip.replace(/底$/, `（到 ${md(today)}）`) : c.tip.replace(/～[\d/]+）/, `～${md(today)}）`); L.push(c); } }
  L.forEach((p, i) => { p.dv = i && !p.no && !L[i - 1].no ? p.v - L[i - 1].v : null; });
  const has = L.filter(p => !p.no); if (!has.length) return H('<div class="ahDay muted">這段期間還沒有記帳紀錄</div>');
  const f = has[0], l = has[has.length - 1], gr = l.v - f.v, sel = Acc.ahSel != null && L[Acc.ahSel] ? L[Acc.ahSel] : null;
  /* 折線圖 */
  const W = 320, Ht = 150, pl = 14, pr = 14, pt = 26, pb = 24, n = Math.max(1, P.length - 1), X = i => pl + (W - pl - pr) * i / n;
  const vs = L.map(p => p.v), hi = Math.max(...vs), lo0 = Math.min(...vs), span = hi - lo0, lo = L.some(p => p.no) ? Math.min(0, lo0) : Math.max(lo0 < 0 ? lo0 : 0, lo0 - (span || Math.abs(hi) || 1) * .6), top = hi + (hi - lo) * .08 || 1, Y = v => pt + (Ht - pt - pb) * (1 - (v - lo) / ((top - lo) || 1));
  const pts = L.map((p, i) => [X(i), Y(p.v)]), line = pts.map((q, i) => (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join(''), area = line + `L${pts[pts.length - 1][0].toFixed(1)} ${Ht - pb}L${pts[0][0].toFixed(1)} ${Ht - pb}Z`;
  const si = sel ? Acc.ahSel : L.length - 1, sp = L[si], lbx = Math.min(W - 40, Math.max(40, pts[si][0]));
  const svg = `<svg class="ahSvg" viewBox="0 0 ${W} ${Ht}" role="img" aria-label="資產成長折線圖"><defs><linearGradient id="ahG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--olive)" stop-opacity=".32"/><stop offset="1" stop-color="var(--olive)" stop-opacity="0"/></linearGradient></defs>
    ${[0, .5, 1].map(t => { const y = pt + (Ht - pt - pb) * t; return `<line x1="${pl}" x2="${W - pr}" y1="${y}" y2="${y}" class="ahGrid"/>`; }).join('')}
    <path d="${area}" fill="url(#ahG)"/><path d="${line}" class="ahLine"/>
    <line x1="${pts[si][0]}" x2="${pts[si][0]}" y1="${pt - 4}" y2="${Ht - pb}" class="ahCur"/>
    ${pts.map((q, i) => `<circle cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="${i === si ? 5 : 3.2}" class="ahDot ${L[i].no ? 'no' : ''} ${i === si ? 'on' : ''}"/>`).join('')}
    <text x="${lbx}" y="${Math.max(12, pts[si][1] - 10)}" text-anchor="middle" class="ahVal">${sp.no ? '無紀錄' : kMoney(sp.v)}</text>
    ${L.map((p, i) => `<text x="${X(i).toFixed(1)}" y="${Ht - 6}" text-anchor="${i === 0 ? 'start' : i === n ? 'end' : 'middle'}" class="ahX ${i === si ? 'on' : ''}">${P.length > 9 && i % 2 && i !== si ? '' : p.lab}</text>`).join('')}
    ${L.map((p, i) => `<rect x="${(X(i) - (W - pl - pr) / n / 2).toFixed(1)}" y="0" width="${((W - pl - pr) / n).toFixed(1)}" height="${Ht}" fill="transparent" data-ah="${i}"/>`).join('')}</svg>`;
  return H(`<div class="ahSum"><span><small>${esc(f.lab === '期初' ? '期初' : f.tip.replace(/（.*/, ''))}</small><b>${money(f.v)}</b></span><span class="ahArr ${gr < 0 ? 'neg' : 'pos'}">${gr < 0 ? '▼' : '▲'} ${money(Math.abs(gr))}${f.v > 0 ? `<small>${(gr / f.v * 100).toFixed(1)}%</small>` : ''}</span><span><small>${l.d === today ? '今天' : esc(l.lab)}</small><b>${money(l.v)}</b></span></div>
    ${svg}<div class="ahInfo">${sel ? (sel.no ? `<b>${esc(sel.tip)}</b>　還沒有記帳紀錄` : `<b>${esc(sel.tip)}</b>　總資產 ${money(sel.v)}${sel.dv != null ? `・<span class="${sel.dv < 0 ? 'neg' : 'pos'}">${sel.dv < 0 ? '▼' : '▲'} ${money(Math.abs(sel.dv))}</span>` : ''}`) : '<span class="muted">點折線上的點，看那個時間點的總資產</span>'}</div>
    <div class="small muted">總資產＝帳戶餘額－卡費，不含借還款。</div>`);
}

/* ---------- ＋記一筆 的兩個選項 ---------- */
function accNewMenu() {
  const sh = sheet({title: '＋ 記一筆', html: `<div class="optCards">
    <button class="optCard" data-o="man"><span class="ocI">✏️</span><span class="ocT"><b>記一筆</b><small>手動輸入，也可以分帳</small></span><span class="chev">›</span></button>
    <button class="optCard" data-o="up"><span class="ocI">📷</span><span class="ocT"><b>上傳明細</b><small>收據、帳單、薪資單（圖片、PDF、Word、Excel）</small></span><span class="chev">›</span></button>
    <button class="optCard" data-o="pool"><span class="ocI">👛</span><span class="ocT"><b>合資消費</b><small>大家湊錢買，記我出的部分</small></span><span class="chev">›</span></button></div>`});
  sh.body.onclick = e => { const b = e.target.closest('[data-o]'); if (!b) return; buzz(12); sh.close(); if (b.dataset.o === 'man') accEdit(null); else if (b.dataset.o === 'pool') accEdit(null, {type: 'out', pool: {total: 0, mode: 'other', mem: []}}); else accUpload(); }; }
/* 上傳明細 → AI 讀出品項 → 選每一項是誰的 → 變成一筆記帳（含分帳） */
async function accUpload(fs0, p) {
  if (!await AccLock.need()) return;
  const fs = fs0 && fs0.length ? fs0 : await pickDocs(true); if (!fs.length) return;
  busy('存入檔案中…'); let imgs = [], docs = []; try { ({imgs, files: docs} = await storePicked(fs)); } catch (er) { busy(false); toast('❌ ' + er.message, 5000); return; }
  const b = {id: 'x' + uid(), place: p && p.id || '', pname: p && !p.id ? p.name || '' : '', time: '', total: '', imgs, docs, items: [], disc: [], odisc: [], fees: [], src: 'ai', way: ''};
  busy('🤖 AI 讀取明細中，通常 10～30 秒…'); let j = {};
  try { j = await runReceipt(b) || {}; } catch (er) { busy(false); if (er.cancel) { for (const id of b.imgs || []) imgDel(id); return; } toast('❌ 明細辨識失敗：' + aiErrText(er), 6000); }
  if (j.sal) { busy(false); buzz(40); return salToAcc(b, j); }   /* 薪資單 → 薪資模板 */
  if (j.util) { busy(false); buzz(40); return utilToAcc(b, j); }   /* 水費、電費、電話費帳單 → 用帳單模板記帳 */
  busy(false); buzz(40); if (b.items.length) toast(`✅ 讀到 ${b.items.length} 項，請選每一項是誰的`, 3000); await nameFixAsk(b);
  const k = (j.date && /^\d{4}-\d{2}-\d{2}$/.test(j.date)) ? j.date : (Acc.day || ymd(new Date()));
  editBill(b, {detached: true, onDone: async bb => { if (!(bb.items || []).length && !(bb.fees || []).length) { for (const id of bb.imgs || []) imgDel(id); return; }
    const x = billToAccRec(bb, k); x.bill = bb; x.imgs = (bb.imgs || []).slice(); const r = await accEdit(null, x); if (!r) for (const id of x.imgs) if (!DB.acc.recs.some(rr => (rr.imgs || []).includes(id))) imgDel(id); }}); }
/* v3.52.2：以前的明細備註重新整理（組合價只寫組合價、折扣寫出方式、括號用半形）；備註後面自己加的文字保留 */
/* v3.62：以前從日常點餐記成的帳，品名後面的「(XXL，去冰，無糖)」搬到備註欄（一個一個用「，」分開） */
function mealNoteFix62() { if (DB.scfg.mealO62) return; let n = 0;
  const fix = x => { if (!x || x.o) return; const m = String(x.n || '').match(/^(.+?)\(([^()]+)\)$/); if (!m) return; x.n = m[1].trim(); x.o = m[2].split(/[，,]/).map(t => t.trim()).filter(Boolean).join('，'); n++; };
  (DB.acc.recs || []).forEach(r => { if (!(r.src && r.src.meal)) return; ((r.bill && r.bill.items) || []).forEach(fix); (r.items || []).forEach(fix); });
  if (n) saveAcc(); DB.scfg.mealO62 = 1; saveScfg(); return n; }
function noteFix52() { if (DB.scfg.noteFix52) return; let n = 0;
  (DB.acc && DB.acc.recs || []).forEach(r => { if (!r.note) return; let t = r.note;
    if (r.bill && (r.bill.items || []).length && /^🏪 /.test(t) && /合計：/.test(t)) { const lines = t.split('\n'), k = lines.findIndex(x => /^合計：/.test(x)); if (k >= 0) { const head = noteParen(accNoteFromBill(r.bill)); t = [head].concat(lines.slice(k + 1)).join('\n'); } }
    t = t.replace(/(組合價 NT\$ ?[\d,.]+)，原價 NT\$ ?[\d,.]+，折 -NT\$ ?[\d,.]+/g, '$1'); t = noteParen(t); if (t !== r.note) { r.note = t; n++; } });
  DB.scfg.noteFix52 = 1; saveScfg(); if (n) saveAcc(); }
/* ---------- 薪資單模板：先收入、再扣款、實發，最後請假和參考數字 ---------- */
function salNote(j) { const s = j.sal, fm = n => money(n), tin = s.inc.reduce((t, x) => t + x.amt, 0), tde = s.ded.reduce((t, x) => t + x.amt, 0), net = s.net || tin - tde;
  const L = [`💰 薪資・${s.month ? `${+s.month.slice(0, 4)}年${+s.month.slice(5, 7)}月` : ''}`]; if (j.store) L.push(`🏢 ${j.store}`);
  L.push('', '收入：'); s.inc.forEach(x => L.push(`${x.n}${x.free ? '(免稅)' : ''}  ${fm(x.amt)}`)); L.push(`收入合計：${fm(tin)}`);
  if (s.ded.length) { L.push('', '扣款：'); s.ded.forEach(x => L.push(`${x.n}${x.free ? '(免稅)' : ''}  -${fm(x.amt)}`)); L.push(`扣款合計：-${fm(tde)}`); }
  L.push('', `實發金額：${fm(net)}`); if (s.net && Math.abs(tin - tde - s.net) > 1) L.push(`(收入合計－扣款合計＝${fm(tin - tde)}，和實發不同，請核對)`);
  if (s.leave.length) L.push('', `請假：${s.leave.map(x => `${x.n} ${x.h} 小時`).join('、')}`); if (s.ot.length) L.push(`加班：${s.ot.map(x => `${x.n} ${x.h} 小時`).join('、')}`);
  if (s.other.length) { L.push('', '其他：'); s.other.forEach(x => L.push(`${x.n}  ${fm(x.v)}`)); } return L.join('\n'); }
const salCat = () => { let c = ''; (DB.acc.cats.in || []).forEach(p => (p.subs || []).forEach(s => { if (!c && /薪/.test(s.n)) c = s.id; })); if (!c) (DB.acc.cats.in || []).forEach(p => { if (!c && /薪/.test(p.n)) c = (p.subs && p.subs[0] && p.subs[0].id) || p.id; }); return c; };
async function salToAcc(b, j) { const s = j.sal, net = s.net || s.inc.reduce((t, x) => t + x.amt, 0) - s.ded.reduce((t, x) => t + x.amt, 0);
  const x = {type: 'in', d: Acc.day || ymd(new Date()), t: '', amt: Math.round(net * 100) / 100, payee: j.store || '薪資', cat: salCat(), note: salNote(j), items: [], imgs: (b.imgs || []).slice(), files: (b.docs || []).slice()};
  toast(`✅ 讀到${s.month ? ' ' + +s.month.slice(5, 7) + ' 月' : ''}薪資單，實發 ${money(net)}`, 3000);
  const r = await accEdit(null, x); if (!r) { for (const id of x.imgs) if (!DB.acc.recs.some(rr => (rr.imgs || []).includes(id))) imgDel(id); for (const f of x.files) imgDel(f.id); } }
/* ---------- 水費／電費／電話費帳單模板 ---------- */
const UTIL_IC = {水費: '💧', 電費: '💡', 電話費: '📱'};
/* 我的手機號碼：帳單上被遮住的門號（0921*8*5*5）用記下的號碼猜出完整號碼 */
const phoneFmt = n => { const d = String(n || '').replace(/\D/g, ''); return d.length === 10 ? `${d.slice(0, 4)}-${d.slice(4, 7)}-${d.slice(7)}` : n; };
function phoneMatch(masked) { const m = String(masked || '').replace(/[\s-]/g, ''); if (!/[*＊xX●○]/.test(m)) return null; const pat = m.replace(/[＊xX●○]/g, '*');
  const L = (DB.acc.phones || []).filter(p => { const d = String(p.n).replace(/\D/g, ''); return d.length === pat.length && [...pat].every((c, i) => c === '*' || c === d[i]); }); return L.length === 1 ? L[0] : null; }
function phoneManage() {
  DB.acc.phones = DB.acc.phones || []; const sh = sheet({title: '📱 我的手機號碼', full: true, foot: '<button class="btn pri block" data-a="add">＋ 新增號碼</button>'});
  const edit = async p => { const n = ((await askText('手機號碼', p ? p.n : '', '例如 0912345678')) || '').replace(/\D/g, ''); if (!n) return; if (!/^09\d{8}$/.test(n) && !await ask('號碼不是 09 開頭的 10 碼，還是要存嗎？', '存')) return;
    const lb = ((await askText('名稱（選填）', p ? p.label || '' : '', '例如 我的、公司、家人')) ?? '').trim().slice(0, 12); if (p) Object.assign(p, {n, label: lb}); else DB.acc.phones.push({id: 'ph' + uid(), n, label: lb}); saveAcc(); buzz(15); draw(); };
  const draw = () => { sh.body.innerHTML = `<div class="small muted" style="margin-bottom:.7rem">帳單遮住的門號會用這裡對出來，可記多支。</div>${DB.acc.phones.length ? `<div class="msL">${DB.acc.phones.map((p, i) => `<div class="msR" data-i="${i}"><span class="gRi">📱</span><button class="wyN grow" data-a="ed"><b>${esc(phoneFmt(p.n))}</b>${p.label ? `<small class="muted" style="margin-left:.4rem">${esc(p.label)}</small>` : ''}</button><button class="ic" data-a="del" style="color:var(--danger)">✕</button></div>`).join('')}</div>` : '<div class="empty">還沒有記錄號碼</div>'}`; };
  draw();
  sh.body.addEventListener('click', async e => { const t = e.target.closest('[data-a]'); if (!t) return; buzz(10); const i = +t.closest('.msR').dataset.i, p = DB.acc.phones[i];
    if (t.dataset.a === 'ed') edit(p); else if (await ask(`刪除 ${phoneFmt(p.n)}？`, '刪除', true)) { DB.acc.phones.splice(i, 1); saveAcc(); draw(); } });
  sh.foot.onclick = e => { if (e.target.closest('[data-a="add"]')) { buzz(10); edit(null); } };
}
/* 帳單模板：標題、公司、號碼、計費期間、用量、（水費的費用明細）、應繳總金額 */
function utilNote(j) { const u = j.util, fm = n => money(n), md = s => s ? s.replace(/-/g, '/') : '';
  if (u.kind === '電話費') { if (!j.store) j.store = '中華電信'; const ph = phoneMatch(u.acct); if (ph) { u.acct = phoneFmt(ph.n) + (ph.label ? `(${ph.label})` : ''); } }
  const L = [`${UTIL_IC[u.kind] || '🧾'} ${u.kind}${u.month ? `・${+u.month.slice(0, 4)}年${+u.month.slice(5, 7)}月帳單` : ''}`];
  if (j.store && u.kind !== '電話費') L.push(`🏢 ${j.store}`); if (u.acct) L.push(`🔢 ${u.kind === '電話費' ? '門號' : u.kind === '水費' ? '水號' : '電號'}：${u.acct}`);
  if (u.period) L.push(`📅 計費期間：${md(u.period)}`);
  if (u.usage && u.kind === '水費') { const wf = (j.items || []).find(x => /^用水費/.test(x.name)), av = u.avg || (wf && wf.amount ? Math.round(wf.amount / u.usage * 100) / 100 : '');   /* 每度平均＝用水費 ÷ 度數 */
    L.push(`📊 用量：${u.usage} 度`); if (u.mNow) L.push(`(本期指針 ${u.mNow}${u.mPrev ? ` / 上期 ${u.mPrev}` : ''})`); if (av) L.push(`每度平均 ${av} 元`); }
  else if (u.usage) L.push(`📊 用量：${u.usage} 度${u.mNow ? `(本期指針 ${u.mNow}${u.mPrev ? `／上期 ${u.mPrev}` : ''})` : ''}${u.avg ? `・每度平均 ${u.avg} 元` : ''}`);
  const its = u.kind === '水費' ? (j.items || []).filter(x => x.amount && x.name !== u.kind) : []; if (its.length) { L.push('', '費用明細：'); its.forEach(x => L.push(`${x.name}  ${fm(x.amount)}`)); if (u.formula) L.push(`計算式：${u.formula.replace(/\*/g, '×')}`); }
  L.push(`應繳總金額：${fm(j.total || (j.items || []).reduce((t, x) => t + x.amount, 0))}`); return L.join('\n'); }
async function utilToAcc(b, j) { const u = j.util, tot = Math.round((j.total || (j.items || []).reduce((t, x) => t + x.amount, 0)) * 100) / 100;
  let cat = ''; DB.acc.cats.out.forEach(p => (p.subs || []).forEach(s => { if (!cat && (s.n === u.kind || (u.kind === '電話費' && /電話|網路|手機|電信/.test(s.n)))) cat = s.id; }));
  const d = u.paid || (u.status === '待繳費' ? ymd(new Date()) : '') || (j.date && /^\d{4}-\d{2}-\d{2}$/.test(j.date) ? j.date : '') || Acc.day || ymd(new Date());
  const note = utilNote(j); const x = {type: 'out', d, t: j.time || '', amt: tot, payee: j.store || u.kind, cat, note, items: (j.items || []).filter(i => i.amount).map(i => ({n: i.name, amt: i.amount, q: 1, ppl: []})), imgs: (b.imgs || []).slice(), files: (b.docs || []).slice(), util: u};
  toast(`✅ 讀到${u.kind}帳單 ${money(tot)}，已用帳單模板整理`, 3000);
  const r = await accEdit(null, x); if (!r) for (const id of x.imgs) if (!DB.acc.recs.some(rr => (rr.imgs || []).includes(id))) imgDel(id); }
/* ---------- 🍱 記日常 的兩個選項 ---------- */
function dailyMenu() {
  const sh = sheet({title: '🍱 記日常', html: `<div class="optCards">
    <button class="optCard" data-o="meal"><span class="ocI">🍱</span><span class="ocT"><b>記一餐</b><small>幫大家點餐、算每人金額</small></span><span class="chev">›</span></button>
    <button class="optCard" data-o="list"><span class="ocI">🛒</span><span class="ocT"><b>購物清單</b><small>記下要買的東西，買到就勾掉</small></span><span class="chev">›</span></button></div>`});
  sh.body.onclick = e => { const b = e.target.closest('[data-o]'); if (!b) return; buzz(12); sh.close(); const o = b.dataset.o; if (curTab !== 'Meal') showTab('Meal');
    setTimeout(() => { if (o === 'meal') $('#mealBody').dispatchEvent(new CustomEvent('fm:addMeal')); else newList(); }, 120); }; }
