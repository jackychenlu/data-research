@echo off
:: 切換到專案所在的磁碟機 (D槽)
d:
:: 進入專案目錄
cd "D:\maple\AI\skillTest\playwright\react-app"
:: 啟動 React App
echo Starting React App...
npm run dev
pause