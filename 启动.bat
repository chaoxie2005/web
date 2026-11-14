@echo off
chcp 65001 >nul
cd /d "%~dp0"

netstat -ano | findstr /R /C:":3000 .*LISTENING" >nul
if not errorlevel 1 (
  echo.
  echo 3000 端口已经有服务在运行。
  echo 直接打开 http://localhost:3000 就能用。
  echo 如果要重新构建，请先关闭占用 3000 的窗口，再运行本脚本。
  echo.
  pause
  exit /b 0
)

REM 公共前置检查：Node 版本 / .env.local / 依赖 / MySQL 建库
call "check-env.bat"
if errorlevel 1 exit /b 1

echo.
echo 正在构建生产版本（手机上打开更快、更稳定）...
call npm run build
if errorlevel 1 (
  echo 构建失败，请查看上面的错误信息。
  pause
  exit /b 1
)

echo.
echo 本地地址：http://localhost:3000
echo 需要让外网访问时，再运行「外网访问.bat」。
echo 关闭本窗口或按 Ctrl+C 可停止服务，数据仍保存在 MySQL 里。
echo.
call npm start
pause
