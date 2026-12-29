# 双人对战 · 纪念版

基于经典红蓝分屏双人小游戏玩法**全新原创编写**的纪念版合集：
- **100% 零广告、无追踪、无联网劫持**
- **内置 16 款精选小游戏**，全部支持 **双人同屏对战** + **单人 AI（简单 / 普通 / 困难）**
- **奖杯锦标赛模式**（3 局制 / 5 局制，随机抽选或自选项目）
- **本地战绩纪念册**（红蓝胜场对比、最高连胜、锦标赛奖杯、游戏收藏）
- **Web Audio 合成音效 + 触控震动反馈**
- **支持 PWA 离线安装** + **Capacitor 安卓 APK 打包工程**

## 内置 16 款游戏清单

- **动作对战（8）**：乒乓球、桌上冰球、陀螺大战、相扑推人、坦克大战、双人贪吃蛇、打手背、拔河大作战
- **体育反应（3）**：点球大战、见缝插针、打地鼠
- **棋牌益智（5）**：井字棋、四子棋、翻牌记忆、点格棋、速算大比拼

---

## 一、本地直接游玩 / 手机局域网测试

只需安装 Node.js（无需安装任何依赖即可启动网页版）：

```powershell
cd "E:\AI\双人游戏app\双人对战纪念版"
npm run dev
```

启动后终端会打印本机地址（如 `http://localhost:8080`）和手机局域网地址（如 `http://192.168.x.x:8080`），同一 Wi-Fi 下手机浏览器打开即可直接面对面对战。

---

## 二、安装为手机桌面 PWA（iOS / 安卓通用）

将 `www/` 目录部署到任意免费静态托管（如 GitHub Pages、Cloudflare Pages、Vercel、Netlify 等，需 HTTPS）：
- **iPhone (Safari)**：打开网址 → 底部分享按钮 → **添加到主屏幕** → 即可获得独立图标、全屏无浏览器栏且离线可玩。
- **Android (Chrome)**：打开网址 → 右上角菜单 → **安装应用 / 添加到主屏幕**。

---

## 三、打包为安卓 APK

### 方式 A：本地打包（需要 Android Studio + Android SDK）

```powershell
npm install
npm run icons
npx cap sync android
npx cap open android
```

在 Android Studio 中点击 `Build → Build Bundle(s) / APK(s) → Build APK(s)` 即可导出 `.apk`。

### 方式 B：GitHub Actions 云端自动打包（推荐，免装 Android Studio）

将本目录推送到你的 GitHub 仓库后，项目已内置 `.github/workflows/build-apk.yml`，会自动构建 Debug APK 并在 **Actions → Artifacts** 中提供下载。

---

## 重新生成应用图标

```powershell
npm run icons
```

脚本会使用纯 Node.js（无外部依赖）重新生成 `www/icons/icon-192.png`、`www/icons/icon-512.png`、`www/icons/icon-maskable-512.png`，并在存在 `android/` 目录时自动同步到安卓 mipmap 图标目录。
