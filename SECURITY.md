# Security Policy

## 回報漏洞

發現安全問題請不要開公開 issue，改用 GitHub 的
[Private vulnerability reporting](https://github.com/jackychenlu/data-research/security/advisories/new)
私下回報，並附上重現步驟與影響範圍。維護者會盡快確認與修復。

## 支援範圍

僅最新 main 分支版本接受安全修復。

## 使用者注意事項

- 爬蟲帳號/Cookie 以環境變數提供，不要提交 .env 或憑證。\n- `.agents/skills/` 為第三方指示包，安裝/啟用前逐項審查（可用 agent-skill-scanner 輔助）。
