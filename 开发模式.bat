@echo off
chcp 65001 >nul
cd /d "%~dp0"

REM 公共前置检查：Node 版本 / .env.local / 依赖 / MySQL 建库
call "check-env.bat"
if errorlevel 1 exit /b 1

echo.
echo 开发模式（改代码会自动刷新，手机访问可能较慢）
echo 本地地址：http://localhost:3000
echo 正式分享请用「启动.bat」+「外网访问.bat」。
echo 关闭本窗口或按 Ctrl+C 可停止服务，数据仍保存在 MySQL 里。
echo.
call npm run dev
pause
