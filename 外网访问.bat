@echo off
chcp 65001 >nul
cd /d "%~dp0"

if not exist "cloudflared.exe" (
  echo.
  echo 还没找到 cloudflared.exe
  echo.
  echo 下载地址：
  echo https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe
  echo.
  echo 下载后改名为 cloudflared.exe，放到本文件夹，再运行本脚本。
  echo.
  pause
  exit /b 1
)

echo.
echo 请确保 npm run dev 已经在另一个窗口运行（本机 3000 端口）。
echo 正在建立 Cloudflare 临时隧道...
echo.
echo 看到 https://xxxx.trycloudflare.com 后，把这个网址发到群里。
echo 关闭本窗口或按 Ctrl+C 会断开外网访问。
echo.
cloudflared.exe tunnel --url http://127.0.0.1:3000
pause
