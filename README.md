# data-research

個人研究與工具集合：

- `playwright/generateDataTools/` — 論壇資料爬蟲工具（Python / requests / BeautifulSoup）
- `playwright/react-app/` — 爬取資料的瀏覽/分析前端（React + TypeScript + Vite）
- `springboot-demo/` — Spring Boot 練習專案
- `.agents/skills/` — 收藏的 agent skills 集合，供個人研究與 agent 工具使用

## 使用須知

- 執行爬蟲前，使用者須自行確認並遵守目標網站的服務條款與 `robots.txt`，
  以及所在地法令；爬取頻率與用途由使用者自行負責。
- 帳號、密碼、Cookie 一律以環境變數提供，切勿將 `.env` 或憑證提交進版控。
- `.agents/skills/` 內容來自各原作者，使用前請自行審查內容與授權；
  agent skill 是給 AI agent 的指示包，安裝前應逐項檢查。

## 授權

本 repo 原創部分（爬蟲工具、前端、demo）以 MIT 授權釋出，見 [LICENSE](LICENSE)。
`.agents/skills/` 中的第三方項目各屬原作者，其權利與授權以原作者條款為準，
不涵蓋在本 repo 的 MIT 授權內。

## English summary

Personal research collection: forum-scraping tools (Python), a React/Vite
front-end for browsing scraped data, a Spring Boot demo, and a collected set
of agent skills under `.agents/skills/`. Original code is MIT licensed;
third-party skills remain under their authors' terms.
