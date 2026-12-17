# data-research

個人原創研究與工具集合，主要包含：

- `playwright/generateDataTools/` — 論壇資料爬蟲工具（Python / requests / BeautifulSoup）
- `playwright/react-app/` — 爬取資料的瀏覽/分析前端（React + TypeScript + Vite）
- `springboot-demo/` — Spring Boot 練習專案
- `docs/third-party-skills.md` — 先前收藏的第三方 agent skills 名稱索引
  （只留清單，不含第三方內容本體；各項目權利歸原作者，授權見清單標示）

## 爬蟲工具使用須知

- 本 repo **不隨附任何爬取到的資料**（`index_data/`、JSON chunks、圖片等產出
  已列入 `.gitignore`，公開前須確認未被追蹤）。
- 執行爬蟲前，使用者須自行確認並遵守目標網站的服務條款與 `robots.txt`，
  以及所在地法令；爬取頻率與用途由使用者自行負責。
- 帳號、密碼、Cookie 一律以環境變數提供（見
  `playwright/generateDataTools/.env.example`），切勿將 `.env` 或憑證提交進版控。

## 授權

原創部分以 MIT 授權釋出，見 [LICENSE](LICENSE)。
第三方 skills 清單中的項目各屬原作者，其授權以原作者條款為準，
不涵蓋在本 repo 的 MIT 授權內。
