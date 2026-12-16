/* ---------- 離線 AI（v4.1.0）：手機本機執行 Gemma 4 E2B（Google 開源、約 2.6 GB） ----------
   下載一次模型，之後沒有網路也能辨識明細、菜單；速度和準確度比雲端的 Gemini、Claude 差，適合當備案。
   原生：NB.llmInfo / llmDownload / llmCancel / llmDelete / llmRun(id, prompt, imgsJSON, backend) → window.__nbLlm({id, k, s}) */
const LLM_URL = 'https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm/resolve/main/gemma-4-E2B-it.litertlm';
const LLM = {
  can: () => IS_APP && typeof NB !== 'undefined' && !!NB.llmInfo,
  info() { if (!this.can()) return {}; try { return JSON.parse(NB.llmInfo()) || {}; } catch (e) { return {}; } },
  ready() { return !!this.info().have; },
  cb: {},
  /* 回傳完整文字；onTok(累積的文字) 用來顯示進度 */
  ask(prompt, imgsB64, onTok, onStage) { return new Promise((res, rej) => { if (!this.can()) { rej(new Error('離線 AI 需要 Android App')); return; }
    const id = 'L' + uid(); let acc = '';
    this.cb[id] = m => { if (m.k === 'tok') { acc += m.s; if (onTok) onTok(acc); } else if (m.k === 'stage') { if (m.s === 'gpuOff') LLM.gpuOff = true; if (onStage) onStage(m.s); } else { delete this.cb[id]; if (m.k === 'done') res(m.s || acc); else rej(new Error(llmErr(m.s))); } };
    try { NB.llmRun(id, prompt, JSON.stringify((imgsB64 || []).slice(0, 4)), S.llmGpu ? 'gpu' : 'cpu'); } catch (e) { delete this.cb[id]; rej(e); } }); }
};
/* 原生錯誤訊息很長（含程式路徑），轉成看得懂的一句話＋精簡的詳細內容 */
function llmErr(s) { s = String(s || '離線 AI 失敗');
  const det = s.replace(/\[?[\w.\/-]*third_party[^\]\s]*\]?/g, '').replace(/[\w.\/-]{40,}/g, '…').replace(/\s+/g, ' ').trim().slice(0, 160);
  let h = '';
  if (/Weights section offset|INVALID_ARGUMENT/i.test(s)) h = '模型檔和 App 內的 AI 程式不相容';
  else if (/out of memory|OOM|bad_alloc|Cannot allocate/i.test(s)) h = '手機記憶體不夠，請關掉其他 App 再試';
  else if (/Failed to create engine|INTERNAL|UNAVAILABLE/i.test(s)) h = '載入模型失敗';
  else if (/還沒有下載|上一個工作/.test(s)) return s;
  return h ? `${h}\n（${det}）` : det; }
window.__nbLlm = j => { try { const m = typeof j === 'string' ? JSON.parse(j) : j; const f = LLM.cb[m.id]; if (f) f(m); } catch (e) {} };
const gb = n => (n / 1073741824).toFixed(n >= 1073741824 * 10 ? 0 : 1) + ' GB';
/* 設定頁的卡片 */
function llmCard() {
  if (!LLM.can()) return `<div class="setR col"><div class="t"><small>離線 AI 只能在 Android App 裡使用（網頁版不支援）。</small></div></div>`;
  const I = LLM.info(), run = I.dlSt === 'run' || I.dlSt === 'paused', pct = I.total > 0 ? Math.floor(I.got / I.total * 100) : 0, lowRam = I.ram && I.ram < 7.5e9;
  return `<div class="setR col"><div class="t"><b>📱 Gemma 4（Google 開源模型，約 2.6 GB，不用訓練）</b><small>下載一次，之後沒有網路也能辨識收據、帳單、菜單。會先用手機內建的文字辨識把字讀出來，再交給 AI 整理。速度比雲端慢（一張收據約 20 秒～1 分鐘），準確度仍比 Gemini、Claude 差，適合當備案。${lowRam ? '<br>⚠️ 這支手機記憶體不到 8 GB，可能跑不動。' : ''}</small></div>
      ${I.have ? `<div class="llmSt ok">✅ 已下載（${gb(I.size)}）${I.loaded ? '・已載入' : ''}</div>`
        : run ? `<div class="llmSt"><div class="llmBar"><i style="width:${pct}%"></i></div><span>${I.dlSt === 'paused' ? '⏸ 暫停（等待網路）' : '下載中'} ${pct}%・${gb(I.got || 0)} / ${I.total > 0 ? gb(I.total) : '約 2.6 GB'}</span></div>`
        : I.dlSt === 'fail' ? '<div class="llmSt bad">❌ 下載失敗，請再試一次</div>' : '<div class="llmSt">還沒有下載</div>'}
      <div class="crTwo" style="margin-top:.5rem">${I.have ? '<button class="btn sm" data-a="llmTest">🧪 測試</button><button class="btn sm danger" data-a="llmDel">🗑 刪除模型</button>' : run ? '<button class="btn sm" data-a="llmCancel">取消下載</button><button class="btn sm" data-a="llmRef">↻ 更新進度</button>' : '<button class="btn sm pri" data-a="llmGet">⬇️ 下載模型</button><button class="btn sm" data-a="llmRef">↻ 重新檢查</button>'}</div></div>
    <div class="setR"><div class="t"><b>執行方式</b><small>GPU 較快；這支手機的 GPU 不支援時，會自動改用 CPU</small></div><div class="seg" data-seg="llmGpuS"><button data-v="0" class="${S.llmGpu ? '' : 'on'}">CPU</button><button data-v="1" class="${S.llmGpu ? 'on' : ''}">GPU</button></div></div>
    <div class="setR"><div class="t"><b>明細辨識用</b><small>上傳收據、帳單時先用哪一個</small></div><select id="sRcEng"><option value="" ${!S.rcEng ? 'selected' : ''}>Gemini（失敗再問）</option><option value="local" ${S.rcEng === 'local' ? 'selected' : ''}>離線 AI</option><option value="claude" ${S.rcEng === 'claude' ? 'selected' : ''}>Claude App</option></select></div>`;
}
let llmTick = 0;
function llmRefresh() { const box = $('#llmBox'); if (!box) { clearInterval(llmTick); llmTick = 0; return; } box.innerHTML = llmCard(); const I = LLM.info();
  if (I.dlSt === 'run' || I.dlSt === 'paused') { if (!llmTick) llmTick = setInterval(llmRefresh, 1500); } else if (llmTick) { clearInterval(llmTick); llmTick = 0; } }
