# 小红书自动发布服务骨架

这个模块使用 Playwright 以有界面 Chromium 打开小红书创作服务平台，按 `note_id` 读取数据库中的笔记素材并辅助发布。

它不会绕过验证码、不会破解登录、不会逆向接口，也不会隐藏浏览器操作。登录和发布前检查都会暂停给人工接管。

## 使用方式

如果你是新手，优先使用下面这些脚本：

```bash
./scripts/check-node.sh
./scripts/open-xhs.sh
./scripts/publish-note.sh <note_id>
./scripts/start-service.sh
```

这些脚本会自动使用本项目里的本地 Node.js 和 Playwright 浏览器文件。

1. 安装依赖：

   ```bash
   npm install
   npx playwright install chromium
   ```

2. 复制配置：

   ```bash
   cp .env.example .env
   cp selectors.example.json selectors.local.json
   ```

3. 根据数据库实际位置修改 `.env` 里的 `DATABASE_PATH`。

4. 先运行一次调试发布：

   ```bash
   npm run publish -- --note-id <note_id>
   ```

5. 如果页面元素无法定位，查看 `work/xhs-publish-debug/<run-id>/` 下的截图和日志，把真实选择器填入 `selectors.local.json`。

6. 启动 HTTP 服务：

   ```bash
   npm start
   ```

   然后调用：

   ```bash
   curl -X POST http://127.0.0.1:3030/publish \
     -H 'content-type: application/json' \
     -d '{"note_id":"<note_id>"}'
   ```

## 默认数据库字段

当前 SQLite 适配器假设 `notes` 表至少包含：

- `id`
- `note_type`，值为 `image` 或 `video`
- `title`
- `body`
- `topic_tags`，支持 JSON 数组或逗号/换行分隔文本
- `material_paths`，支持 JSON 数组或逗号/换行分隔文本
- `publish_status`
- `publish_error`
- `publish_screenshot_path`
- `published_at`
- `updated_at`

如果你的字段名不同，只需要调整 `src/db.js`。

## 选择器策略

`selectors.example.json` 里故意不写不确定的小红书选择器。发布流程会在关键步骤保存调试截图，并在缺少选择器时给出明确错误，方便你打开页面检查真实 DOM 后填入：

- `login.loggedInIndicator`
- `login.loginIndicator`
- `publish.imageTab`
- `publish.videoTab`
- `publish.fileInput`
- `publish.titleInput`
- `publish.bodyInput`
- `publish.topicInput`
- `publish.topicSuggestion`
- `publish.publishButton`
- `publish.successIndicator`
- `publish.failureIndicator`
