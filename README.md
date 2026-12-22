# Netlist 電路圖

**線上使用：** https://raga0106.github.io/netlist2schematic/

**離線使用：** 下載 [`netlist2schematic.html`](https://github.com/Raga0106/netlist2schematic/raw/main/netlist2schematic.html)（在連結上按右鍵另存），用瀏覽器打開就能用，不需安裝、不需網路。Netlist 只在自己的瀏覽器裡處理，不會上傳。

貼上 SPICE、CDL 或 Spectre netlist，用固定規則畫出電路圖，並從圖上的線反推連線和原始檔比對。

- 圖上的元件和線段都能直接拖動，每次放開都會重新比對；接不起來的位置會退回。「復原」退一步，「重新自動排列」回到程式排的樣子。移動元件時，接在它身上的線會重走，其他手動調過的線保留。
- 電源與接地符號、輸入輸出端點和標籤也能拖動，線會跟著重接；把接地或電源符號拖到同名的電源線上，就會直接接上那條線。電源線可以上下拖，拉名稱或線的兩端可以改變長度，但不會壓進電路裡。
- 點選元件後按 M 或「左右鏡像」，元件會在原位左右翻面。子電路方塊點左鍵會打開，要鏡像時改用右鍵選取，或把游標移到上面按 M。
- 改了左邊的 netlist，手動調整就會清掉。

擺放規則：輸入在左、輸出在右，運放的輸入都在同一水平線；尾電流源置中；當電容用的 MOS（D、S 相接）貼在它跨接的電晶體旁；回授線走下方；測試用的負載在輸出右邊，電源獨立放最右邊。元件在檔案裡的先後順序不影響畫出來的圖。

- 加規則或範例後重新打包：`node build.mjs`
- 測試：`node --test test/*.test.mjs`；隨機電路壓力測試：`node test/fuzz.mjs 0 20`

| 檔案 | 內容 |
|---|---|
| `src/parse.js` | 讀 SPICE / CDL / Spectre |
| `src/analyze.js` | 電源與地、直立或橫放、結構辨識 |
| `src/place.js` | 擺放規則 |
| `src/route.js` | 走線、標籤、評分 |
| `src/layout.js` | 比較候選畫法，挑分數最好的 |
| `src/edit.js` | 手動拖動元件、線段、電源線與符號 |
| `src/scene.js` | 比對與 SVG 輸出 |
