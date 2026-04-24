# 小区物业管理系统（Node.js + Vue，无数据库）

一个小体量的物业管理示例系统，包含：
- 住户管理
- 报修管理
- 费用管理

## 技术栈
- 后端：Node.js + Express
- 前端：Vue3（CDN 方式）
- 数据存储：本地 `data.json` 文件（非数据库）

## 快速启动

```bash
npm install
npm run dev
```

启动后优先使用 `3001` 端口；若被占用会自动尝试下一个端口（`3002`、`3003`...）。

通常打开：

[http://localhost:3001](http://localhost:3001)

## 目录结构

```text
.
├─ public/
│  └─ index.html
├─ data.json          # 首次启动自动生成
├─ server.js
├─ package.json
└─ README.md
```

## 说明
- 这是轻量演示版本，适合学习和内部小规模试用。
- 重启服务不会丢数据，数据保存到项目根目录的 `data.json`。
