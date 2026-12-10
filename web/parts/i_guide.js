/* ============================================================
   使用說明：真實畫面截圖（虛構資料）＋操作動畫
   ============================================================ */
const APP_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="54 54 324 324"><defs> <linearGradient id="gicv" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#E0844B"/><stop offset=".55" stop-color="#C2633A"/><stop offset="1" stop-color="#9A4226"/></linearGradient> <linearGradient id="gisp" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7E321C"/><stop offset="1" stop-color="#9C4527"/></linearGradient> <linearGradient id="gipl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF9EC"/><stop offset="1" stop-color="#F2E2C2"/></linearGradient> <linearGradient id="gicn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F7D27A"/><stop offset="1" stop-color="#DB9A33"/></linearGradient> <radialGradient id="gigl" cx=".35" cy=".25" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient> <filter id="gish" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="8" stdDeviation="9" flood-color="#5A2410" flood-opacity=".35"/></filter></defs><rect width="432" height="432" fill="url(#gicv)"/> <g opacity=".10" stroke="#FFF3DC" stroke-width="10" fill="none"><path d="M-10 120 L442 70"/><path d="M-10 350 L442 380"/><path d="M330 -10 L360 442"/></g> <rect x="0" y="0" width="112" height="432" fill="url(#gisp)"/><rect x="112" y="0" width="7" height="432" fill="#6E2A16" opacity=".45"/> <g stroke="#F4D9B6" stroke-width="5" stroke-linecap="round" stroke-dasharray="14 14" opacity=".75"><path d="M96 -6 V440"/></g> <path d="M286 0 h44 v150 l-22 -20 l-22 20z" fill="#7C8B4E"/><path d="M286 0 h44 v8 h-44z" fill="#5F6C39"/> <rect width="432" height="432" fill="url(#gigl)"/><g filter="url(#gish)"><circle cx="222" cy="210" r="102" fill="url(#gipl)"/><circle cx="222" cy="210" r="84" fill="none" stroke="#E4CDA4" stroke-width="4"/> <g fill="#A3482A"><path d="M178 150 h9 v46 h7 v-46 h9 v46 h7 v-46 h9 v55 a21 21 0 0 1 -16 20 v66 a8 8 0 0 1 -16 0 v-66 a21 21 0 0 1 -16 -20z"/> <ellipse cx="262" cy="182" rx="21" ry="31"/><rect x="254" y="206" width="16" height="85" rx="8"/></g></g> <g filter="url(#gish)"><circle cx="296" cy="290" r="40" fill="url(#gicn)" stroke="#FFF1CF" stroke-width="6"/><circle cx="296" cy="290" r="28" fill="none" stroke="#B5741C" stroke-width="3" opacity=".55"/> <text x="296" y="305" text-anchor="middle" font-family="DejaVu Sans, Arial" font-weight="700" font-size="40" fill="#8A5310">$</text></g></svg>';
/* ---------- 示意圖：真實畫面截圖（虛構資料）＋手指點擊動畫 ----------
   截圖放在 guide.json（APK 內建一份，GitHub 上也有一份），第一次打開說明時讀進來並存在手機裡 */
const GUIDE_V = '__GV__', GUIDE_META = __GMETA__;
const GImg = {d: null, p: null,
  async load() { if (this.d) return this.d; if (this.p) return this.p;
    this.p = (async () => { let old = null; try { old = await IDB.get('kv', 'guideImg'); } catch (e) {} if (old && old.v === GUIDE_V) return (this.d = old.img);
      for (const u of ['guide.json?v=' + GUIDE_V, GH.pages + 'guide.json?v=' + GUIDE_V]) { try { const r = await fetch(u, {cache: 'no-store'}); if (!r.ok) continue; const j = await r.json(); if (j && j.img) { if (j.v === GUIDE_V || !old) { try { await IDB.put('kv', 'guideImg', j); } catch (e) {} } if (j.v === GUIDE_V) return (this.d = j.img); old = old || j; } } catch (e) {} }
      if (old) return (this.d = old.img); this.p = null; return null; })();
    return this.p; }};
/* 一組畫面：[[圖片id, 點擊位置 x%, y%], …]；有點擊位置的那張會播放「手指移過去 → 按下 → 換下一張」 */
const gShot = (...F) => `<div class="gPh" data-f='${JSON.stringify(F)}'><div class="gScr"><div class="gLoad">示意圖載入中…</div></div><span class="gFg"><svg viewBox="0 0 32 40"><path d="M12 3.5a3 3 0 0 1 6 0V17l7.2 1.6a3.6 3.6 0 0 1 2.8 4.1l-1.6 10A6 6 0 0 1 20.5 38h-6.3a6 6 0 0 1-4.9-2.6L3.6 27a2.8 2.8 0 0 1 4.3-3.5l4.1 3.6z" fill="#fff" stroke="#3a2c22" stroke-width="2" stroke-linejoin="round"/></svg></span><span class="gRp"></span></div>`;
const gCap = (...L) => `<ul class="gCap">${L.map(t => `<li>${t}</li>`).join('')}</ul>`;
/* 從 guide.json 的點擊位置組成畫面序列 */
const GS = (...ids) => gShot(...ids.flatMap(id => { const L = (GUIDE_META[id] || []); return L.map(f => [f.i, f.t ? f.t[0] : null, f.t ? f.t[1] : null]); }));
function guideAnim(root) { const T = []; const stop = () => T.forEach(clearTimeout);
  $$('.gPh', root).forEach(ph => { const F = JSON.parse(ph.dataset.f || '[]'), scr = $('.gScr', ph), fg = $('.gFg', ph), rp = $('.gRp', ph); if (!F.length) return;
    GImg.load().then(D => { if (!D || !document.body.contains(ph)) { $('.gLoad', ph).textContent = '示意圖要連上網路下載一次，之後離線也能看'; return; }
      scr.innerHTML = F.map(f => D[f[0]] ? `<img src="${D[f[0]]}" alt="">` : '<i class="gMiss"></i>').join(''); const im = $$('img, .gMiss', scr);
      let k = 0; const show = n => im.forEach((e, j) => e.classList.toggle('on', j === n));
      const step = () => { if (!document.body.contains(ph)) return; const f = F[k]; show(k);
        if (f[1] != null) { fg.style.transition = 'none'; fg.style.left = Math.min(92, f[1] + 18) + '%'; fg.style.top = Math.min(96, f[2] + 16) + '%'; fg.classList.remove('dn', 'on'); fg.offsetWidth;
          T.push(setTimeout(() => { fg.style.transition = ''; fg.classList.add('on'); fg.style.left = f[1] + '%'; fg.style.top = f[2] + '%'; }, 450));
          T.push(setTimeout(() => { fg.classList.add('dn'); rp.style.left = f[1] + '%'; rp.style.top = f[2] + '%'; rp.classList.remove('go'); rp.offsetWidth; rp.classList.add('go'); }, 1350));
          T.push(setTimeout(() => { fg.classList.remove('dn'); }, 1650));
          T.push(setTimeout(() => { k = (k + 1) % F.length; if (k === 0) fg.classList.remove('on'); step(); }, k === F.length - 1 ? 3000 : 2100)); }
        else { fg.classList.remove('on'); T.push(setTimeout(() => { k = (k + 1) % F.length; step(); }, F.length > 1 ? 2600 : 99999)); } };
      step(); }); });
  return stop; }
