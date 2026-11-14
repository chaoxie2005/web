@echo off
chcp 65001 >nul
cd /d "%~dp0"

netstat -ano | findstr /R /C:":3000 .*LISTENING" >nul
if errorlevel 1 (
  echo.
  echo [提示] 本机 3000 端口还没有服务在运行。
  echo        请先双击「启动.bat」（推荐）或「开发模式.bat」，
  echo        等 http://localhost:3000 能打开后再运行本脚本。
  echo        如果数据库没连上，服务是起不来的，先检查 .env.local 的 MYSQL_*。
  echo.
  pause
  exit /b 1
)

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
echo 正在建立 Cloudflare 临时隧道...
echo.
echo 看到 https://xxxx.trycloudflare.com 后，把这个网址发到群里。
echo 这是 HTTPS 域名，手机摄像头权限可正常使用（多机位辅助判分需要）。
echo 关闭本窗口或按 Ctrl+C 会断开外网访问。
echo.
cloudflared.exe tunnel --url http://127.0.0.1:3000
pause
