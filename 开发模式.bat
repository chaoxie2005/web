@echo off
chcp 65001 >nul
cd /d "%~dp0"

if not exist "node_modules\next" (
  echo 首次运行，正在安装依赖...
  call npm install
  if errorlevel 1 (
    echo 依赖安装失败，请检查网络后重试。
    pause
    exit /b 1
  )
)

echo.
echo 开发模式（改代码会自动刷新，手机访问可能较慢）
echo 本地地址：http://localhost:3000
echo 正式分享请用「启动.bat」+「外网访问.bat」。
echo.
call npm run dev
pause