const GKEYS = `<div class="gKeys"><div><i>🔑</i><b>AI 辨識金鑰（建議）</b><small>菜單照片、消費明細變成表格都靠它。免費申請，不用信用卡。</small><button class="btn sm pri" data-tut="ai">📘 看教學</button></div>
  <div><i>🗺️</i><b>Google 搜尋金鑰（選用）</b><small>搜尋店家、停車場、加油站最齊全，自動帶入地址電話。</small><button class="btn sm" data-tut="maps">📘 看教學</button></div></div>`;
const gHeroH = (t, L) => `<div class="gHero"><div class="gIcon">${APP_ICON}</div><b>${t}</b></div><div class="gGrid">${L.map(([i, b, s]) => `<div><i>${i}</i><b>${b}</b>${s}</div>`).join('')}</div>`;
/* ---------- 欠款圖解（虛構人物：小明＝我、小美、阿哲） ---------- */
const GP = {me: ['🙂', '小明（我）'], mei: ['👩', '小美'], zhe: ['👦', '阿哲']};
const gPer = k => `<span class="gPer"><i>${GP[k][0]}</i>${GP[k][1]}</span>`;
/* 一組欠款箭頭：[[誰, 欠誰, 金額, 小字]] */
const gOwe = (title, L, cls) => `<div class="gOwe ${cls || ''}">${title ? `<div class="gOweT">${title}</div>` : ''}${L.map(([a, b, v, n]) => `<div class="gOweR ${v === '0' ? 'zero' : ''}">${gPer(a)}<span class="gArw"><b>${v === '0' ? '不欠了' : '$' + v}</b><i></i>${n ? `<small>${n}</small>` : ''}</span>${gPer(b)}</div>`).join('')}</div>`;
const gThen = t => `<div class="gThen"><span>⬇</span>${t}</div>`;
/* 部分還款時間軸 */
const gTl = (tot, L) => { let paid = 0; return `<div class="gTl">${L.map(([d, t, v, done]) => { paid += v || 0; const left = tot - paid; return `<div class="gTlR ${done ? 'done' : ''}"><span class="gTlD"></span><div class="grow"><b>${d}</b><small>${t}</small><div class="gTlBar"><i style="width:${Math.min(100, paid / tot * 100)}%"></i></div></div><span class="gTlA">${v ? '-$' + v : '$' + tot}<small>${left > 0 ? '還欠 $' + left : '已還清 ✓'}</small></span></div>`; }).join('')}</div>`; };
const gNote = t => `<div class="gNote">💡 ${t}</div>`;
const GUIDE = {
  acc: {title: '📒 記帳・日常・分析 使用說明', steps: [
    {t: '歡迎使用日日帳本', h: () => gHeroH('記帳・日常・地圖・發票，一本搞定', [['🗺️', '地圖', '收藏地點、菜單'], ['🏛️', '資產', '每個帳戶剩多少'], ['📒', '記帳', '記帳、日常、分析'], ['🎫', '發票', '條碼、掃描'], ['⚙️', '設定', '上鎖、備份'], ['🤝', '分帳', '誰欠誰、對帳']]) + gCap('下方五個分頁：地圖、資產、<b>記帳</b>、發票、設定', '記帳頁上方可以切換 <b>記帳／日常／分析</b>')},
    {t: '① 記一筆', h: () => GS('a_home', 'a_new') + gCap('按 <b>＋ 記一筆</b> → 選「記一筆」', '計算機輸入金額，可以 + − × ÷', '選類別、付款帳戶就能儲存')},
    {t: '② 上傳明細，自動分帳', h: () => GS('a_up') + gCap('<b>＋ 記一筆 → 上傳明細</b>：拍收據或外送截圖', 'AI 讀出每個品項，點人名選是誰的', '按「完成」就變成一筆記帳，欠款自動算好')},
    {t: '③ 誰付的錢、誰要分', h: () => GS('a_split') + gCap('<b>誰付的錢</b>選一個人', '<b>誰要分</b>點選，平均分或自己填金額', '別人先付的不會扣你的帳戶')},
    {t: '④ 每一筆一眼看懂', h: () => GS('a_cards') + gCap('時間旁邊的小框＝實際收支的帳戶', '分帳兩行：誰墊款、我的消費、誰欠誰', '<b>未還款</b> 紅／橘，<b>已還款</b> 綠')},
    {t: '⑤ 常用紀錄', h: () => GS('a_tpl') + gCap('房租、停車費存成常用', '點一下帶好內容，金額可以先不填')},
    {t: '⑥ 欠款和對帳', h: () => GS('a_owe') + gCap('首頁列出<b>還沒結清的欠款</b>', '對帳時每筆可以按「明細」看內容', '勾選要結清的 → 選帳戶 → 結清')},
    {t: '⑦ 日常：記一餐', h: () => GS('a_daily') + gCap('按 <b>🍱 記日常</b> → 記一餐或購物清單', '上方切到 <b>日常</b> 看每天吃了什麼')},
    {t: '⑧ 點餐：誰吃了什麼', h: () => GS('a_order') + gCap('先選誰，再點品項', '大小、口味直接按價格按鈕')},
    {t: '⑨ 一餐記成一筆帳', h: () => GS('a_macc') + gCap('點餐卡最下面按 <b>📒 記成一筆帳</b>', '每個人點的品項、要付的金額自動帶進分帳', '點餐改過，再按一次可以更新那筆記帳')},
    {t: '⑩ 購物清單', h: () => GS('a_list') + gCap('寫下要買的東西，勾一下＝買到了', '買到時順手輸入金額（可以略過）', '已買列出每一項金額和合計，可以<b>記成一筆帳</b>')},
    {t: '⑪ 日常匯出', h: () => GS('a_mexp') + gCap('日期右邊的 <b>📤 匯出</b>：複製文字貼 LINE，或存 Excel', '上面工具列的 <b>🗂️ 記錄</b> 是線上點餐的紀錄（見「線上點餐・分享菜單」說明）')},
    {t: '⑫ 分析與報告', h: () => GS('a_stat') + gCap('上方切到 <b>分析</b>：日／週／月／半年／年', '<b>匯出分析報告</b>：PDF、圖片、Excel')}]},
  owe: {title: '🤝 欠款・代還款・部分還款 說明', steps: [
    {t: '① 欠款是怎麼算的', h: () => `<div class="gScene">🍱 晴天便當 $450：<b>阿哲先付</b>，三個人各吃 $150</div>` + gOwe('記好這筆帳之後', [['me', 'zhe', '150'], ['mei', 'zhe', '150']]) + gCap('每個人欠<b>先付錢的人</b>自己那一份', '阿哲自己那 $150 不用還', '首頁「未結清」和「對帳」都是照這些箭頭算的') + gNote('下面的例子都用這筆：小明是「我」')},
    {t: '② 代還款：幫別人一起還', h: () => `<div class="gScene">小明還錢給阿哲時，<b>順便幫小美也還了</b> $150</div>` + gOwe('代還款之前', [['me', 'zhe', '150'], ['mei', 'zhe', '150']]) + gThen('小明 幫 小美 還 阿哲 $150') + gOwe('代還款之後', [['me', 'zhe', '300', '含代 小美 還 $150'], ['mei', 'zhe', '0'], ['mei', 'me', '150', '小明代墊']], 'after') + gCap('小美<b>不欠阿哲</b>了', '小美改成<b>欠小明</b> $150', '每個人自己吃的金額不會變，只是欠的對象換了')},
    {t: '③ 操作：設定代還款', h: () => GS('o_split') + gCap('打開那筆記帳 → 分帳區按 <b>🔁 代還款（幫別人還）</b>', '選<b>誰幫忙還</b>、<b>幫誰還</b>，金額預設是他欠的全部（可以只代還一部分）', '按「確定」再按「儲存」就生效')},
    {t: '④ 部分還款：先還一點', h: () => `<div class="gScene">小美欠小明 $150，<b>先還了 $100</b>，過幾天再還剩下的</div>` + gTl(150, [['11/18 記帳', '晴天便當・小明代墊', 0], ['11/18 先還', '小美用 LINE Pay 轉給小明', 100], ['11/25 還清', '剩下的用現金給小明', 50, 1]]) + gCap('每次還多少、哪一天、錢進了哪個帳戶都會記下來', '畫面上隨時看得到<b>還欠多少</b>', '還到 $0 就自動算結清') + gNote('別人欠我、我欠別人都可以用部分還款')},
    {t: '⑤ 操作：記下部分還款', h: () => GS('o_part') + gCap('分帳區那條欠款下面按 <b>💵 部分還款</b>', '上面三格：<b>原本欠・已先還・還欠</b>', '輸入這次還多少、選帳戶（付款方式選填）→ <b>記下這次還款</b>', '下面會列出每一次的還款紀錄，記錯可以刪除')},
    {t: '⑥ 記帳畫面怎麼看', h: () => GS('o_after') + gCap('每一條欠款一個方框：<b>誰 → 誰　金額</b>', '綠色小字：代還款的說明（含代誰還、誰代墊）', '橘色小字：<b>已先還多少・還欠多少</b>', '虛線框：代還款紀錄，右邊可以「還原」')},
    {t: '⑦ 對帳：一筆一筆處理', h: () => GS('o_settle') + gCap('首頁未結清 → 點人名進入對帳', '每一筆下面一排按鈕：<b>品項（有的話）・💵 部分還款・明細</b>，寬度一樣', '先還過的會顯示「原本・已先還・還欠」', '勾選後按 <b>✅ 結清</b>，只會結<b>剩下</b>的金額')},
    {t: '⑧ 還原代還款', h: () => GS('o_undo') + gCap('代還款紀錄右邊按 <b>還原</b>', '要<b>確認兩次</b>才會還原，避免按錯', '還原後回到原本的樣子：') + gOwe('', [['me', 'zhe', '150'], ['mei', 'zhe', '150']]) + gNote('如果大家已經照代還款把錢還完，就不用還原；還原後畫面上的欠款會跟實際付款不一樣')},
    {t: '⑨ 對帳還款歷史', h: () => GS('h_done', 'h_pend') + gCap('首頁未結清右上角 <b>📚 歷史</b>', '<b>✅ 已完成</b>：最上面顯示<b>結餘</b>，＋ 是別人還我比較多、− 是我還別人比較多', '下面每個人、每個月還是寫「他還我／我還他」', '<b>⏳ 未完成</b>也能切換 <b>全部・小美・阿哲</b>；有先部分還款的會寫「已先還多少」，右邊顯示<b>還欠</b>多少', '部分還款<b>全部還清</b>後，會移到 <b>✅ 已完成</b>，點一下打開部分還款明細', '點標題就能展開、收合，不用找小三角形')},
    {t: '⑩ 還款明細', h: () => GS('o_sv', 'o_sv2') + gCap('點一筆還款紀錄，會打開<b>🤝 還款明細</b>', '最上面：<b>誰還給誰、多少錢</b>', '<b>這次結算的紀錄</b>：每一筆的日期、店家、這次還多少，點一下看當天的詳細內容（只能看）', '最下面：<b>結算日期、誰付給誰、帳戶、付款方式、合計</b>', '還沒確認前，點 <b>📅 日期</b>、<b>🕒 時間</b> 可以直接改，也可以按 <b>✎ 編輯這筆還款</b>')},
    {t: '⑪ 確認後就鎖住', h: () => GS('o_lock') + gCap('在 <b>📜 對帳紀錄</b> 按 <b>✓ 確認無誤</b> 之後，這次結算的紀錄就<b>🔒 鎖住</b>', '點開只能看、不能修改，避免改到已經還過錢的帳', '要修改：到 <b>📜 對帳紀錄</b> → <b>顯示已確認的</b> → 按 <b>取消確認</b>，就能再編輯')},
    {t: '⑫ 部分還款明細', h: () => GS('o_pv') + gCap('點一筆部分還款紀錄，會打開<b>💵 部分還款明細</b>', '和整批還款不一樣：部分還款只針對<b>一筆記帳</b>，可以分好幾次還', '最上面：<b>這次還多少、第幾次、還完還欠多少</b>', '<b>還的是哪一筆記帳</b>：點一下看當天的詳細內容', '<b>還款進度</b>：原本欠、已還、還欠，下面列出每一次還款，點別次可以切換', '最下面點 <b>📅 日期</b>、<b>🕒 時間</b> 可以改這次還款的日期時間', '要刪除或再記一次還款：按 <b>💵 管理部分還款</b>')},
    {t: '⑬ 修改部分還款金額', h: () => GS('o_pamt') + gCap('部分還款明細最上面金額旁的 <b>✎ 修改</b>', '會列出原本欠、其他次已還、這次最多可以還多少', '可以直接輸入，或按 <b>剛好還清</b>', '改完後還款進度、每一次的「還欠」都會重新計算')},
    {t: '⑭ 還款・收款提醒', h: () => GS('o_prm') + gCap('和某個人對帳時，<b>全選・全不選・今日</b> 旁邊多了 <b>⏰ 提醒</b>', '我欠別人時是<b>還款提醒</b>，別人欠我時是<b>收款提醒</b>', '快速選：今晚、明天早上、這週六、下個月 1 號，也可以自訂日期時間', '時間到在通知欄跳出「記得還錢給阿哲」，連續五次短震動，點通知直接打開對帳', '設定好會在按鈕下面顯示提醒時間，點一下可以修改或取消')},
    {t: '⑮ 小提醒', h: () => `<div class="gFaq"><div><b>備註的括號</b><span>備註裡的括號都會用英文字型 ( )，看起來比較緊湊；油品也會寫成 92、95、98。</span></div><div><b>代還款要按「儲存」嗎？</b><span>要。代還款和還原都是在編輯畫面裡改，按「儲存」才會生效。</span></div><div><b>部分還款要按「儲存」嗎？</b><span>不用。按「記下這次還款」就馬上記好，也會自動記一筆轉帳，帳戶餘額跟著變。</span></div><div><b>還款記錯了？</b><span>在部分還款畫面的還款紀錄按「刪除」，那筆轉帳會一起刪掉。</span></div><div><b>改了分帳的人或金額？</b><span>如果代還款裡的人已經不在分帳名單，儲存時那筆代還款會自動拿掉。</span></div></div>`}]},
  car: {title: '🚗 車輛管理 說明', steps: [
    {t: '① 新增車輛', h: () => `<div class="gScene">🛵 小明有一台機車「小綿羊」(ABC-1234)，想記里程、油耗、保養和花費</div>` + GS('v_set') + gCap('設定 → <b>車輛</b> → <b>進入車輛 ›</b>', '第一次進來選 <b>新增機車</b> 或 <b>新增汽車</b>', '填名稱、車牌、<b>目前里程</b>，選圖示和常加的油', '可以新增好幾台，最上面切換')},
    {t: '② 儀表板・目前里程', h: () => GS('v_dash') + gCap('圓圈是<b>平均油耗</b>（公里/公升）', '右邊是<b>目前里程</b>，按 <b>✎</b> 更新', '<b>加油、保養前先更新里程</b>，記帳時會自動帶入', '保險、保養、驗車：點一下設定日期，會倒數還有幾天（快到期變橘色、過期變紅色）')},
    {t: '③ 零件更換', h: () => GS('v_parts') + gCap('列出機油、齒輪油、空氣濾芯、輪胎…還剩多少公里或幾個月', '快到了變橘色，超過變紅色', '點一個零件看<b>更換紀錄</b>，點紀錄可以打開當天的記帳', '<b>⚙️ 週期設定</b>：新增零件、改每幾公里或幾個月換、拖曳排序', '保養／維修記帳的品項名稱有包含零件名稱，就會從那次重新計算')},
    {t: '④ 紀錄', h: () => GS('v_rec') + gCap('上面切換 <b>全部・加油・保養・維修</b>，旁邊是筆數', '加油會寫公升數、油品、里程和那次的油耗', '點一筆打開記帳，修改後車輛管理也會同步', '紀錄就是記帳裡連結這台車的那幾筆，不用重複輸入')},
    {t: '⑤ 費用統計・油耗分析', h: () => GS('v_stat') + gCap('左右切換年份，看<b>總花費</b>和加油、保養、維修各佔多少', '<b>每月花費</b>：紅色是加油、綠色是保養維修', '<b>油耗分析</b>：平均油耗、上次油耗、每公里油錢、加油量、平均油價', '<b>最近油耗</b>：每次加油的油耗長條圖', '油耗算法：每次加滿，用這次和上次的里程差 ÷ 這次的公升數')},
    {t: '⑥ 記帳時連結車輛', h: () => GS('v_acc') + gCap('類別選 <b>加油</b> 或 <b>保養維修</b>（上傳加油明細也會自動選加油），記一筆裡才會出現 <b>🚗 車輛</b>；其他類別不會出現', '選哪台車，再選 <b>⛽ 加油・🔧 保養・🛠️ 維修</b>', '<b>里程會自動帶入車輛目前的里程</b>（就是你加油前更新的那個），也可以直接改', '加油會從明細帶入公升數和油品，並算出這次的油耗', '不要連結就選 <b>不連結</b>')},
    {t: '⑦ 保養・維修品項清單', h: () => GS('v_item', 'v_list') + gCap('連結車輛後：記一筆 → <b>輸入品項</b> → <b>＋ 品項</b>，最上面選 <b>⛽ 加油・🔧 保養・🛠️ 維修</b>（其他類別維持原本的品項畫面）', '選保養或維修會列出清單，點一下帶入名稱和金額', '在品名打關鍵字（例如「油」），清單會只留相關的品項', '規格／備註的提示也會換成車輛用的，例如「5W-40 全合成」「前輪」', '<b>✎ 編輯清單</b>：新增、改名稱和預設金額、按住 ☰ 拖曳排序', '每次記帳會自動記住最新的金額；清單沒有的名稱，存好後會自動加進去', '<b>機車、汽車的清單和金額分開記</b>；車輛管理的 <b>📋 保養・維修清單</b> 是同一份，兩邊會同步')},
    {t: '⑧ 小提醒', h: () => `<div class="gFaq"><div><b>里程要怎麼記最準？</b><span>每次加油前先在車輛管理按 ✎ 更新里程，記帳時就會帶入。</span></div><div><b>油耗為什麼是 ---？</b><span>至少要有兩次有里程、有公升數的加油紀錄才算得出來。</span></div><div><b>刪除車輛會刪掉記帳嗎？</b><span>不會，只是那些記帳不再連結這台車。</span></div><div><b>📈 里程紀錄</b><span>儀表板下面可以看每次手動更新和每筆記帳的里程。</span></div></div>`},
  ]},
  remind: {title: '🔔 常用紀錄提醒 說明', steps: [
    {t: '① 什麼時候用', h: () => `<div class="gScene">💇 小明大約每個月剪一次頭髮（晨光髮廊 $300），想在<b>週末</b>去，還常常忘了記帳</div>` + gCap('把剪髮存成<b>常用紀錄</b>，再幫它設定提醒', '到期當天跳出「<b>📌 今天記得：剪髮</b>」，<b>連續五次短震動、不響鈴</b>', '可以挑<b>週五／六／日</b>才提醒，那週的<b>星期一先預告</b>', '當天晚上還沒記帳，會再問「<b>今天有繳費或消費嗎？</b>」', '只有你設定的常用紀錄會提醒，其他的不會')},
    {t: '② 打開提醒設定', h: () => GS('r_open') + gCap('常用紀錄 → 按 <b>✎</b> 編輯', '名稱下面 <b>🔔 設定提醒（選填）</b>', '上面先選 <b>🔔 提醒</b>（不要了就選 🔕 不提醒）')},
    {t: '③ 每月固定日期', h: () => GS('r_mon') + gCap('選 <b>📅 每月固定日期</b>，點幾號（例如每月 5 號）', '<b>月底</b>：每個月最後一天', '沒有 29～31 號的月份，會在那個月最後一天提醒')},
    {t: '④ 記帳後隔一段時間', h: () => GS('r_after') + gCap('選 <b>⏳ 記帳後隔一段時間</b>', '用 <b>－ ＋</b> 或直接輸入數字，再選 <b>個月</b> 或 <b>天</b>', '快速選：<b>1 個月・2 週・2 個月・3 個月</b>', '從<b>最近一次記這筆</b>開始算，例如 11/3 剪髮 → 12/3 到期')},
    {t: '⑤ 自動算日期', h: () => GS('r_auto') + gCap('選 <b>🤖 自動算日期</b>', 'App 會找同店家、同分類的紀錄，算出平均幾天記一次', '之後每記一次，下次提醒的日期會自動重新計算')},
    {t: '⑥ 週末提醒・週一預告・晚上追問', h: () => GS('r_wk') + gCap('<b>到期後改在週末提醒</b>：選 <b>週五、週六或週日</b>，到期日之後的第一個那天才提醒', '例如 12/3（四）到期、選週六 → <b>12/5（六）</b>提醒', '<b>🗓️ 那週的星期一先預告</b>：週一跳「這週末要做：剪髮」，時間可以自訂', '<b>❓ 當天晚上還沒記帳就追問</b>：預設晚上 22:30，點通知直接打開記一筆', '最下面會列出三個提醒的日期時間')},
    {t: '⑦ 提醒時間・完成', h: () => GS('r_done') + gCap('按 <b>🕒 當天 09:00</b> 改成你要的時間', '<b>🔔 試發一次</b>：馬上收到一則測試通知（五次短震動）', '按 <b>確定</b> → 再按 <b>儲存</b>，常用紀錄清單會出現 🔔 和下次時間', '當天記好帳，晚上就不會再追問，會自動排到下一次')},
    {t: '⑧ 小提醒', h: () => `<div class="gFaq"><div><b>常用紀錄不會記時間</b><span>存成常用時不保留時間；點常用紀錄記帳時，明細上的時間會自動換成當下時間。</span></div><div><b>第一次要允許通知</b><span>如果還沒允許，提醒設定裡會出現「允許通知」的按鈕，點一下就好。</span></div><div><b>想要準時跳出</b><span>出現「⏰ 允許鬧鐘與提醒」時點進去打開，手機省電時才不會晚幾分鐘。</span></div><div><b>App 沒打開也會提醒嗎？</b><span>會。手機重新開機後也會自動排回去。</span></div><div><b>沒有聲音？</b><span>對，只有連續五次短震動、不響鈴。</span></div></div>`},
  ]},
  share: {title: '📡 線上點餐・分享菜單 說明', steps: [
    {t: '① 什麼時候用', h: () => `<div class="gScene">🥪 小明要幫小美、阿哲訂晨曦早午餐，想把菜單傳給他們，各自點好送出，不用一個一個問</div>` + GS('w_open') + gCap('點餐畫面（有菜單的店家）最上面有兩個按鈕', '<b>📡 線上點餐</b>：產生連結／QR Code，大家用手機各自點餐、送出', '<b>📜 分享菜單</b>：只是把菜單給別人看，或存成一張菜單圖片', '對方<b>不用安裝 App</b>，用瀏覽器打開就可以')},
    {t: '② 設定這次點餐', h: () => GS('w_set') + gCap('<b>這次點餐的人</b>：點選要一起點的人（亮起來的才會出現在名單）', '<b>截止時間</b>：快速選 30 分鐘～2 小時後，或自己選日期、時間', '超過截止時間就<b>不能再送出或修改</b>', '按 <b>產生點餐連結</b>')},
    {t: '③ 傳連結・QR Code', h: () => GS('w_panel') + gCap('<b>🔗 分享連結</b>：用 LINE 或訊息傳給大家', '<b>📋 複製連結</b>：自己貼到群組', '在旁邊的人可以直接<b>掃 QR Code</b>', '同一個連結大家共用，每個人選自己的名字')},
    {t: '④ 對方：選名字・點餐', h: () => GS('g_who', 'g_menu') + gCap('打開連結先選 <b>你是誰？</b>', '上面可以切換分類或搜尋餐點', '點價格加入；有大小、薄片厚片的會分開列出價格', '下面會顯示已點幾份、多少錢')},
    {t: '⑤ 對方：調整選項', h: () => GS('g_opt') + gCap('有選項的餐點會跳出選擇：口味、甜度、冰塊、溫熱、加料、蛋的熟度、套餐換飲料…', '<b>選一</b>只能選一個，<b>可複選</b>可以選好幾個', '換飲料、加料有補差價會自動算進單價', '選好數量按 <b>加入</b>')},
    {t: '⑥ 對方：送出・修改', h: () => GS('g_cart', 'g_sent') + gCap('按 <b>查看・送出</b>，可以改數量、寫備註（例如「飲料少冰」）', '按 <b>送出</b> 就會傳給你', '<b>想換餐點？</b>打開<b>同一個連結</b>，會帶出上次點的，改好再按 <b>送出</b>，你這邊會換成新的', '購物車清空再送出 = 這次不點')},
    {t: '⑦ 即時看大家點了什麼', h: () => GS('w_live') + gCap('有人送出就會<b>即時出現</b>（綠色「即時」），也可以按 <b>🔄 重新整理</b>', '每個人一張卡片：送出時間、品項、選項、備註、小計', '上面顯示幾個人送出、總金額', '<b>✎ 改時間</b>：延長或提早截止時間，對方的頁面也會跟著改')},
    {t: '⑧ 匯入這一餐', h: () => GS('w_imp') + gCap('確定好了按 <b>📥 匯入這一餐</b>', '每個送出的人，原本在這一餐點的會<b>換成線上送出的內容</b>', '匯入後一樣可以在點餐畫面修改、分攤、記帳', '用完按 <b>結束</b>，連結就不能再送出')},
    {t: '⑨ 🗂️ 線上點餐紀錄', h: () => GS('w_rec') + gCap('日常上面工具列的 <b>🗂️ 記錄</b>，紅色數字是進行中的筆數', '<b>⏳ 進行中</b>：還在等回傳，或截止了還沒匯入', '<b>📜 過往紀錄</b>：結束或已經匯入的', '每張卡片：店家、餐別、日期、回傳進度、每個人有沒有送出、截止時間', '<b>App 關掉或換頁也不會不見</b>，打開 App 會自動補抓回傳；點一張回到收單畫面，可以繼續匯入', '結束後的紀錄可以按 <b>🗑 刪除紀錄</b>（已匯入的品項不會被刪）')},
    {t: '⑩ 分享菜單', h: () => GS('m_open', 'm_share', 'm_view') + gCap('點餐畫面按 <b>📜 分享菜單</b>', '對方掃 QR Code 或打開連結就能看菜單，可以切換分類、搜尋', '每個分類共用的選項（甜度、冰塊、口味…）、套餐換飲料補差價、加料、蛋的熟度、店家備註都會列出來')},
    {t: '⑪ 菜單圖片・選字體', h: () => GS('m_img') + gCap('分享菜單畫面按 <b>🖼️ 存成圖片</b>', '<b>字體</b>：粉圓體、芫荽、霞鶩文楷、甜圓體、思源宋體（要網路），或系統字體', '<b>配色</b>：奶茶、森林、夜幕、莓果', '下面會預覽每一張，<b>手機滿版</b>（1080×1920），品項多會自動分成好幾張，左右滑動看、點一下放大', '確定後按 <b>⬇️ 下載圖片</b>，全部存到相簿')},
    {t: '⑫ 小提醒', h: () => `<div class="gFaq"><div><b>需要 GitHub 或帳號嗎？</b><span>不用。點餐資料經過免費的訊息轉送服務 ntfy.sh 傳遞，App 和對方的網頁直接收發。</span></div><div><b>別人看得到嗎？</b><span>資料會先加密，鑰匙只在連結裡，只有拿到連結的人看得到。</span></div><div><b>資料會留多久？</b><span>轉送的資料大約 12 小時後自動清除；收到的回傳會存進「🗂️ 記錄」，只要 12 小時內打開過一次 App 就不會漏掉。</span></div><div><b>菜單連結會過期嗎？</b><span>菜單不長時，內容直接放在連結裡，不會過期；菜單很長時改用轉送，連結大約 12 小時內有效（存成圖片就不會過期）。</span></div><div><b>同一個人送出兩次？</b><span>以最後一次送出的為準。</span></div></div>`},
  ]},
  custom: {title: '⚙️ 自訂分類・帳戶・名單 說明', steps: [
    {t: '① 哪裡都有「新增・編輯」', h: () => `<div class="gScene">🧾 小明想把「宵夜」改成「消夜」、再加一個「寵物」母分類</div>` + gCap('看到<b>虛線框的 新增・編輯</b>，就能在原地新增、改名、換圖示、刪除、拖曳排序', '改完會直接回到原本的畫面，<b>剛剛填的內容不會不見</b>', '已經記過的帳不會因為改名或刪分類而消失')},
    {t: '② 子分類（早餐、午餐…）', h: () => GS('c_sub') + gCap('記一筆 → 類別 → 子分類最後一格 <b>新增・編輯</b>', '點一個 <b>✎ 編輯</b> 改名稱、圖示或刪除', '按住左邊 <b>☰</b> 上下拖曳排序', '下面 <b>✎ 改「吃喝」本身</b> 可以改母分類名稱')},
    {t: '③ 母分類（吃喝、購物…）', h: () => GS('c_par') + gCap('母分類那一排<b>往右滑到最後</b>，有一顆 <b>新增・編輯</b>', '每個母分類下面會寫有幾個子分類', '<b>＋ 新增母分類</b>：例如小明加一個「🐶 寵物」', '<b>🌳 整個分類樹</b>：母分類和子分類一次看、一起整理', '收入（薪水、獎金…）也一樣')},
    {t: '④ 子分類搬到其他母分類', h: () => GS('c_move', 'c_move2') + gCap('子分類清單每一行有 <b>📂 搬移</b>，點了選要搬到哪個母分類', '例如小美把「紅包」從「其他」搬到「工作」', '也可以點 <b>✎ 編輯</b> → <b>📂 搬到其他母分類</b>', '已經記的帳和常用紀錄<b>會一起跟過去</b>，報表也會改算在新的母分類', '想搬到新的母分類：按下面 <b>＋ 新的母分類</b>，建好就直接搬過去', '在 <b>🌳 整個分類樹</b> 裡也可以直接把子分類拖到別的母分類')},
    {t: '⑤ 付款帳戶', h: () => GS('c_acct') + gCap('記一筆 → 付款帳戶 → 帳戶後面的 <b>新增・編輯</b>', '只列出目前這個種類（例如現金）的帳戶', '點 <b>✎ 編輯</b> 改名稱、圖示、期初餘額', '<b>＋ 新增現金</b> 直接加一個新的')},
    {t: '⑥ 資產頁：每一組都能編輯', h: () => GS('c_asset') + gCap('資產頁每一組（現金、銀行、信用卡…）右邊 <b>新增・編輯</b>', '例如銀行組：改「幸福銀行」的名字、拖曳排序、<b>＋ 新增銀行</b>', '點帳戶本身還是會打開帳戶詳細')},
    {t: '⑦ 編輯帳戶種類', h: () => GS('c_kind') + gCap('資產頁最下面 <b>🗂️ 編輯帳戶種類</b>', '可以把「現金」改叫「零錢包」、換圖示、拖曳排序', '資產頁和選帳戶時的順序、名稱都會跟著變', '種類決定餘額怎麼算，所以只能改名和排序，不能新增或刪除', '<b>↩ 改回預設</b>：一鍵回到原本的樣子')},
    {t: '⑧ 地圖收藏分類', h: () => GS('c_map') + gCap('記帳地圖上面分類那一排<b>往右滑到最後</b> → <b>新增・編輯</b>', '和收藏地點用的是同一組分類', '編輯地點時，分類旁的 <b>＋</b> 也會打開這裡')},
    {t: '⑨ 我的食譜分類', h: () => GS('c_rec') + gCap('編輯食譜 → 分類（資料夾）最後一格 <b>新增・編輯</b>', '每個分類會寫有幾道食譜', '例如小美加一個「🥗 沙拉」，再拖到第一個')},
    {t: '⑩ 其他可以自訂的地方', h: () => `<div class="gFaq"><div><b>消費方式（現場、外送…）</b><span>記一筆 → 消費方式最後一格 新增・編輯。</span></div><div><b>分帳的人</b><span>記一筆 → 分帳「誰要分」最後一格 新增・編輯，例如加入阿哲。</span></div><div><b>付款方式（LINE Pay、轉帳…）</b><span>部分還款或對帳時，「怎麼付的」後面 ⚙️ 編輯。</span></div><div><b>點餐的人、餐別</b><span>日常點餐 → 選人最後的「＋」、選餐別的 ⚙️，都能新增、改名、排序。</span></div><div><b>改錯了怎麼辦？</b><span>設定 → 異動紀錄，看得到每一次修改；帳務檢查會提醒有問題的地方。</span></div></div>`},
  ]},
  map: {title: '🗺️ 地圖・收藏・菜單 使用說明', steps: [
    {t: '① 地點地圖', h: () => GS('m_home') + gCap('一打開就定位到你的位置', '右下角 <b>⛶</b> 地圖滿版，左下角 <b>3D</b> 切換立體', '左右六顆按鈕：放大、縮小、3D／朝北、定位、滿版')},
    {t: '② 搜尋地點', h: () => GS('m_search') + gCap('打名稱或「停車場、加油站」', '結果標在地圖上，可以直接收藏')},
    {t: '③ 用地址自訂店家', h: () => GS('m_addr', 'm_addr2') + gCap('有些店家沒在 Google 地圖建立名稱，搜尋店名會找不到', '在搜尋框打<b>完整地址</b>，結果最上面會出現 <b>📮 用這個地址自訂店家</b>（打店名找不到時在最下面）', '輸入<b>店家名稱</b>（例如「巷口阿姨早餐」）→ <b>🔍 找位置</b>', '勾 <b>🌐 上網找電話、Instagram、Facebook</b>，用店名＋地址搜尋，找到自動帶入', '下一步選<b>主要分類</b>，<b>也放在這些分類</b>可以同時選好幾個（例如早餐＋午餐）', '按 <b>加入收藏</b> 就會出現在地圖上')},
    {t: '④ 地點頁：菜單＋消費紀錄', h: () => GS('m_place') + gCap('點地圖上的旗子打開地點頁', '<b>📋 菜單</b>：看菜單、點餐', '<b>🧾 消費紀錄</b>：記帳、日常點餐都在這裡')},
    {t: '⑤ 菜單變成表格', h: () => GS('m_menu') + gCap('先加入菜單圖片', '<b>✨ Gemini 辨識</b>：免費金鑰，App 自動完成', '<b>🤖 Claude 辨識</b>：傳到 Claude App，複製回覆回來自動貼上')},
    {t: '⑥ 管理分類', h: () => GS('m_cats') + gCap('右上角 <b>🗂️ 管理分類</b>', '依分類看所有收藏，按住可以排序')},
    {t: '⑦ 一個地點放多個分類', h: () => GS('m_cat2') + gCap('<b>主要分類</b>決定旗子顏色', '<b>也放在這些分類</b>可以複選，總數只算一次')},
    {t: '⑧ 先設定金鑰', h: () => GKEYS}]},
  inv: {title: '🏛️ 資產・🎫 發票 使用說明', steps: [
    {t: '① 資產', h: () => GS('i_asset') + gCap('每個帳戶的餘額自動計算', '右上角可以隱藏金額，按住拖曳排序')},
    {t: '② 我的手機條碼', h: () => GS('i_home') + gCap('點條碼放大給店員掃', '螢幕亮度會自動調到最亮')},
    {t: '③ 掃描・截圖', h: () => GS('iv_pick') + gCap('按 <b>📷 掃描</b>，選 <b>掃描</b> 或 <b>截圖</b>', '<b>掃描</b>：電子發票 QR Code、傳統發票都可以，<b>可以連續掃好幾張</b>', '<b>截圖</b>：發票大師等 App 的畫面，AI 讀取，可以一次選多張')},
    {t: '④ 掃描電子發票', h: () => GS('i_scan') + gCap('上面切到 <b>🔳 電子發票 QR</b>，左右兩個 QR Code 一起放進框裡', '品項、金額、店家自動帶入', '存好會震一下，直接換下一張繼續掃')},
    {t: '⑤ 掃描傳統發票', h: () => GS('iv_paper') + gCap('上面切到 <b>🧾 傳統發票</b>，把<b>發票號碼和日期時間</b>放進框裡', '下面三個標籤亮起來代表讀到了，同一張連續讀到兩次才會存，避免認錯', '店家統編（NO:）讀得到也會一起存，自動查店名', '讀不到可以按 <b>✍️ 手動輸入</b>', '品項和金額到發票明細按 <b>📥 用消費明細的內容取代</b>，從記帳帶入')},
    {t: '⑥ 月曆', h: () => GS('i_cal') + gCap('每天有幾張發票一眼看到', '點日期看當天的發票')},
    {t: '⑦ 記成一筆帳', h: () => GS('i_acc') + gCap('<b>📒 記成一筆帳</b>：品項變成分帳明細', '選好每一項是誰的，就變成記帳')},
    {t: '⑧ 發票證明聯', h: () => GS('i_qr') + gCap('QR Code 下面列出購物明細', '水費、電費、加油、保養維修、電話費這類有<b>帳單備註</b>的，備註也會放進 QR Code 和證明聯', '電話費的<b>手機號碼中間會遮起來</b>，例如 0912-***-678（原本的備註不會改）', '<b>🖼️ 存成圖片</b>存到相簿')},
    {t: '⑨ 改消費店家', h: () => gCap('發票明細點 <b>消費店家</b>，會打開和記帳一樣的 <b>🏪 商家／對象</b> 清單', '可以直接點分類裡的店家，或在上面搜尋、輸入新名稱', '改好後，同一個統編的其他發票也會一起改')},
    {t: '⑩ 🎯 對發票', h: () => GS('iv_lot') + gCap('每逢單數月 <b>25 日</b>開出前兩個月的號碼（例如 1/25 開 11-12 月）', '上面是下一次開獎日和倒數天數，還有累計中獎、獎金、待領獎', '開獎後打開 App 會<b>自動下載號碼、幫你對獎</b>，有中獎會跳提醒', '<b>🔢 快速對獎</b>：沒存進來的紙本發票，輸入末 3 碼或完整 8 碼也能對')},
    {t: '⑪ 每一期的結果', h: () => GS('iv_lotp') + gCap('點一期看特別獎、特獎、頭獎號碼，對中的數字會標出來', '領獎期間和剩下幾天', '中獎發票可以打開明細，領完按 <b>標記已領獎</b>', '下面可以展開這期沒中獎的發票', '下載不到可以按 <b>✍️ 手動輸入號碼</b>')},
    {t: '⑫ 發票列表', h: () => GS('iv_card') + gCap('中獎的發票會多一個 <b>🎉 獎別</b> 標籤', '傳統發票還沒帶入金額時顯示「未填金額」')},
  ]},
  set: {title: '⚙️ 設定・備份 使用說明', steps: [
    {t: '① 設定總覽', h: () => GS('s_top') + gCap('記帳、日常、地圖的設定都在這一頁', '最上面是四本圖解說明')},
    {t: '② 上鎖、防止誤刪', h: () => GS('s_lock') + gCap('<b>設定密碼</b>：可以用指紋解鎖', '<b>防止誤刪 App</b>：不能直接解除安裝')},
    {t: '③ 備份與換機', h: () => GS('s_bk') + gCap('Google 雲端、pCloud、手機、QR 換機', '全部資料和圖片一起備份')},
    {t: '④ AI 金鑰', h: () => GS('s_keys') + GKEYS},
    {t: '⑤ 食譜與分享', h: () => GS('s_rec') + gCap('<b>設定 → 我的食譜</b>', '<b>📤 分享</b>：圖片、QR Code、連結')},
    {t: '⑥ 小工具、通知欄', h: () => `<div class="gWid"><div class="gWidC"><b>📒 日日帳本　11月</b><small>本月支出 $8,420・收入 $36,000</small><div class="gWidB"><span class="pri">＋ 支出</span><span>＋ 收入</span><span>⭐ 常用</span></div></div><div class="gWidC n"><b>🔔 日日帳本・快速記帳</b><small>今天 $185</small></div></div>` + gCap('<b>桌面小工具</b>：長按桌面 → 小工具 → 日日帳本', '<b>通知欄</b>：設定 → 快速記帳')}]}
};
GUIDE.food = GUIDE.map; GUIDE.shop = GUIDE.acc;   /* 舊的說明入口 */
function openGuide(kind) {
  const G = GUIDE[kind]; let i = 0, dir = 1, stop = () => {}; buzz(10);
  const sh = sheet({title: G.title, full: true, foot: '<button class="btn" data-a="prev">‹ 上一步</button><button class="btn pri" data-a="next">下一步 ›</button>', onClose() { stop(); }});
  const render = () => { stop(); const s = G.steps[i], last = i === G.steps.length - 1;
    sh.body.innerHTML = `<div class="tut gd ${dir < 0 ? 'back' : 'fwd'}"><div class="tutDots">${G.steps.map((_, k) => `<i class="${k === i ? 'on' : ''}" data-k="${k}"></i>`).join('')}</div><div class="tutStep">${i + 1} / ${G.steps.length}</div><h2>${s.t}</h2>${typeof s.h === 'function' ? s.h() : s.h}</div>`;
    stop = guideAnim(sh.body); sh.body.scrollTop = 0; $('[data-a="prev"]', sh.foot).disabled = i === 0; $('[data-a="next"]', sh.foot).textContent = last ? '完成 ✓' : '下一步 ›'; };
  render(); GImg.load();
  sh.foot.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; buzz(8); if (b.dataset.a === 'prev') { if (i > 0) i--; dir = -1; render(); } else if (i < G.steps.length - 1) { i++; dir = 1; render(); } else sh.close(); });
  sh.body.addEventListener('click', e => { const t = e.target.closest('[data-tut],[data-k]'); if (!t) return; if (t.dataset.tut) openTutorial(t.dataset.tut); else { const k = +t.dataset.k; dir = k < i ? -1 : 1; i = k; buzz(8); render(); } });
  let x0 = null; sh.body.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, {passive: true});
  sh.body.addEventListener('touchend', e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) < 60) return; if (dx < 0 && i < G.steps.length - 1) i++; else if (dx > 0 && i > 0) i--; else return; buzz(8); render(); }, {passive: true});
}