async function llmClick(a) {
  if (a === 'llmRef') { llmRefresh(); return; }
  if (a === 'llmGet') { const I = LLM.info(); if (I.free && I.free < 3.2e9) { await alertBox(`手機剩餘空間 ${gb(I.free)}，不夠放模型（需要約 3 GB），請先清出空間。`); return; }
    if (!await ask('下載離線 AI 模型（約 2.6 GB）？\n建議連 Wi-Fi。下載會在背景進行，通知列看得到進度，可以先做別的事。', '下載')) return;
    const r = NB.llmDownload(LLM_URL); if (r !== 'ok') { toast('❌ 無法開始下載：' + r, 5000); return; } toast('⬇️ 開始下載，通知列可以看進度'); llmRefresh(); return; }
  if (a === 'llmCancel') { if (!await ask('取消下載？已下載的部分會刪除。', '取消下載', true)) return; NB.llmCancel(); llmRefresh(); return; }
  if (a === 'llmDel') { if (!await ask('刪除離線 AI 模型？（可以再下載，約 2.6 GB）', '刪除', true)) return; NB.llmDelete(); if (S.rcEng === 'local') { S.rcEng = ''; saveS(); } llmRefresh(); toast('已刪除'); return; }
  if (a === 'llmTest') { const t0 = Date.now(); LLM.gpuOff = false; busy('📱 離線 AI 載入中（第一次約 10～30 秒）…');
    try { const t = await LLM.ask('用繁體中文、一句話介紹你自己。', [], s => busy('📱 回答中：' + s.slice(-40)), st => busy(st === 'load' ? '📱 載入模型中（第一次約 10～30 秒）…' : '📱 思考中…')); busy(false);
      await alertBox(`✅ 離線 AI 可以用（${Math.round((Date.now() - t0) / 1000)} 秒${S.llmGpu ? (LLM.gpuOff ? '・GPU 不支援，已自動改用 CPU' : '・GPU') : '・CPU'}）\n\n${t.trim().slice(0, 300)}`); } catch (e) { busy(false); await alertBox('❌ 離線 AI 失敗：' + e.message); } llmRefresh(); }
}
/* 圖片 → base64（JPEG）；長截圖用明細辨識的前處理切段 */
async function llmImgs(blobs, prep) { if (prep) { const P = await rcPrep(blobs); return P.map(p => p.inlineData || p.inline_data).filter(d => d && /^image\//.test(d.mimeType || d.mime_type || '')).map(d => d.data); }
  const out = []; for (const b of blobs) out.push(await blobB64(b)); return out; }
/* 明細：離線 AI 辨識（同一套文字行格式） */
/* 離線小模型：指示越短越準；薪資單、水電帳單才用完整的明細指示 */
const RC_LOCAL = `讀這張台灣購物明細（收據、發票、App 交易明細截圖）。只輸出下面格式的文字行，一行一筆，不要說明、不要 markdown：
店|店名
日期|YYYY-MM-DD
時間|HH:MM
總額|消費總金額（數字，還沒扣福利點數折抵）
福利扣點|福利點數折抵的金額（正數，有才寫）
品|品名|數量|這一行的金額|
折|折扣名稱|折扣金額（正數）|
規則：
1. 品名一個字一個字照抄，不要改字、不要自己猜字；品名前面的兩位數商品代碼不要寫。
2. 數量只看「* 1」「x2」「2x」「×3」「數量 2」；「100抽x12」「5入」「936ml」是規格，寫在品名裡，不是數量。沒寫數量就是 1。
3. 金額前面有負號（例如 -$21、-30）、或名稱有「折扣」「折價」「優惠」「即期」的，是折扣，寫成「折」，不要寫成「品」。「福利點數折抵」「點數折抵」寫成「福利扣點」。
4. 只能輸出上面這幾種開頭的行。不要寫總計、應付金額、找零、付款方式（信用卡、現金）、載具、發票號碼、條碼、分類標籤（例如「食品酒水」）。`;
/* 手機內建中文文字辨識（ML Kit，離線）：同一列的字排在同一行 */
const zhOcr = b64 => new Promise((res, rej) => { if (!(IS_APP && NB.ocrZh)) { rej(new Error('no ocrZh')); return; } const id = 'z' + uid(); OCRCB[id] = [res, rej]; setTimeout(() => { if (OCRCB[id]) { delete OCRCB[id]; rej(new Error('逾時')); } }, 20000); NB.ocrZh(id, b64); });
async function rcLocal(b, say) {
  const blobs = []; for (const id of b.imgs || []) { const bl = await imgBlob(id); if (bl) blobs.push(bl); }
  let extra = ''; for (const f of b.docs || []) { const bl = await imgBlob(f.id); if (!bl) continue; if (docKind(f) === 'pdf') throw new Error('離線 AI 不能讀 PDF，請改用 Gemini 或 Claude'); const tx = await docText(new Blob([bl], {type: f.type}), f.name); if (tx.trim()) extra += `\n\n檔案「${f.name}」的內容：\n${tx.slice(0, 8000)}`; }
  const imgs = (await llmImgs(blobs, true)).slice(0, 4); if (!imgs.length && !extra) throw new Error('找不到明細圖片或檔案');
  /* 先用手機內建的中文文字辨識把字讀出來，小模型照著字整理，比只看圖片準很多 */
  let ocr = ''; if (imgs.length && IS_APP && NB.ocrZh) { say('📱 讀取圖片上的文字…'); for (let i = 0; i < imgs.length; i++) { try { const t = await zhOcr(imgs[i]); if (t.trim()) ocr += (imgs.length > 1 ? `\n【第 ${i + 1} 張】\n` : '\n') + t.trim(); } catch (er) {} } }
  const isBill = /薪資|薪津|實發|應發|電費|水費|電信|台灣電力|自來水|帳單月|計費期間/.test(ocr + extra);
  const t0 = Date.now(), prompt = (isBill ? RC_PROMPT + '\n\n只輸出上面格式的文字行，每一行用「|」分隔，不要寫其他說明。' : RC_LOCAL) + (ocr ? '\n\n手機文字辨識讀到的文字（字以這裡為準，圖片用來看排版）：' + ocr.slice(0, 6000) : '') + extra;
  const txt = await LLM.ask(prompt, imgs, s => { const n = (s.match(/^\s*品[|｜]/gm) || []).length; say(`📱 離線 AI 讀取中…${n ? '已讀到 ' + n + ' 項' : ''}（${Math.round((Date.now() - t0) / 1000)} 秒）`); },
    st => say(st === 'load' ? '📱 載入離線 AI（第一次約 10～30 秒）…' : '📱 離線 AI 讀取明細中…'));
  const j = rcParse(txt); j._raw = txt;
  /* 小模型有時把「-$21 折扣」寫成負數的品項：改成折扣 */
  j.items = j.items.filter(it => { if (it.amount < 0) { j.discounts.push({name: it.name || '折扣', amount: Math.abs(it.amount), itemIndex: []}); return false; } return !!it.name || it.amount > 0; }); AILOG.add({kind: '明細辨識', place: j.store || b.pname || '', model: '離線 Gemma 4', ms: Date.now() - t0, ok: !!(j.items.length || j.sal), n: j.items.length});
  if (!j.items.length && !j.sal && !j.util) throw new Error('離線 AI 沒有讀到品項（可以改用 Gemini 或 Claude）'); return j; }
/* Gemini 失敗時要改用哪一個 */
function rcFallback(msg) { return new Promise(res => { let done = false; const ok = LLM.ready();
  const sh = sheet({title: '⚠️ 雲端 AI 辨識失敗', html: `<div class="small muted" style="margin:-.2rem 0 .8rem;line-height:1.6">${esc(msg)}</div><div class="optCards">
    ${ok ? '<button class="optCard" data-o="local"><span class="ocI">📱</span><span class="ocT"><b>用離線 AI</b><small>手機本機辨識，不用網路，比較慢</small></span><span class="chev">›</span></button>' : ''}
    <button class="optCard" data-o="claude"><span class="ocI">🤖</span><span class="ocT"><b>用 Claude App</b><small>傳給 Claude，複製回覆貼回來</small></span><span class="chev">›</span></button></div>`, onClose() { if (!done) res(null); }});
  sh.body.onclick = e => { const b = e.target.closest('[data-o]'); if (!b) return; buzz(12); done = true; sh.close(); res(b.dataset.o); }; }); }
