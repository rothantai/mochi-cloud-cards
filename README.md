# 麻糬的雲朵手帳

給國一學生的英文單字卡網頁：《大家說英語》2026 年 12 月（115 字）與 2027 年 1 月（106 字）Key Words，共 221 字，每字一張聽力卡、一張認讀卡，用簡化的間隔複習安排進度。例句為自編。

- 純前端單檔 `index.html`，沒有後端、不需要 API key。
- 單字發音播 `audio/單字.mp3`，由 `tools/make_audio.py` 用 edge-tts（en-US-AriaNeural）預先做好；例句用瀏覽器內建語音（speechSynthesis）。`sw.js` 會在連網時把音檔存到裝置上（清單是 `audio/index.json`），存完後沒有網路也能播。
- 底部導覽的「小考」：學滿 20 個單字後隨時可以考，10 題聽力四選一，答錯的字隔天複習。
- 首頁左上角有版本號（`index.html` 的 `APP`），每次部署加 0.1。
- 連網打開過一次後，沒有網路也能用（`sw.js` 會把頁面存在裝置上，連網時自動更新）。
- 進度只存在瀏覽器的 localStorage；「家長」頁可以複製／貼上存檔碼來備份或換裝置。

## 本機開啟

直接用瀏覽器打開 `index.html`，或在這個資料夾執行：

```
python -m http.server 8770
```

再打開 http://localhost:8770

## 新增單字

在 `index.html` 的 `WORDS` 最後面加一行：

```
日期|單字|中文|emoji|英文例句|例句中文|詞性|KK 音標
```

例句要包含和單字完全相同的寫法（挖空用），最多 8 個英文字。

加完單字後，在這個資料夾執行（會補做還沒有的音檔）：

```
python -m pip install edge-tts
python tools/make_audio.py
```
