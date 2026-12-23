/* ============================================================
   AI（Gemini）圖片辨識、收藏地點明細／編輯、分類管理、收藏頁
   ============================================================ */
const AI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const aiHead = () => ({'Content-Type': 'application/json', 'x-goog-api-key': S.aikey});
/* ============================================================
   Gemini 免費額度（2026 年實測，Google 沒有公開保證）：
   Flash 每天約 20 次、每分鐘 5 次；Flash-Lite 每天約 500 次、每分鐘 15 次。
   以「專案」計算，太平洋時間午夜重置。Google 沒有提供查詢剩餘額度的 API，
   所以由 App 自己記錄這支手機的使用次數，碰到額度上限時再從錯誤訊息讀出真正的上限。
   免費版不能使用「Google 搜尋」功能。
   ============================================================ */
const AIQ = {
  st: lsGet('fm.aiq', {day: '', used: {}, lim: {}, block: {}}),
  day() { try { return new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date()); } catch (e) { return new Date(Date.now() - 8 * 36e5).toISOString().slice(0, 10); } },
  norm() { const d = this.day(); if (this.st.day !== d) { this.st.day = d; this.st.used = {}; this.st.block = {}; this.save(); } return this.st; },
  save() { lsSet('fm.aiq', this.st); },
  fam: m => /lite/.test(m || '') ? 'lite' : 'flash',
  inc(m) { const s = this.norm(); s.used[m] = (s.used[m] || 0) + 1; this.save(); },
  used(m) { return this.norm().used[m] || 0; },
  lim(m) { return this.st.lim[m] || (this.fam(m) === 'lite' ? 500 : 20); },
  limKnown(m) { return !!this.st.lim[m]; },
  left(m) { return Math.max(0, this.lim(m) - this.used(m)); },
  blocked(m) { return !!this.norm().block[m]; },
  block(m, lim) { const s = this.norm(); s.block[m] = 1; if (lim) { s.lim[m] = lim; s.used[m] = Math.max(s.used[m] || 0, lim); } this.save(); },
  /* 額度在太平洋時間午夜重置，換算成這支手機的當地時間 */
  resetAt() { try { const p = {}; new Intl.DateTimeFormat('en-US', {timeZone: 'America/Los_Angeles', hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit'}).formatToParts(new Date()).forEach(x => p[x.type] = +x.value);
    const sec = ((p.hour % 24) * 3600 + p.minute * 60 + p.second), t = new Date(Date.now() + (86400 - sec) * 1000); return String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0'); } catch (e) { return '16:00'; } }
};
/* 每次 AI 執行都記下來，設定頁可以看到失敗原因 */
/* Claude App 的額度：App 讀不到實際剩餘量，只記錄最近 5 小時從這裡傳了幾次；可以自己填一個大概的上限來估算 */
const CQ = {log() { return lsGet('fm.cq', []).filter(t => Date.now() - t < 5 * 3600e3); }, hit() { const L = this.log(); L.push(Date.now()); lsSet('fm.cq', L); },
  lim() { return +lsGet('fm.cqLim', 0) || 0; }, next() { const L = this.log(); return L.length ? new Date(L[0] + 5 * 3600e3) : null; }};
const cqHtml = () => { const n = CQ.log().length, lim = CQ.lim(), nx = CQ.next();
  return `<div class="cqBox"><div class="cqT"><b>近 5 小時傳給 Claude ${n} 次</b>${lim ? `<span class="${lim - n <= 2 ? 'neg' : ''}">估計還剩 ${Math.max(0, lim - n)} 次</span>` : ''}</div>
    <small>依傳送次數估算，實際額度依方案而定${nx && n ? `；最早的一次在 ${nx.getHours()}:${String(nx.getMinutes()).padStart(2, '0')} 後不再計入` : ''}。</small>
    <button class="btn sm" data-a="cqLim">${lim ? `✎ 我估計每 5 小時可以傳 ${lim} 次` : '＋ 設定我估計的 5 小時上限'}</button></div>`; };
async function cqSetLim(after) { const v = await askText('你的 Claude 大約每 5 小時可以傳幾次菜單？（留空＝不估算）', CQ.lim() ? String(CQ.lim()) : '', '例如 10'); if (v == null) return; lsSet('fm.cqLim', Math.max(0, parseInt(v, 10) || 0)); after && after(); }
const AILOG = {
  add(o) { const L = lsGet('fm.ailog', []); L.unshift(Object.assign({t: Date.now()}, o)); lsSet('fm.ailog', L.slice(0, 25)); },
  list() { return lsGet('fm.ailog', []); }
};
function aiErr(j, http) {
  const er = (j && j.error) || {}, m = String(er.message || er.status || ('HTTP ' + (http || '?'))), det = er.details || [];
  const e = new Error(m); e.code = er.code || http || 0; e.status = er.status || ''; e.raw = m;
  const qf = det.find(d => /QuotaFailure/.test(d['@type'] || '')), ri = det.find(d => /RetryInfo/.test(d['@type'] || ''));
  if (qf) { const v = (qf.violations || []); e.perDay = v.some(x => /PerDay/i.test(x.quotaId || '')); e.perMin = v.some(x => /PerMinute/i.test(x.quotaId || '')) && !e.perDay; const lv = v.map(x => +x.quotaValue).filter(x => x > 0); if (lv.length) e.limit = Math.min(...lv); }
  else if (e.code === 429) { e.perDay = /per day|daily|PerDay/i.test(m); e.perMin = !e.perDay; const mm = m.match(/limit:\s*(\d+)/); if (mm) e.limit = +mm[1]; }
  if (ri && ri.retryDelay) e.retryMs = Math.round(parseFloat(ri.retryDelay) * 1000);
  if (e.code === 429 && /limit:\s*0\b/.test(m)) e.zero = true;
  e.fatal = /API key not valid|API_KEY_INVALID|PERMISSION_DENIED|API_KEY_SERVICE_BLOCKED/i.test(m + e.status) || e.code === 401 || e.code === 403;
  e.gone = e.code === 404 || /no longer available|not found for API version|is not supported for generateContent/i.test(m);
  e.badThink = e.code === 400 && /thinking|budget|thinkingLevel/i.test(m);
  e.badMedia = e.code === 400 && /media_?resolution|mediaResolution/i.test(m);
  e.grounding = /google_search|grounding|search tool|Search Grounding/i.test(m);
  e.busy = [500, 502, 503, 504].includes(e.code) || /overloaded|UNAVAILABLE|INTERNAL|DEADLINE/i.test(m + e.status);
  return e;
}
function aiErrText(e) {
  if (!e) return '未知錯誤'; if (e.message === 'NOKEY') return '尚未設定 Gemini 金鑰';
  if (e.fatal) return 'Gemini 金鑰不正確或沒有權限，請到「設定」重新貼上金鑰';
  if (e.code === 429 && e.perDay) return `今天的免費額度用完了（${e.model ? aiShort(e.model) + ' ' : ''}每天 ${e.limit || '約 20'} 次），每天 ${AIQ.resetAt()} 重置`;
  if (e.code === 429) return '請求太頻繁，請稍等一分鐘再試';
  if (e.busy) return 'Google AI 伺服器忙碌中，請稍後再試';
  if (e.idle) return 'AI 太久沒有回應（網路不穩或圖片太大），請再試一次';
  return e.raw || e.message || String(e);
}
const aiShort = m => /lite/.test(m) ? 'Flash-Lite' : /flash/.test(m) ? 'Flash' : m;
async function aiListModels() { const j = await jfetch(AI_BASE + '?pageSize=200', {headers: aiHead()}, 20000); if (j.error) throw aiErr(j);
  return (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => m.name.replace(/^models\//, '')); }
/* 從可用的模型裡挑出最新的 Flash-Lite 與 Flash（優先用 Google 提供的 -latest 別名） */
function aiPickFam(list, fam) {
  const lite = fam === 'lite', ok = list.filter(n => /^gemini/.test(n) && /flash/.test(n) && (lite ? /lite/.test(n) : !/lite/.test(n)) && !/(image|tts|live|audio|embed|native|8b|computer|robot|learn|thinking|exp)/.test(n));
  const alias = lite ? 'gemini-flash-lite-latest' : 'gemini-flash-latest'; if (ok.includes(alias)) return alias;
  const ver = n => parseFloat((n.match(/gemini-(\d+(?:\.\d+)?)/) || [])[1] || 0), pre = n => /preview/.test(n) ? 1 : 0;
  ok.sort((a, b) => pre(a) - pre(b) || ver(b) - ver(a) || a.length - b.length); return ok[0] || '';
}
const aiPick = list => aiPickFam(list, 'flash') || aiPickFam(list, 'lite');
async function aiModels(force) {
  const c = S.aiM; if (!force && c && c.t && Date.now() - c.t < 864e5 && (c.lite || c.flash)) return c;
  try { const l = await aiListModels(); S.aiM = {t: Date.now(), lite: aiPickFam(l, 'lite'), flash: aiPickFam(l, 'flash'), all: l.filter(n => /^gemini/.test(n))}; saveS(); return S.aiM; }
  catch (e) { if (e.fatal) throw e; return c || {lite: 'gemini-flash-lite-latest', flash: 'gemini-flash-latest'}; }
}
/* 依照設定決定嘗試順序：自動＝先用 Flash-Lite（快、額度多），不行再換 Flash */
async function aiOrder(prefer) {
  const m = await aiModels(), sel = S.aimodel || 'auto';
  let L = sel === 'flash' ? [m.flash, m.lite] : sel === 'lite' || sel === 'auto' ? [m.lite, m.flash] : [sel, m.lite, m.flash];
  if (prefer === 'flash' && sel === 'auto') L = [m.flash, m.lite];
  return [...new Set(L.filter(Boolean))];
}
/* 關閉或降低「思考」可以大幅加快速度；不同世代的模型參數不同，被拒絕就換下一種寫法並記住 */
const THINK = [{thinkingLevel: 'minimal'}, {thinkingBudget: 0}, {thinkingLevel: 'low'}, null];
function thinkIdx(m) { const k = (S.aiThink || {})[m]; return k != null ? k : (/gemini-2\./.test(m) ? 1 : 0); }
/* 菜單這種要仔細對照的工作：讓模型多想一下（Claude 讀菜單比較準就是因為會先想清楚版面再寫） */
const THINK_D = [{thinkingLevel: 'high'}, {thinkingBudget: -1}, null];
function thinkIdxD(m) { const k = (S.aiThinkD || {})[m]; return k != null ? k : (/gemini-2\./.test(m) ? 1 : 0); }
function aiBody(base, m) {
  const deep = base._deep; const b = JSON.parse(JSON.stringify(base)); delete b._deep; b.generationConfig = b.generationConfig || {}; const t = deep ? THINK_D[thinkIdxD(m)] : THINK[thinkIdx(m)];
  if (t) b.generationConfig.thinkingConfig = t; if (b._hiRes && !(S.aiNoMedia || {})[m]) b.generationConfig.mediaResolution = 'MEDIA_RESOLUTION_HIGH'; delete b._hiRes; return JSON.stringify(b);
}
/* 一次請求（串流）：邊收邊回報文字，太久沒有資料就中止 */
async function aiOnce(m, base, onText, opt) {
  const ctl = new AbortController(); let idleT, text = '', finish = '', first = true;
  const arm = ms => { clearTimeout(idleT); idleT = setTimeout(() => { ctl.abort(); }, ms); };
  const body = aiBody(base, m);
  arm(opt.firstMs || 90000);
  try {
    let r;
    try { r = await fetch(`${AI_BASE}/${encodeURIComponent(m)}:streamGenerateContent?alt=sse`, {method: 'POST', headers: aiHead(), body, signal: ctl.signal}); }
    catch (e) { if (e.name === 'AbortError') throw Object.assign(new Error('idle'), {idle: true});
      /* App 內被瀏覽器擋下時改走原生連線（不串流） */
      if (IS_APP && NB.http) { clearTimeout(idleT); const j = await jfetch(`${AI_BASE}/${encodeURIComponent(m)}:generateContent`, {method: 'POST', headers: aiHead(), body}, opt.firstMs ? opt.firstMs + 60000 : 150000);
        if (j.error) throw aiErr(j); const c = (j.candidates || [])[0] || {}; text = ((c.content && c.content.parts) || []).map(p => p.thought ? '' : p.text || '').join(''); if (onText) onText(text); return {text, finish: c.finishReason || '', fb: j.promptFeedback}; }
      throw Object.assign(new Error('網路連線失敗，請確認網路'), {net: true}); }
    if (!r.ok) { const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {} if (Array.isArray(j)) j = j[0]; throw aiErr(j, r.status); }
    const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '', fb = null;
    for (;;) { const {value, done} = await rd.read(); if (done) break; buf += dec.decode(value, {stream: true});
      let i; while ((i = buf.indexOf('\n\n')) >= 0 || (i = buf.indexOf('\r\n\r\n')) >= 0) { const ev = buf.slice(0, i); buf = buf.slice(i + (buf[i] === '\r' ? 4 : 2));
        const data = ev.split(/\r?\n/).filter(l => l.startsWith('data:')).map(l => l.slice(5).trim()).join(''); if (!data) continue; let j; try { j = JSON.parse(data); } catch (e) { continue; }
        if (j.error) throw aiErr(j); if (j.promptFeedback && j.promptFeedback.blockReason) fb = j.promptFeedback;
        const c = (j.candidates || [])[0]; if (c) { const add = ((c.content && c.content.parts) || []).map(p => p.thought ? '' : p.text || '').join(''); if (add) { text += add; if (onText) onText(text); } if (c.finishReason) finish = c.finishReason; } }
      if (first) first = false; arm(opt.idleMs || 45000); }
    return {text, finish, fb};
  } catch (e) { if (e.name === 'AbortError') { const x = new Error('idle'); x.idle = true; x.partial = text; throw x; } if (text && !e.partial) e.partial = text; throw e; }
  finally { clearTimeout(idleT); }
}
/* 依序嘗試各模型；額度用完自動換另一個模型（兩者額度分開計算） */
async function aiRun(base, opt) {
  if (!S.aikey) throw new Error('NOKEY'); opt = opt || {};
  const order = await aiOrder(opt.prefer), t0 = Date.now(); let last = null;
  const avail = order.filter(m => !AIQ.blocked(m)); if (!avail.length) { const e = new Error('quota'); e.code = 429; e.perDay = true; e.model = order[0]; e.limit = AIQ.lim(order[0]); throw e; }
  for (const m of avail) {
    for (let tries = 0; tries < 4; tries++) {
      if (opt.onModel) opt.onModel(m, tries);
      try { const r = await aiOnce(m, base, opt.onText, opt); AIQ.inc(m); r.model = m; r.ms = Date.now() - t0;
        if (r.fb && r.fb.blockReason) { const e = new Error('AI 拒絕處理這張圖片（' + r.fb.blockReason + '）'); e.model = m; throw e; }
        return r; }
      catch (e) { e.model = e.model || m; last = e;
        if (e.badThink) { if (base._deep) { S.aiThinkD = S.aiThinkD || {}; S.aiThinkD[m] = Math.min(THINK_D.length - 1, thinkIdxD(m) + 1); } else { S.aiThink = S.aiThink || {}; S.aiThink[m] = Math.min(THINK.length - 1, thinkIdx(m) + 1); } saveS(); continue; }
        if (e.badMedia) { S.aiNoMedia = S.aiNoMedia || {}; S.aiNoMedia[m] = 1; saveS(); continue; }
        if (e.fatal || e.message === 'NOKEY') throw e;
        if (e.code === 429 && e.perDay) { AIQ.block(m, e.limit); break; }                 /* 這個模型今天用完 → 換下一個 */
        if (e.code === 429) { if (tries >= 1) break; const w = Math.min(60000, e.retryMs || 20000); if (opt.onWait) opt.onWait(Math.ceil(w / 1000)); await sleep(w); continue; }
        if (e.gone) { S.aiM = null; saveS(); break; }
        if (e.idle && e.partial && opt.keepPartial) { AIQ.inc(m); return {text: e.partial, finish: 'IDLE', model: m, ms: Date.now() - t0}; }
        if ((e.busy || e.idle || e.net) && tries < 1) { await sleep(2500); continue; }
        if (e.busy) break;                                                                 /* 一直忙線就換另一個模型 */
        throw e; }
    }
  }
  throw last || new Error('AI 沒有回應');
}
function parseLoose(t) { t = String(t || '').trim().replace(/^```(?:json)?/, '').replace(/```$/, '').trim(); try { return JSON.parse(t); } catch (e) {}
  const a = t.indexOf('{'), b = t.lastIndexOf('}'); if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch (e) {} } throw new Error('AI 回傳的內容無法解析，請再試一次'); }
/* 一般 JSON 用途（例如食譜匯入） */
async function gemini(parts, schema, opt) { const r = await aiRun({contents: [{role: 'user', parts}], generationConfig: {responseMimeType: 'application/json', responseSchema: schema, temperature: 0, maxOutputTokens: 16384}, _hiRes: true}, opt); return parseLoose(r.text); }

/* 菜單辨識：用精簡的「類型|分類|品名|價格」一行一項輸出，比 JSON 少很多字，速度快很多。
   菜單有兩種形式：一般菜單（每項有價格）、組合式菜單（依步驟自選：主食選一、配料選五…）。
   每一列分成三種類型：品項（有價格的餐點）、選項（組合式菜單裡可挑選的東西）、加購（加購區、加價）。 */
const MENU_PROMPT = `你是台灣餐飲店的菜單辨識助手。請把這張菜單照片上「所有」可以點的東西逐項列出。
先判斷菜單形式（可能混合）：
A. 一般菜單：每個品項有自己的價格。
B. 組合式（自選）菜單：顧客依步驟挑選，例如「1 主食（選一）→ 2 蛋白質（選一，有價格）→ 3 配料區（選五）→ 4 醬料（選一）」。
輸出格式：每行一項，用半形直線 | 分成四欄：類型|分類|品名|價格
類型只能是下列三種之一：
・品項＝有自己價格、可以單獨點的餐點。組合式菜單裡「決定價格的那一步」也算品項（例如蛋白質主菜 $140），分類寫餐點名稱，例如：品項|溫沙拉|日式薑汁豬|140。
・選項＝組合式菜單裡讓顧客挑選、本身不另外標價（已含在主餐價格）的東西，例如主食的白米飯、配料、醬料。分類寫「所屬餐點・步驟名稱（可選幾種）」，例如：選項|溫沙拉・主食（選一）|白米飯|、選項|溫沙拉・配料（選五）|海藻|、選項|溫沙拉・沙拉醬（選一）|和風醬|。價格留空。
・加購＝加購區、加價項目、單點配料、飯換菜等額外付費的東西，例如：加購|加購區|樹頂蘋果汁|40、加購|加價|加蛋|10、加購|加購區|飯換菜|10。
其他規則：
1. 分類＝菜單上的區塊標題（例如 漢堡、吐司、蛋餅、麵類、飯類、湯品、小菜、飲料、套餐）；沒有標題就寫「其他」。同一個區塊的品項分類要寫得一模一樣。
2. 價格只寫阿拉伯數字（不要 $ 或「元」）；看不清楚就留空，但品項仍要列出。
3. 同一個品項有好幾個價格欄（例如 M/L/瓶、中/大、小碗/大碗、薄片/厚片、一般量/加大），每個價格各寫一行，品名後面用括號註明欄名，例如：品項|飲料|紅茶 (L)|25 與 品項|飲料|紅茶 (XL)|30。價格欄是「-」「—」「/」、斜線或空白，代表沒有這個尺寸，那一格不要寫。
4. 表格是「口味 × 種類」的對照表時（例如每一列是 起司、火腿，每一欄是 吐司、漢堡），每一格各寫一行：分類寫欄名，品名寫「列名＋欄名」，例如：品項|吐司|起司吐司|30。
5. 套餐沒有自己的名稱、只有編號和內容時，把內容寫在品名，例如：品項|套餐|1 原味蛋餅＋蘿蔔糕(2片)|55。套餐有自己的名稱時（例如「1 臻寶炸雞獨享餐」下面一行小字寫「台式椒鹽臻寶腿丁(小)+黃金脆薯+紅茶」），品名只寫編號和名稱，內容另外寫一行說明，例如：品項|經典組合餐系列|1 臻寶炸雞獨享餐|129 與 說明|經典組合餐系列|1 臻寶炸雞獨享餐：台式椒鹽臻寶腿丁(小)+黃金脆薯+紅茶。套餐裡可以自己挑的（例如「灑粉4選3：胡椒粉／香辣粉／海苔粉／梅粉」）照第 14 條寫成選項，分類用「套餐名稱・選項名稱（4選3）」。
6. 菜單分成左右好幾欄時，先把同一欄（同一個區塊）由上到下全部列完，再換下一個區塊，不要左右交錯。
7. 不要列出：店名、電話、地址、營業時間、公休日、外帶/內用、桌號、數量欄、勾選框、合計欄、QR code。
8. 不可遺漏，也不可以自己編造。文字照抄菜單原文（繁體中文）。
9. 只輸出品項行，不要標題列、不要編號、不要說明文字、不要 markdown。
10. 加購用價格分組時（例如「+$10：波霸、椰果」「+$20：芝芝」），每個品項各寫一行，品名不要加括號或價格，例如：加購|添加口感|波霸|10。
11. 如果一張圖片裡並排了好幾份「不同地區或分店」的菜單（例如角落分別標示「北部」「大葉高島屋」「澎湖、金門」），價格常常不同：請分開辨識，每一行最後多加第五欄，照抄那一份菜單角落標示的文字，例如：品項|果粒茶系列|香橙果粒茶 (L)|85|北部。圖片裡只有一份菜單時不要加第五欄。
12. 同一份菜單裡，同一個品項的同一個尺寸只會有一個價格，不要重複。
13. 同一個品項分「乾／湯」或不同口味、內餡（例如 南投意麵 乾45 湯50、麻辣湯餃(高麗菜)、麻辣湯餃(韭菜)）時，每一種各寫一行，品名後面用括號寫清楚，例如：品項|飯麵類|南投意麵 (乾)|45、品項|飯麵類|南投意麵 (湯)|50。價格一定要對應到同一行旁邊的那個數字。
14. 一整個系列共用的選擇（例如經典系列每個品項都可以選 吐司／漢堡／脆皮+$15／乾酪+$15／起司+$10，或鐵板麵可以選 蘑菇／黑胡椒／蔥燒／沙茶），寫成「選項」，分類用「系列名稱・選項名稱（選一）」，例如：選項|經典系列・麵包（選一）|脆皮|15、選項|美味小點・醬料（選一）|蘑菇|。
15. 飲料或咖啡可以選冰或熱、價格一樣時，不要把熱的另外寫成一個品項，只寫尺寸和價格，再加兩行選項：選項|咖啡系列・溫度（選一）|冰|、選項|咖啡系列・溫度（選一）|熱|。
16. 同一個品項有好幾種版本、各有價格時（例如蛋餅分 一般／酥皮／特酥、法式麵包／可頌），每個版本各寫一行，品名後面括號寫版本名稱，沒標版本的那個價格寫（一般），例如：品項|活力蛋餅|原味 (一般)|30、品項|活力蛋餅|原味 (酥皮)|35。份量說明（例如 厚牛堡(4 OZ)、熱狗(4條)）照抄在品名裡。
17. 一個區塊只寫一次價格、下面一排編號套餐都適用時（例如「私房套餐 129 元 主餐單點80元」），每個套餐都要寫出價格；有套餐和單點兩種價格就各寫一行，例如：品項|私房套餐|1號餐-清爽鳳梨 (套餐)|129、品項|私房套餐|1號餐-清爽鳳梨 (單點)|80。套餐內容或條件寫成說明行：說明|私房套餐|主餐+薯餅+25元飲品（飲品超過25元請補差價）。
18. 同一個價格、只是可以選不同麵包或做法時（例如表頭寫「法式麵包／可頌」但只有一個價格欄），不要拆成兩行，品名只寫一次、價格寫一次，再加選項：選項|法式麵包/可頌・麵包（選一）|法式麵包|、選項|法式麵包/可頌・麵包（選一）|可頌|。
19. 品名裡的「(辣/原)」這種斜線分開的口味照抄在品名裡。
20. 品項右邊的「勾選框欄」是讓顧客勾選的選項，不是不同品項：例如「原味｜辣味」兩欄、「一般量｜麵量加大 +10元」兩欄。品項只寫一行原價，勾選欄寫成選項，而且只給有那些勾選框的品項：
  ・只有一個品項有這組勾選框 → 分類寫「品名・選項名稱（選一）」，例如 選項|特製涼麵・口味（選一）|原味|、選項|特製涼麵・口味（選一）|辣味|。
  ・同一區好幾個品項都有 → 分類寫「區塊名稱・選項名稱（選一）」，加價寫在價格欄，例如 選項|主食區・份量（選一）|一般量|、選項|主食區・份量（選一）|麵量加大|10。
  ・同一區裡沒有這組勾選框、或註明不能選的品項（例如「滷肉飯無加大」、上面另外分欄的特製涼麵），寫在括號裡用「除外」，例如 選項|主食區・份量（選一，特製涼麵、滷肉飯除外）|麵量加大|10。
  ・勾選框欄上面的價格欄（例如 一般量 55／特大量 65）才是尺寸，照第 3 條寫。
21. 推薦星號★、NEW、新品、辣椒圖示、HOT 這類標記不要寫進品名，品名只寫文字本身。
22. 區塊標題旁邊或品項旁邊的小字提醒（例如「飲料換購可補差價」「可加價升級尺寸&口味」「嚴選去骨腿丁」），寫成說明行：說明|經典組合餐系列|飲料換購可補差價。整張菜單最下面的注意事項（咖啡因標示、圖片僅供參考、偶發性碎骨）、品牌宣傳（本店使用○○肉品）、線上點餐 QR code 都不要輸出。
23. 同一個系列有好幾種口味、共用同一排尺寸價格時（例如「臻寶腿丁（醬料系列）台式椒鹽／川味麻辣／泰式糖醋，小79 中119 大229」），每個口味各自寫出每個尺寸，例如：品項|臻寶腿丁（醬料系列）|台式椒鹽 (小)|79、品項|臻寶腿丁（醬料系列）|台式椒鹽 (中)|119……；口味後面括號裡的配料說明（內含：蔥花、蒜片、辣椒）寫成說明行。如果口味是讓顧客挑的灑粉、醬料、只有一個品名（例如「臻寶腿丁（灑粉系列）胡椒粉／香辣粉／海苔粉／梅粉，小75 中115 大225」），品名寫系列名稱並寫出每個尺寸，口味寫成選項：品項|臻寶腿丁（灑粉系列）|臻寶腿丁 (小)|75、選項|臻寶腿丁（灑粉系列）・灑粉（選一）|胡椒粉|。
24. 一張表有好幾個價格欄（例如「吐司｜漢堡｜波羅堡」「蛋餅｜千層｜蔥抓餅」），每個價格一定要對應「正上方那一欄」的標題，由左到右照順序，不要把兩欄對調。輸出前用第一列再核對一次（例如 蔬菜：吐司 25、漢堡 30、波羅堡 35，價格通常由左往右變貴）。
25. 套餐後面用□勾選的選擇（例如「4 鐵板麵 □蘑菇 □黑胡椒 □魯肉 +蛋+里肌肉」「2 小雞球+千層 □火腿 □鮪魚 □培根」），一律寫成選項，不要寫成尺寸或分開的品項；選項分類寫「套餐編號和名稱・選擇的名稱（選一）」，中間一定要用「・」隔開，例如：選項|4 鐵板麵+蛋+里肌肉・麵的口味（選一）|蘑菇|。
26. 品名後面括號列出可以擇一的口味或內餡（例如「水餃（高麗菜・韭菜）70」「酸辣湯餃（高麗菜・韭菜）90」），品名只寫「水餃」，括號裡的每一種寫成這個品項專屬的選項，價格留空：選項|水餃・內餡（選一）|高麗菜|、選項|水餃・內餡（選一）|韭菜|。
27. 飲料店的加料（珍珠、椰果、Q凍、粉粿、仙草…）一律寫成加購，分類照菜單上的名稱（例如 加購|珍珠免費加料|白珍珠|10、加購|手作口感|蜜桃粉粿|10）；「第一份免費、第二份起加價」寫成說明（例如 說明|加料|第一份免費，第二份起照價格加|），每杯最多加幾份也寫成說明（例如 說明|加料|每杯最多加3份|）。
28. 斜線後面是數量（例如「嫩仙草凍禮盒/12入 360」＝一盒 12 入）不是兩個品項，品名寫成「嫩仙草凍禮盒 12入」一行；除此之外，同一行用斜線「/」「／」並列好幾個品名、共用一個價格（例如「玉露奶青/桂花奶青 60」「懷舊經典奶茶/翡翠奶綠/鐵觀音奶茶 55」），是好幾個不同的品項，每個品名各寫一行、價格一樣，例如：品項|香醇濃郁|玉露奶青 (L)|60、品項|香醇濃郁|桂花奶青 (L)|60。括號裡面的斜線（例如「熟成酪麥奶茶(含咖啡因/無咖啡因)」）是口味選擇，照第 26 條寫成選項。
29. 整張菜單共用的冰塊、甜度、溫度選擇（例如最下面寫「冰塊：正常冰｜半冰｜微冰｜去冰｜溫｜熱」「甜度：正常糖｜半糖｜微糖｜一分糖｜無糖」），寫成選項，分類用「飲料・冰塊（選一）」「飲料・甜度（選一）」，例如：選項|飲料・冰塊（選一）|正常冰|、選項|飲料・甜度（選一）|半糖|。這種圖例常常印在菜單角落、用刻度尺或小字（例如「甜度 SugarLevel：全糖 100%｜半糖 50%｜微糖 30%｜微微糖 10%｜無糖 0%」「冰量 IceLevel：多冰｜正常冰｜少冰｜半冰｜微冰｜一點點冰｜去冰」），每一個刻度都要各寫一行，名稱照抄中文、不要寫百分比；整店的加料（例如「加口感 +5 珍珠、+10 仙草凍/椰果、+15 愛玉」）照第 27 條寫成加購。
30. 主餐可以加價升級成套餐（例如「A套餐 +10元 周得紅茶／四季青茶」「C套餐 +59元 紅茶或青茶＋炸豬排／炸蝦／炸牡蠣／黃金脆薯」），每一種套餐寫成一行選項，名稱寫「A套餐（周得紅茶/四季青茶）」，加價寫在價格欄，分類用「套餐升級（選一）」，例如：選項|套餐升級（選一）|A套餐（周得紅茶/四季青茶）|10、選項|套餐升級（選一）|C套餐（紅茶/青茶＋炸豬排/炸蝦/炸牡蠣/黃金脆薯）|59。只適用某一區（例如麵類才能選麵）的選擇，分類開頭寫那一區的名稱，例如：選項|丼飯/麵類・麵（選一，丼飯除外）|鍋燒意麵|。
31. 品名有中文也有英文翻譯時（例如「豚五花咖哩飯 PORK BELLY CURRY RICE」），品名只寫中文。品名下面的小字括號（例如「海陸雙拼咖哩飯（肉+蝦）」）照抄在品名裡。
32. 小吃店的點菜單常見：表頭寫「小 $65｜大 $75」，下面再分「米粉｜粄條｜麵」勾選欄，每一列是骨仔肉、餛飩、貢丸、魚丸。這是：每一列是一個品項，尺寸照表頭的小／大價格各寫一行（例如 品項|湯麵|骨仔肉 (小)|65、品項|湯麵|骨仔肉 (大)|75），米粉／粄條／麵寫成選項（例如 選項|湯麵・麵條（選一）|米粉|）。分類用表頭沒有名稱時寫「湯麵」。「外帶附碗另+5元」寫成說明。
33. 「單價｜數量」兩欄的表格，數量欄是空白的勾選欄，不是價格。
34. 某個品項正下方列出「+火腿 $10」「+起司 $15」這種加價配料，只屬於那個品項：寫成那個品項專屬的選項，分類「品名・加料（可複選）」，例如 選項|肉蛋吐司・加料（可複選）|火腿|10、選項|肉蛋吐司・加料（可複選）|炙燒起司|20。品項下面寫「口味可選（巧克力／花生／草莓／奶酥）」也是那個品項專屬的選項：選項|果醬厚片吐司・口味（選一）|巧克力|。
35. 品名和價格之間的「……」「‥‥」點點是排版用的，不要寫進品名。「熱狗*4」「薯餅*2」這種數量照抄在品名裡。區塊標題旁邊的容量（例如 飲品 500cc）寫成說明（說明|飲品|500cc|），不要當成尺寸。
36. 菜單上印著店家的電話（訂購專線）、Instagram、Facebook、LINE 帳號或網址時，另外各寫一行（看不到就不要寫，不要猜）：店資訊|電話|0989-889-711、店資訊|IG|@帳號、店資訊|FB|粉絲專頁名稱或網址、店資訊|LINE|@帳號。
37. 套餐寫成「A. 蘑菇麵/黑胡椒麵 +雞塊/小菜 +蛋 +20元飲料 $100」，下面一排 □紅茶 □奶茶 □豆漿、冰/溫/熱 時：這是「一個」套餐，品項只寫一行，品名寫「A 套餐」，價格 100；用斜線分開的是「要選一個」，各寫成這個套餐專屬的選項：選項|A 套餐・主餐（選一）|蘑菇麵|、選項|A 套餐・主餐（選一）|黑胡椒麵|、選項|A 套餐・雞塊或小菜（選一）|雞塊|、選項|A 套餐・雞塊或小菜（選一）|小菜|；固定附的（蛋）寫進說明；勾選的飲料寫成「A 套餐・飲料（選一）」，冰/溫/熱寫成「A 套餐・飲料溫度（選一）」。絕對不要把「黑胡椒麵+雞塊」「小菜+蛋+20元飲料」拆成好幾個品項。註明「補差價可換其他飲料／麵」時，菜單上其他飲料也放進同一組「A 套餐・飲料（選一）」，價格寫飲料價格減掉 20（例如 巧克力牛奶 40 → 20）；其他麵也放進「A 套餐・主餐（選一）」，價格寫差價。
38. 優惠活動（買一送一、第二杯 0 元／半價、好友日、會員日、需用券、限量、限時）：
  ・「買一送一」「第二杯 0 元」「需點兩杯，憑券第二杯 0 元」＝付一杯的錢拿兩杯：品名後面加「（買一送一・2杯）」（有尺寸時尺寸放最後），價格寫「兩杯合計要付的錢」（就是一杯的原價，例如 奶茶三兄弟 大杯一杯 70 → 品項|好友日優惠|奶茶三兄弟（買一送一・2杯） (L)|70）。「第二杯半價」價格寫一杯半的錢（70 → 105），品名加「（第二杯半價・2杯）」。
  ・優惠品項旁邊沒寫價格時，用同一張菜單上同一個飲料／餐點的原價（例如「耶加雪菲美式 買一送一」沒價格，但別處有「耶加雪菲美式 (14oz) 40」→ 價格 40）；找不到就留空，不要猜。
  ・優惠的條件一定要另外寫成說明行，開頭寫品名再接全形冒號，例如：說明|好友日優惠|奶茶三兄弟：12/16 好友日優惠，需點兩杯，憑券第二杯 0 元，每次限用一張券。條件裡有「需用券／憑券／出示」「限用一張／每人限一份／限量／限時、日期」都要照寫；菜單只寫「買一送一」沒有其他條件，就寫 說明|分類|品名：買一送一（付一杯的錢拿兩杯）。
  ・整區都是同一個優惠（例如區塊標題「好友日優惠」「任選買一送一」）而品項沒有各自的條件時，寫一行分類說明：說明|好友日優惠|此區為好友日優惠，可能需要用券，條件以店家公告為準。不要自己編造沒寫的條件。
39. 可以加購配料、而且加了之後還要再選做法（例如滷肉飯、雞滷飯旁邊有「全熟／半熟」勾選欄，下面寫「+荷包蛋 20」＝加一顆荷包蛋 +20 元，要選全熟或半熟）：
  ・不要把「+荷包蛋」寫成單獨的品項，也不要把全熟、半熟寫成品項或尺寸。
  ・寫成兩組選項，分類開頭寫可以加的品項（好幾個就用「/」隔開，只寫品名、不寫大小）：
    選項|滷肉飯/雞滷飯・荷包蛋（選一）|加荷包蛋|20
    選項|滷肉飯/雞滷飯・荷包蛋熟度（選一，加荷包蛋才選）|全熟|
    選項|滷肉飯/雞滷飯・荷包蛋熟度（選一，加荷包蛋才選）|半熟|
  ・「（…，加○○才選）」表示第一組選了「加○○」才需要選這一組。其他類似的（加麵要選粗細、加辣要選辣度）也這樣寫。`;
const SZ = /\s*[（(]([^()（）]{1,8})[)）]\s*$/;
/* 尺寸由小到大：S → M → L → XL → 瓶 */
const SZ_ORDER = ['XS', 'S', '小', '小杯', '小碗', '小份', '薄', '薄片', '單', 'M', '中', '中杯', '中碗', '一般', '一般量', '正常', 'L', '大', '大杯', '大碗', '大份', '厚', '厚片', '雙', 'XL', '特大', '特大杯', '加大', '超大', 'XXL', '瓶', '瓶裝', '罐', '桶'];
const szRank = s => { const k = String(s || '').trim().toUpperCase().replace(/杯型$/, ''); const i = SZ_ORDER.indexOf(k); return i < 0 ? (/瓶|罐|桶/.test(k) ? 90 : 50) : i; };
/* 品名最後括號裡是不是「尺寸」：M、L、瓶、大杯、小份、6入…（「附薯條」「期間限定」這種是說明，不是尺寸） */
const szOf = n => { const m = String(n || '').match(SZ); if (!m) return ''; const z = m[1].trim(); if (!z || /售完|限定|推薦|新品|招牌|必點|附|含|送|擇一|任選|[\/／]/.test(z) || /^[+＋]?[$＄]?[+＋]?\d+(\.\d+)?元?$/.test(z)) return '';
  return SZ_ORDER.includes(z.toUpperCase()) || z.length <= 3 || (z.length <= 5 && /杯|份|碗|瓶|罐|盒|入|吋|寸|片|個|顆|隻|串|oz|ml|cc|斤|兩|人|大|中|小|單|雙/i.test(z)) ? z : ''; };
/* 真正的「尺寸」才分欄：S/M/L、大中小、杯／瓶／碗／份…；乾／湯、高麗菜／韭菜這種是不同品項，留在品名裡各自一行 */
const isSizeWord = (z, multi) => !!z && (SZ_ORDER.includes(z.toUpperCase()) || /杯|瓶|罐|碗|份|盒|吋|寸|oz|ml|cc|公克|克|斤|兩|^(一般|特大|大|小|中|加大|超大)量$/i.test(z) || (multi && /^\d+\s*(片|隻|顆|個|入|塊|串|粒|條|支|尾|人)$/.test(z)));
/* 選項群組：「經典系列・麵包（選一）」→ 屬於「經典系列」、名稱「麵包」、標籤「選一」 */
/* 品名比對時忽略編號和尺寸：「5 雙人臻寶炸雞餐」「1號餐-清爽鳳梨 (套餐)」→「雙人臻寶炸雞餐」「清爽鳳梨」 */
const itemKey = n => String(n || '').replace(/（/g, '(').replace(/）/g, ')').replace(/＋/g, '+').replace(SZ, '').replace(/^\s*(?:[A-Za-z]?\d+|[A-Z])\s*(?:號餐|號|[.、．\-－])?\s*[-－]?\s*/, '').replace(/\s+/g, '').replace(/\([^()]*\)$/, '').trim();
/* 品名開頭的編號（A 套餐、5 號餐）：兩邊都有編號但不一樣（A 套餐／B 套餐）就不是同一個品項，不能只看拿掉編號後的名稱 */
const itemCode = n => ((String(n || '').match(/^\s*([A-Za-z]?\d+|[A-Za-z])(?=\s|號|[.、．\-－]|[^\x00-\x7F])/) || [])[1] || '').toUpperCase();
const ownerIs = (name, owner) => !!owner && (owner === name || String(name).replace(SZ, '').trim() === owner || (itemKey(owner).length >= 2 && itemKey(name) === itemKey(owner) && !(itemCode(name) && itemCode(owner) && itemCode(name) !== itemCode(owner))));
function optGroups(rows, all) { const gs = []; rows.forEach(r => { let g = gs.find(x => x.c === r.c); if (!g) gs.push(g = {c: r.c, L: []}); g.L.push(r); });
  gs.forEach(g => { const m = String(g.c || '').match(/^(.*?)[（(]([^()（）]+)[)）]$/), nm = (m ? m[1] : g.c || '').trim(), parts = nm.split(/\s*[・·‧．\-－:：]\s*/).filter(Boolean);
    g.tag = m ? m[2] : ''; g.owner = parts.length > 1 ? parts[0] : ''; g.label = parts.length > 1 ? parts.slice(1).join('・') : nm; g.multi = /多選|可複選|複選|任選\s*[2-9二三四五]|選\s*[2-9二三四五六七八九十兩]/.test(g.tag); { const mm = g.tag.match(/選\s*([2-9]|[二兩三四五六七八九十])/); g.max = mm ? (+mm[1] || '_一二三四五六七八九十'.indexOf(mm[1]) || (mm[1] === '兩' ? 2 : 0)) : 0; }
    /* 「（選一，滷肉飯除外）」：這些品項不能選這組 */
    /* 「（選一，加荷包蛋才選）」：要先選了「加荷包蛋」才出現（例如荷包蛋要全熟還是半熟） */
    g.dep = ''; g.tag = g.tag.replace(/[，,、\s]*(?:有|要|選了?)?([^，,（）()]+?)(?:時)?才(?:能|可|要)?選$/, (x, a) => { g.dep = a.replace(/^(?:加點|加購|加)/, '').trim() || a.trim(); return ''; }).trim();
    g.excl = []; g.tag = g.tag.replace(/[，,、\s]*([^，,（）()]+?)(除外|不適用|無加大|不可選)$/, (x, a) => { g.excl = a.split(/[、\/／和及]/).map(t => t.trim()).filter(Boolean); return ''; }).trim(); });
  /* 群組名稱開頭就是某個品項（例如「雙人臻寶炸雞餐・灑粉（4選3）」）：只屬於那個品項所在的分類，不要因為名稱裡有「炸雞」就跑到炸雞系列 */
  const items = (all || rows).filter(r => (r.t || 'item') === 'item');
  /* AI 有時沒寫分隔符號：「7蛋餅+薯餅+雞塊（4顆）蛋餅口味（選一）」→ 開頭就是品項「7 蛋餅+薯餅+雞塊 (4顆)」，拆成 品項＋「蛋餅口味」 */
  const nz = t => String(t || '').replace(/（/g, '(').replace(/）/g, ')').replace(/＋/g, '+').replace(/\s+/g, '').replace(/^(?:[A-Za-z]?\d+|[A-Z])(?:號餐|號|[.、．\-－])?/, '');
  gs.forEach(g => { if (g.owner || items.some(r => normCat(r.c) === normCat(g.label))) return; const L = nz(g.label); let best = null, bk = '';
    items.forEach(r => { const k = nz(String(r.n).replace(SZ, '')); if (k.length >= 3 && k.length > bk.length && L.startsWith(k) && L.length > k.length) { best = r; bk = k; } });
    if (!best) return; const rest = L.slice(bk.length).replace(/^\([^()]*\)/, '').replace(/^[・·‧．\-－:：]/, '').trim(); if (rest.length < 1) return; g.owner = String(best.n).replace(SZ, '').trim(); g.label = rest; });
  /* 群組屬於好幾個品項（「滷肉飯/雞滷飯・荷包蛋（選一）」）：每個品項各給一份 */
  for (let k = gs.length - 1; k >= 0; k--) { const g = gs[k]; if (!g.owner || !/[\/／、]/.test(g.owner) || items.some(r => ownerIs(r.n, g.owner) || normCat(r.c) === normCat(g.owner))) continue;
    const parts = g.owner.split(/\s*[\/／、]\s*/).filter(Boolean); if (parts.length < 2 || !parts.every(o => items.some(r => ownerIs(r.n, o)))) continue;
    gs.splice(k, 1, ...parts.map(o => Object.assign({}, g, {owner: o}))); }
  gs.forEach(g => { if (!g.owner || items.some(r => normCat(r.c) === normCat(g.owner))) return; const it = items.find(r => ownerIs(r.n, g.owner)); if (it) g.ownerCat = normCat(it.c); });
  return gs; }
const ownsGroup = (c, g) => !!g.owner && (g.ownerCat ? normCat(c) === g.ownerCat : g.owner === c || String(c).includes(g.owner) || g.owner.includes(String(c).replace(/(系列|類|區)$/, '')));
/* 選項群組是不是專屬某一個品項：標題裡有品名（「拿鐵咖啡溫度」「厚厚好食口味」）就只屬於那個品項 */
const lcsStr = (a, b) => { let best = ''; for (let i = 0; i < a.length; i++) for (let j = i + best.length + 1; j <= a.length; j++) { const t = a.slice(i, j); if (b.includes(t)) best = t; else break; } return best; };
function groupItem(g, names) { let best = ''; names.forEach(n => { n = String(n || ''); if (n.length >= 2 && g.label.includes(n) && n.length > best.length) best = n; }); if (best) return best;
  /* 標題只寫了品名的一部分（「厚片抹醬」→ 吐司厚片、「鐵板麵醬料」→ 鐵板麵加蛋）：只有一個品項最像、而且像得夠多才算 */
  const sc = names.map(n => ({n: String(n || ''), k: lcsStr(g.label, String(n || '')).length})).sort((a, b) => b.k - a.k);
  return sc[0] && sc[0].k >= 2 && (!sc[1] || sc[1].k < sc[0].k) && sc[0].k * 2 >= g.label.length ? sc[0].n : ''; }
const shortLabel = (g, item) => (item ? g.label.replace(item, '').replace(/^[・\s的:：\-]+/, '').trim() : g.label) || g.label;
/* 某個品項可以選的群組：系列共用的＋專屬這個品項的（別的品項專屬的不算） */
const colLike = g => !g.multi && g.L.length <= 3 && !/溫度|冰|熱|甜|糖/.test(g.label);
/* 品項自己有一組勾選選項（例如涼麵的 原味／辣味）時，整區共用的勾選選項（麵量加大）就不套用到它，和菜單表格一致 */
function groupsFor(c, name, names, ogs) { const L = groupsFor0(c, name, names, ogs), own = L.filter(g => colLike(g) && g.owner && ownerIs(name, g.owner));
  return own.length ? L.filter(g => own.includes(g) || !(colLike(g) && ownsGroup(c, g) && !ownerIs(name, g.owner))) : L; }
function groupsFor0(c, name, names, ogs) { return ogs.filter(g => { if ((g.excl || []).some(x => name === x || name.includes(x) || x.includes(name))) return false; if (g.ownerCat) return normCat(c) === g.ownerCat && ownerIs(name, g.owner);   /* 專屬某個品項（例如 5 雙人臻寶炸雞餐 的灑粉 4選3）：只給那個品項 */
    if (g.owner && ownerIs(name, g.owner)) return true; const gi = groupItem(g, names); return ownsGroup(c, g) ? !gi || gi === name : !g.owner && !!gi && gi === name; })
  .map(g => Object.assign({}, g, {label: shortLabel(g, groupItem(g, names))})); }
/* 冰／熱：「拿鐵咖啡 (熱)」、尺寸「12oz冰」→ 同一品項，溫度另外列成選項 */
const TEMP_RE = /^(熱|冰|溫|常溫|去冰|少冰|熱飲|冰飲)$/;
function splitTemp(n, z) { let t = ''; n = String(n).replace(/\s*[（(]\s*(熱|冰|溫|常溫|熱飲|冰飲)\s*[)）]/, (a, b) => { t = b.replace('飲', ''); return ''; });
  if (z && /^(.+?)\s*(冰|熱)$|^(冰|熱)\s*(.+)$/.test(z) && !TEMP_RE.test(z)) { const m = z.match(/^(.+?)\s*(冰|熱)$/) || z.match(/^(冰|熱)\s*(.+)$/); if (m[2] === '冰' || m[2] === '熱') { t = t || m[2]; z = m[1]; } else { t = t || m[1]; z = m[2]; } }
  if (z && TEMP_RE.test(z)) { t = t || z.replace('飲', ''); z = ''; }
  return {n: n.trim(), z, t}; }
/* 每個分類裡哪些括號標籤要「分欄」：
   - 尺寸（S/M/L、大中小、杯／碗／份…）：這個分類至少 2 個品項有尺寸才分欄（只有玉米濃湯分小／大 → 寫成 玉米濃湯 (小)、玉米濃湯 (大) 各一行）
   - 其他標籤（酥皮／特酥、法式麵包／可頌…）：至少 2 個品項都有、而且都有 2 種以上才分欄
   - 其餘（南投意麵 乾／湯、厚牛堡 4 OZ…）留在品名裡，各自一行 */
const PRICE_PAREN = /\s*[（(][+＋]?[$＄]?[+＋]?\d+元?[)）]\s*$/;
/* 品名最後的括號標籤：尺寸，或「法式麵包／可頌」「酥皮」這類版本（價格、說明文字不算） */
function rawLabel(n) { const m = String(n || '').match(SZ); if (!m) return ''; const z = m[1].trim(); return !z || PRICE_PAREN.test('(' + z + ')') || /售完|限定|推薦|新品|招牌|必點|附|含|送|擇一|任選|\//.test(z) ? '' : z; }
function labelOf(n) { const z0 = szOf(n) || rawLabel(n), b0 = z0 ? String(n).replace(SZ, '').trim() : String(n || '').replace(PRICE_PAREN, ''); return splitTemp(b0, z0); }
function colLabels(L) { const info = {}; L.forEach(r => { const T = labelOf(r.n), B = info[r.c] = info[r.c] || {}; (B[T.n] = B[T.n] || new Set()).add(T.z || ''); });
  const cache = {}, otherCols = {};
  const nonSize = (c, z) => { const B = info[c] || {}; return Object.keys(B).filter(b => B[b].has(z) && B[b].size >= 2).length >= 2; };
  const hasNonSizeCol = c => { if (c in otherCols) return otherCols[c]; const B = info[c] || {}, zs = new Set(); Object.values(B).forEach(S => S.forEach(z => { if (z && !isSizeWord(z, true)) zs.add(z); })); return otherCols[c] = [...zs].some(z => nonSize(c, z)); };
  return (c, z) => { if (!z) return false; const key = c + '|' + z; if (key in cache) return cache[key]; const B = info[c] || {}, bases = Object.keys(B);
    let r; if (isSizeWord(z, true)) r = bases.filter(b => [...B[b]].some(x => x && isSizeWord(x, B[b].size > 1))).length >= 2 || (hasNonSizeCol(c) && bases.some(b => B[b].has(z)));
    else r = nonSize(c, z);
    return cache[key] = r; }; }
/* 點餐時的完整品名：蛋餅系列的「哈辣雞腿」→「哈辣雞腿蛋餅」（品名本來就有就不重複） */
const FOOD_NOUN = /(蛋餅|漢堡|吐司|厚片|薄片|鐵板麵|義大利麵|炒飯|炒麵|燴飯|拉麵|捲餅|燒餅|三明治|潛艇堡|總匯|貝果|可頌|鬆餅|帕尼尼|咖哩飯|丼飯|飯糰|河粉|燉飯|披薩|鍋燒|水餃|煎餃|湯包)/;
const DISH_END = /(飯|麵|麵線|米粉|冬粉|粄條|河粉|粥|湯|羹|餃|餅|堡|捲|鍋|糕|包|吐司|厚片|丼|三明治|貝果|可頌|燒賣|布丁|沙拉|茶|咖啡|拿鐵|汁|可樂)$/;
function fullName(c, n) { const core = String(c || '').replace(/[（(].*?[)）]/g, '').replace(/(系列|類|區|專區)$/, ''), m = core.match(FOOD_NOUN); if (!m || /[\/／、]/.test(core)) return n;
  const w = m[1], b = String(n), pm = b.match(/^(.*?)(\s*(?:[（(][^()（）]*[)）]\s*)+)$/), head = pm ? pm[1] : b, tail = pm ? pm[2] : '';
  /* 品名本身已經是完整的餐點（炒飯、咖哩飯、蘿蔔糕、法式吐司…）：分類只是區塊標題（例如「輕食丼飯」），不要再接上去變成「炒飯丼飯」 */
  if (DISH_END.test(head.replace(/\s+/g, ''))) return b;
  return head.includes(w) || (/堡$/.test(w) && head.endsWith('堡')) ? b : head + w + tail; }
const baseName = n => szOf(n) ? n.replace(SZ, '').trim() : String(n || '').trim();
const REGIONS = ['北部', '中部', '南部', '東部', '離島'];
/* 菜單上的地區文字 → 北部／中部／南部／東部／離島（「澎湖、金門」→ 離島；百貨專櫃這類對不到的回傳空字串） */
const RG_MAP = [['離島', /離島|澎湖|金門|馬祖|連江|小琉球|琉球|綠島|蘭嶼|外島/], ['東部', /東部|東區|花蓮|台東|臺東|宜蘭/], ['北部', /北部|北區|台北|臺北|新北|基隆|桃園|新竹/], ['中部', /中部|中區|苗栗|台中|臺中|彰化|南投|雲林/], ['南部', /南部|南區|嘉義|台南|臺南|高雄|屏東/]];
const normRegion = s => { s = String(s || ''); for (const [r, re] of RG_MAP) if (re.test(s)) return r; return ''; };
/* 使用者自訂的區域順序（可拖曳） */
const rgSorted = L => { const o = (S.rgOrd || []).concat(REGIONS.filter(r => !(S.rgOrd || []).includes(r))); return L.slice().sort((a, b) => { const i = o.indexOf(a), j = o.indexOf(b); return (i < 0 ? 99 : i) - (j < 0 ? 99 : j); }); };
/* 一張圖片裡 AI 標出好幾個地區時：只留下這個版本所屬地區那一份，其他（例如百貨專櫃版）不要 */
function pickRegionRows(rows, A) {
  const labs = []; rows.forEach(r => { if (r.g && !labs.includes(r.g)) labs.push(r.g); });
  if (!labs.length) { if (A) rows.forEach(r => { r.g = A; }); return {rows, dropped: []}; }
  if (A) { const ch = labs.find(l => l === A || normRegion(l) === A) || labs[0]; return {rows: rows.filter(r => !r.g || r.g === ch).map(r => Object.assign(r, {g: A})), dropped: labs.filter(l => l !== ch)}; }
  const win = {}; labs.forEach(l => { const n = normRegion(l); if (n && !win[n]) win[n] = l; }); const first = Object.keys(win)[0];
  if (!first) { const ch = labs[0]; return {rows: rows.filter(r => !r.g || r.g === ch).map(r => { delete r.g; return r; }), dropped: labs.slice(1)}; }
  const keep = new Set(Object.values(win));
  return {rows: rows.filter(r => !r.g || keep.has(r.g)).map(r => Object.assign(r, {g: r.g ? normRegion(r.g) : first})), dropped: labs.filter(l => !keep.has(l))};
}
/* 舊資料：把 AI 自己取的地區名稱整理成五區，同一區重複的版本只留一份 */
function fixRegions(menu) {
  const raw = []; (menu || []).forEach(r => { if (r.g && !raw.includes(r.g)) raw.push(r.g); }); if (raw.every(g => REGIONS.includes(g))) return menu;
  const win = {}; raw.forEach(l => { const n = normRegion(l); if (n && (!win[n] || l === n)) win[n] = l; }); const any = Object.keys(win).length;
  return menu.filter(r => { if (!r.g) return true; const n = normRegion(r.g); return n ? win[n] === r.g : !any; }).map(r => { if (r.g && normRegion(r.g)) r.g = normRegion(r.g); return r; });
}
const MT = {品項: 'item', 選項: 'opt', 加購: 'add', 說明: 'note', 備註: 'note', item: 'item', opt: 'opt', add: 'add', note: 'note'};
const normCat = c => String(c || '').replace(/\s+/g, '').replace(/[:：]+$/, '').replace(/\(/g, '（').replace(/\)/g, '）') || '其他';
function parseMenu(t) {
  const out = []; String(t || '').split(/\r?\n/).forEach(l => { l = l.replace(/^[\s>*\-•`]+/, '').trim(); if (!l || /^```/.test(l) || /^[\s|｜:：\-—]+$/.test(l)) return;
    l = l.replace(/^[|｜]\s*/, '').replace(/\s*[|｜]$/, '');   /* Claude 有時會寫成 markdown 表格：| 品項 | 分類 | … | */
    let f = l.split(/\s*[|｜]\s*/); if (f.length < 2 || f[0] === '店資訊') return; let ty = 'item';
    if (MT[f[0]]) { ty = MT[f[0]]; f = f.slice(1); } else if (/^(類型|type)$/i.test(f[0])) return;
    let rg = ''; if (f.length >= 4 && /^[\d$＄.,\-—–/／\s]*$/.test(f[f.length - 2]) && !/^[\d$＄.,\-—–/／\s]*$/.test(f[f.length - 1]) && f[f.length - 1].length <= 12) { rg = f[f.length - 1].trim(); f = f.slice(0, -1); }
    if (ty === 'note') { if (f.length >= 2) out.push({t: 'note', c: normCat(f[0]), n: f.slice(1).join(' ').trim(), p: ''}); return; }
    let c, n, pr; if (f.length >= 3) { c = f[0]; n = f.slice(1, f.length - 1).join(' '); pr = f[f.length - 1]; } else if (f.length === 2) { if (ty === 'opt') { c = f[0]; n = f[1]; pr = ''; } else { c = '其他'; n = f[0]; pr = f[1]; } } else return;
    if (/^(分類|類別|category)$/i.test(c) && /^(品名|名稱|name)$/i.test(n)) return; n = (n || '').trim(); if (!n) return;
    c = normCat(c); if (ty === 'item' && /^(加購|加價|加點|單點加購)/.test(c)) ty = 'add';
    const pp = ty === 'opt' && !/\d/.test(pr || '') ? '' : normPrice(pr); if (/^[-—–/／xX✕]+$/.test(pp)) return;
    const nm = n.match(SZ); if (nm && /^[+＋]?[$＄]?[+＋]?\d+元?$/.test(nm[1].trim())) n = n.replace(SZ, '').trim();   /* 「波霸 (10)」這種是價格不是尺寸 */
    const row = {t: ty, c, n, p: pp}; if (rg) row.g = rg.replace(/\s+/g, ''); out.push(row); });
  /* 「瓶」「M」這類沒有價格的尺寸：同一品項有其他尺寸有價格時就不要列出來 */
  const priced = new Set(out.filter(r => r.p && szOf(r.n)).map(r => r.c + '|' + baseName(r.n)));
  return groupMenu(menuSlash(out.filter(r => r.p || !szOf(r.n) || !priced.has(r.c + '|' + baseName(r.n)))));
}
/* 「玉露奶青/桂花奶青」同一行兩個品名：拆成兩個品項（括號裡的斜線是口味，不拆） */
const SL_TAIL = /(便當|飯|麵|湯|堡|餅|捲|鍋|丼|吐司|三明治|奶茶|綠茶|紅茶|青茶|拿鐵)$/;
/* 「嫩仙草凍禮盒/12入」斜線後面是數量：不是兩個品項，是「一盒 12 入」→ 改成「嫩仙草凍禮盒 12入」（不顯示斜線） */
const SL_QTY = /^\d+\s*(入|顆|個|片|盒|包|份|杯|罐|瓶|支|隻|條|塊|粒|捲|串|人份|斤|兩|g|克|公克|ml|cc|oz)(?![A-Za-z])/i;
function slashQty(n) { const m = String(n || '').match(SZ), base = m ? n.slice(0, n.length - m[0].length).trim() : String(n || '').trim(), tail = m ? m[0] : '';
  const P = base.split(/\s*[\/／]\s*/); if (P.length < 2 || !P.slice(1).every(x => SL_QTY.test(x)) || !P[0]) return null; return P.join(' ') + tail; }
function slashParts(n) { if (slashQty(n)) return null; const m = String(n || '').match(SZ), base = m ? n.slice(0, n.length - m[0].length).trim() : String(n || '').trim(), tail = m ? m[0] : '';
  let depth = 0, cur = '', P = []; for (const ch of base) { if ('(（['.includes(ch)) depth++; else if (')）]'.includes(ch)) depth = Math.max(0, depth - 1); if (!depth && (ch === '/' || ch === '／')) { P.push(cur.trim()); cur = ''; } else cur += ch; } P.push(cur.trim());
  if (P.length < 2 || P.some(x => x.length < 2 || /^[\d.+$＄]+$/.test(x) || /^[A-Za-z]{1,3}$/.test(x))) return null;
  const lt = P[P.length - 1].match(SL_TAIL); if (lt && P.slice(0, -1).every(x => !SL_TAIL.test(x) && x.length <= P[P.length - 1].length - 2)) P = P.map((x, i) => i < P.length - 1 ? x + lt[1] : x);
  return P.map(x => x + tail); }
function menuSlash(rows) { const out = []; (rows || []).forEach(r => { const q = (r.t || 'item') === 'item' ? slashQty(r.n) : null; if (q) { out.push(Object.assign({}, r, {n: q})); return; } const P = (r.t || 'item') === 'item' ? slashParts(r.n) : null; if (P) P.forEach(n => out.push(Object.assign({}, r, {n}))); else out.push(r); }); return out; }
/* v4.02：以前把「嫩仙草凍禮盒/12入」拆成「嫩仙草凍禮盒」和「12入」兩個品項 → 併回「嫩仙草凍禮盒 12入」 */
function menuQtyFix() { if (DB.scfg.qtyFix403 || !(DB.places || []).length) return 0; let n = 0;
  (DB.places || []).forEach(p => { const M = p.menu || []; let ch = 0;
    for (let i = M.length - 1; i > 0; i--) { const b = M[i], a = M[i - 1]; if ((b.t || 'item') !== 'item' || (a.t || 'item') !== 'item' || a.c !== b.c || String(a.p) !== String(b.p)) continue;
      const bm = b.n.match(SZ), bb = bm ? b.n.slice(0, b.n.length - bm[0].length).trim() : b.n.trim(); if (!SL_QTY.test(bb) || bb.replace(SL_QTY, '').trim()) continue;
      const am = a.n.match(SZ), ab = am ? a.n.slice(0, a.n.length - am[0].length).trim() : a.n.trim(), tail = am ? am[0] : bm ? bm[0] : '';
      a.n = ab + ' ' + bb + tail; M.splice(i, 1); ch++; }
    const Q = M.map(r => (r.t || 'item') === 'item' ? slashQty(r.n) : null); Q.forEach((q, i) => { if (q) { M[i].n = q; ch++; } });
    if (ch) { savePlace(p); n++; } });
  DB.scfg.qtyFix403 = 1; saveScfg(); return n; }
/* 舊的菜單表格也拆一次 */
function menuSlashFix() { if (DB.scfg.slash54) return; let n = 0; (DB.places || []).forEach(p => { if (!(p.menu || []).length) return; const L = menuSlash(p.menu); if (L.length !== p.menu.length) { p.menu = groupMenu(L); savePlace(p); n++; } }); DB.scfg.slash54 = 1; saveScfg(); return n; }
/* 把同一個分類的品項排在一起（照第一次出現的順序），品項 → 選項 → 加購 */
function groupMenu(rows) {
  const out = [], gs = []; (rows || []).forEach(r => { const g = r.g || ''; if (!gs.includes(g)) gs.push(g); });
  gs.forEach(g => ['item', 'opt', 'add', 'note'].forEach(t => { const cats = [], by = {};
    (rows || []).forEach(r => { if ((r.g || '') !== g || (r.t || 'item') !== t) return; const c = normCat(r.c); if (!by[c]) { by[c] = []; cats.push(c); } by[c].push(Object.assign({}, r, {c, t})); });
    cats.forEach(c => out.push(...by[c])); }));
  return out;
}
const RECIPE_PROMPT = '這是食譜的圖片（可能有多張，是同一道食譜）。請整理成 JSON：title（食譜名稱）、servings（份數，例如「一人份」，沒有就空字串）、ingredients（食材陣列，每筆有 name 食材、amount 數量）、steps（製作步驟陣列，每個步驟一個字串，不要包含編號）、note（其他備註，沒有就空字串）。文字一律照圖片上的原文，不可遺漏或自行編造。';
const RECIPE_SCHEMA = {type: 'OBJECT', properties: {title: {type: 'STRING'}, servings: {type: 'STRING'}, ingredients: {type: 'ARRAY', items: {type: 'OBJECT', properties: {name: {type: 'STRING'}, amount: {type: 'STRING'}}, required: ['name', 'amount']}}, steps: {type: 'ARRAY', items: {type: 'STRING'}}, note: {type: 'STRING'}}, required: ['title', 'ingredients', 'steps']};
const imgPart = async blob => ({inline_data: {mime_type: blob.type || 'image/jpeg', data: await blobB64(blob)}});
function needAiKey() { ask('AI 圖片辨識需要先設定免費的 Gemini 金鑰。\n要看圖文教學嗎？（大約 1 分鐘）', '看教學').then(y => { if (y) openTutorial('ai'); }); }
const normPrice = s => { s = String(s == null ? '' : s).trim(); const m = s.replace(/[,，\s]/g, '').match(/^\$?(?:NT\$?)?(\d+(?:\.\d+)?)元?$/i); return m ? m[1] : s; };
/* 今天大約還能辨識幾次（顯示用） */
function aiLeftText() { const m = S.aiM; if (!m || !S.aikey) return ''; const L = [m.lite, m.flash].filter(Boolean); if (!L.length) return '';
  return '今天大約還能辨識：' + L.map(x => `${aiShort(x)} ${AIQ.blocked(x) ? 0 : AIQ.left(x)} 次`).join('、'); }

/* ---------- AI 工作在背景執行：不擋畫面，完成後自動帶入表格 ---------- */
const AIJ = {jobs: {},
  set(id, j) { if (j) this.jobs[id] = j; else delete this.jobs[id]; this.pill(); document.dispatchEvent(new CustomEvent('fm:job', {detail: id})); },
  msg(id, m) { if (this.jobs[id]) { this.jobs[id].msg = m; this.pill(); document.dispatchEvent(new CustomEvent('fm:job', {detail: id})); } },
  pill() { let e = $('#aiPill'); const ids = Object.keys(this.jobs); if (!ids.length) { if (e) e.remove(); return; }
    if (!e) { e = el('<button id="aiPill" class="glass"></button>'); document.body.append(e); e.onclick = () => { const id = Object.keys(AIJ.jobs)[0]; if (id && !sheets.length) openPlace(id, true); }; }
    const p = DB.places.find(x => x.id === ids[0]); e.innerHTML = `<span class="spin"></span><span>${esc((p ? p.name : '') + '：' + (this.jobs[ids[0]].msg || 'AI 處理中…'))}${ids.length > 1 ? '（另有 ' + (ids.length - 1) + ' 個）' : ''}</span>`; }
};

/* ---------- 店家的電話・Instagram・Facebook・LINE・網站 ---------- */
/* 網址分類：instagram.com → ig、facebook.com／fb.me → fb、line.me／lin.ee → line，其他 http 網址 → web */
function socKind(u) { u = String(u || '').trim(); if (!/^https?:\/\//i.test(u)) return '';
  if (/instagram\.com\//i.test(u)) return /instagram\.com\/(p|reel|reels|explore|accounts|stories|tv)\b/i.test(u) ? '' : 'ig';
  if (/(facebook\.com|fb\.com|fb\.me|m\.facebook\.com)\//i.test(u)) return /facebook\.com\/(sharer|share\.php|login|policies|help|privacy|dialog|plugins|watch|groups|events|hashtag|search)\b/i.test(u) ? '' : 'fb';
  if (/(line\.me|lin\.ee|page\.line\.me)\//i.test(u)) return 'line';
  if (/google\.|goo\.gl|youtube\.|youtu\.be|tiktok\.|threads\.net/i.test(u)) return ''; return 'web'; }
/* 從一串網址整理出 {ig, fb, line, web}（每種只留第一個） */
function socFrom(urls) { const o = {}; (urls || []).forEach(u => { const k = socKind(u); if (k && !o[k]) o[k] = u.split('#')[0].replace(/\?(igsh|utm_|fbclid|ref)[^#]*$/i, ''); }); return o; }
/* 文字上的 IG 帳號（@xxx）、FB 名稱 → 可以開的網址 */
const igUrl = v => { v = String(v || '').trim(); if (!v) return ''; if (/^https?:/i.test(v)) return v; const h = v.replace(/^@/, '').replace(/^instagram[:：]?\s*/i, '').replace(/\s+/g, ''); return /^[\w.]{2,30}$/.test(h) ? 'https://www.instagram.com/' + h : ''; };
const fbUrl = v => { v = String(v || '').trim(); if (!v) return ''; if (/^https?:/i.test(v)) return v; return 'https://www.facebook.com/search/top?q=' + encodeURIComponent(v.replace(/^@/, '')); };
const lineUrl = v => { v = String(v || '').trim(); if (!v) return ''; if (/^https?:/i.test(v)) return v; const h = v.replace(/^@?/, '@').replace(/\s+/g, ''); return 'https://line.me/R/ti/p/' + encodeURIComponent(h); };
const SOC_N = {phone: '電話', ig: 'Instagram', fb: 'Facebook', line: 'LINE', web: '網站'};
/* 只補空白的欄位，回傳補了哪些 */
function placeInfoApply(p, info) { const add = []; Object.keys(SOC_N).forEach(k => { const v = info && info[k]; if (v && !p[k]) { p[k] = v; add.push(SOC_N[k]); } }); return add; }
/* AI 讀菜單時另外寫的「店資訊|電話|…」 */
function menuInfo(t) { const o = {}; String(t || '').split(/\r?\n/).forEach(l => { const f = l.replace(/^[\s>*\-•`|｜]+/, '').split(/\s*[|｜]\s*/); if (f[0] !== '店資訊' || f.length < 3) return; const k = f[1].toUpperCase(), v = f.slice(2).join('|').trim(); if (!v || /^(無|沒有|-|—)$/.test(v)) return;
    if (/電話|PHONE|TEL|專線/.test(k)) { if (!o.phone && /\d{6,}/.test(v.replace(/\D/g, ''))) o.phone = v.replace(/[^\d\-+()# ]/g, '').trim(); }
    else if (/IG|INSTAGRAM/.test(k)) { if (!o.ig) o.ig = igUrl(v); } else if (/FB|FACEBOOK|臉書/.test(k)) { if (!o.fb) o.fb = fbUrl(v); } else if (/LINE/.test(k)) { if (!o.line) o.line = lineUrl(v); } else if (/網站|WEB|官網/.test(k) && /^https?:/i.test(v)) { if (!o.web) o.web = v; } });
  return o; }
/* 菜單圖片上的 QR code（臉書、LINE、IG）：整張找不到就分區找，找到一個塗白再找下一個 */
async function qrLinks(blob) { const out = [];
  try { const bm = await createImageBitmap(blob);
    /* 手機內建的條碼辨識（比較會讀小張、有 logo 的 QR） */
    if ('BarcodeDetector' in window) { try { const L = await new BarcodeDetector({formats: ['qr_code']}).detect(bm); L.forEach(c => { if (c.rawValue && !out.includes(c.rawValue)) out.push(c.rawValue); }); } catch (e) {} }
    if (out.length || typeof jsQR !== 'function') { bm.close && bm.close(); return out; }
    /* jsQR：整張先找一次，再用小窗格放大掃（菜單角落的小 QR 要放大才讀得到），讀到的塗白避免重複 */
    const sc0 = Math.min(1, 2000 / Math.max(bm.width, bm.height)), W = Math.round(bm.width * sc0), H = Math.round(bm.height * sc0), src = document.createElement('canvas'); src.width = W; src.height = H;
    const g = src.getContext('2d', {willReadFrequently: true}); g.drawImage(bm, 0, 0, W, H); bm.close && bm.close();
    const tryAt = (x, y, w, h, z) => { const cv = document.createElement('canvas'); cv.width = Math.round(w * z); cv.height = Math.round(h * z); const c2 = cv.getContext('2d', {willReadFrequently: true}); c2.imageSmoothingEnabled = true; c2.drawImage(src, x, y, w, h, 0, 0, cv.width, cv.height);
      const d = c2.getImageData(0, 0, cv.width, cv.height), c = jsQR(d.data, cv.width, cv.height, {inversionAttempts: 'attemptBoth'}); if (!c || !c.data) return false;
      if (!out.includes(c.data)) out.push(c.data); g.fillStyle = '#fff'; g.fillRect(x, y, w, h); return true; };
    tryAt(0, 0, W, H, 1);
    /* 先算每個小格子的「黑白交錯程度」，QR 很密集；只放大掃交錯最多的格子，省時間 */
    const gd = g.getImageData(0, 0, W, H).data, lum = i => gd[i] * .3 + gd[i + 1] * .59 + gd[i + 2] * .11;
    const busyAt = (x, y, w, h) => { let t = 0, n = 0; const sy = Math.max(1, Math.floor(h / 24)); for (let yy = y; yy < y + h; yy += sy) { let prev = -1; for (let xx = x; xx < x + w; xx += 2) { const v = lum((yy * W + xx) * 4); if (prev >= 0 && Math.abs(v - prev) > 45) t++; prev = v; n++; } } return t / (n || 1); };
    const M = Math.max(W, H), C = [];
    for (const f of [.09, .14, .2]) { const s = Math.round(M * f), st = Math.round(s / 2); for (let y = 0; y < H; y += st) for (let x = 0; x < W; x += st) { const xx = Math.max(0, Math.min(x, W - s)), yy = Math.max(0, Math.min(y, H - s)), w = Math.min(s, W), h = Math.min(s, H); C.push({x: xx, y: yy, w, h, z: Math.max(1, 380 / s), b: busyAt(xx, yy, w, h)}); } }
    C.sort((a, b) => b.b - a.b); let k = 0;
    for (const c of C.slice(0, 60)) { if (out.length >= 6 || c.b < .05) break; tryAt(c.x, c.y, c.w, c.h, c.z); if (++k % 5 === 0) await sleep(0); }
  } catch (e) {}
  return out; }
/* 店家頁「社群・網站」：選要開 Instagram、Facebook、LINE 還是網站 */
function socialSheet(p, onChange) {
  const sh = sheet({title: '📱 社群・網站・' + p.name});
  const draw = () => { const R = [['ig', '📸', 'Instagram'], ['fb', '📘', 'Facebook'], ['line', '💬', 'LINE'], ['web', '🌐', '網站']].filter(([k]) => p[k]);
    sh.body.innerHTML = `<div class="setC">${R.map(([k, i, n]) => `<button class="setR" data-k="${k}" style="width:100%;text-align:left"><span style="font-size:1.4rem">${i}</span><span class="t"><b>${n}</b><small>${esc(String(p[k]).replace(/^https?:\/\/(www\.)?/, '').slice(0, 60))}</small></span><span class="muted">↗</span></button>`).join('') || '<div class="empty">還沒有社群或網站</div>'}</div>
      <button class="btn block" data-a="edit" style="margin-top:.7rem">✎ 編輯社群・網站</button>`; };
  draw();
  sh.body.onclick = async e => { const b = e.target.closest('[data-k],[data-a]'); if (!b) return; buzz(10); if (b.dataset.k) { openUrl(p[b.dataset.k]); return; }
    if (await socialEdit(p)) { draw(); onChange && onChange(); } };
}
function socialEdit(p) { return new Promise(res => { let ok = false;
  const sh = sheet({title: '✎ 電話・社群・網站', foot: '<button class="btn pri block" data-a="ok">儲存</button>', onClose() { res(ok); }});
  sh.body.innerHTML = [['phone', '電話', '例如 0989-889-711', 'tel'], ['ig', 'Instagram', '網址或 @帳號', 'url'], ['fb', 'Facebook', '網址或粉絲專頁名稱', 'url'], ['line', 'LINE', '網址或 @帳號', 'url'], ['web', '網站', 'https://…', 'url']].map(([k, n, ph, im]) => `<div class="field"><label>${n}</label><input data-k="${k}" value="${esc(p[k] || '')}" placeholder="${ph}" inputmode="${im}" autocomplete="off"></div>`).join('');
  sh.foot.onclick = async e => { if (!e.target.closest('[data-a="ok"]')) return; buzz(15); $$('input[data-k]', sh.body).forEach(i => { const k = i.dataset.k, v = i.value.trim(); p[k] = !v ? '' : k === 'ig' ? igUrl(v) || v : k === 'fb' ? fbUrl(v) : k === 'line' ? lineUrl(v) : v; if (!p[k]) delete p[k]; });
    await savePlace(p); ok = true; sh.close(); toast('✅ 已儲存'); }; }); }
/* ---------- 設定：檢查所有店家網路資訊（電話、網站、Instagram、Facebook），只補沒有的 ---------- */
function netInfoCheck() {
  const L = DB.places.filter(p => hasMenu(p) || isTruck(p)), need = p => !p.phone || !p.ig || !p.fb, canWeb = IS_APP && NB.pageRead;
  let running = false, stop = false; const found = {}, st = {};
  const sh = sheet({title: '🌐 檢查所有店家網路資訊', full: true, foot: '<div class="grow ordTot" id="niT"></div><button class="btn pri" data-a="go" style="flex:0 0 auto">開始檢查</button>', onClose() { stop = true; }});
  const draw = () => { const todo = L.filter(need), anyF = Object.keys(found).length;
    sh.body.innerHTML = `<div class="small muted" style="margin-bottom:.7rem">幫每間店找電話、網站、Instagram、Facebook。已經有的不會動，只補沒有的；找到的結果會先列出來，勾選後才帶入。${S.gkey ? '' : '<br>⚠️ 沒有 Google Maps 金鑰，電話和網站找不到。'}${canWeb ? '' : '<br>⚠️ Instagram、Facebook 要在 App 裡才能在背景搜尋。'}</div>
      <div class="niSum card"><span><b>${L.length}</b><small>間店</small></span><span><b>${todo.length}</b><small>缺資料</small></span><span><b>${anyF}</b><small>找到新資料</small></span></div>
      ${L.map(p => { const f = found[p.id], s = st[p.id];
        return `<div class="niR ${f ? 'has' : ''}" data-id="${p.id}"><div class="niH"><b class="grow">${esc(p.name)}</b><span class="niS">${s || (need(p) ? '缺 ' + ['phone', 'ig', 'fb'].filter(k => !p[k]).map(k => SOC_N[k]).join('、') : '✓ 齊全')}</span></div>
          ${f ? Object.keys(f).map(k => `<label class="niF"><input type="checkbox" data-k="${k}" ${f[k].on ? 'checked' : ''}><span class="grow"><b>${SOC_N[k]}</b><small>${esc(String(f[k].v).replace(/^https?:\/\/(www\.)?/, '').slice(0, 70))}</small></span></label>`).join('') : ''}</div>`; }).join('')}`;
    $('#niT', sh.foot).innerHTML = running ? '檢查中…' : anyF ? `找到 ${anyF} 間的新資料` : `${todo.length} 間缺資料`;
    $('[data-a="go"]', sh.foot).textContent = running ? '停止' : anyF ? '帶入勾選的' : '開始檢查'; };
  draw();
  sh.body.addEventListener('change', e => { const c = e.target.closest('input[data-k]'); if (!c) return; const id = c.closest('.niR').dataset.id; found[id][c.dataset.k].on = c.checked; buzz(8); });
  const webFind = async p => { const q = `${brandName(p.name)} ${(p.addr || '').replace(/^(台灣|臺灣)/, '').slice(0, 6)} instagram facebook`; let links = [];
    try { const pg = await readPage('https://www.google.com/search?hl=zh-TW&num=20&q=' + encodeURIComponent(q), true); links = pg.links.map(l => realUrl(l.h)); } catch (e) {}
    if (!links.some(socKind)) { try { const d = await readPage('https://html.duckduckgo.com/html/?kl=tw-tzh&q=' + encodeURIComponent(q)); links = links.concat(d.links.map(l => realUrl(l.h))); } catch (e) {} }
    const o = socFrom(links.filter(u => /instagram|facebook|fb\.|line\.me|lin\.ee/i.test(u))); return o; };
  const run = async () => { running = true; stop = false; draw(); let n = 0;
    for (const p of L.filter(need)) { if (stop) break; n++; st[p.id] = '🔍 搜尋中…'; draw(); const f = {}, put = (k, v) => { if (v && !p[k] && !f[k]) f[k] = {v, on: true}; };
      if (S.gkey && !isTruck(p) && (!p.phone || !p.web)) { try { const c = JSON.parse(JSON.stringify(p)); c.web = ''; c.phone = ''; await gFill(c); put('phone', c.phone); const k = socKind(c.web); if (k) put(k, c.web); } catch (e) {} }
      if (p.web) { const k = socKind(p.web); if (k && k !== 'web') put(k, p.web); }
      if (canWeb && (!p.ig || !p.fb) && !stop) { const o = await webFind(p); ['ig', 'fb', 'line'].forEach(k => put(k, o[k])); await sleep(1200); }
      if (Object.keys(f).length) found[p.id] = f; st[p.id] = Object.keys(f).length ? '✨ 找到 ' + Object.keys(f).map(k => SOC_N[k]).join('、') : '沒找到新的'; if (!sh.closed) draw(); }
    running = false; if (!sh.closed) { draw(); buzz(40); toast(`🌐 檢查完成：${Object.keys(found).length} 間找到新資料，勾選後按「帶入勾選的」`, 4500); } };
  sh.foot.onclick = async e => { if (!e.target.closest('[data-a="go"]')) return; buzz(12);
    if (running) { stop = true; return; }
    if (Object.keys(found).length) { let n = 0; for (const id of Object.keys(found)) { const p = DB.places.find(x => x.id === id); if (!p) continue; const info = {}; Object.keys(found[id]).forEach(k => { if (found[id][k].on) info[k] = found[id][k].v; }); if (placeInfoApply(p, info).length) { await savePlace(p); n++; } }
      Object.keys(found).forEach(k => delete found[k]); refreshAll(); toast(`✅ 已帶入 ${n} 間店的資料`); draw(); return; }
    if (!L.some(need)) { toast('每間店的資料都齊全了 👍'); return; }
    run(); };
}

/* ---------- 一鍵檢查所有菜單表格 ---------- */
function menuIssues(p) {
  const out = [], M = p.menu || [], A = albumsOf(p).filter(a => a.imgs.length); if (!A.length) return null;
  if (!M.length) return ['有菜單圖片但還沒辨識成表格'];
  const T = r => r.t || 'item', it = M.filter(r => T(r) === 'item' || T(r) === 'add');
  const noP = it.filter(r => r.p === '' || r.p == null), isCol = colLabels(it);
  /* 「法式麵包｜可頌」這種同價可選的空欄不算缺價格 */
  const realNoP = noP.filter(r => { const L = labelOf(r.n); return !(L.z && isCol(r.c, L.z) && it.some(y => y !== r && y.c === r.c && y.p && labelOf(y.n).n === L.n)); });
  if (realNoP.length) out.push(`${realNoP.length} 個品項沒有價格（例如「${realNoP[0].n}」）`);
  const cell = {}; it.forEach(r => { if (!r.p) return; const L = labelOf(r.n), k = [r.g || '', T(r), r.c, L.n, L.z || '', L.t || ''].join('|'); (cell[k] = cell[k] || new Set()).add(String(r.p)); });
  const dup = Object.keys(cell).filter(k => cell[k].size > 1); if (dup.length) out.push(`${dup.length} 個品項同一個尺寸有兩個以上的價格（例如「${dup[0].split('|')[3]}」）`);
  const junk = it.filter(r => /\d+\s*元|[$＄]\s*\d|^\d+$/.test(r.n)); if (junk.length) out.push(`${junk.length} 個品名裡混進了價格文字`);
  const cats = {}; it.forEach(r => { cats[r.c] = (cats[r.c] || 0) + 1; }); const tiny = Object.keys(cats).filter(c => cats[c] === 1).length; if (tiny >= 4) out.push(`${tiny} 個分類只有 1 個品項，分類可能切太碎`);
  const src = p.menuSrc || {}; if (src.partial) out.push('上次辨識時結果被截斷，可能不完整');
  if (src.kind === 'ai' && A[0].t > (src.t || 0) + 60000) out.push('有比表格更新的菜單圖片版本');
  return out;
}
/* 自動挑要辨識的圖：每個區域各取最新的版本 */
const autoAlbums = p => { const seen = new Set(), L = []; albumsOf(p).filter(a => a.imgs.length).forEach(a => { const g = a.rg || ''; if (!seen.has(g)) { seen.add(g); L.push(a); } }); return L; };
function openMenuCheck(tab) {
  const rows = DB.places.map(p => ({p, iss: menuIssues(p)})).filter(x => x.iss), bad = rows.filter(x => x.iss.length), ok = rows.filter(x => !x.iss.length), sel = new Set(bad.map(x => x.p.id));
  let model = 'flash', running = false, mode = tab || 'claude'; const sh = sheet({title: '🩺 檢查所有菜單表格', full: true, foot: '<div class="grow ordTot" id="mcT"></div><button class="btn pri" data-a="go" style="flex:0 0 auto">重新辨識</button>', onClose() { document.removeEventListener('fm:job', onJob); }});
  const isCl = p => /Claude/.test((p.menuSrc || {}).model || '');
  const onJob = () => { if (mode === 'claude' && !sh.closed) draw(); }; document.addEventListener('fm:job', onJob);
  /* Claude 建立進度：哪些菜單已經用 Claude 建立，還沒的可以一間一間補 */
  const drawCl = () => { const all = DB.places.filter(p => albumsOf(p).some(a => a.imgs.length)), done = all.filter(isCl), todo = all.filter(p => !isCl(p)), pct = all.length ? Math.round(done.length / all.length * 100) : 0;
    const row = (p, i) => { const m = p.menuSrc || {}; return `<div class="mcR clR"><div class="grow"><b>${esc(p.name)}</b><small>${(p.menu || []).length ? `目前表格：${m.model ? esc(aiShort(String(m.model).split('、')[0])) : '手動或舊版'}${m.t ? '・' + new Date(m.t).toLocaleDateString('zh-TW') : ''}・${(p.menu || []).length} 個品項` : '還沒有表格'}</small></div><button class="btn sm ${i === 0 ? 'pri' : ''}" data-cl="${p.id}">${i === 0 ? '🤖 下一間' : '🤖 辨識'}</button></div>`; };
    return `<div class="clProg"><div class="clPT"><b>Claude 建立進度</b><span>${done.length} / ${all.length} 間</span></div><div class="clBar"><i style="width:${pct}%"></i></div></div>${cqHtml()}
      ${todo.length ? `<div class="msH"><b class="grow">⏳ 還沒用 Claude 建立（${todo.length}）</b></div><div class="small muted" style="margin:-.2rem 0 .5rem">按「下一間」照順序補齊；辨識完回到這裡，清單會自動更新</div>${todo.map(row).join('')}` : '<div class="empty" style="padding:1rem">🎉 全部菜單都已經用 Claude 建立好了</div>'}
      ${done.length ? `<div class="msH" style="margin-top:1rem"><b class="grow">✅ 已用 Claude 建立（${done.length}）</b></div>${done.map(p => `<div class="mcR clR"><div class="grow"><b>${esc(p.name)}</b><small>${new Date((p.menuSrc || {}).t || 0).toLocaleDateString('zh-TW')}・${(p.menu || []).length} 個品項</small></div><button class="btn sm" data-cl="${p.id}">↻ 重新辨識</button></div>`).join('')}` : ''}`; };
  const gemQ = () => { const M = S.aiM || {}, L = [['Flash', M.flash || 'gemini-flash-latest'], ['Flash-Lite', M.lite || 'gemini-flash-lite-latest']];
    return `<div class="cqBox"><div class="cqT"><b>Gemini 免費額度（今天）</b></div><div class="gqG">${L.map(([n, m]) => { const left = AIQ.blocked(m) ? 0 : AIQ.left(m); return `<div class="${left < (n === 'Flash' ? 4 : 30) ? 'neg' : ''}"><b>${n}</b>已用 ${AIQ.used(m)} 次・剩約 ${left} 次</div>`; }).join('')}</div><small>依免費版每天約 20／500 次估算（只算這支手機送出的次數${Object.keys(AIQ.st.lim || {}).length ? '，已依 Google 回報的上限校正' : ''}），每天 ${AIQ.resetAt()} 重置。一張圖約用 1 次，失敗重試也會算。</small></div>`; };
  const item = x => { const m = x.p.menuSrc || {}; return `<label class="mcR"><input type="checkbox" data-id="${x.p.id}" ${sel.has(x.p.id) ? 'checked' : ''}><div class="grow"><b>${esc(x.p.name)}</b><small>${x.iss.length ? x.iss.map(esc).join('<br>') : '沒發現明顯問題'}${m.t ? `<br><span class="muted">上次辨識：${new Date(m.t).toLocaleDateString('zh-TW')}${m.model ? '・' + esc(aiShort(m.model.split('、')[0])) : ''}・${autoAlbums(x.p).length} 個版本 / ${autoAlbums(x.p).reduce((a, b) => a + b.imgs.length, 0)} 張圖</span>` : ''}</small></div><span class="mcS" id="mcs-${x.p.id}"></span></label>`; };
  const draw = () => { sh.foot.style.display = mode === 'claude' ? 'none' : ''; const tabs = `<div class="seg mcTabs"><button data-tab="claude" class="${mode === 'claude' ? 'on' : ''}">🤖 Claude 建立進度</button><button data-tab="gem" class="${mode === 'gem' ? 'on' : ''}">✨ Gemini 檢查</button></div>`;
    if (mode === 'claude') { sh.body.innerHTML = tabs + drawCl(); return; }
    sh.body.innerHTML = tabs + gemQ() + `<div class="small muted" style="margin-bottom:.7rem">程式會檢查每家店的表格有沒有常見的辨識錯誤。勾選的店家會用每個區域<b>最新的菜單圖片</b>重新辨識，並<b>直接取代</b>舊表格（圖片不會刪除）。</div>
      <div class="lbl">辨識模型</div><div class="tplRow" style="grid-template-columns:repeat(2,minmax(0,1fr))"><button data-m="flash" class="${model === 'flash' ? 'on' : ''}"><b>Flash</b><small>較準・每天約 20 次</small></button><button data-m="lite" class="${model === 'lite' ? 'on' : ''}"><b>Flash-Lite</b><small>較快・每天約 500 次</small></button></div>
      ${bad.length ? `<div class="msH"><b class="grow">⚠️ 可能有問題（${bad.length}）</b><button class="btn sm" data-a="all">全選</button><button class="btn sm" data-a="none">全不選</button></div>${bad.map(item).join('')}` : '<div class="empty" style="padding:1rem">🎉 沒有找到明顯有問題的菜單表格</div>'}
      ${ok.length ? `<div class="msH" style="margin-top:1rem"><b class="grow">✅ 沒發現問題（${ok.length}）</b></div><div class="small muted" style="margin:-.2rem 0 .5rem">也可以勾選，用最新規則重新辨識</div>${ok.map(item).join('')}` : ''}`;
    upd(); };
  const upd = () => { const n = sel.size, imgs = DB.places.filter(p => sel.has(p.id)).reduce((a, p) => a + autoAlbums(p).reduce((b, al) => b + al.imgs.length, 0), 0); $('#mcT', sh.foot).innerHTML = running ? '辨識中，可以關掉這個畫面…' : `勾選 ${n} 間・共 ${imgs} 張圖${model === 'flash' && imgs > 15 ? '<br><span style="color:var(--danger)">Flash 每天約 20 次，張數多建議用 Flash-Lite</span>' : ''}`; };
  draw();
  sh.body.addEventListener('change', e => { const c = e.target.closest('[data-id]'); if (!c) return; if (c.checked) sel.add(c.dataset.id); else sel.delete(c.dataset.id); upd(); });
  sh.body.addEventListener('click', e => { const t = e.target.closest('[data-tab],[data-cl],[data-a="cqLim"]'); if (t) { buzz(10);
      if (t.dataset.tab) { mode = t.dataset.tab; draw(); } else if (t.dataset.cl) { const p = DB.places.find(x => x.id === t.dataset.cl); if (p) claudeMenu(p); } else cqSetLim(draw); return; }
    const b = e.target.closest('[data-m],[data-a]'); if (!b || running) return; if (b.dataset.m) { model = b.dataset.m; draw(); } else if (b.dataset.a === 'all') { rows.forEach(x => { if (x.iss.length) sel.add(x.p.id); }); draw(); } else if (b.dataset.a === 'none') { bad.forEach(x => sel.delete(x.p.id)); draw(); } });
  sh.foot.addEventListener('click', async e => { if (!e.target.closest('[data-a="go"]') || running) return; if (!S.aikey) { needAiKey(); return; } const L = DB.places.filter(p => sel.has(p.id)); if (!L.length) { toast('請先勾選店家'); return; }
    if (!await ask(`要用 ${model === 'flash' ? 'Flash' : 'Flash-Lite'} 重新辨識這 ${L.length} 間店的菜單嗎？\n舊表格會被新的結果取代。`, '開始')) return;
    running = true; upd(); let ok2 = 0, fail = 0; toast(`開始在背景依序辨識 ${L.length} 間店`, 3000);
    for (const p of L) { const st = document.getElementById('mcs-' + p.id); if (st) st.textContent = '⏳'; const before = (p.menuSrc || {}).t;
      try { await aiMenu(p, model, autoAlbums(p), {auto: true}); } catch (er) {}
      const done = (p.menuSrc || {}).t !== before; done ? ok2++ : fail++; const st2 = document.getElementById('mcs-' + p.id); if (st2) st2.textContent = done ? '✅' : '❌'; }
    running = false; buzz(60); toast(`🩺 重新辨識完成：成功 ${ok2} 間${fail ? `、失敗 ${fail} 間（可到設定 → AI 執行紀錄看原因）` : ''}`, 6000); if (!sh.closed) { upd(); } refreshAll(); });
}
const menuDone = (p, msg) => { buzz(40); toast(msg, 4500); document.dispatchEvent(new CustomEvent('fm:job', {detail: p.id})); refreshAll(); };

/* 有分區域（北部／中部／南部…）的菜單：先選要辨識哪些版本，每個區域各自一份表格 */
function pickAlbums(p, prefer) {
  const L = albumsOf(p), best = new Set(); const seenR = new Set(); L.forEach(a => { const r = a.rg || ''; if (!seenR.has(r)) { seenR.add(r); best.add(a.id); } });
  const sh = sheet({title: '要辨識哪些菜單版本？', full: true, foot: '<button class="btn pri" data-a="go">開始辨識</button>'}); const sel = new Set(best);
  const render = () => { sh.body.innerHTML = `<div class="small muted" style="margin-bottom:.7rem">每個區域會各自產生一份表格，表格上方可以切換區域。已預先勾選每個區域最新的版本。</div>` + L.map(a => `<button class="res alb ${sel.has(a.id) ? 'on' : ''}" data-id="${a.id}"><span class="rIc">${sel.has(a.id) ? '✅' : '⬜'}</span><span class="grow"><b>${esc(a.name)}</b><small>${a.rg ? '📍 ' + esc(a.rg) + '・' : '不分區・'}${a.imgs.length} 張・${dateName(a.t)}</small></span></button>`).join('');
    const b = $('[data-a="go"]', sh.foot); b.disabled = !sel.size; b.textContent = sel.size ? `開始辨識（${sel.size} 個版本）` : '請至少選一個版本'; };
  render(); sh.body.addEventListener('click', e => { const b = e.target.closest('.alb'); if (!b) return; const id = b.dataset.id; if (sel.has(id)) sel.delete(id); else sel.add(id); render(); });
  sh.foot.onclick = () => { if (!sel.size) return; sh.close(); aiMenu(p, prefer, L.filter(a => sel.has(a.id))); };
}
async function aiMenu(p, prefer, albums, opt) { opt = opt || {};
  if (!S.aikey) { needAiKey(); return; } if (AIJ.jobs[p.id]) { if (!opt.auto) toast('這間店的 AI 工作還在進行中'); return; }
  const L = albumsOf(p).filter(a => a.imgs.length); if (!L.length) { toast('請先在「管理圖檔」加入菜單圖片'); return; }
  if (!albums) { if (L.length > 1 && L.some(a => a.rg)) { pickAlbums(p, prefer); return; } albums = [L[0]]; }
  const regs = new Set(albums.map(a => a.rg || '')), regTxt = [...regs].map(r => r || '不分區').join('、'), hasReg = (p.menu || []).some(r => r.g) || [...regs].some(Boolean);
  const old = (p.menu || []).filter(r => regs.has(r.g || ''));
  let replace = true; if (old.length && !opt.auto) { replace = await ask(`目前表格${hasReg ? '「' + regTxt + '」' : ''}已有 ${old.length} 個品項。\n按「刪掉舊的、換成新的」＝${hasReg ? '這些區域的' : '整份'}表格換成這次的辨識結果${hasReg ? '（其他區域不受影響）' : ''}。\n按「取消」＝保留舊表格，把新結果加在後面。`, '刪掉舊的、換成新的'); }
  const info = {}, imgs = albums.flatMap(a => a.imgs.map(id => ({id, g: a.rg || ''}))), res = []; let fail = '', okN = 0, partial = false, models = new Set(); const t0 = Date.now(), cnt = {}, dropped = new Set();
  const show = () => { const n = Object.values(cnt).reduce((a, b) => a + b, 0); AIJ.msg(p.id, `辨識中${imgs.length > 1 ? `（${okN}/${imgs.length} 張）` : ''}… 已讀到 ${n} 項`); };
  AIJ.set(p.id, {kind: 'img', msg: '準備圖片…'}); if (!opt.auto) toast('已在背景開始辨識，完成後會自動帶入表格，可以先做別的事', 3000);
  let i = 0; const worker = async () => { while (i < imgs.length) { const k = i++;
    try { const b = await imgBlob(imgs[k].id); if (!b) continue; cnt[k] = 0; show();
      const hint = imgs[k].g ? `\n\n補充：這張是「${imgs[k].g}」的菜單。如果圖片裡並排了好幾份不同地區或分店的菜單，只辨識角落標示「${imgs[k].g}」（或屬於${imgs[k].g}的縣市）的那一份，其他份完全不要輸出；找不到標示時只辨識最左邊那一份。` : '';
      const r = await aiRun({contents: [{role: 'user', parts: [{text: MENU_PROMPT + hint}, await imgPart(b)]}], generationConfig: {temperature: 0, maxOutputTokens: 32768}, _hiRes: true, _deep: true},
        {prefer: prefer || 'flash', keepPartial: true, firstMs: 240000, idleMs: 90000, onText: t => { cnt[k] = parseMenu(t).length; show(); }, onWait: s => AIJ.msg(p.id, `Google 限制每分鐘次數，${s} 秒後自動繼續…`), onModel: (m, n) => { if (n) AIJ.msg(p.id, `${aiShort(m)} 重試中…`); }});
      const rows = parseMenu(r.text); models.add(r.model); if (r.finish === 'MAX_TOKENS' || r.finish === 'IDLE') partial = true;
      { const mi = menuInfo(r.text), qs = socFrom(await qrLinks(b)); [mi, qs].forEach(o => Object.keys(o).forEach(k => { if (o[k] && !info[k]) info[k] = o[k]; })); }
      if (!rows.length) throw Object.assign(new Error('這張圖片沒有辨識到品項（可能太模糊或不是菜單）'), {model: r.model});
      const pk = pickRegionRows(rows, imgs[k].g); pk.dropped.forEach(d => dropped.add(d)); res[k] = pk.rows; okN++; AILOG.add({kind: '菜單辨識', place: p.name, model: r.model, ms: r.ms, ok: true, n: rows.length, note: (imgs[k].g ? imgs[k].g + ' ' : '') + (partial ? '結果可能不完整' : '')}); }
    catch (e) { fail = aiErrText(e); AILOG.add({kind: '菜單辨識', place: p.name, model: e.model || '', ms: Date.now() - t0, ok: false, err: fail + (e.raw && e.raw !== fail ? '（' + e.raw.slice(0, 160) + '）' : '')}); if (e.fatal || e.message === 'NOKEY' || (e.code === 429 && e.perDay)) { i = imgs.length; } }
    show(); } };
  await Promise.all(imgs.length > 1 ? [worker(), worker()] : [worker()]);
  /* 同一份菜單分好幾張截圖時，重疊的部分會重複出現 → 同一區域裡一模一樣的列只留一筆 */
  /* 同一區域裡「同一品項＋同一尺寸」只能有一個價格：AI 把旁邊另一份菜單也讀進來時，留第一個（左邊那份） */
  const seen = new Set(), rows = res.filter(Boolean).flat().filter(r => { const k = [r.g || '', r.t, r.c, r.n.replace(/\s+/g, '')].join('|') + (r.t === 'opt' ? '|' + r.p : ''); if (seen.has(k)) return false; seen.add(k); return true; }); AIJ.set(p.id, null);
  if (!DB.places.includes(p)) return;
  if (!rows.length) { menuDone(p, '❌ 菜單辨識失敗：' + (fail || '沒有辨識到任何品項')); return; }
  /* 一張圖裡有好幾區時，AI 會自己標地區；取代範圍包含這些新出現的地區 */
  const got = new Set(rows.map(r => r.g || '')); if (got.size && !got.has('')) regs.delete(''); got.forEach(g => regs.add(g));
  p.menu = groupMenu(replace ? (p.menu || []).filter(r => !regs.has(r.g || '')).concat(rows) : (p.menu || []).concat(rows));
  const rs = [...regs].filter(Boolean); if (rs.length && !rs.includes(p.rgSel)) p.rgSel = rs[0];
  p.menuSrc = {kind: 'ai', t: Date.now(), ver: albums.map(a => a.name).join('、'), model: [...models].join('、'), partial, appv: APP_VERSION};
  const addI = placeInfoApply(p, info); await savePlace(p);
  menuDone(p, `✅「${p.name}」辨識完成：${rows.length} 個品項${addI.length ? '，也帶入' + addI.join('、') : ''}${hasReg ? '（' + regTxt + '）' : ''}，用時 ${Math.round((Date.now() - t0) / 1000)} 秒${fail ? '（有圖片失敗：' + fail + '）' : partial ? '（結果可能不完整，請核對）' : ''}${dropped.size ? `\n同一張圖裡的「${[...dropped].join('、')}」版本沒有放進表格` : ''}`);
}

/* ---------- 用 Claude 月租方案辨識 ----------
   Claude 的月租（Pro／Max）只能在 Claude 官方 App／網頁裡使用，不能讓別的 App 直接呼叫（那要另外申請按用量計費的 API 金鑰）。
   所以這裡改成「半自動」：把菜單照片和辨識指令一起傳給 Claude App → 在 Claude 按送出 → 複製回覆 → 回到這裡貼上，套用同一套表格規則。 */
const CLAUDE_PKG = 'com.anthropic.claude';
const claudePrompt = g => MENU_PROMPT + (g ? `\n\n補充：這是「${g}」的菜單。如果圖片裡並排了好幾份不同地區或分店的菜單，只辨識角落標示「${g}」（或屬於${g}的縣市）的那一份，其他份完全不要輸出。` : '')
  + '\n\n如果有好幾張圖片，它們是同一份菜單的不同部分：全部合併成一份輸出，重疊的品項只寫一次。\n請把全部結果放在「同一個」程式碼區塊（```）裡，區塊外面不要寫任何其他文字，方便我整段複製。';
async function claudeMenu(p) {
  if (AIJ.jobs[p.id]) { toast('這間店的 AI 工作還在進行中'); return; }
  const L = albumsOf(p).filter(a => a.imgs.length); if (!L.length) { toast('請先在「管理圖檔」加入菜單圖片'); return; }
  let al = L[0], sent = false;
  const sh = sheet({title: '🤖 用 Claude 辨識菜單', full: true, foot: '<button class="btn pri" data-a="put">帶入表格</button>', onClose() { document.removeEventListener('visibilitychange', onVis); }});
  const render = () => { const v = ($('#clT', sh.body) || {}).value || '';
    sh.body.innerHTML = `<div class="small muted" style="margin-bottom:.6rem">在 <b>Claude 官方 App</b> 裡辨識，免費版或付費方案都可以，不需要 API 金鑰。分兩步：</div>${cqHtml()}
      ${L.length > 1 ? `<div class="h3">要辨識哪個版本？</div><div class="clAl">${L.map(a => `<button class="chip ${a === al ? 'on' : ''}" data-al="${a.id}">${a.rg ? '【' + esc(a.rg) + '】' : ''}${esc(a.name)}（${a.imgs.length} 張）</button>`).join('')}</div>` : ''}
      <div class="clStep"><b>①</b><div class="grow"><b>傳給 Claude</b><small>會把 ${al.imgs.length} 張菜單照片和辨識指令一起傳到 Claude App（指令也會複製好；如果輸入框是空的，長按貼上），在 Claude 按送出。</small>
        <button class="btn olive block" data-a="send">${sent ? '↻ 再傳一次' : '📤 傳到 Claude App'}</button><button class="btn sm block" data-a="cp" style="margin-top:.4rem">📋 只複製辨識指令</button></div></div>
      <div class="clStep"><b>②</b><div class="grow"><b>貼回結果</b><small>等 Claude 回覆完，按程式碼區塊右上角的「複製」，回到這裡。回到 App 時會自動貼上，也可以按下面的按鈕。</small>
        <textarea id="clT" rows="7" placeholder="品項|分類|品名|價格…">${esc(v)}</textarea><button class="btn sm block" data-a="paste" style="margin-top:.4rem">📋 貼上</button><div id="clN" class="small muted" style="margin-top:.4rem"></div></div></div>
      ${LLM.can() ? `<div class="clStep"><b>📱</b><div class="grow"><b>沒有網路？用離線 AI</b><small>${LLM.ready() ? '在手機上直接辨識（比較慢，菜單很長時可能不完整，請核對），結果會填進上面的框' : '要先到「設定 → 離線 AI」下載模型'}</small><button class="btn block" data-a="local" ${LLM.ready() ? '' : 'disabled'}>📱 用離線 AI 辨識</button></div></div>` : ''}`;
    count(); };
  const count = () => { const t = $('#clT', sh.body).value, n = t.trim() ? parseMenu(t).length : 0, el2 = $('#clN', sh.body); el2.textContent = t.trim() ? (n ? `讀到 ${n} 個品項` : '看不出品項格式，請確認複製的是 Claude 回覆的程式碼區塊') : ''; $('[data-a="put"]', sh.foot).disabled = !n; };
  const readClip = async () => { try { return String((IS_APP && NB.paste ? NB.paste() : await navigator.clipboard.readText()) || ''); } catch (e) { return ''; } };
  const onVis = async () => { if (document.hidden || !sent || !document.body.contains(sh.body)) return; const ta = $('#clT', sh.body); if (!ta || ta.value.trim()) return;
    const t = await readClip(); if (parseMenu(t).length >= 2 && t.trim() !== claudePrompt(al.rg || '').trim()) { ta.value = t; count(); buzz(30); toast('已自動貼上 Claude 的結果，確認後按「帶入表格」'); } };
  document.addEventListener('visibilitychange', onVis);
  render();
  sh.body.addEventListener('input', e => { if (e.target.id === 'clT') count(); });
  sh.body.addEventListener('click', async e => { if (e.target.closest('[data-a="cqLim"]')) { buzz(10); cqSetLim(render); return; } const c = e.target.closest('[data-al]'); if (c) { buzz(10); al = L.find(a => a.id === c.dataset.al) || al; render(); return; }
    const b = e.target.closest('[data-a]'); if (!b) return; buzz(15); const a = b.dataset.a, prompt = claudePrompt(al.rg || '');
    if (a === 'cp') copyText(prompt);
    else if (a === 'local') { b.disabled = true; const t0 = Date.now(); try { const blobs = (await Promise.all(al.imgs.slice(0, 4).map(id => imgBlob(id)))).filter(Boolean); const imgs = await llmImgs(blobs, false);
        const t = await LLM.ask(prompt, imgs, s => { const ta = $('#clT', sh.body); if (ta) { ta.value = s; count(); } b.textContent = `📱 辨識中…（${Math.round((Date.now() - t0) / 1000)} 秒）`; }, st => { b.textContent = st === 'load' ? '📱 載入模型中…' : '📱 辨識中…'; });
        $('#clT', sh.body).value = t; count(); buzz(30); toast(`📱 離線 AI 完成（${Math.round((Date.now() - t0) / 1000)} 秒），請核對後按「帶入表格」`, 3500); } catch (e2) { toast('❌ 離線 AI：' + e2.message, 4000); } b.disabled = false; b.textContent = '📱 用離線 AI 辨識'; }
    else if (a === 'paste') { const t = await readClip(); $('#clT', sh.body).value = t; count(); }
    else if (a === 'send') { b.disabled = true; b.textContent = '準備圖片…';
      try { const blobs = (await Promise.all(al.imgs.map(id => imgBlob(id)))).filter(Boolean); if (!blobs.length) throw new Error('讀不到菜單圖片');
        if (IS_APP && NB.copy) NB.copy(prompt); else try { await navigator.clipboard.writeText(prompt); } catch (e2) {}
        if (IS_APP && NB.shareFiles) { const list = await Promise.all(blobs.map(async x => ({mime: x.type || 'image/jpeg', b64: await blobB64(x)})));
          const r = NB.shareFiles(JSON.stringify(list), prompt, CLAUDE_PKG); if (r === 'fail') throw new Error('無法開啟分享'); if (r === 'chooser') toast('找不到 Claude App，請在清單裡選 Claude（或先到 Play 商店安裝）', 4000); }
        else if (navigator.canShare && navigator.canShare({files: blobs.map((x, k) => new File([x], 'menu' + (k + 1) + '.jpg', {type: x.type || 'image/jpeg'}))})) {
          await navigator.share({files: blobs.map((x, k) => new File([x], 'menu' + (k + 1) + '.jpg', {type: x.type || 'image/jpeg'})), text: prompt}); }
        else { toast(IS_APP ? '這個功能需要更新 APK，已複製指令，請在 Claude 自己加入菜單照片後貼上' : '已複製辨識指令：請在 claude.ai 上傳菜單照片後貼上指令', 5000); openUrl('https://claude.ai/new'); }
        sent = true; CQ.hit(); } catch (e2) { toast('❌ ' + e2.message, 3500); }
      render(); } });
  sh.foot.onclick = async () => { const t = $('#clT', sh.body).value, rows0 = parseMenu(t); if (!rows0.length) return;
    const g = al.rg || '', pk = pickRegionRows(rows0, g), rows = pk.rows, regs = new Set([g]); const got = new Set(rows.map(r => r.g || '')); if (got.size && !got.has('')) regs.delete(''); got.forEach(x => regs.add(x));
    const old = (p.menu || []).filter(r => regs.has(r.g || '')); let replace = true;
    if (old.length) replace = await ask(`目前表格${g ? '「' + g + '」' : ''}已有 ${old.length} 個品項。\n按「刪掉舊的、換成新的」＝換成這次 Claude 的辨識結果。\n按「取消」＝保留舊表格，把新結果加在後面。`, '刪掉舊的、換成新的');
    if (!DB.places.includes(p)) return;
    p.menu = groupMenu(replace ? (p.menu || []).filter(r => !regs.has(r.g || '')).concat(rows) : (p.menu || []).concat(rows));
    const rs = [...regs].filter(Boolean); if (rs.length && !rs.includes(p.rgSel)) p.rgSel = rs[0];
    p.menuSrc = {kind: 'ai', t: Date.now(), ver: al.name, model: 'Claude App', partial: false, appv: APP_VERSION};
    AILOG.add({kind: '菜單辨識', place: p.name, model: 'Claude App（手動貼上）', ms: 0, ok: true, n: rows.length, note: g});
    await savePlace(p); sh.close(); menuDone(p, `✅「${p.name}」已帶入 Claude 的辨識結果：${rows.length} 個品項`); };
}

/* ---------- 上網找菜單 ----------
   1. Google 地圖上的店家相片（用 Google Maps 金鑰）：很多人會拍菜單上傳，挑出來存成新的菜單版本，再用 AI 辨識
   2. AI 網路文字搜尋：Gemini 的 Google 搜尋功能只有「已開通付費」的專案能用，免費金鑰會失敗 */
async function fetchImgBlob(url) {
  try { const r = await fetch(url, {mode: 'cors'}); if (r.ok) { const b = await r.blob(); if (b.size > 500) return b; } } catch (e) {}
  if (IS_APP && NB.fetchB64) return new Promise((res, rej) => { const id = 'b' + uid(), tm = setTimeout(() => { delete NBCB[id]; rej(new Error('下載相片逾時')); }, 45000);
    NBCB[id] = r => { clearTimeout(tm); if (!r.status) { rej(new Error('下載相片失敗')); return; } const bin = atob(r.text), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); res(new Blob([u], {type: r.mime || 'image/jpeg'})); };
    NB.fetchB64(id, url); });
  throw new Error(IS_APP ? '需要 APK v1.6.0 以上才能下載這張圖片' : '網頁版無法下載其他網站的圖片，請在 App 裡使用');
}
window.__nbB64 = (id, ok, mime, b64) => { const f = NBCB[id]; if (f) { delete NBCB[id]; f({status: ok ? 200 : 0, text: b64 || '', mime}); } };
async function gPhotoList(p) {
  if (!p.gid) { await gFill(p); await savePlace(p); }
  const d = await jfetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(p.gid)}`, {headers: gHead('photos')}, 15000); gThrow(d);
  return (d.photos || []).map(x => ({name: x.name, w: x.widthPx, h: x.heightPx, by: ((x.authorAttributions || [])[0] || {}).displayName || ''}));
}
async function gPhotoUri(name, w) { const j = await jfetch(`https://places.googleapis.com/v1/${name}/media?maxWidthPx=${w}&skipHttpRedirect=true`, {headers: {'X-Goog-Api-Key': S.gkey}}, 15000); gThrow(j); if (!j.photoUri) throw new Error('Google 沒有提供這張相片'); return j.photoUri; }
function webMenu(p) {
  const canShare = IS_APP && !!NB.sharedTake;
  const u0 = p.menuUrl || (isMenuSite(p.web) ? p.web : '');
  const ch = chainOf(p);
  const sh = sheet({title: '上網找菜單 · ' + p.name, html: `<div class="setC">${ch && (ch.menu || []).length ? `<button class="setR" data-a="chain" style="width:100%;text-align:left"><span style="font-size:1.5rem">🍔</span><span class="t"><b>套用${esc(ch.name)}整理菜單（推薦）</b><small>照${esc(ch.name)}線上點餐的方式：主餐→單點或套餐→配餐飲料，換飲料補差價都算好。${chainVer(chainData().ver)} 整理，之後按「🔄 檢查新菜單」一鍵比對更新。</small></span><span class="muted">›</span></button>` : ''}${ch && (ch.pages || []).length ? `<button class="setR" data-a="chainWeb" style="width:100%;text-align:left"><span style="font-size:1.5rem">🌐</span><span class="t"><b>從${esc(ch.name)}官網讀取最新菜單（AI）</b><small>App 在背景打開官網 ${ch.pages.length} 頁，優惠券、1+1 自由配會逐一點開讀出可以選的組合，再和現在的菜單比對。要 Gemini 金鑰，大約 1～3 分鐘。</small></span><span class="muted">›</span></button>` : ch && ch.app ? `<div class="small muted" style="padding:.3rem .2rem .6rem">📱 ${esc(ch.app)}。可以在麥當勞 App 截圖菜單畫面，再用「菜單圖檔 AI 辨識」帶入。</div>` : ''}
    <button class="setR" data-a="net" style="width:100%;text-align:left"><span style="font-size:1.5rem">🔎</span><span class="t"><b>在網路上搜尋最新菜單</b><small>App 在背景用瀏覽器搜尋「${esc(brandName(p.name))} 菜單」，點搜尋結果就會抓出網頁裡的菜單圖片或文字，挑選後存成菜單（可標北中南區域）。</small></span><span class="muted">›</span></button>
    <button class="setR" data-a="url" style="width:100%;text-align:left"><span style="font-size:1.5rem">🔗</span><span class="t"><b>讀取線上點餐網頁（最新菜單）</b><small>例如「你訂」、iChef、店家官網的點餐頁。App 會開啟網頁讀出所有品項與價格，再用 AI 整理成表格；網址會記住，之後一鍵更新。${u0 ? '<br>✅ 已有網址：' + esc(u0) : p.web ? '<br>Google 地圖上的網站：' + esc(p.web) : ''}</small></span><span class="muted">›</span></button>
    <button class="setR" data-a="gm" style="width:100%;text-align:left"><span style="font-size:1.5rem">📲</span><span class="t"><b>到 Google 地圖的「菜單」截圖（推薦）</b><small>打開這家店的 Google 地圖，在「菜單」分頁截圖，再用「分享」傳回日日帳本，會自動存進這家店的菜單。${canShare ? '' : '<br>⚠️ 需要 APK v1.4.0 以上才能用「分享」傳回；舊版請截圖後用「管理圖檔」從相簿加入。'}</small></span><span class="muted">›</span></button>
    <button class="setR" data-a="gp" style="width:100%;text-align:left"><span style="font-size:1.5rem">🖼️</span><span class="t"><b>Google 地圖首頁相片</b><small>Google 只開放每家店最多 10 張首頁相片（拿不到「菜單」分頁），不一定有菜單。AI 會先幫忙挑。${S.gkey ? '' : '<br>⚠️ 需要先設定 Google Maps 金鑰。'}</small></span><span class="muted">›</span></button>
    <button class="setR" data-a="web" style="width:100%;text-align:left"><span style="font-size:1.5rem">🌐</span><span class="t"><b>AI 網路文字搜尋</b><small>⚠️ 只有「已開通付費」的 Gemini 專案能用，免費金鑰一定會失敗。</small></span><span class="muted">›</span></button></div>`});
  sh.body.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; sh.close(); const a = b.dataset.a; if (a === 'chainWeb') chainWeb(p); else if (a === 'chain') chainApply(p, ch).then(ok => { if (ok && typeof renderMeal === 'function') renderMeal(); }); else if (a === 'net') netMenuSearch(p); else if (a === 'url') urlMenuSheet(p); else if (a === 'gm') gmMenuGuide(p); else if (a === 'gp') gPhotoPicker(p); else webTextMenu(p); });
}
/* ---------- 線上點餐網頁（你訂、iChef、官網…）：App 在背景開網頁、等內容載入後讀出文字，再交給 AI 整理 ---------- */
const MENU_SITES = /nidin\.shop|ichef|inline\.app|eats365|quickclick|order|menu|點餐|foodpanda|ubereats|line\.me\/R\/ti|lin\.ee|myship|cyberbiz|shopline|91app|weibyapps|dudoo|okshop|fooding/i;
const isMenuSite = u => !!u && MENU_SITES.test(u);
function readPage(url, full) { return new Promise((res, rej) => {
  if (!(IS_APP && NB.pageText)) { rej(new Error(IS_APP ? '需要 APK v1.5.0 以上才能讀取點餐網頁' : '網頁版沒辦法讀取其他網站，請在 App 裡使用')); return; }
  const id = 'pg' + uid(), tm = setTimeout(() => { delete NBCB[id]; rej(new Error('網頁載入太久，請確認網址或稍後再試')); }, 60000);
  NBCB[id] = r => { clearTimeout(tm); if (!r.status) { rej(new Error(r.text || '網頁打不開')); return; } let o = {}; try { o = JSON.parse(r.text); } catch (e) { o = {x: r.text}; } res({title: o.t || '', text: String(o.x || ''), url: o.u || url, links: o.links || [], imgs: o.imgs || []}); };
  if (full && !NB.pageRead) { clearTimeout(tm); delete NBCB[id]; rej(new Error('需要 APK v1.6.0 以上才能在背景搜尋菜單')); return; }
  if (NB.pageRead) NB.pageRead(id, url, !!full); else NB.pageText(id, url); }); }
/* 店名去掉分店名稱，例如「好喝茶坊 中山店」→「麻古茶坊」 */
function brandName(n) { n = String(n || '').trim().replace(/[（(][^()（）]*(店|門市)[)）]\s*$/, '').trim();
  const sp = n.split(/[\s　]+/); if (sp.length > 1 && /(店|門市|館|分店|旗艦店)$/.test(sp[sp.length - 1])) return sp.slice(0, -1).join(' ');
  n = n.replace(/[-－・·|｜]\s*[^-－・·|｜]{1,10}(店|門市)$/, '').trim();
  /* 「好喝茶坊中山店」這種沒有空格的：從台灣的鄉鎮市區名稱切開 */
  if (/(店|門市)$/.test(n) && TW.init()) { let cut = -1; for (const t of TW.towns) { const k = t.name.replace(/[市區鄉鎮]$/, ''); if (k.length < 2) continue; const i = n.indexOf(k, 2); if (i > 0 && (cut < 0 || i < cut)) cut = i; } if (cut > 1) return n.slice(0, cut); }
  return n; }
/* 搜尋結果的跳轉連結 → 真正的網址（Google 手機版是 /url?url=…，有時是 q=…；DuckDuckGo 是 /l/?uddg=…） */
function realUrl(h) { try { const u = new URL(h, 'https://www.google.com/');
    if (/(^|\.)(google\.[a-z.]+|duckduckgo\.com)$/.test(u.hostname) && /^\/(url|l\/?|imgres)/.test(u.pathname)) { for (const k of ['url', 'q', 'uddg', 'imgurl']) { const v = u.searchParams.get(k); if (v && /^https?:\/\//i.test(v)) return v; } }
    return u.href; } catch (e) { return h; } }
const SEARCH_JUNK = /^https?:\/\/([^/]*\.)?(google\.[a-z.]+|gstatic\.|googleusercontent\.|youtube\.|youtu\.be|accounts\.|duckduckgo\.com|bing\.com|maps\.app\.goo|goo\.gl|policies\.google|support\.google)/i;
function searchResults(links) { const seen = new Set();
  return links.map(l => ({h: realUrl(l.h), t: String(l.t || '')})).filter(l => /^https?:/i.test(l.h) && !SEARCH_JUNK.test(l.h))
    .map(l => { const d = l.h.replace(/^https?:\/\//, '').split('/')[0]; return {h: l.h, d, t: l.t.split(/\s+https?:\/\//)[0].replace(new RegExp('\\s*' + d.replace(/\./g, '\\.') + '.*$'), '').slice(0, 90) || d}; })
    .filter(l => { const k = l.h.split('#')[0].replace(/\/$/, ''); if (seen.has(k) || l.t.length < 4) return false; seen.add(k); return true; }).slice(0, 15); }
/* 從連結文字或檔名猜地區：「北部菜單」、menu_N.jpg… */
function guessRegion(t, h) { const n = normRegion(t); if (n) return n;
  const m = String(h || '').split(/[?#]/)[0].match(/[_\-]([NMCSEIO])\.(jpe?g|png|webp|gif)$/i); return m ? ({N: '北部', M: '中部', C: '中部', S: '南部', E: '東部', I: '離島', O: '離島'})[m[1].toUpperCase()] : ''; }
const isImgUrl = h => /\.(jpe?g|png|webp|gif)(\?|#|$)/i.test(h);
/* ---------- 在背景用瀏覽器搜尋網路上的最新菜單 ---------- */
function netMenuSearch(p) {
  const sh = sheet({title: '搜尋最新菜單', full: true}); let q = brandName(p.name) + ' 菜單 ' + new Date().getFullYear(), results = [], page = null, sel = new Set(), rg = '';
  const regsKnown = rgSorted([...new Set((p.albums || []).map(a => a.rg).filter(Boolean))]);
  const head = () => `<div class="keyBox" style="margin-bottom:.7rem"><input id="nq" value="${esc(q)}" placeholder="例如：麻古 菜單" enterkeyhint="search"><button class="btn sm pri" data-a="s">搜尋</button></div>`;
  const viewResults = (msg) => { page = null; sh.title('搜尋最新菜單');
    sh.body.innerHTML = head() + (msg || (results.length ? `<div class="small muted" style="margin-bottom:.5rem">點一個結果，App 會在背景打開它，抓出裡面的菜單圖片或文字。官方網站的「菜單」頁通常最新。</div>` + results.map((r, i) => `<button class="res" data-a="open" data-i="${i}"><span class="rIc">${/官方|官網|official/i.test(r.t) ? '⭐' : '🌐'}</span><span class="grow"><b>${esc(r.t)}</b><small>${esc(r.d)}</small></span></button>`).join('') : '<div class="empty">輸入關鍵字後按「搜尋」</div>'));
    if (!(IS_APP && NB.pageRead)) sh.body.insertAdjacentHTML('beforeend', `<div class="callout warn small">${IS_APP ? '需要安裝 APK v1.6.0 以上才能在背景搜尋。' : '網頁版沒辦法在背景開啟其他網站，請在 Android App 裡使用。'}</div>`); };
  const search = async () => { q = ($('#nq', sh.body) || {}).value || q; viewResults('<div class="empty"><div class="spin"></div>在背景用 Google 搜尋中…</div>');
    try { let pg = null, gErr = ''; results = [];
      try { pg = await readPage('https://www.google.com/search?hl=zh-TW&num=20&q=' + encodeURIComponent(q), true); results = searchResults(pg.links); } catch (er) { gErr = er.message; }
      if (sh.closed || page) return;
      if (!results.length) { viewResults('<div class="empty"><div class="spin"></div>Google 沒有回應結果，改用 DuckDuckGo 搜尋中…</div>');
        try { const d = await readPage('https://html.duckduckgo.com/html/?kl=tw-tzh&q=' + encodeURIComponent(q)); results = searchResults(d.links); if (!pg) pg = d; } catch (er) { if (!pg) throw new Error(gErr || er.message); }
        if (sh.closed || page) return; }
      if (!results.length) viewResults('<div class="empty">沒有找到搜尋結果' + (/unusual|recaptcha|驗證/i.test(pg.text) ? '（Google 要求驗證，請稍後再試或改用瀏覽器搜尋）' : '') + `<br><button class="btn sm" data-a="ext" style="margin-top:.6rem">用瀏覽器搜尋 ↗</button></div>`); else viewResults(); }
    catch (e) { if (!sh.closed) viewResults(`<div class="empty">⚠️ ${esc(e.message)}<br><button class="btn sm" data-a="ext" style="margin-top:.6rem">用瀏覽器搜尋 ↗</button></div>`); } };
  const MENU_RE = /菜單|menu|價目|飲品|飲料|drink|餐點/i, stack = [];
  const viewPage = () => { const P = page; sh.title(P.d);
    /* 1) 連到圖片的「北部菜單」這類連結（常收在漢堡選單裡） 2) 網頁上的大張圖片 */
    const seenS = new Set(), linkImgs = [], pageLinks = [];
    P.links.forEach(l => { const h = l.h.split('#')[0]; if (isImgUrl(h)) { if (!seenS.has(h)) { seenS.add(h); linkImgs.push({s: h, w: 0, h: 0, a: l.t, lk: true, rg: guessRegion(l.t, h)}); } }
      else if (MENU_RE.test(l.t + ' ' + h) && /^https?:/i.test(h) && h !== P.url.split('#')[0] && !SEARCH_JUNK.test(h) && !pageLinks.some(x => x.h === h)) pageLinks.push({h, t: l.t}); });
    const imgs = linkImgs.concat(P.imgs.filter(x => !seenS.has(x.s)).map(x => Object.assign({rg: guessRegion(x.a, x.s)}, x)).sort((a, b) => (MENU_RE.test(b.a + b.s) - MENU_RE.test(a.a + a.s)) || (b.w * b.h - a.w * a.h))).slice(0, 40); P.list = imgs; P.plinks = pageLinks.slice(0, 12);
    const hasRg = imgs.some(x => x.rg);
    sh.body.innerHTML = `<button class="btn sm ghost" data-a="back" style="margin-bottom:.5rem">‹ ${stack.length ? '上一頁' : '搜尋結果'}</button><div class="small muted" style="margin-bottom:.6rem;word-break:break-all">${esc(P.title || P.d)}<br>${esc(P.url)}</div>
      ${imgs.length ? `<div class="small" style="margin-bottom:.4rem"><b>點選是菜單的圖片（可多選）</b>${hasRg ? '<br><span class="muted">標了地區的圖片，存檔時會自動分成各地區的菜單版本</span>' : ''}</div><div class="gpGrid">${imgs.map((x, i) => `<button class="gp ${sel.has(i) ? 'on' : ''}" data-a="pick" data-i="${i}"><img src="${esc(x.s)}" alt="" loading="lazy" referrerpolicy="no-referrer"><i>✓</i>${x.rg ? `<em class="gpRg">${esc(x.rg)}</em>` : ''}${x.lk && x.a ? `<small>${esc(x.a.slice(0, 14))}</small>` : x.w ? `<small>${x.w}×${x.h}</small>` : ''}</button>`).join('')}</div>` : '<div class="empty" style="padding:1rem">這個網頁沒有找到大張圖片</div>'}
      ${P.plinks.length ? `<div class="small" style="margin:.8rem 0 .3rem"><b>相關菜單網頁</b><span class="muted">（點了在背景打開）</span></div>${P.plinks.map((l, i) => `<button class="res" data-a="sub" data-i="${i}"><span class="rIc">📄</span><span class="grow"><b>${esc(l.t || l.h)}</b><small>${esc(l.h.replace(/^https?:\/\//, '').slice(0, 70))}</small></span></button>`).join('')}` : ''}
      <div class="field" style="margin-top:.8rem"><label>${hasRg ? '沒有標地區的圖片要存成哪一區' : '存成哪個區域的菜單（連鎖店北中南價格不同時選）'}</label><div class="rgPick">${['', ...rgSorted(REGIONS), ...regsKnown.filter(r => !REGIONS.includes(r))].map(r => `<button data-a="rg" data-v="${esc(r)}" class="${rg === r ? 'on' : ''}">${r ? esc(r) : '不分區'}</button>`).join('')}</div></div>
      <div class="row wrap" style="gap:.5rem"><button class="btn pri" data-a="saveImg" ${sel.size ? '' : 'disabled'}>存成菜單版本${sel.size ? `（${sel.size} 張）` : ''}</button>${P.text.replace(/\s+/g, '').length > 300 ? '<button class="btn olive" data-a="useText">用網頁文字整理成表格</button>' : ''}<button class="btn" data-a="extp">用瀏覽器打開 ↗</button></div>`; };
  sh.body.addEventListener('keydown', e => { if (e.target.id === 'nq' && e.key === 'Enter' && !e.isComposing) { e.preventDefault(); search(); } });
  sh.body.addEventListener('click', async e => { const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a;
    if (a === 's') search(); else if (a === 'ext') openUrl('https://www.google.com/search?q=' + encodeURIComponent(q)); else if (a === 'back') { if (stack.length) { page = stack.pop(); sel = new Set(); viewPage(); } else { page = null; viewResults(); } }
    else if (a === 'sub') { const l = page.plinks[+b.dataset.i], prev = page; sel = new Set(); sh.body.innerHTML = '<div class="empty"><div class="spin"></div>在背景打開「' + esc(l.t || '菜單') + '」…</div>';
      try { const P = await readPage(l.h, true); if (sh.closed) return; stack.push(prev); page = Object.assign(P, {d: l.t || prev.d}); viewPage(); } catch (er) { if (!sh.closed) { page = prev; viewPage(); toast('⚠️ ' + er.message, 3500); } } }
    else if (a === 'open') { const r = results[+b.dataset.i]; sel = new Set(); stack.length = 0; sh.body.innerHTML = '<div class="empty"><div class="spin"></div>在背景打開網頁、讀取菜單圖片與文字…<br><span class="small muted">' + esc(r.d) + '</span></div>';
      try { const P = await readPage(r.h, true); if (sh.closed) return; page = Object.assign(P, {d: r.d}); viewPage(); } catch (er) { if (!sh.closed) viewResults(`<div class="empty">⚠️ ${esc(er.message)}<br><button class="btn sm" data-a="back" style="margin-top:.6rem">‹ 搜尋結果</button></div>`); } }
    else if (a === 'pick') { const i = +b.dataset.i; if (sel.has(i)) sel.delete(i); else sel.add(i); b.classList.toggle('on', sel.has(i)); const sb = $('[data-a="saveImg"]', sh.body); sb.disabled = !sel.size; sb.textContent = '存成菜單版本' + (sel.size ? `（${sel.size} 張）` : ''); }
    else if (a === 'rg') { rg = b.dataset.v; $$('.rgPick button', sh.body).forEach(x => x.classList.toggle('on', x.dataset.v === rg)); }
    else if (a === 'extp') openUrl(page.url);
    else if (a === 'useText') { sh.close(); urlMenu(p, page.url); }
    else if (a === 'saveImg') { const L = [...sel].sort((x, y) => x - y).map(i => page.list[i]), groups = new Map(), t0 = Date.now();
      L.forEach(x => { const g = x.rg || rg; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(x); });
      busy('下載圖片中…'); let err = '', n = 0; const made = [];
      for (const [g, xs] of groups) { const al = {id: 'a' + uid(), name: page.d + (g ? ' ' + g : '') + ' ' + dateName(), t: t0, imgs: [], src: 'web', rg: g};
        for (const x of xs) { try { al.imgs.push(await imgStore(await fetchImgBlob(x.s))); n++; } catch (er) { err = er.message; } }
        if (al.imgs.length) made.push(al); }
      busy(false);
      if (!made.length) { toast('❌ 圖片下載失敗：' + (err || '未知原因'), 4000); return; }
      p.albums = p.albums || []; p.albums.push(...made); await savePlace(p); sh.close(); refreshAll(); document.dispatchEvent(new CustomEvent('fm:job', {detail: p.id}));
      const rgs = made.map(x => x.rg).filter(Boolean);
      toast(`已存成 ${made.length} 個菜單版本（${n} 張${rgs.length ? '・' + rgs.join('、') : ''}）${err ? '，有部分圖片下載失敗' : ''}`, 3500);
      if (S.aikey && await ask(`要現在用 AI 把這些菜單圖片辨識成表格嗎？${made.length > 1 ? '\n各地區會分開辨識，表格上方可以切換地區。' : ''}（在背景執行）`, '開始辨識')) aiMenu(p, undefined, made); } });
  viewResults(); if (IS_APP && NB.pageRead) search();
}
/* 逐一點開品項：App 在背景開網頁，一個一個點開品項讀出尺寸價格、甜度、加料（APK v3.54 以上） */
const DEEP_JS = "(function(){\nif (window.__fmDeep) return;\nvar S = window.__fmDeep = {n: 0, total: 0, out: [], stop: false, fin: false, msg: '準備中'};\nwindow.__fmDeepStop = function(){ S.stop = true; };\nwindow.__fmDeepPoll = function(){ return S.fin ? 'DONE' + JSON.stringify({t: document.title, u: location.href, x: S.base, items: S.out}) : (S.n + '/' + S.total + ' ' + S.msg); };\nvar sleep = function(ms){ return new Promise(function(r){ setTimeout(r, ms); }); };\nvar CJK = /[一-鿿]/, PRL = /^[\\s$＄NT元]*\\d{2,4}(\\.\\d+)?(\\s*[$＄]?\\s*\\d{2,4})*\\s*元?$/;\nvar txt = function(e){ return ((e && e.innerText) || '').trim(); };\nvar vis = function(e){ if (!e || !e.getBoundingClientRect) return false; var r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return false; var cs = getComputedStyle(e); return cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity !== 0; };\nvar BAD = /路.*號|街.*號|電話|營業|評分|登入|購物車|訂單|會員|\\d{1,2}:\\d{2}|總金額|合計|運費|外送費/;\n/* 品項列：最小的、同時有中文品名和一行單純價格的元素 */\nfunction isRow(e){ var t = txt(e); if (!t || t.length > 90 || t.length < 3 || !CJK.test(t) || BAD.test(t)) return false; var L = t.split(/\\n+/).map(function(s){ return s.trim(); }).filter(Boolean); if (L.length > 7 || L.length < 2) return false; return L.some(function(s){ return PRL.test(s); }) && L.some(function(s){ return CJK.test(s) && !PRL.test(s); }); }\nfunction rows(){ var all = document.querySelectorAll('body *'), out = [];\n  for (var i = 0; i < all.length; i++){ var e = all[i]; if (!isRow(e) || !vis(e)) continue; var ok = true; for (var c = e.firstElementChild; c; c = c.nextElementSibling){ if (isRow(c)){ ok = false; break; } } if (ok) out.push(e); }\n  return out; }\nvar keyOf = function(e){ return txt(e).replace(/\\s+/g, ' '); };\nvar nameOf = function(e){ var L = txt(e).split(/\\n+/).map(function(s){ return s.trim(); }).filter(function(s){ return s && CJK.test(s) && !PRL.test(s); }); return L[0] || ''; };\nfunction mark(){ var a = document.querySelectorAll('body *'); for (var i = 0; i < a.length; i++) a[i].__fmOld = vis(a[i]) ? 1 : 0; }\nfunction newBox(){ var a = document.querySelectorAll('body *'), best = null, ba = 0; for (var i = 0; i < a.length; i++){ var e = a[i]; if (e.__fmOld || !vis(e)) continue; var r = e.getBoundingClientRect(), ar = r.width * r.height; if (ar > ba && txt(e).length > 3){ ba = ar; best = e; } } return best; }\nfunction lines(){ return txt(document.body).split(/\\n+/).map(function(s){ return s.trim(); }).filter(Boolean); }\nfunction diff(base){ var cnt = {}; base.forEach(function(s){ cnt[s] = (cnt[s] || 0) + 1; }); return lines().filter(function(s){ if (cnt[s]){ cnt[s]--; return false; } return true; }); }\n/* 收合的「加料 ▼」這類區塊點開 */\nfunction expand(box){ var L = (box || document.body).querySelectorAll('*'), n = 0; for (var i = 0; i < L.length && n < 8; i++){ var e = L[i], t = txt(e); if (!vis(e) || t.length > 8 || !/^(加料|配料|加購|加點|選擇|口味|其他選項|客製|升級)/.test(t)) continue; if (e.firstElementChild && txt(e.firstElementChild) === t) continue; try { e.click(); n++; } catch (x) {} } return n; }\n/* 尺寸：點每個尺寸，讀總金額 */\nasync function sizes(box){ var out = [], L = (box || document.body).querySelectorAll('*'), seen = {};\n  for (var i = 0; i < L.length; i++){ var e = L[i], t = txt(e); if (!vis(e) || !/^(S|M|L|XL|XXL|中杯?|大杯?|小杯?|特大杯?)$/.test(t) || seen[t] || (e.firstElementChild && txt(e.firstElementChild) === t)) continue; seen[t] = 1;\n    try { e.click(); } catch (x) {} await sleep(450); var m = txt(box || document.body).match(/(總金額|小計|合計|金額)\\s*[:：]?\\s*\\$?\\s*(\\d{2,5})/); if (m) out.push(t + ' $' + m[2]); }\n  return out; }\nfunction closeBtn(box){ var a = document.querySelectorAll('body *'), best = null, bs = -1e9; var br = box ? box.getBoundingClientRect() : {left: 0, top: 0, right: innerWidth};\n  for (var i = 0; i < a.length; i++){ var e = a[i]; if (e.__fmOld || !vis(e)) continue; var r = e.getBoundingClientRect(); if (r.width > 70 || r.height > 70 || r.width < 10) continue; var t = txt(e), lab = ((e.getAttribute('aria-label') || '') + ' ' + (e.className && e.className.baseVal != null ? e.className.baseVal : e.className || '')).toLowerCase();\n    var sc = (/close|關閉|cancel|back|dismiss/.test(lab) ? 500 : 0) + (/^[×✕xX╳]$/.test(t) ? 400 : 0) + (t.length ? -50 : 0) + (r.right - br.left) - (r.top - br.top) * 2; if (r.top > br.top + 120) continue; if (sc > bs){ bs = sc; best = e; } }\n  return best; }\nasync function closeIt(base, url0){ for (var k = 0; k < 4; k++){ if (diff(base).length < 3 && location.href === url0) return true;\n    if (location.href !== url0){ history.back(); await sleep(900); continue; }\n    if (k === 0){ var b = closeBtn(S.box); if (b){ try { b.click(); } catch (x) {} await sleep(700); continue; } }\n    if (k === 1){ document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', keyCode: 27, bubbles: true})); await sleep(600); continue; }\n    if (k === 2){ var el = document.elementFromPoint(6, 40); if (el && !el.closest('a[href]') && el.__fmOld){ try { el.click(); } catch (x) {} } await sleep(700); continue; } }\n  return diff(base).length < 3; }\n(async function(){\n  try {\n    await sleep(800); S.base = txt(document.body).slice(0, 60000); var base = lines(), url0 = location.href;\n    var R = rows(), keys = [], seen = {}; R.forEach(function(e){ var k = keyOf(e); if (!seen[k]){ seen[k] = 1; keys.push(k); } }); keys = keys.slice(0, 160); S.total = keys.length;\n    for (var i = 0; i < keys.length && !S.stop; i++){\n      S.n = i + 1; var e = rows().filter(function(x){ return keyOf(x) === keys[i]; })[0]; if (!e) continue; var nm = nameOf(e); S.msg = nm;\n      mark(); try { e.scrollIntoView({block: 'center'}); } catch (x) {} await sleep(250); try { e.click(); } catch (x) {}\n      var box = null, d = []; for (var w = 0; w < 14; w++){ await sleep(250); box = newBox(); d = diff(base); if (location.href !== url0 || (box && txt(box).length > 10) || d.length > 3) break; }\n      if (!(location.href !== url0 || d.length > 3)){ continue; }\n      await sleep(500); S.box = box = newBox(); if (expand(box)){ await sleep(700); }\n      var sz = await sizes(box);\n      var body = box && txt(box).length > 20 ? txt(box) : diff(base).join('\\n');\n      S.out.push({n: nm, row: keys[i], x: body.slice(0, 4000), sz: sz});\n      var ok = await closeIt(base, url0); if (!ok){ S.stuck = (S.stuck || 0) + 1; if (S.stuck > 3) break; base = lines(); }\n    }\n  } catch (err) { S.err = String(err); }\n  S.fin = true;\n})();\n})();\n";
const NBPROG = {}; window.__nbPageProg = (id, t) => { const f = NBPROG[id]; if (f) f(String(t || '')); };
const canDeep = () => !!(IS_APP && NB.pageDeep);
function readDeep(url, onProg) { return new Promise((res, rej) => {
  if (!canDeep()) { rej(new Error('需要安裝新版 APK（v3.54 以上）才能逐一點開品項')); return; }
  const id = 'pd' + uid(), tm = setTimeout(() => { delete NBCB[id]; delete NBPROG[id]; rej(new Error('讀取太久（超過 16 分鐘），請稍後再試')); }, 16 * 60000);
  NBPROG[id] = t => { const m = t.match(/^(\d+)\/(\d+)\s*(.*)$/); if (m && onProg) onProg(+m[1], +m[2], m[3]); };
  NBCB[id] = r => { clearTimeout(tm); delete NBPROG[id]; if (!r.status) { rej(new Error(r.text || '網頁打不開')); return; } let o = {}; try { o = JSON.parse(r.text); if (typeof o === 'string') o = JSON.parse(o); } catch (e) { rej(new Error('讀到的內容格式不對')); return; }
    res({title: o.t || '', url: o.u || url, text: String(o.x || ''), items: o.items || []}); };
  NB.pageDeep(id, url, DEEP_JS); }); }
function deepText(pg) { return '【品項列表】\n' + pg.text.slice(0, 15000) + '\n\n【每個品項點開後的內容】\n' + pg.items.map(it => `◆ ${it.n}\n列表顯示：${it.row}${(it.sz || []).length ? '\n尺寸價格：' + it.sz.join('、') : ''}\n${String(it.x || '').replace(/\n{2,}/g, '\n')}`).join('\n\n'); }
const DEEP_PROMPT = `下面是 App 逐一點開線上點餐網頁每個品項後讀到的內容：先是品項列表，接著每個品項（◆ 開頭）點開後的尺寸、溫度、甜度、加料等選擇。
・品項價格以「尺寸價格」為準，每個尺寸各寫一行（品名後面括號寫尺寸，例如 品項|期間限定|絲絨可可歐蕾 (M)|85、品項|期間限定|絲絨可可歐蕾 (L)|95）；沒有尺寸價格就用列表上的價格。
・溫度、冰塊、甜度這類不另外收費的選擇寫成選項；大部分飲料都一樣的，分類寫「飲料・甜度（選一）」「飲料・溫度（選一）」；只有某個品項才有的，分類開頭寫那個品名（例如 選項|熟成酪麥奶茶・口味（選一）|無咖啡因|）。
・加料（波霸珍珠 +10元、酪梨奶蓋 +35元…）寫成加購，分類寫「加料」，每一種加料只寫一次。
・同一個品項點開後有兩個「加料」區＝每杯最多可以加 2 種料，寫一行說明：說明|加料|每杯最多加2份|（三個區就寫 3 份）。
・點開後沒有加料區的品項，全部寫在一行說明：說明|加料|不可加料：品名1、品名2|。
・「加料、溫熱飲僅提供無糖、微糖選項」「僅提供冷飲」「熱飲僅提供中杯」這類提醒寫成說明（分類寫品名或「飲料」）。
・熱量、糖量、咖啡因標示、圖片、訂購人姓名、總金額、登入後訂購這些不要寫。
・品項點開後的介紹文字、標籤或圖片說明裡如果有優惠條件（買一送一、需點兩杯、憑券、第二杯 0 元、限用一張、活動日期），照第 38 條處理：品名和價格寫成兩杯一組，條件寫成說明行。
`;
window.__nbPage = (id, ok, val) => { const f = NBCB[id]; if (f) { delete NBCB[id]; f({status: ok ? 200 : 0, text: typeof val === 'string' ? val : JSON.stringify(val || '')}); } };
const URL_PROMPT = `以下是一家台灣餐飲店「線上點餐網頁」讀出來的全部文字，裡面會夾雜按鈕、購物車、營業時間、公告、登入等無關文字。
請只整理出菜單上所有可以點的餐點，照下面的格式輸出，不可遺漏，也不可以自己編造（網頁上沒有的價格就留空）。
飲料店常見情況：
・同一品項有不同杯型價格（中杯/大杯、M/L、瓶裝），每個價格各寫一行，品名後面用括號註明，例如：品項|茶類|紅茶 (M)|30 與 品項|茶類|紅茶 (L)|35。
・甜度、冰塊、冷熱這類不另外收費的選擇，寫成選項，分類寫「飲料客製・甜度（選一）」這樣的格式。
・加料（珍珠、椰果…）有價格的寫成加購，例如：加購|加料|珍珠|10。
・「售完」「已售完」的品項照樣列出，品名後面加（售完）。
`;
function urlMenuSheet(p) {
  const u0 = p.menuUrl || (isMenuSite(p.web) ? p.web : '');
  const sh = sheet({title: '讀取線上點餐網頁', foot: '<button class="btn pri" data-a="go">讀取並整理成表格</button>'});
  sh.body.innerHTML = `<div class="field"><label>點餐網頁網址</label><div class="keyBox"><input id="uU" type="url" value="${esc(u0)}" placeholder="https://order.nidin.shop/menu/…" autocomplete="off"><button class="btn sm" data-a="paste">貼上</button></div></div>
    ${p.web && p.web !== u0 ? `<div class="small muted" style="margin:-.4rem 0 .8rem">Google 地圖上這家店的網站：<a href="#" data-a="useWeb">${esc(p.web)}</a>（點一下帶入）</div>` : ''}
    <div class="row wrap" style="margin-bottom:.8rem"><button class="btn sm" data-a="find">🔍 用 Google 搜尋這家店的點餐網頁</button>${u0 ? '<button class="btn sm" data-a="open">在瀏覽器打開看看 ↗</button>' : ''}</div>
    <div class="callout small">💡 找網址的方法：按「用 Google 搜尋」，或在 Google 地圖店家頁的「線上點餐／訂購」、店家 Facebook／LINE 官方帳號裡找到點餐連結，複製後貼到上面。<br>網頁的菜單會隨時更新，網址記住後，之後按表格下方的「重新讀取最新菜單」就能更新。</div>
    ${canDeep() ? `<button class="setR menuTg" id="uDeep" type="button" style="width:100%;text-align:left;margin:.2rem 0 .8rem"><span class="gRi">🔍</span><div class="t"><b>逐一點開每個品項</b><small>讀出每個品項的尺寸價格、甜度、溫度和加料區（例如你訂）。品項多的話要幾分鐘，在背景進行</small></div><span class="sw2 ${p.menuDeep !== false ? 'on' : ''}"></span></button>` : IS_APP ? '<div class="small muted" style="margin:-.2rem 0 .8rem">💡 更新到 APK v3.54 以上，可以逐一點開每個品項讀取尺寸和加料。</div>' : ''}
    ${IS_APP && NB.pageText ? '' : '<div class="callout warn small">' + (IS_APP ? '需要安裝 APK v1.5.0 以上才能讀取點餐網頁。' : '網頁版沒辦法讀取其他網站的內容，請在 Android App 裡使用。') + '</div>'}`;
  sh.body.addEventListener('click', async e => { const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a, inp = $('#uU', sh.body);
    if (a === 'useWeb') { e.preventDefault(); inp.value = p.web; }
    else if (a === 'paste') { try { const t = (IS_APP && NB.paste ? NB.paste() : await navigator.clipboard.readText()).trim(); const m = t.match(/https?:\/\/\S+/); if (m) inp.value = m[0]; else toast('剪貼簿裡沒有網址'); } catch (er) { toast('請長按輸入框選「貼上」'); inp.focus(); } }
    else if (a === 'find') openUrl('https://www.google.com/search?q=' + encodeURIComponent(p.name + ' ' + (p.addr || '').slice(0, 12) + ' 線上點餐 菜單'));
    else if (a === 'open') openUrl(inp.value.trim() || u0); });
  { const dg = $('#uDeep', sh.body); if (dg) dg.onclick = () => { buzz(8); p.menuDeep = p.menuDeep === false; $('.sw2', dg).classList.toggle('on', p.menuDeep !== false); }; }
  sh.foot.onclick = () => { let u = $('#uU', sh.body).value.trim(); if (!u) { toast('請先貼上點餐網頁網址'); return; } if (!/^https?:\/\//i.test(u)) u = 'https://' + u; sh.close(); urlMenu(p, u, canDeep() && p.menuDeep !== false); };
}
async function urlMenu(p, url, deep) { if (deep == null) deep = canDeep() && p.menuDeep !== false;
  if (!S.aikey) { needAiKey(); return; } if (AIJ.jobs[p.id]) { toast('這間店的 AI 工作還在進行中'); return; }
  let replace = true; if ((p.menu || []).length) { replace = await ask(`目前表格已有 ${p.menu.length} 個品項。\n按「刪掉舊的、換成新的」＝整份表格換成網頁上的最新菜單。\n按「取消」＝保留舊表格，把新結果加在後面。`, '刪掉舊的、換成新的'); }
  const t0 = Date.now(); AIJ.set(p.id, {kind: 'url', msg: '開啟點餐網頁中…'}); toast('已在背景讀取點餐網頁，完成後會自動帶入表格', 3000);
  let pg, rows = [], err = '', model = '';
  try { let body = '';
    if (deep) { AIJ.msg(p.id, '在背景打開點餐網頁，準備逐一點開品項…'); pg = await readDeep(url, (n, t, nm) => AIJ.msg(p.id, `逐一點開品項 ${n}/${t}${nm ? '・' + nm : ''}`));
      if (!pg.items.length) { AIJ.msg(p.id, '這個網頁點不開品項，改用整頁文字…'); deep = false; } else body = DEEP_PROMPT + '\n' + deepText(pg); }
    if (!deep) { pg = await readPage(url); body = pg.text; }
    if (body.replace(/\s+/g, '').length < 40) throw new Error('網頁上沒有讀到菜單文字（可能需要登入，或網址不是菜單頁）');
    p.menuUrl = url; p.menuDeep = deep || (canDeep() ? p.menuDeep : undefined); await savePlace(p);
    AIJ.msg(p.id, deep ? `讀到 ${pg.items.length} 個品項的內容，AI 整理中…` : `讀到網頁（${Math.round(body.length / 100) / 10}k 字），AI 整理中…`);
    const r = await aiRun({contents: [{role: 'user', parts: [{text: URL_PROMPT + '\n' + MENU_PROMPT.split('\n').slice(1).join('\n') + '\n\n網頁標題：' + pg.title + '\n網頁內容：\n' + body.slice(0, 90000)}]}], generationConfig: {temperature: 0, maxOutputTokens: 32768}, _deep: true},
      {prefer: 'flash', keepPartial: true, firstMs: 240000, idleMs: 90000, onText: t => AIJ.msg(p.id, `AI 整理中… 已讀到 ${parseMenu(t).length} 項`), onWait: s => AIJ.msg(p.id, `Google 限制每分鐘次數，${s} 秒後自動繼續…`)});
    rows = parseMenu(r.text); model = r.model; if (!rows.length) throw new Error('AI 在這個網頁裡找不到菜單品項');
    { const mi = menuInfo(r.text), ls = socFrom((pg.links || []).map(l => l.h)); delete ls.web; pg.info = Object.assign({}, ls, mi); }
    AILOG.add({kind: '點餐網頁', place: p.name, model, ms: Date.now() - t0, ok: true, n: rows.length, note: url.slice(0, 80)}); }
  catch (e) { err = e.code || e.idle || e.fatal ? aiErrText(e) : e.message; AILOG.add({kind: '點餐網頁', place: p.name, model: e.model || '', ms: Date.now() - t0, ok: false, err: err + '（' + url.slice(0, 80) + '）'}); }
  AIJ.set(p.id, null); if (!DB.places.includes(p)) return;
  if (!rows.length) { menuDone(p, '❌ 讀取點餐網頁失敗：' + err); return; }
  p.menu = groupMenu(replace ? rows : (p.menu || []).concat(rows)); p.menuSrc = {kind: 'url', t: Date.now(), url, model, title: pg.title}; const addI = placeInfoApply(p, pg.info || {}); await savePlace(p); if (addI.length) setTimeout(() => toast('也帶入' + addI.join('、'), 3000), 4800);
  menuDone(p, `✅ 已從點餐網頁${deep ? '（逐一點開 ' + pg.items.length + ' 個品項）' : ''}帶入 ${rows.length} 個品項，用時 ${Math.round((Date.now() - t0) / 1000)} 秒`);
}
/* 到 Google 地圖「菜單」分頁截圖 → 分享回來（Google 沒有開放菜單分頁的資料給其他 App，所以用截圖＋分享） */
function gmMenuGuide(p) {
  const sh = sheet({title: '從 Google 地圖拿菜單', full: true, foot: '<button class="btn pri" data-a="go">打開「' + esc(p.name) + '」的 Google 地圖</button>'});
  sh.body.innerHTML = `<div class="tut"><p>Google 沒有開放「菜單」分頁的照片給其他 App 讀取，所以請照下面的步驟截圖傳回來（大約 30 秒）：</p>
    <div class="steps">
      <div><b>1</b><span>按下方按鈕打開 Google 地圖，在店家頁面點上方的「<b>菜單</b>」分頁。</span></div>
      <div><b>2</b><span>點開菜單照片，放大到整張菜單看得清楚的大小。</span></div>
      <div><b>3</b><span><b>截圖</b>（通常是 電源鍵＋音量下）。菜單很長或有好幾張，就每張各截一次。</span></div>
      <div><b>4</b><span>在截圖預覽按「<b>分享</b>」→ 選「<b>日日帳本</b>」。也可以截完全部後，到相簿一次選多張分享。</span></div>
      <div><b>5</b><span>回到日日帳本會問你要存到哪一家店（已經幫你選好「${esc(p.name)}」），存好就能按 AI 辨識。</span></div></div>
    <div class="callout">💡 30 分鐘內陸續分享回來的截圖，會自動放進同一個菜單版本。</div>
    ${IS_APP && NB.sharedTake ? '' : '<div class="callout warn">這個版本還不能接收「分享」。請安裝 APK v1.4.0，或截圖後到「管理圖檔」→「新增版本」從相簿選擇。</div>'}</div>`;
  sh.foot.onclick = () => { Share.expect(p.id); sh.close(); const u = gmUrl(p); if (IS_APP && NB.openNav) NB.openNav('com.google.android.apps.maps', u, u); else openUrl(u); };
}
/* ---------- 接收其他 App「分享」過來的圖片（截圖、相簿） ---------- */
/* 分享進來的圖片要做什麼 */
function shareKind(n) { return new Promise(res => { let done = false; const sh = sheet({title: `收到 ${n} 張圖片，要拿來做什麼？`, onClose() { if (!done) res(null); }, html: `<div class="actList"><button data-k="menu">📋 店家的菜單（存到收藏的店家，可以 AI 辨識成表格）</button><button data-k="shop">🧾 消費明細（AI 讀出品項，記成一筆帳）</button><button data-k="inv">🎫 發票截圖（AI 讀發票號碼和品項）</button></div>`});
  sh.body.onclick = e => { const t = e.target.closest('[data-k]'); if (!t) return; buzz(10); done = true; sh.close(); res(t.dataset.k); }; }); }
var Share = {
  expect(id) { lsSet('fm.shareFor', {id, t: Date.now()}); },
  onNative() { this.check(); },
  async check() {
    if (!IS_APP || !NB.sharedTake || this.running) return; let L = []; try { L = JSON.parse(NB.sharedTake() || '[]'); } catch (e) {} if (!L.length) return; this.running = true;
    try { const blobs = []; for (const n of L) { try { const r = await fetch(location.origin + '/shared/' + encodeURIComponent(n)); if (r.ok) blobs.push(await r.blob()); } catch (e) {} try { NB.sharedDone(n); } catch (e) {} }
      if (!blobs.length) { toast('沒有收到可以用的圖片'); return; } while (sheets.length) sheets[sheets.length - 1].close(); const k = await shareKind(blobs.length); if (!k) return; if (k === 'shop') { showTab('Acc'); accUpload(blobs); return; } if (k === 'inv') { showTab('Inv'); invShots(blobs); return; } if (curTab !== 'Fav' && curTab !== 'Map') showTab('Fav'); this.ask(blobs); }
    finally { this.running = false; } },
  ask(blobs) {
    const f = lsGet('fm.shareFor', null); let pid = f && Date.now() - f.t < 2 * 3600e3 && DB.places.some(x => x.id === f.id) ? f.id : (M.sel || ''); let q = '';
    const urls = blobs.map(b => URL.createObjectURL(b)), cleanup = () => urls.forEach(u => URL.revokeObjectURL(u));
    const sh = sheet({title: `收到 ${blobs.length} 張圖片`, full: true, foot: '<button class="btn pri" data-a="ok">存成菜單</button>', onClose: cleanup});
    const latest = () => { const p = DB.places.find(x => x.id === pid), a = p && albumsOf(p)[0]; return a && a.src === 'share' && Date.now() - a.t < 30 * 60e3 ? a : null; };
    let mode = 'new';
    const render = () => { const p = DB.places.find(x => x.id === pid), la = latest(); if (la && mode === 'new' && !sh.modeSet) mode = 'add';
      const list = DB.places.filter(x => !q || (x.name + ' ' + (x.addr || '')).toLowerCase().includes(q.toLowerCase())).sort((a, b) => (b.id === pid) - (a.id === pid));
      sh.body.innerHTML = `<div class="thumbs" style="margin-bottom:.8rem">${urls.map(u => `<div class="th"><img src="${u}" alt=""></div>`).join('')}</div>
        <div class="field"><label>存到哪一家店的菜單</label><div class="searchBox" style="margin-bottom:.5rem"><input id="shQ" type="search" placeholder="搜尋收藏的地點…" value="${esc(q)}"></div>
          <div class="shList">${list.slice(0, 30).map(x => { const c = catOf(x.cat); return `<button class="res ${x.id === pid ? 'on' : ''}" data-id="${x.id}"><span class="rIc" style="background:${c.color}">${esc(c.icon)}</span><span class="grow"><b>${esc(x.name)}</b><small>${esc(x.addr || '')}</small></span>${x.id === pid ? '<span class="tag">已選</span>' : ''}</button>`; }).join('') || '<div class="resNote">找不到收藏的地點</div>'}</div></div>
        ${p ? `<div class="field"><label>放在</label><div class="seg" id="shM"><button data-v="new" class="${mode === 'new' ? 'on' : ''}">新的菜單版本</button><button data-v="add" class="${mode === 'add' ? 'on' : ''}" ${albumsOf(p).length ? '' : 'disabled'}>加到最新版本${albumsOf(p)[0] ? '「' + esc(albumsOf(p)[0].name) + '」' : ''}</button></div></div>` : ''}`;
      const b = $('[data-a="ok"]', sh.foot); b.disabled = !p; b.textContent = p ? `存成「${p.name}」的菜單` : '先選擇店家'; };
    render();
    sh.body.addEventListener('input', e => { if (e.target.id === 'shQ') { q = e.target.value; const pos = e.target.selectionStart; render(); const i = $('#shQ', sh.body); i.focus(); try { i.setSelectionRange(pos, pos); } catch (er) {} } });
    sh.body.addEventListener('click', e => { const r = e.target.closest('.res'); if (r) { pid = r.dataset.id; sh.modeSet = false; mode = 'new'; render(); return; } const m = e.target.closest('#shM button'); if (m && !m.disabled) { mode = m.dataset.v; sh.modeSet = true; render(); } });
    sh.foot.onclick = async () => { const p = DB.places.find(x => x.id === pid); if (!p) return; busy('存入圖片中…');
      try { p.albums = p.albums || []; let a = mode === 'add' ? albumsOf(p)[0] : null;
        if (!a) { a = {id: 'a' + uid(), name: (lsGet('fm.shareFor', {}) || {}).id === p.id ? 'Google 地圖菜單 ' + dateName() : dateName(), t: Date.now(), imgs: [], src: 'share'}; p.albums.push(a); }
        for (const b of blobs) a.imgs.push(await imgStore(b)); a.t = Math.max(a.t, Date.now() - 1); await savePlace(p); this.expect(p.id); }
      catch (er) { busy(false); toast('❌ ' + er.message); return; }
      busy(false); sh.close(); refreshAll(); buzz(30); toast(`已存進「${p.name}」的菜單（${blobs.length} 張）`, 3000); openPlace(p.id, true);
      if (S.aikey && !AIJ.jobs[p.id] && await ask('要現在用 AI 把菜單辨識成表格嗎？（在背景執行）\n如果還有其他菜單截圖要傳，可以先按取消，全部傳完再辨識。', '開始辨識')) aiMenu(p); };
  }
};
async function gPhotoPicker(p) {
  if (!S.gkey) { ask('這個功能需要 Google Maps 金鑰。\n要看設定教學嗎？', '看教學').then(y => { if (y) openTutorial('maps'); }); return; }
  const sh = sheet({title: 'Google 地圖相片 · ' + p.name, full: true, foot: '<button class="btn pri" data-a="save" disabled>存成新的菜單版本</button>'}); let L = [], sel = new Set();
  sh.body.innerHTML = '<div class="empty"><div class="spin"></div>讀取 Google 地圖相片中…</div>';
  const foot = () => { const b = $('[data-a="save"]', sh.foot); b.disabled = !sel.size; b.textContent = sel.size ? `存成新的菜單版本（${sel.size} 張）` : '先點選菜單相片'; };
  try { L = await gPhotoList(p); if (sh.closed) return; if (!L.length) { sh.body.innerHTML = '<div class="empty"><span class="big">🖼️</span>Google 地圖上沒有這家店的相片</div>'; return; }
    const th = await Promise.all(L.map(x => gPhotoUri(x.name, 480).catch(() => ''))); if (sh.closed) return; L.forEach((x, i) => x.th = th[i]);
    sh.body.innerHTML = `<div class="small muted" style="margin-bottom:.6rem">點選是菜單的相片（可多選），再按下方按鈕。相片來自 Google 地圖，著作權屬於上傳者。</div><div id="aiPick" class="small" style="margin-bottom:.6rem"></div>
      <div class="gpGrid">${L.map((x, i) => `<button class="gp" data-i="${i}">${x.th ? `<img src="${esc(x.th)}" alt="" loading="lazy">` : '<span>無法顯示</span>'}<i>✓</i>${x.by ? `<small>${esc(x.by)}</small>` : ''}</button>`).join('')}</div>`;
    foot();
    if (S.aikey) autoPick(); }
  catch (e) { if (!sh.closed) sh.body.innerHTML = `<div class="empty"><span class="big">⚠️</span>讀取失敗：${esc(e.message)}</div>`; return; }
  /* 用 AI 先幫忙挑出看起來是菜單的相片（1 次請求） */
  async function autoPick() { const o = $('#aiPick', sh.body); o.innerHTML = '<span class="spin" style="display:inline-block;width:1rem;height:1rem;vertical-align:-3px;margin:0 .4rem 0 0;border-width:2px"></span>AI 正在挑出菜單相片…';
    try { const parts = [{text: `以下依序是 ${L.length} 張餐廳相片（編號 1 到 ${L.length}）。哪幾張是「菜單或價目表」（拍到品項與價格的看板、紙本菜單、點餐單）？只回覆編號，用逗號分隔，例如：2,5。都不是就回覆 0。`}];
      for (const x of L) { if (!x.th) { parts.push({text: '（無法讀取）'}); continue; } const b = await fetchImgBlob(x.th); parts.push(await imgPart(b)); }
      const r = await aiRun({contents: [{role: 'user', parts}], generationConfig: {temperature: 0, maxOutputTokens: 200}}, {});
      const ns = (r.text.match(/\d+/g) || []).map(Number).filter(n => n >= 1 && n <= L.length); if (sh.closed) return;
      ns.forEach(n => { sel.add(n - 1); const g = $(`.gp[data-i="${n - 1}"]`, sh.body); if (g) g.classList.add('on'); }); foot();
      o.textContent = ns.length ? `✨ AI 挑出 ${ns.length} 張可能是菜單的相片，請確認後再存。` : '✨ AI 看起來這些相片裡沒有菜單，可以自己點選。'; AILOG.add({kind: '挑選菜單相片', place: p.name, model: r.model, ms: r.ms, ok: true, n: ns.length}); }
    catch (e) { if (!sh.closed) o.textContent = 'AI 沒有幫忙挑選（' + aiErrText(e) + '），請自己點選菜單相片。'; } }
  sh.body.addEventListener('click', e => { const b = e.target.closest('.gp'); if (!b) return; const i = +b.dataset.i; if (sel.has(i)) sel.delete(i); else sel.add(i); b.classList.toggle('on', sel.has(i)); foot(); });
  sh.foot.addEventListener('click', async () => { if (!sel.size) return; const idx = [...sel].sort((a, b) => a - b), a = {id: 'a' + uid(), name: 'Google 地圖相片 ' + dateName(), t: Date.now(), imgs: [], src: 'google'};
    busy('下載相片中…'); let err = '';
    for (const i of idx) { try { const u = await gPhotoUri(L[i].name, 2000), b = await fetchImgBlob(u); a.imgs.push(await imgStore(b)); } catch (e) { err = e.message; } }
    busy(false); if (!a.imgs.length) { toast('❌ ' + (err || '相片下載失敗'), 4500); return; }
    p.albums = p.albums || []; p.albums.push(a); await savePlace(p); sh.close(); refreshAll(); document.dispatchEvent(new CustomEvent('fm:job', {detail: p.id}));
    toast(`已存成新的菜單版本（${a.imgs.length} 張）${err ? '，有部分失敗：' + err : ''}`, 3500);
    if (S.aikey && await ask('要現在用 AI 把這些菜單相片辨識成表格嗎？（在背景執行）', '開始辨識')) aiMenu(p); });
}
async function webTextMenu(p) {
  if (!S.aikey) { needAiKey(); return; } if (AIJ.jobs[p.id]) { toast('這間店的 AI 工作還在進行中'); return; }
  AIJ.set(p.id, {kind: 'web', msg: '上網搜尋菜單中…'}); toast('已在背景開始搜尋，找到會自動帶入表格', 3000); const t0 = Date.now();
  const prompt = `請用 Google 搜尋台灣這家店的菜單與價格：店名「${p.name}」${p.addr ? '，地址「' + p.addr + '」' : ''}${p.phone ? '，電話 ' + p.phone : ''}。可參考店家官網、Facebook、Instagram、外送平台（foodpanda、Uber Eats）、美食部落格。\n` +
    '請只輸出一個 JSON 物件，不要其他文字：{"items":[{"category":"分類","name":"品名","price":"價格數字"}],"note":"這份菜單的來源與大約年份，一句話"}。\n規則：1) 必須確定是這一家店（同店名、同地區）。2) 只列出搜尋結果裡真的有寫到的品項與價格，不可以自行編造。3) 找不到就輸出 {"items":[],"note":"找不到的原因"}。4) 使用繁體中文。';
  let res = null, err = '';
  try { const r = await aiRun({contents: [{role: 'user', parts: [{text: prompt}]}], tools: [{google_search: {}}], generationConfig: {temperature: 0}}, {prefer: 'flash', firstMs: 120000});
    const j = parseLoose(r.text); res = {rows: (j.items || []).filter(x => x && String(x.name || '').trim()).map(x => ({c: String(x.category || '其他').trim() || '其他', n: String(x.name).trim(), p: normPrice(x.price)})), note: String(j.note || '')};
    AILOG.add({kind: '網路文字搜尋', place: p.name, model: r.model, ms: r.ms, ok: true, n: res.rows.length, note: res.note.slice(0, 80)}); }
  catch (e) { err = e.grounding || (e.code === 429 && e.zero) || (e.code === 400 && /search|tool/i.test(e.raw || '')) ? '免費版 Gemini 不能使用 Google 搜尋，請改用「到 Google 地圖的菜單截圖」' : aiErrText(e); AILOG.add({kind: '網路文字搜尋', place: p.name, model: e.model || '', ms: Date.now() - t0, ok: false, err: err + (e.raw && e.raw !== err ? '（' + e.raw.slice(0, 160) + '）' : '')}); }
  AIJ.set(p.id, null); if (!DB.places.includes(p)) return;
  if (!res || !res.rows.length) { menuDone(p, err ? '❌ ' + err : `網路上找不到「${p.name}」的菜單文字${res && res.note ? '（' + res.note + '）' : ''}，建議改用「到 Google 地圖的菜單截圖」`); return; }
  const src = {kind: 'web', t: Date.now(), note: res.note, links: []}, apply = async rep => { p.menu = groupMenu(rep ? res.rows : (p.menu || []).concat(res.rows)); p.menuSrc = src; await savePlace(p); menuDone(p, `✅ 已帶入網路上找到的 ${res.rows.length} 個品項`); };
  if (!(p.menu || []).length) { await apply(true); return; }
  buzz(40); dialog(`網路上找到「${p.name}」的 ${res.rows.length} 個品項`, `${esc(res.note)}<br><span class="small muted">網路資料可能不是最新，請以店家為準。</span><br><br>目前表格已有 ${p.menu.length} 個品項，要怎麼處理？`, [['取代原本的表格', () => apply(true)], ['加在原本的後面', () => apply(false)], ['不要帶入', null]]);
}

/* ---------- 菜單圖檔管理：每個版本一個資料夾（可放多張、可自訂名稱），最新的排最前面 ---------- */
function openAlbums(p, onChange) {
  const sh = sheet({title: '菜單圖檔 · ' + p.name, full: true, foot: '<button class="btn pri" data-a="new">＋ 新增版本（新菜單）</button>', onClose() { onChange && onChange(); }});
  const add = async (al) => { const fs = await pickImages(true); if (!fs.length) return false; busy('處理圖片中…'); try { for (const f of fs) al.imgs.push(await imgStore(f)); } catch (e) { toast('❌ ' + e.message); } busy(false); return true; };
  const render = async () => { const L = albumsOf(p); const th = await Promise.all(L.map(a => Promise.all(a.imgs.map(imgURL))));
    sh.body.innerHTML = `<div class="small muted" style="margin-bottom:.7rem">每次菜單改版就「新增版本」，舊菜單會保留。按住左邊 ⠿ 拖曳，或按 ▲▼，可以自訂版本順序（最上面＝最新版本）。連鎖店北中南價格不同時，把各區菜單分成不同版本並設定「區域」，表格就能切換區域。打開菜單圖檔時先顯示最新版本，往左滑是較舊的版本。版本名稱可以自己改（例如 2026 春季、第 3 版）。</div>` +
      (L.map((a, i) => `<div class="album" data-id="${a.id}"><div class="row"><span class="aGrip" aria-label="拖曳排序">⠿</span><span class="vTag" style="background:${i ? '#8a7a66' : '#5f9a5a'}">${i ? '舊' : '最新'}</span><input class="grow" data-k="name" value="${esc(a.name)}" maxlength="24" aria-label="版本名稱"><button class="ic sm" data-a="up" ${i ? '' : 'disabled'} aria-label="往上">▲</button><button class="ic sm" data-a="dn" ${i < L.length - 1 ? '' : 'disabled'} aria-label="往下">▼</button><button class="ic" data-a="del" style="color:var(--danger)" aria-label="刪除這個版本">🗑</button></div>
        <div class="small muted" style="margin:.25rem 0 .4rem">建立於 ${dateName(a.t)} · ${a.imgs.length} 張</div>
        <div class="rgPick"><span>區域</span>${['', ...rgSorted(REGIONS), ...(a.rg && !REGIONS.includes(a.rg) ? [a.rg] : [])].map(r => `<button data-a="rg" data-v="${esc(r)}" class="${(a.rg || '') === r ? 'on' : ''}">${r ? esc(r) : '不分區'}</button>`).join('')}</div>
        <div class="thumbs">${a.imgs.map((im, k) => `<div class="th"><img src="${th[i][k]}" data-a="view" data-i="${k}" alt=""><button class="rm" data-a="rm" data-i="${k}" aria-label="移除">✕</button></div>`).join('')}<button class="th addTh" data-a="add">＋<small>加圖片</small></button></div></div>`).join('') || '<div class="empty"><span class="big">🖼️</span>還沒有菜單圖片<br><span class="small">按下方「新增版本」從相簿選擇或拍照</span></div>'); };
  const reorder = async (from, to) => { const L = albumsOf(p); moveItem(L, from, to); L.forEach((a, k) => { a.o = k; }); await savePlace(p); render(); };
  sortable(sh.body, {item: '.album', handle: '.aGrip', scroller: sh.body, onSort: reorder});
  render();
  sh.body.addEventListener('change', e => { const t = e.target; if (t.dataset.k !== 'name') return; const a = p.albums.find(x => x.id === t.closest('.album').dataset.id); if (a) { a.name = t.value.trim() || dateName(a.t); savePlace(p); } });
  sh.body.addEventListener('click', async e => { const b = e.target.closest('[data-a]'); if (!b) return; const a = p.albums.find(x => x.id === b.closest('.album').dataset.id), i = +b.dataset.i; if (!a) return;
    if (b.dataset.a === 'add') { if (await add(a)) { await savePlace(p); render(); } }
    else if (b.dataset.a === 'up' || b.dataset.a === 'dn') { const k = albumsOf(p).indexOf(a), t = k + (b.dataset.a === 'up' ? -1 : 1); if (t >= 0 && t < p.albums.length) { buzz(15); reorder(k, t); } }
    else if (b.dataset.a === 'rg') { a.rg = b.dataset.v; await savePlace(p); render(); }
    else if (b.dataset.a === 'rgC') { const v = ((await askText('自訂區域名稱', a.rg && !REGIONS.includes(a.rg) ? a.rg : '', '例如：大葉高島屋、桃竹苗')) || '').trim().slice(0, 10); if (v) { a.rg = v; await savePlace(p); render(); } }
    else if (b.dataset.a === 'view') Viewer.open(a.imgs.map((id, k) => ({id, label: a.name + ' · 第 ' + (k + 1) + ' 張'})), i, p.name);
    else if (b.dataset.a === 'rm') { if (!await ask('要移除這張圖片嗎？', '移除', true)) return; const [im] = a.imgs.splice(i, 1); await imgDel(im); await savePlace(p); render(); }
    else if (b.dataset.a === 'del') { if (!await ask(`確定要刪除版本「${a.name}」和裡面的 ${a.imgs.length} 張圖片嗎？`, '刪除', true)) return; for (const im of a.imgs) await imgDel(im); p.albums.splice(p.albums.indexOf(a), 1); await savePlace(p); render(); } });
  sh.foot.onclick = async () => { const n = (p.albums || []).length + 1, a = {id: 'a' + uid(), name: dateName() + ((p.albums || []).some(x => x.name === dateName()) ? ' #' + n : ''), t: Date.now(), imgs: []}; if (!await add(a) || !a.imgs.length) return; p.albums = p.albums || []; p.albums.push(a); await savePlace(p); await render();
    if (S.aikey && !AIJ.jobs[p.id] && await ask('新版本已加入。\n要用 AI 把這個版本辨識成表格嗎？（在背景執行）', '開始辨識')) aiMenu(p); };
  if (!(p.albums || []).length) setTimeout(() => sh.foot.onclick(), 350);
}
function openMenuImgs(p) { const items = []; albumsOf(p).forEach((a, i) => a.imgs.forEach((id, k) => items.push({id, label: (a.rg ? '【' + a.rg + '】' : '') + (i ? '舊版本：' : '最新版本：') + a.name + (a.imgs.length > 1 ? ' · 第 ' + (k + 1) + '/' + a.imgs.length + ' 張' : '')}))); if (!items.length) { toast('還沒有菜單圖片'); return; } Viewer.open(items, 0, p.name); }

/* ---------- 收藏地點：明細 ---------- */
function openPlace(id, toMenu) {
  const p = DB.places.find(x => x.id === id); if (!p) return; let editT = false, mq = '', mc = '';
  /* 店家頁下面分兩個分頁：📋 菜單（美食）／🧾 消費紀錄（分帳），互不干擾 */
  const billDone = b => b.acc && DB.acc.recs.some(r => r.id === b.acc) || DB.acc.recs.some(r => r.src && r.src.bill === b.id);
  const oldBills = () => { const L = []; Object.keys(DB.bills || {}).sort().reverse().forEach(k => DB.bills[k].forEach(b => { if (b.place === p.id && !billDone(b)) L.push({k, b}); })); return L; };   /* 只列還沒記成帳的舊分帳明細 */
  const nBills = () => 0;   /* v3.46：以前的分帳只保留資料，不顯示也不匯入 */
  /* 消費紀錄＝記帳（同名商家）＋日常點餐＋以前的分帳，全部集中在這裡 */
  const accR = () => (DB.acc && DB.acc.recs || []).filter(r => (r.payee || '').trim() === p.name && r.type !== 'tr').sort((a, b) => (b.d + (b.t || '')).localeCompare(a.d + (a.t || '')));
  const mealR = () => { const L = []; Object.keys(DB.days || {}).sort().reverse().forEach(k => (DB.days[k] || []).forEach(m => { if (m.place === p.id) L.push({k, m}); })); return L; };
  const nRecs = () => accR().length + mealR().length + nBills();
  const recsHtml = () => { const A = accR(), mine = A.reduce((t, r) => t + (r.type === 'out' || r.type === 'loss' ? accMine(r) : 0), 0);
    return `<div class="h3 pTabH"><span class="grow">🧾 消費紀錄 <span class="muted small" style="font-weight:600">${A.length ? A.length + ' 筆・我的消費 ' + money(mine) : ''}</span></span></div>
      ${!A.length && !nBills() ? '<div class="empty">這裡還沒有記帳紀錄<br><span class="small">記一筆時「商家」選這個地點，就會出現在這裡</span></div>' : ''}
      ${A.map(accCard).join('')}
      ${nBills() ? `<div class="prSecH"><b>🧾 以前的分帳（還沒記帳）</b><span>點一下就能記成一筆帳</span></div>${oldBills().slice(0, 30).map(({k, b}) => `<button class="prMeal card" data-a="sbGo" data-k="${k}" data-id="${b.id}"><span class="grow"><b>${esc(k.slice(5).replace('-', '/'))}${b.time ? ' ' + esc(b.time) : ''}</b><small>${esc((b.items || []).slice(0, 4).map(x => x.n).join('、'))}${(b.items || []).length > 4 ? '…' : ''}</small></span><b>${money(billCalc(b).computed)}</b></button>`).join('')}` : ''}`; };
  const mealsHtml = () => { const ML = mealR(), tot = ML.reduce((t, {m}) => t + mealTotal(m), 0);
    return `<div class="h3 pTabH"><span class="grow">🍱 日常點餐 <span class="muted small" style="font-weight:600">${ML.length ? ML.length + ' 餐・共 ' + money(tot) : ''}</span></span></div>
      ${!ML.length ? '<div class="empty">這裡還沒有點餐紀錄<br><span class="small">在日常「記一餐」選這間店，就會出現在這裡</span></div>' : ''}
      ${ML.map(({k, m}) => { const ty = (DB.mcfg.types || []).find(t => t.id === m.type) || {}, n = (m.items || []).reduce((t, x) => t + (x.q || 1), 0), done = typeof mealAccRec === 'function' && mealAccRec(m);
        return `<button class="prMeal card" data-meal="${k}|${m.id}"><span class="grow"><b>${esc(k.slice(5).replace('-', '/'))} ${esc((ty.icon || '') + ' ' + (ty.name || '一餐'))}${done ? '<span class="chip ok" style="margin-left:.35rem">✓ 已記帳</span>' : ''}</b><small>${n} 份・${esc([...new Set((m.items || []).flatMap(x => isShare(x) ? x.share : [x.who]).map(id => (DB.mcfg.people.find(u => u.id === id) || {}).name).filter(Boolean))].join('、'))}</small></span><b>${money(mealTotal(m))}</b></button>`; }).join('')}`; };
  const HM = () => hasMenu(p);
  let ptab = toMenu === 'recs' || toMenu === 'meal' ? toMenu : HM() && (toMenu || (p.menu || []).length || (p.albums || []).some(a => (a.imgs || []).length) || !nRecs()) ? 'menu' : !accR().length && !nBills() && mealR().length ? 'meal' : 'recs';
  /* 區域：目前選的區域＋不分區的列 */
  if ((p.menu || []).some(r => r.g)) { const f = fixRegions(p.menu); if (f !== p.menu) { p.menu = f; savePlace(p); } }
  const regsOf = () => { const r = []; (p.menu || []).forEach(x => { if (x.g && !r.includes(x.g)) r.push(x.g); }); return rgSorted(r); };
  const curReg = () => { const r = regsOf(); if (!r.length) return ''; return r.includes(p.rgSel) ? p.rgSel : r[0]; };
  /* 不分區的舊列：這個區域已經有同名品項時就不要再顯示（避免同一品項出現兩組價格） */
  const inReg = x => { const c = curReg(); if (!c || x.g === c) return true; if (x.g) return false; const b = baseName(x.n); return !(p.menu || []).some(y => y.g === c && (y.t || 'item') === (x.t || 'item') && baseName(y.n) === b); };
  const onJob = e => { if (e.detail === p.id && !editT) render(); };
  const sh = sheet({title: p.name, full: true, onClose() { document.removeEventListener('fm:job', onJob); }}); sh.tools.innerHTML = '<button class="btn sm" data-a="edit">✎ 編輯</button>';
  document.addEventListener('fm:job', onJob);
  sh.body.addEventListener('click', e => { const b = e.target.closest('[data-tk]'); if (!b) return; e.stopPropagation(); buzz(10); const a = b.dataset.tk, ln = b.closest('[data-sid]'), s = ln && (p.spots || []).find(x => x.id === ln.dataset.sid);
    if (a === 'edit') truckEdit(p, () => render()); else if (a === 'nav' && s) navTo({name: p.name, lat: s.lat, lon: s.lon}); else if (a === 'today' && s) { s.seen = ymd(new Date()); tkSync(p); savePlace(p); render(); refreshAll(); toast('已記下今天在這裡遇到 🚚'); } }, true);
  sh.tools.onclick = () => editPlace(p, false, del => { if (del) sh.close(); else render(); });
  const save = debounce(() => savePlace(p), 400);
  /* 菜單表格：上方分類籤（全部、各分類、🧩 組合選項、➕ 加購），下面依序是品項表、組合選項、加購表 */
  const TY = r => r.t || 'item';
  const cats = () => { const s = []; (p.menu || []).forEach(r => { if (inReg(r) && TY(r) === 'item' && !s.includes(r.c)) s.push(r.c); }); return s; };
  const price = v => v !== '' && v != null && !isNaN(+v) ? '$' + esc(v) : esc(v || '');
  function rowsHtml() {
    const q = mq.trim().toLowerCase(), hit = r => inReg(r) && (!q || (r.c + ' ' + r.n).toLowerCase().includes(q)), all = (p.menu || []).filter(hit);
    const showItem = mc === '' || (mc !== '🧩' && mc !== '➕'), items = all.filter(r => TY(r) === 'item' && (mc === '' || r.c === mc)), opts = all.filter(r => TY(r) === 'opt'), adds = all.filter(r => TY(r) === 'add');
    let html = '';
    /* 同一品項的不同尺寸（M、L、瓶…）合併成一行 */
    /* 只有一種份量、而且不是 S/M/L/瓶 這類尺寸的（日式炸蝦 (4隻)、滷豆干 (3片)）＝這個品項本身的份量，留在品名裡 */
    const merge = L => { const isCol = colLabels(L), out = [], idx = {};
      L.forEach(r => { const T = labelOf(r.n); if (T.t) (temps[r.c] = temps[r.c] || new Set()).add(T.t);
        const col = isCol(r.c, T.z), b = col || !T.z ? T.n : T.n + ' (' + T.z + ')', k = r.c + '|' + b, sz = col ? T.z : '';
        if (idx[k] == null) { idx[k] = out.length; out.push({c: r.c, n: b, multi: false, v: []}); }
        const o = out[idx[k]]; if (col) o.multi = true;
        if (!o.v.some(x => x.s === sz && x.p === r.p) && !(T.t && !sz && o.v.some(x => x.p === r.p))) o.v.push({s: sz, p: r.p}); });
      return out; };
    const temps = {}, ogs = optGroups(opts, all), used = new Set(), notes = all.filter(r => TY(r) === 'note' && inReg(r)), choice = {};
    /* 卡片上方：這個系列可以選的東西（麵包、口味、醬料、冰／熱） */
    const gRow = g => `<div class="mcOR"><b>${g.ownerCat ? esc((g.owners || [g.owner]).map(o => /^[A-Z]$/.test(itemCode(o)) ? String(o).replace(SZ, '').trim() : itemKey(o)).join('、')) + '・' : ''}${esc(g.label)}</b>${g.tag ? `<span class="tag">${esc(g.tag)}</span>` : ''}<span class="mcOL">${g.L.map(r => `<span>${esc(r.n)}${r.p ? `<em>+$${esc(r.p)}</em>` : ''}</span>`).join('')}</span></div>`;
    const gSig = g => g.label + '|' + g.L.map(r => r.n + r.p).join(',');
    /* 卡片上方：整個系列共用的選擇；每個品項都有一模一樣的專屬選項（例如每杯咖啡都能選冰／熱）也合併到上方，其餘的放在各品項下面 */
    /* 所有選項都統一放在卡片上方：共用的寫選項名稱；專屬某個品項的寫出是哪個品項（例如「厚厚好食口味」「厚片抹醬」）；每個品項都一模一樣的（例如每杯都能選冰／熱）合併成一行 */
    const optPlan = (c, rs, skip) => { const names = rs.map(r => r.n), per = rs.map(r => groupsFor(c, r.n, names, ogs).filter(g => !(skip && skip.has(g.c)))); rs.forEach(r => groupsFor(c, r.n, names, ogs).forEach(g => used.add(g.c)));
      const same = (per[0] || []).filter(g => per.length > 1 && per.every(L => L.some(x => gSig(x) === gSig(g)))), sig = new Set(same.map(gSig)), top = same.map(g => Object.assign({}, g, {ownerCat: ''})), seen = new Set();
      per.forEach((L, i) => L.forEach(g => { if (sig.has(gSig(g)) || seen.has(g.c)) return; seen.add(g.c); const orig = ogs.find(x => x.c === g.c), gi = groupItem(orig, names);
        top.push(Object.assign({}, g, {label: gi ? (orig.label.includes(gi) || lcsStr(orig.label, gi).length >= 2 ? orig.label : gi + '・' + orig.label) : g.label})); }));
      const tp = temps[c] ? [...temps[c]] : []; if (tp.length > 1 && !top.some(g => /溫度/.test(g.label))) top.push({label: '溫度', tag: '', L: tp.map(n => ({n, p: ''}))});
      const seenS = new Map(), uniq = top.filter(g => { const k = g.L.map(r => r.n + r.p).join(',') + '|' + (/溫度/.test(g.label) ? '溫度' : g.label), o = seenS.get(k); if (o) { if (o.ownerCat && g.ownerCat && g.owner !== o.owner) (o.owners = o.owners || [o.owner]).push(g.owner); return false; } seenS.set(k, g); return true; });   /* 兩個品項有一模一樣的專屬選項（A 套餐、C 套餐都能選雞塊或小菜）：合併成一行，標出是哪幾個品項 */
      return {strip: uniq.length ? `<div class="mcO">${uniq.map(gRow).join('')}</div>` : '', under: []}; };
    /* 每個分類一張卡片：分類名稱 → 「品名｜S｜M｜L｜瓶」標題列（只列這個分類有的尺寸，由小到大）→ 品項，沒有的尺寸寫「-」 */
    const cards = (L0, pre, cls) => { const L = merge(L0), cs = [], by = {}; L.forEach(r => { if (!by[r.c]) { by[r.c] = []; cs.push(r.c); } by[r.c].push(r); });
      const has = x => x.p !== '' && x.p != null, pr = v => pre + price(v);
      /* 勾選框式的選項（原味｜辣味、一般量｜麵量加大 +10）：像菜單一樣變成欄位，價格直接算好；註明除外的品項那一欄空白 */
      const isColG = g => !g.multi && g.L.length >= 2 && g.L.length <= 3 && g.L.every(o => String(o.n).length <= 6) && !/溫度|冰|熱|甜|糖/.test(g.label);
      const colPlan = (c, rs) => { const names = rs.map(r => r.n);
        return rs.map(r => { if (r.multi || /套餐/.test(r.n)) return null;   /* 套餐（A 套餐：主餐、小菜、飲料都要選）的選項不變成欄位，統一列在上方 */ const g = groupsFor(c, r.n, names, ogs).find(isColG); if (g) return {g, ex: false};
          const ex = ogs.find(o => isColG(o) && ownsGroup(c, o) && (o.excl || []).some(x => r.n === x || r.n.includes(x) || String(r.n).replace(SZ, '').trim() === x)); return ex ? {g: ex, ex: true} : null; }); };
      return cs.map(c => { const rs = by[c], szs = [], cp = pre ? rs.map(() => null) : colPlan(c, rs), skip = new Set(cp.filter(Boolean).map(x => x.g.c)), plan = pre ? {strip: '', under: []} : optPlan(c, rs, skip), nm = (r, i) => `<td class="n">${esc(r.n)}${(plan.under[i] || []).length ? `<div class="mcIO">${plan.under[i].map(g => `<span><b>${esc(g.label)}</b>${g.L.map(o => esc(o.n) + (o.p ? `<em>+$${esc(o.p)}</em>` : '')).join('／')}</span>`).join('')}</div>` : ''}</td>`;
        /* 有欄位整欄都沒有價格（例如可頌那欄只是勾選框）：代表同價、只是可以選 → 收成一個價格，欄位名稱變成選項 */
        const allLab = [...new Set(rs.flatMap(r => r.multi ? r.v.map(x => x.s).filter(Boolean) : []))], emptyLab = allLab.filter(z => !rs.some(r => r.v.some(x => x.s === z && has(x))));
        if (!pre && emptyLab.length && emptyLab.length < allLab.length) { choice[c] = allLab; rs.forEach(r => { if (!r.multi) return; r.v = r.v.filter(x => has(x)).map(x => ({s: '', p: x.p})); r.multi = false; }); }
        rs.forEach(r => { if (r.multi) r.v.forEach(x => { if (x.s && has(x) && !szs.includes(x.s) && !TEMP_RE.test(x.s)) szs.push(x.s); }); }); szs.sort((a, b) => szRank(a) - szRank(b));
        /* 只標「熱」沒寫尺寸的價格：剛好缺一個尺寸時就放進那一欄，否則另外開一欄 */
        rs.forEach(r => { if (r.multi) r.v.forEach(x => { if (x.s || !has(x)) return; const miss = szs.filter(z => !r.v.some(y => y.s === z && has(y))); x.s = miss.length === 1 ? miss[0] : '一般'; if (!szs.includes(x.s)) szs.unshift(x.s); }); });
        rs.forEach(r => r.v.forEach(x => { if (!TEMP_RE.test(x.s)) return; const miss = szs.filter(z => !r.v.some(y => y.s === z && has(y))); if (miss.length === 1) x.s = miss[0]; else if (!szs.includes(x.s)) szs.push(x.s); }));
        const nc = szs.length || 1, head = `<tr class="sh"><th class="n">品名</th>${szs.length ? szs.map(z => `<th class="s">${esc(z)}</th>`).join('') : '<th class="s pr">價格</th>'}</tr>`;
        const body = rs.map((r, ri) => { const vs = r.v.filter(has);
          if (!szs.length || !r.multi) { const ps = [...new Set(vs.map(x => x.p))]; return `<tr>${nm(r, ri)}<td class="s pr${ps.length ? '' : ' na'}${nc > 1 ? ' one' : ''}"${nc > 1 ? ` colspan="${nc}"` : ''}>${ps.length ? ps.map(pr).join(' / ') : '-'}</td></tr>`; }
          return `<tr>${nm(r, ri)}${szs.map(z => { const ps = [...new Set(vs.filter(x => x.s === z).map(x => x.p))]; return `<td class="s${ps.length ? '' : ' na'}${ps.length > 1 ? ' dup' : ''}">${ps.length ? ps.map(pr).join('<br>') : '-'}</td>`; }).join('')}</tr>`; }).join('');
        const nts = pre ? [] : notes.filter(r => r.c === c), ch = choice[c], extra = (ch ? `<div class="mcOR"><b>選擇</b><span class="tag">選一</span><span class="mcOL">${ch.map(z => `<span>${esc(z)}</span>`).join('')}</span></div>` : '') + nts.map(r => `<div class="mcN">ⓘ ${esc(r.n)}</div>`).join('');
        const strip = extra ? (plan.strip ? plan.strip.replace(/<\/div>$/, extra + '</div>') : `<div class="mcO">${extra}</div>`) : plan.strip;
        let tables = `<table class="piv ${nc >= 4 ? 'many' : ''}">${head}${body}</table>`;
        if (cp.some(Boolean)) { /* 依序分段：同一組欄位的品項放同一張表 */
          const segs = []; rs.forEach((r, ri) => { const k = cp[ri] ? cp[ri].g.c : ''; const last = segs[segs.length - 1]; if (last && last.k === k) last.i.push(ri); else segs.push({k, g: cp[ri] && cp[ri].g, i: [ri]}); });
          tables = segs.map(sg => { if (!sg.g) return `<table class="piv">${head}${sg.i.map(ri => body.split('</tr>')[ri] + '</tr>').join('')}</table>`;
            const G = sg.g.L, hd = `<tr class="sh"><th class="n">品名</th>${G.map(o => `<th class="s">${esc(o.n)}${numP(o.p) ? `<small>+$${numP(o.p)}</small>` : ''}</th>`).join('')}</tr>`;
            return `<table class="piv ckT">${hd}${sg.i.map(ri => { const r = rs[ri], bp = numP((r.v.find(has) || {}).p), ex = cp[ri].ex;
              return `<tr>${nm(r, ri)}${G.map(o => { const blank = ex && numP(o.p); return `<td class="s${blank ? ' na' : ''}">${blank ? '' : r.v.some(has) ? pr(bp + numP(o.p)) : '-'}</td>`; }).join('')}</tr>`; }).join('')}</table>`; }).join(''); }
        return `<div class="mcard ${cls || ''}"><div class="mcH">${esc(c)}<span>${rs.length}</span></div>${strip}<div class="mcB">${tables}</div></div>`; }).join(''); };
    if (showItem && items.length) html += cards(items, '');
    const gsLeft = ogs.filter(g => !used.has(g.c) && (mc === '' || mc === '🧩' || ownsGroup(mc, g) === false && mc === '🧩'));
    if ((mc === '' || mc === '🧩') && gsLeft.length) html += `<div class="mSec">🧩 組合選項<small>依步驟挑選，已含在主餐價格內</small></div>` + gsLeft.map(g => `<div class="optG"><div class="optH"><b>${esc(g.owner ? g.owner + '・' + g.label : g.label)}</b>${g.tag ? `<span class="tag">${esc(g.tag)}</span>` : ''}</div><div class="optL">${g.L.map(r => `<span>${esc(r.n)}${r.p ? ' <em>+' + esc(r.p) + '</em>' : ''}</span>`).join('')}</div></div>`).join('');
    if ((mc === '' || mc === '➕') && adds.length) html += `<div class="mSec">➕ 加購・加價</div>` + cards(adds, '+', 'add');
    return html || '<div class="empty" style="padding:1rem">找不到符合的品項</div>';
  }
  function tableHtml() {
    const rows = p.menu || []; if (!rows.length && !editT) return `<div class="empty" style="padding:1.2rem"><span class="muted">還沒有菜單表格。<br>可以用菜單照片「✨ Gemini 辨識」、「🤖 Claude 辨識」、「🌐 上網找菜單」，或手動建立。</span><div style="margin-top:.7rem"><button class="btn sm" data-a="tEdit">✎ 手動建立表格</button></div></div>`;
    if (editT) return `${curReg() ? `<div class="callout small" style="margin:0 0 .5rem">正在編輯「${esc(curReg())}」的菜單（不分區的品項也會顯示）。</div>` : ''}<div class="small muted" style="margin-bottom:.4rem">類型：品項＝有價格的餐點；選項＝組合式菜單可挑選的東西（分類寫「步驟（選幾種）」，例如：主食（選一））；加購＝加購區、加價。</div>
      <table class="mtable edit"><thead><tr><th style="width:4.6rem">類型</th><th style="width:26%">分類</th><th>品名</th><th style="width:18%" class="p">價格</th><th></th></tr></thead><tbody>${rows.map((r, i) => !inReg(r) ? '' : `<tr><td><select data-i="${i}" data-k="t">${[['item', '品項'], ['opt', '選項'], ['add', '加購'], ['note', '說明']].map(([v, l]) => `<option value="${v}" ${TY(r) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></td><td><input data-i="${i}" data-k="c" value="${esc(r.c)}"></td><td><input data-i="${i}" data-k="n" value="${esc(r.n)}"></td><td><input data-i="${i}" data-k="p" value="${esc(r.p)}" inputmode="decimal" style="text-align:right"></td><td class="x"><button class="ic" data-a="tDel" data-i="${i}" style="color:var(--danger);width:2rem;height:2rem">✕</button></td></tr>`).join('')}</tbody></table>
      <div class="row wrap" style="margin-top:.6rem"><button class="btn sm" data-a="tAdd">＋ 新增一列</button><button class="btn sm danger" data-a="tClear">清空表格</button><span class="grow"></span><button class="btn sm pri" data-a="tEdit">完成</button></div>`;
    const RR = rows.filter(inReg), cs = cats(), nO = RR.filter(r => TY(r) === 'opt').length, nA = RR.filter(r => TY(r) === 'add').length, regs = regsOf(), cr = curReg();
    if (mc && !cs.includes(mc) && !(mc === '🧩' && nO) && !(mc === '➕' && nA)) mc = ''; const src = p.menuSrc;
    return `${regs.length ? `<div class="regBar"><span>📍 區域</span><div class="seg">${regs.map(r => `<button data-a="mr" data-r="${esc(r)}" class="${r === cr ? 'on' : ''}">${esc(r)}</button>`).join('')}</div></div>${regs.length > 1 ? '<div class="regHint">長按區域可以拖曳調整順序</div>' : ''}` : ''}<div class="mcats noSel"><button class="chip ${mc ? '' : 'on'}" data-a="mc" data-c="">全部 <span class="n">${RR.length}</span></button>${cs.map(c => `<button class="chip ${mc === c ? 'on' : ''}" data-a="mc" data-c="${esc(c)}">${esc(c)} <span class="n">${RR.filter(r => TY(r) === 'item' && r.c === c).length}</span></button>`).join('')}${nO ? `<button class="chip ${mc === '🧩' ? 'on' : ''}" data-a="mc" data-c="🧩">🧩 組合選項 <span class="n">${nO}</span></button>` : ''}${nA ? `<button class="chip ${mc === '➕' ? 'on' : ''}" data-a="mc" data-c="➕">➕ 加購 <span class="n">${nA}</span></button>` : ''}</div>
      <div class="row" style="margin-bottom:.55rem"><div class="searchBox grow"><input id="mq" type="search" placeholder="搜尋品名…" value="${esc(mq)}"></div><button class="btn sm" data-a="tEdit">✎ 編輯表格</button></div>
      <div id="mBody">${rowsHtml()}</div>
      ${src && src.kind === 'chain' ? `<div class="small muted" style="margin-top:.5rem">🍔 ${chainVer(src.ver)} 整理的${esc((chainOf(p) || {}).name || '')}菜單（網路整理，價格以門市為準）<br><button class="btn sm" data-a="chainUp" style="margin-top:.4rem">🔄 檢查新菜單</button>${((chainOf(p) || {}).pages || []).length ? ' <button class="btn sm" data-a="chainWeb" style="margin-top:.4rem">🌐 從官網讀取</button>' : ''} <button class="btn sm" data-a="urlOpen" style="margin-top:.4rem">打開官網 ↗</button></div>` : ''}
      ${src && src.kind === 'url' ? `<div class="small muted" style="margin-top:.5rem">🔗 ${dateName(src.t)} 從點餐網頁整理${src.title ? '（' + esc(src.title.slice(0, 40)) + '）' : ''}，請核對價格。<br><button class="btn sm" data-a="urlRe" style="margin-top:.4rem">🔄 重新讀取最新菜單</button> <button class="btn sm" data-a="urlOpen" style="margin-top:.4rem">打開網頁 ↗</button></div>` : ''}
      ${src && src.kind === 'web' ? `<div class="callout warn small" style="margin-top:.6rem">🌐 這份表格是 ${dateName(src.t)} 從網路搜尋整理的，可能不是最新，請以店家為準。${src.note ? '<br>' + esc(src.note) : ''}</div>` : src && src.kind === 'ai' ? `<div class="small muted" style="margin-top:.5rem">✨ 由菜單圖檔「${esc(src.ver || '')}」辨識（${dateName(src.t)}${src.model ? '・' + esc(aiShort(src.model.split('、')[0])) : ''}），請核對價格是否正確。${src.partial ? '<br>⚠️ 這次結果可能不完整。' : ''}${src.model && /lite/.test(src.model) ? '<br><button class="btn sm" data-a="aiF" style="margin-top:.4rem">用較準的 Flash 重新辨識（每天約 20 次）</button>' : ''}</div>` : ''}`;
  }
  if ((p.menu || []).length) { const g = groupMenu(p.menu); if (g.some((r, i) => r.c !== p.menu[i].c || r.n !== p.menu[i].n || r.t !== p.menu[i].t)) { p.menu = g; savePlace(p); } }
  function render() {
    const c = catOf(p.cat), hi = hoursIdx(p), ni = imgCount(p), nv = (p.albums || []).length, job = AIJ.jobs[p.id]; sh.title(p.name);
    const top = sh.body.scrollTop;
    sh.body.innerHTML = `<div class="dHero" style="--c:${c.color}"><div class="ico">${esc(c.icon)}</div><div class="grow"><h2>${esc(p.name)}</h2>
        <div style="margin:.3rem 0"><span class="tag" style="--c:${c.color}">${esc(c.name)}</span>${p.rating ? ` <span class="small muted">⭐ ${p.rating}${p.ratingN ? '（' + p.ratingN + ' 則）' : ''}</span>` : ''}</div>
        ${stateHtml(p) ? `<div class="small muted row" style="gap:.35rem">${stateHtml(p)}</div>` : ''}</div></div>
      <div class="dActs" style="--n:${(n => n <= 3 ? n : n === 4 ? 2 : n <= 6 ? 3 : 4)(3 + !!p.phone + !!(p.web || p.ig || p.fb || p.line) + !!(S.gkey && !isTruck(p)) + !!HM())}"><button class="btn olive" data-a="nav"><span>🧭</span>導航</button><button class="btn" data-a="gm"><span>🗺️</span>Google 地圖</button><button class="btn" data-a="show"><span>📍</span>在地圖上看</button>
        ${p.phone ? '<button class="btn" data-a="tel"><span>📞</span>撥打電話</button>' : ''}${p.web || p.ig || p.fb || p.line ? `<button class="btn" data-a="web"><span>${p.ig || p.fb || p.line ? '📱' : '🌐'}</span>${p.ig || p.fb || p.line ? '社群・網站' : '網站'}</button>` : ''}${HM() ? `<button class="btn" data-a="rv"><span>⭐</span>美食評論</button>` : ''}${S.gkey && !isTruck(p) ? '<button class="btn" data-a="gfill"><span>🔄</span>更新資訊</button>' : ''}</div>
      ${isTruck(p) ? truckInfoHtml(p) : ''}<div class="info">${isTruck(p) ? '' : `<div class="ln" data-a="copyAddr"><span class="k">📍</span><span class="v">${esc(p.addr || '（尚未填寫地址）')}</span></div>`}
        <div class="ln"><span class="k">🕒</span><span class="v hours">${(p.hours || []).length ? p.hours.map((h, i) => `<div class="${i === hi ? 'td' : ''}">${esc(h)}</div>`).join('') : '<span class="muted">（尚未填寫營業時間' + (isTruck(p) ? '，可以按右上「編輯」自己填' : S.gkey ? '，可按上方「更新資訊」從 Google 帶入' : '') + '）</span>'}</span></div>
        ${p.phone ? `<div class="ln"><span class="k">📞</span><span class="v">${esc(p.phone)}</span></div>` : ''}
        ${p.note ? `<div class="ln"><span class="k">📝</span><span class="v" style="white-space:pre-wrap">${esc(p.note)}</span></div>` : ''}</div>
      ${HM() ? '' : '<div id="menuTop"></div>'}${(() => { const sm = HM() || mealR().length > 0, n = (HM() ? 1 : 0) + 1 + (sm ? 1 : 0);   /* 日常點餐只給有菜單的店（或已經有點餐紀錄的）；洗衣店、加油站只有消費紀錄 */
        return `<div class="pTabs t${n} ${n < 2 ? 'hide' : ''}" id="${HM() ? 'menuTop' : 'menuTop2'}">${HM() ? `<button data-pt="menu" class="${ptab === 'menu' ? 'on' : ''}">📋 菜單</button>` : ''}<button data-pt="recs" class="${ptab === 'recs' ? 'on' : ''}">🧾 消費紀錄</button>${sm ? `<button data-pt="meal" class="${ptab === 'meal' ? 'on' : ''}">🍱 日常點餐</button>` : ''}</div>`; })()}
      ${ptab === 'recs' ? recsHtml() : ptab === 'meal' ? mealsHtml() : `      <div class="h3 pTabH"><span class="grow">📋 菜單 <span class="muted small" style="font-weight:600">${(p.menu || []).length ? p.menu.length + ' 個品項' : ''}</span></span></div>
      ${job ? `<div class="jobBar"><span class="spin"></span><span class="grow">${esc(job.msg || 'AI 處理中…')}<small>在背景執行中，完成後會自動帶入，可以先離開這個畫面</small></span></div>` : ''}
      <div class="mBtns"><button class="btn pri" data-a="imgs" ${ni ? '' : 'disabled'}>🖼️ 打開菜單圖檔${ni ? `（${nv > 1 ? nv + ' 個版本・' : ''}${ni} 張）` : ''}</button><button class="btn" data-a="albums">🗂️ ${ni ? '管理圖檔' : '加入菜單圖片'}</button>
        <button class="btn olive" data-a="ai" ${job ? 'disabled' : ''}>✨ Gemini 辨識</button><button class="btn olive" data-a="claude" ${job ? 'disabled' : ''}>🤖 Claude 辨識</button><button class="btn olive mWide" data-a="webm" ${job ? 'disabled' : ''}>🌐 上網找菜單</button></div>${S.aikey && aiLeftText() ? `<div class="small muted" style="margin:-.3rem 0 .7rem">${esc(aiLeftText())}（每天 ${AIQ.resetAt()} 重置）</div>` : ''}
      <div id="mtWrap">${tableHtml()}</div>`}`;
    sh.body.scrollTop = top;
  }
  sh.body.addEventListener('input', e => { const t = e.target; if (t.id === 'mq') { mq = t.value; $('#mBody', sh.body).innerHTML = rowsHtml(); return; }
    if (t.dataset.k) { p.menu[+t.dataset.i][t.dataset.k] = t.value; save(); } });
  sh.body.addEventListener('change', e => { const t = e.target; if (t.dataset.k === 't') { p.menu[+t.dataset.i].t = t.value; save(); } });
  sh.body.addEventListener('click', async e => { const rc = e.target.closest('.acR[data-r]'); if (rc) { buzz(8); const r = DB.acc.recs.find(x => x.id === rc.dataset.r); if (r) { await accEdit(r); render(); } return; }
    const ml = e.target.closest('[data-meal]'); if (ml) { buzz(8); const [k, id] = ml.dataset.meal.split('|'), m = (DB.days[k] || []).find(x => x.id === id); if (m) { Meal.sel = k; const d = ymdDate(k); Meal.ym = [d.getFullYear(), d.getMonth()]; openOrder(m); } return; }
    const pt = e.target.closest('[data-pt]'); if (pt) { buzz(10); if (ptab !== pt.dataset.pt) { ptab = pt.dataset.pt; render(); } return; } const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a, i = +b.dataset.i;
    if (a === 'nav') navTo(p); else if (a === 'gm') openUrl(gmUrl(p)); else if (a === 'tel') openUrl('tel:' + p.phone.replace(/[^\d+]/g, '')); else if (a === 'rv') openReviews(p.id); else if (a === 'web') { if (p.ig || p.fb || p.line) socialSheet(p, render); else openUrl(p.web); }
    else if (a === 'show') { while (sheets.length) sheets[sheets.length - 1].close(); selectPlace(p.id, true); }
    else if (a === 'sbNew') { while (sheets.length) sheets[sheets.length - 1].close(); newBill(p); }
    else if (a === 'sbGo') { while (sheets.length) sheets[sheets.length - 1].close(); gotoBill(b.dataset.k, b.dataset.id); }
    else if (a === 'copyAddr') { if (p.addr) copyText(p.addr); }
    else if (a === 'lnk') { e.preventDefault(); const l = (p.menuSrc.links || [])[i]; if (l) openUrl(l.uri); }
    else if (a === 'gfill') { busy('向 Google 更新資訊…'); try { await gFill(p); await savePlace(p); refreshAll(); toast('已更新營業時間等資訊'); } catch (er) { toast('❌ ' + er.message, 4000); } busy(false); render(); }
    else if (a === 'imgs') openMenuImgs(p); else if (a === 'albums') openAlbums(p, () => { render(); refreshAll(); });
    else if (a === 'ai') aiMenu(p); else if (a === 'claude') claudeMenu(p); else if (a === 'aiF') aiMenu(p, 'flash'); else if (a === 'chainWeb') { buzz(10); chainWeb(p); } else if (a === 'chainUp') { buzz(10); chainCheck(p).then(() => render && render()); } else if (a === 'urlRe') urlMenu(p, p.menuUrl || p.menuSrc.url); else if (a === 'urlOpen') openUrl(p.menuUrl || p.menuSrc.url || (chainOf(p) || {}).url); else if (a === 'webm') webMenu(p);
    else if (a === 'mc') { mc = b.dataset.c; $('#mtWrap', sh.body).innerHTML = tableHtml(); }
    else if (a === 'mr') { p.rgSel = b.dataset.r; mc = ''; savePlace(p); $('#mtWrap', sh.body).innerHTML = tableHtml(); }
    else if (a === 'tEdit') { editT = !editT; p.menu = (p.menu || []).filter(r => (r.c + r.n + r.p).trim()); if (!editT) p.menu = groupMenu(p.menu); if (editT && !p.menu.length) p.menu.push({c: '', n: '', p: ''}); await savePlace(p); render(); refreshAll(); }
    else if (a === 'tAdd') { const l = p.menu[p.menu.length - 1]; p.menu.push(Object.assign({t: l ? TY(l) : 'item', c: l ? l.c : '', n: '', p: ''}, curReg() ? {g: curReg()} : {})); $('#mtWrap', sh.body).innerHTML = tableHtml(); const ins = $$('#mtWrap input[data-k="n"]', sh.body); ins[ins.length - 1].focus(); }
    else if (a === 'tDel') { p.menu.splice(i, 1); save(); $('#mtWrap', sh.body).innerHTML = tableHtml(); }
    else if (a === 'tClear') { if (await ask('確定要清空整個菜單表格嗎？（圖片不會被刪除）', '清空', true)) { p.menu = []; delete p.menuSrc; editT = false; await savePlace(p); render(); refreshAll(); } } });
  sortable(sh.body, {item: '.regBar .seg button', axis: 'x', get scroller() { return $('.regBar .seg', sh.body) || sh.body; }, onSort(from, to) {
    const L = regsOf(); moveItem(L, from, to); const O = rgSorted([...new Set(REGIONS.concat(S.rgOrd || []))]); S.rgOrd = L.concat(O.filter(r => !L.includes(r))); saveS(); $('#mtWrap', sh.body).innerHTML = tableHtml(); }});
  render(); if (toMenu) { const t = $('#menuTop', sh.body); if (t) setTimeout(() => { sh.body.scrollTop = t.offsetTop - 8; }, 50); }
}

/* ---------- 收藏地點：新增／編輯 ---------- */
/* 收藏分類、食譜分類：⚙️ 新增・編輯 */
function placeCatManage(onNew) { return listManage({title: '🗂️ 收藏分類・新增・編輯', items: () => DB.cats, icon: c => esc(c.icon), name: c => c.name, sub: c => placesIn(c.id).length + ' 間', onEdit: c => new Promise(r => editCat(c, () => r(), 'place')), onAdd: () => new Promise(r => editCat(null, c => { if (c && onNew) onNew(c); r(); }, 'place')), onSort: (f, t) => { moveItem(DB.cats, f, t); saveCats(); refreshAll(); }, addLabel: '＋ 新增分類'}); }
function recCatManage(onNew) { return listManage({title: '📚 食譜分類・新增・編輯', items: () => DB.rcats, icon: c => esc(c.icon), name: c => c.name, sub: c => DB.recipes.filter(r => r.cat === c.id).length + ' 道', onEdit: c => new Promise(r => editCat(c, () => r(), 'recipe')), onAdd: () => new Promise(r => editCat(null, c => { if (c && onNew) onNew(c); r(); }, 'recipe')), onSort: (f, t) => { moveItem(DB.rcats, f, t); saveRcats(); if (curTab === 'Rec') renderRec(); }, addLabel: '＋ 新增分類'}); }
function editPlace(src, isNew, done) {
  const d = JSON.parse(JSON.stringify(src));
  const sh = sheet({title: isNew ? '加入收藏' : '編輯地點', full: true, foot: `${isNew ? '' : '<button class="btn danger" data-a="del" style="flex:0 0 auto">刪除</button>'}<button class="btn pri" data-a="ok">${isNew ? '加入收藏' : '儲存'}</button>`});
  function cat2Html() { return DB.cats.filter(c => c.id !== d.cat).map(c => `<button data-c2="${c.id}" class="${(d.cats2 || []).includes(c.id) ? 'on' : ''}" style="--c:${c.color}">${(d.cats2 || []).includes(c.id) ? '✓ ' : ''}${esc(c.icon)} ${esc(c.name)}</button>`).join('') || '<span class="small muted">先新增其他分類</span>'; }
  function catHtml() { return DB.cats.map(c => `<button data-c="${c.id}" class="${d.cat === c.id ? 'on' : ''}" style="--c:${c.color}">${esc(c.icon)} ${esc(c.name)}</button>`).join('') + '<button data-c="+" class="mng">新增・編輯</button>'; }
  function fill() { sh.body.innerHTML = `
    <div class="field"><label>名稱</label><input id="eN" value="${esc(d.name)}" placeholder="例如：HEN厚食早午餐"></div>
    <div class="field"><label>主要分類（旗子顏色會跟著它）</label><div class="catPick" id="eC">${catHtml()}</div></div>
    <div class="field"><label>也放在這些分類（可以複選，例如午餐、晚餐都會去）</label><div class="catPick also" id="eC2">${cat2Html()}</div><div class="small muted" style="margin-top:.3rem">同一個地點放在好幾個分類，各分類都找得到它，但總數只算一次。</div></div>
    <div class="field"><label>地址</label><div class="apRow"><input id="eA" value="${esc(d.addr)}" placeholder="地址"><button class="btn" data-a="relo">📍 依地址定位</button></div>${(() => { const tw = posTown(d.lat, d.lon), at = addrTown(d.addr); return tw ? `<div class="small ${at && (tw.c !== at.c || tw.t !== at.t) ? 'eWarn' : 'muted'}" style="margin-top:.3rem">${at && (tw.c !== at.c || tw.t !== at.t) ? `⚠️ 地圖上的位置在 <b>${esc(tw.c + tw.t)}</b>，和地址的 ${esc(at.c + at.t)} 不一樣，按「📍 依地址定位」修正` : `📍 地圖位置：${esc(tw.c + tw.t)}`}</div>` : ''; })()}</div>
    <div class="field"><label>營業時間（每行一天）</label><textarea id="eH" rows="7" placeholder="星期一: 06:00 – 13:00&#10;星期二: 06:00 – 13:00&#10;…">${esc((d.hours || []).join('\n'))}</textarea>
      ${S.gkey ? '<button class="btn sm olive" data-a="g" style="margin-top:.4rem">🔄 從 Google 地圖帶入地址、營業時間、電話</button>' : '<div class="small muted" style="margin-top:.3rem">設定 Google Maps 金鑰後，可以自動從 Google 帶入營業時間。<button class="btn sm" data-a="key">看教學</button></div>'}</div>
    <div class="field"><label>電話</label><input id="eP" value="${esc(d.phone || '')}" inputmode="tel" placeholder="電話"></div>
    <div class="field"><label>Instagram・Facebook・LINE・網站</label><div class="socIn"><input id="eIG" value="${esc(d.ig || '')}" placeholder="Instagram 網址或 @帳號" autocomplete="off"><input id="eFB" value="${esc(d.fb || '')}" placeholder="Facebook 網址或粉專名稱" autocomplete="off"><input id="eLN" value="${esc(d.line || '')}" placeholder="LINE 網址或 @帳號" autocomplete="off"><input id="eWB" value="${esc(d.web || '')}" placeholder="網站 https://…" inputmode="url" autocomplete="off"></div></div>
    <div class="field"><label>備註</label><textarea id="eM" rows="2" placeholder="推薦餐點、停車資訊、公休日…">${esc(d.note || '')}</textarea></div>
    <div class="small muted">座標：${(+d.lat).toFixed(6)}, ${(+d.lon).toFixed(6)}${isNew ? '<br>💡 菜單圖片與表格，加入收藏後在「詳細資料」裡新增。' : ''}</div>`; }
  const read = () => { d.name = $('#eN', sh.body).value.trim(); d.addr = $('#eA', sh.body).value.trim(); d.hours = $('#eH', sh.body).value.split('\n').map(s => s.trim()).filter(Boolean); d.phone = $('#eP', sh.body).value.trim(); d.note = $('#eM', sh.body).value.trim(); { const v = id => ($('#' + id, sh.body) || {value: ''}).value.trim(); d.ig = v('eIG') ? igUrl(v('eIG')) || v('eIG') : ''; d.fb = v('eFB') ? fbUrl(v('eFB')) : ''; d.line = v('eLN') ? lineUrl(v('eLN')) : ''; d.web = v('eWB'); ['ig', 'fb', 'line', 'web'].forEach(k => { if (!d[k]) delete d[k]; }); } };
  fill();
  sh.body.addEventListener('click', async e => { const cb = e.target.closest('#eC button');
    if (cb) { buzz(8); if (cb.dataset.c === '+') { read(); placeCatManage(c => { d.cat = c.id; }).then(() => { if (!DB.cats.some(c => c.id === d.cat)) d.cat = (DB.cats[0] || {}).id || ''; fill(); }); return; } d.cat = cb.dataset.c; d.cats2 = (d.cats2 || []).filter(x => x !== d.cat); $$('#eC button', sh.body).forEach(b => b.classList.toggle('on', b === cb)); $('#eC2', sh.body).innerHTML = cat2Html(); return; }
    const c2 = e.target.closest('#eC2 button'); if (c2) { buzz(8); const k = c2.dataset.c2, L = d.cats2 = d.cats2 || []; const i = L.indexOf(k); i < 0 ? L.push(k) : L.splice(i, 1); $('#eC2', sh.body).innerHTML = cat2Html(); return; }
    const b = e.target.closest('[data-a]'); if (!b) return;
    if (b.dataset.a === 'key') openTutorial('maps');
    if (b.dataset.a === 'relo') { read(); if (!d.addr) { toast('請先輸入地址'); return; } busy('依地址找位置…'); try { const g = await geoAddrChk(d.addr); busy(false);
        if (!g.ok && !await ask(`找到的位置在 ${g.got ? g.got.c + g.got.t : '其他地方'}，和地址寫的 ${g.want ? g.want.c + g.want.t : ''} 不一樣，還是要移過去嗎？`, '移過去')) return;
        const moved = !plNear(d, g, 2e-4); d.lat = g.lat; d.lon = g.lon; if (moved) { ['gid', 'gurl', 'rating', 'ratingN'].forEach(k => delete d[k]); } d._moved = 1; buzz(20); toast(g.rough ? '📍 已移到這條路上（找不到門牌，之後可以再微調）' : '📍 已移到地址的位置，按儲存後生效', 3500); fill(); } catch (er) { busy(false); toast('❌ ' + er.message, 4000); } }
    if (b.dataset.a === 'g') { read(); busy('向 Google 查詢…'); try { await gFill(d, !d.name); toast('已帶入 Google 資料'); } catch (er) { toast('❌ ' + er.message, 4000); } busy(false); fill(); } });
  sh.foot.addEventListener('click', async e => { const b = e.target.closest('[data-a]'); if (!b) return;
    if (b.dataset.a === 'del') { if (!await ask(`確定要刪除「${src.name}」嗎？\n菜單圖片與表格也會一併刪除。`, '刪除', true)) return;
      for (const al of src.albums || []) for (const im of al.imgs || []) await imgDel(im); DB.places.splice(DB.places.indexOf(src), 1); await IDB.del('places', src.id).catch(() => {}); if (M.sel === src.id) clearSel(); sh.close(); refreshAll(); toast('已刪除'); done && done(true); return; }
    read(); if (!d.name) { toast('請輸入名稱'); $('#eN', sh.body).focus(); return; }
    /* 地址改了：地圖位置也要跟著移，不然旗子還在舊的地方（也清掉舊位置的 Google 資料，避免帶到別家分店的電話、營業時間） */
    if (!isNew && !isTruck(src) && d.addr && d.addr !== (src.addr || '') && !d._moved) { busy('依新地址找位置…'); let g = null; try { g = await geoAddrChk(d.addr); } catch (er) {} busy(false);
      if (g && !plNear(src, g, 2e-4)) { const k = await choose3('📍 地址改了', `要把地圖上的旗子也移到新地址嗎？\n找到的位置：${g.got ? g.got.c + g.got.t : ''}${g.ok ? '' : `\n⚠️ 和地址寫的 ${g.want ? g.want.c + g.want.t : ''} 不一樣`}`, [{k: 'mv', t: '移到新地址', pri: 1}, {k: 'keep', t: '只改地址文字，位置不動'}]); if (!k) return;
        if (k === 'mv') { d.lat = g.lat; d.lon = g.lon; ['gid', 'gurl', 'rating', 'ratingN'].forEach(x => delete d[x]); } }
      else if (!g) toast('找不到新地址的位置，旗子先留在原地（可以按「📍 依地址定位」再試）', 4000); }
    delete d._moved;
    if (isNew) { const dup = placeDupOf(d); if (dup) { const tw = posTown(dup.lat, dup.lon); const k = await choose3('⚠️ 已經收藏過了', `「${dup.name}」已經在收藏裡了\n${dup.addr || ''}${tw ? '（地圖位置：' + tw.c + tw.t + '）' : ''}\n\n同一家店收藏兩次，收藏頁會出現兩筆。`, [{k: 'open', t: '打開原本那一筆', pri: 1}, {k: 'add', t: '還是要新增（不同分店）'}]); if (!k) return;
        if (k === 'open') { sh.close(); openPlace(dup.id); return; } } }
    if (isNew) { d.id = 'p' + uid(); d.t = Date.now(); d.ord = DB.places.length ? Math.max(...DB.places.map(x => x.ord || 0)) + 1 : 0; DB.places.push(d); await savePlace(d); sh.close(); clearSel(); refreshAll(); buzz(25); toast('已加入收藏 🚩'); if (done) done(d); else selectPlace(d.id); }
    else { const oldN = src.name; Object.assign(src, d); await savePlace(src); sh.close(); refreshAll(); if (M.sel === src.id) selectPlace(src.id); toast('已儲存'); done && done(false);
      if (oldN && oldN !== d.name) await renameStoreAsk(oldN, d.name); } });
}

/* ---------- 分類管理（收藏分類、食譜分類共用：自訂名稱、圖示、顏色、拖曳排序） ---------- */
const CK = {
  place: {list: () => DB.cats, save: saveCats, count: id => placesIn(id).length, unit: '間', title: '管理收藏分類', tip: '地圖上方的分類列與收藏頁會跟著變。', ph: '例如：火鍋、拉麵、早午餐', pre: 'c', color: '旗子顏色', flag: true,
    drop(id) { DB.places.forEach(p => { let ch = false; if (p.cat === id) { p.cat = (p.cats2 || []).find(x => x !== id) || ''; ch = true; } if ((p.cats2 || []).includes(id) || (p.cats2 || []).includes(p.cat)) { p.cats2 = p.cats2.filter(x => x !== id && x !== p.cat); ch = true; } if (ch) savePlace(p); }); }, after() { refreshAll(); }},
  recipe: {list: () => DB.rcats, save: saveRcats, count: id => DB.recipes.filter(r => r.cat === id).length, unit: '道', title: '管理食譜分類', tip: '食譜頁的資料夾會跟著變。', ph: '例如：煎、炒、電鍋、湯、氣炸鍋', pre: 'r', color: '資料夾顏色', flag: false,
    drop(id) { DB.recipes.forEach(r => { if (r.cat === id) { r.cat = ''; saveRecipe(r); } }); }, after() { if (curTab === 'Rec') renderRec(); }}
};
function openCats(kind) {
  const K = CK[kind === 'recipe' ? 'recipe' : 'place'], sh = sheet({title: K.title, full: true, foot: '<button class="btn pri" data-a="add">＋ 新增分類</button>'});
  const render = () => { sh.body.innerHTML = `<div class="small muted" style="margin-bottom:.7rem">長按或抓住 ☰ 拖動可以調整順序；${K.tip}</div><div id="catL" class="noSel">${K.list().map(c => `<div class="catRow" data-id="${c.id}" style="--c:${c.color}"><span class="grip"></span><span class="ico">${esc(c.icon)}</span><b class="grow">${esc(c.name)} <span class="small muted" style="font-weight:600">${K.count(c.id)} ${K.unit}</span></b><button class="btn sm" data-a="edit">✎ 編輯</button></div>`).join('') || '<div class="empty">還沒有分類</div>'}</div>`;
    sortable($('#catL', sh.body), {item: '.catRow', handle: '.grip', scroller: sh.body, onSort(from, to) { moveItem(K.list(), from, to); K.save(); K.after(); render(); }}); };
  render();
  sh.body.addEventListener('click', e => { const b = e.target.closest('[data-a="edit"]'); if (b) editCat(K.list().find(c => c.id === b.closest('.catRow').dataset.id), render, kind); });
  sh.foot.onclick = () => editCat(null, render, kind);
}
function editCat(cat, done, kind) {
  const K = CK[kind === 'recipe' ? 'recipe' : 'place'], L = K.list();
  const isNew = !cat, d = cat ? Object.assign({}, cat) : {id: '', name: '', icon: '🍴', color: CAT_COLORS.find(c => !L.some(x => x.color.toLowerCase() === c.toLowerCase())) || CAT_COLORS[0]};
  const sh = sheet({title: isNew ? '新增分類' : '編輯分類', full: true, foot: `${isNew ? '' : '<button class="btn danger" data-a="del" style="flex:0 0 auto">刪除</button>'}<button class="btn pri" data-a="ok">${isNew ? '新增' : '儲存'}</button>`});
  sh.body.innerHTML = `<div class="row" style="justify-content:center;margin:.3rem 0 1.4rem;height:3.2rem">${K.flag ? '<div style="position:relative;width:3rem;height:3rem"><div class="pin" id="cPrev" style="position:absolute;left:.6rem;bottom:.2rem"><div class="base"></div><div class="pole"></div><div class="knob"></div><div class="flag"></div></div></div>' : ''}<span class="chip on" id="cChip"></span></div>
    <div class="field"><label>分類名稱</label><input id="cN" value="${esc(d.name)}" placeholder="${K.ph}" maxlength="12"></div>
    <div class="field"><label>圖示</label><div class="emoGs" id="cE">${emoGroupsHtml(CAT_EMOJI_G, d.icon)}</div><div class="row" style="margin-top:.5rem"><span class="small muted" style="white-space:nowrap">或自己輸入：</span><input id="cI" value="${esc(d.icon)}" maxlength="4" style="width:5rem;text-align:center;font-size:1.2rem"></div></div>
    ${K.flag ? `<button class="setR menuTg" id="cM" type="button" style="width:100%;text-align:left;margin:.2rem 0 .8rem"><span class="gRi">📋</span><div class="t"><b>這類店家有菜單</b><small>吃的、喝的店才需要；停車場、加油站、超市、服飾店這類不用開，店家頁就只顯示消費紀錄</small></div><span class="sw2 ${catMenu(d) ? 'on' : ''}"></span></button>` : ''}
    <div class="field"><label>${K.color}</label><div class="swGrid" id="cS">${CAT_COLORS.map(c => `<button class="sw" data-c="${c}" style="--c:${c}" aria-label="${c}"></button>`).join('')}<label class="sw" style="--c:conic-gradient(red,orange,yellow,lime,cyan,blue,magenta,red);background:var(--c)" title="自訂顏色"><input type="color" id="cC" value="${/^#[0-9a-f]{6}$/i.test(d.color) ? d.color : '#a2613a'}"></label></div></div>`;
  const upd = () => { if (K.flag) { $('#cPrev', sh.body).style.setProperty('--c', d.color); $('#cPrev .flag', sh.body).textContent = d.icon; } const ch = $('#cChip', sh.body); ch.style.setProperty('--c', d.color); ch.textContent = d.icon + ' ' + (d.name || '分類名稱');
    $$('#cE button', sh.body).forEach(b => b.classList.toggle('on', b.dataset.e === d.icon)); $$('#cS .sw[data-c]', sh.body).forEach(b => b.classList.toggle('on', b.dataset.c.toLowerCase() === d.color.toLowerCase())); };
  upd();
  const cm = $('#cM', sh.body); if (cm) cm.onclick = () => { d.menu = !catMenu(d); $('.sw2', cm).classList.toggle('on', d.menu); buzz(8); };
  $('#cN', sh.body).oninput = e => { d.name = e.target.value.trim(); upd(); if (cm && d.menu == null) $('.sw2', cm).classList.toggle('on', catMenu(d)); }; $('#cI', sh.body).oninput = e => { d.icon = e.target.value.trim() || '🍴'; upd(); }; $('#cC', sh.body).oninput = e => { d.color = e.target.value; upd(); };
  $('#cE', sh.body).onclick = e => { const b = e.target.closest('button'); if (!b) return; d.icon = b.dataset.e; $('#cI', sh.body).value = d.icon; upd(); };
  $('#cS', sh.body).onclick = e => { const b = e.target.closest('.sw[data-c]'); if (!b) return; d.color = b.dataset.c; upd(); };
  sh.foot.addEventListener('click', async e => { const b = e.target.closest('[data-a]'); if (!b) return;
    if (b.dataset.a === 'del') { const n = K.count(cat.id); if (!await ask(`確定要刪除分類「${cat.name}」嗎？${n ? `\n裡面的 ${n} ${K.unit}不會被刪除，會移到「未分類」。` : ''}`, '刪除', true)) return;
      K.drop(cat.id); L.splice(L.indexOf(cat), 1); await K.save(); sh.close(); K.after(); done && done(null); return; }
    if (!d.name) { toast('請輸入分類名稱'); $('#cN', sh.body).focus(); return; }
    let out; if (isNew) { d.id = K.pre + uid(); L.push(d); out = d; } else { Object.assign(cat, d); out = cat; } await K.save(); sh.close(); K.after(); done && done(out); });
}

/* ---------- 收藏分類頁 ---------- */
function renderFav() {
  const q = $('#favQ').value.trim().toLowerCase(), box = $('#favList');
  const hit = p => !q || (p.name + ' ' + (p.addr || '') + ' ' + (p.note || '') + ' ' + (p.menu || []).map(r => r.n).join(' ')).toLowerCase().includes(q);
  const secs = DB.cats.map(c => ({c, srt: true})); if (placesIn('').length) secs.push({c: UNCAT, srt: false});
  const html = secs.map(({c, srt}) => { const all = placesIn(c.id), ps = all.filter(hit); if (q && !ps.length) return '';
    return `<div class="sec ${S.fold[c.id] && !q ? 'fold' : ''}" data-cat="${c.id}" ${srt && !q ? 'data-srt' : ''} style="--c:${c.color}"><div class="secHead">${srt && !q ? '<span class="grip secGrip"></span>' : ''}<span class="ico">${esc(c.icon)}</span><b class="grow" data-a="fold">${esc(c.name)} <span class="cnt">${ps.length} 間</span></b></div>
      <div class="secList">${ps.map(p => { const st = stateHtml(p), n = (p.menu || []).length, ni = imgCount(p);
        return `<div class="pl" data-id="${p.id}"><div class="grow" data-a="open"><b>${esc(p.name)}</b>${st ? `<div class="meta">${st}</div>` : ''}<div class="meta">${esc(p.addr || '')}</div>${n || ni || p.phone ? `<div class="meta">${n ? '<span>📋 ' + n + ' 個品項</span>' : ''}${ni ? '<span>🖼️ ' + ni + ' 張菜單</span>' : ''}${p.phone ? '<span>📞 ' + esc(p.phone) + '</span>' : ''}</div>` : ''}</div><button class="ic go" data-a="nav" aria-label="導航">🧭</button><button class="ic go" data-a="map" aria-label="在地圖上看">📍</button>${q ? '' : '<span class="grip plGrip"></span>'}</div>`; }).join('') || '<div class="secEmpty">這個分類還沒有收藏的地點</div>'}</div></div>`; }).join('');
  const dps = q ? [] : placeDupes(); box.innerHTML = (dps.length ? `<button class="dpBar card" data-a="dupes"><span>⚠️</span><span class="grow"><b>有 ${dps.length} 組重複的收藏</b><small>${esc(dps.slice(0, 3).map(L => L[0].name).join('、'))}${dps.length > 3 ? '…' : ''}・點這裡合併</small></span><i>›</i></button>` : '') + (html || `<div class="empty"><span class="big">🚩</span>${q ? '找不到符合的收藏' : '還沒有任何收藏<br><span class="small">到「地圖」頁搜尋地點，或長按地圖插旗收藏</span>'}</div>`);
  foldBtn('fav');
}
function initFav() {
  const box = $('#favList'); $('#favQ').addEventListener('input', debounce(renderFav, 150)); $('#favCats').onclick = () => openCats('place'); $('#favBtn').onclick = () => { buzz(15); showTab('Fav'); }; $('#favBack').onclick = () => { buzz(10); showTab('Map'); }; $('#favFold').onclick = () => foldAll('fav');
  box.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a;
    if (a === 'dupes') { buzz(10); placeDupeSheet(renderFav); return; }
    if (a === 'fold') { const s = b.closest('.sec'), id = s.dataset.cat; S.fold[id] = !S.fold[id]; saveS(); s.classList.toggle('fold', !!S.fold[id]); foldBtn('fav'); return; }
    const p = DB.places.find(x => x.id === b.closest('.pl').dataset.id); if (!p) return; if (a === 'open') openPlace(p.id); else if (a === 'nav') navTo(p); else if (a === 'map') selectPlace(p.id, true); });
  sortable(box, {item: '.sec[data-srt]', start: '.secHead', scroller: '.pgBody', onSort(from, to) { moveItem(DB.cats, from, to); saveCats(); refreshAll(); }});
  sortable(box, {item: '.pl', handle: '.plGrip', scope: '.sec', scroller: '.pgBody', onSort(from, to, sec) { if ($('#favQ').value.trim()) return; const cat = sec.dataset.cat, ids = placesIn(cat).map(p => p.id); moveItem(ids, from, to);
    const idx = []; DB.places.forEach((p, i) => { if (ids.includes(p.id)) idx.push(i); }); const by = new Map(DB.places.map(p => [p.id, p])); idx.forEach((i, k) => { DB.places[i] = by.get(ids[k]); });
    DB.places.forEach((p, i) => { if (p.ord !== i) { p.ord = i; savePlace(p); } }); renderFav(); }});
}
function updCounts() { const fb = $('#favBadge'); if (fb) fb.textContent = DB.places.length ? (DB.places.length > 99 ? '99+' : DB.places.length) : ''; $('#favSub').textContent = `共 ${DB.places.length} 個地點 · ${DB.cats.length} 個分類`; $('#recSub').textContent = `共 ${DB.recipes.length} 道食譜`; }
