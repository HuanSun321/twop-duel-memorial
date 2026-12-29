@echo off
chcp 65001 >nul
title 双人对战·纪念版 — 本机联机中转与内网穿透
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo [错误] 未检测到 Node.js，请先安装 Node.js ^(https://nodejs.org^)
  pause
  exit /b 1
)
node scripts\start-tunnel.mjs
echo.
echo 服务已停止。
pause
