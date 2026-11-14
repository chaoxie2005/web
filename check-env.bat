@echo off
chcp 65001 >nul
cd /d "%~dp0"
setlocal

echo ============================================
echo   羽球局 Web - 运行环境检查
echo ============================================
echo.

REM ---------- 1. Node.js version ----------
where node >nul 2>nul
if errorlevel 1 goto :no_node
node -e "const v=process.versions.node.split('.').map(Number);process.exit(Math.max(0,Math.min(1,20009-v[0]*1000-v[1])))" >nul 2>nul
if errorlevel 1 goto :old_node
for /f "delims=" %%i in ('node -p "process.versions.node"') do set NODE_VER=%%i
echo [OK] Node.js %NODE_VER%
goto :env_file

:no_node
echo [错误] 没有找到 Node.js。
echo        请先安装 Node.js 20.9 或更高版本：https://nodejs.org/
echo.
pause
exit /b 1

:old_node
echo [错误] Node.js 版本过低，Next.js 16 需要 20.9 或更高。
echo        当前版本：
node -p "process.versions.node"
echo        请升级后重试：https://nodejs.org/
echo.
pause
exit /b 1

:env_file
REM ---------- 2. .env.local ----------
if exist ".env.local" goto :deps
echo [提示] 首次运行，正在从 .env.example 生成 .env.local ...
copy /y ".env.example" ".env.local" >nul
if errorlevel 1 goto :env_fail
echo.
echo ********************************************************
echo   请先编辑本文件夹里的 .env.local（用记事本就能打开），填入：
echo     MYSQL_HOST / MYSQL_PORT / MYSQL_USER / MYSQL_PASSWORD
echo     MYSQL_DATABASE   以及   SMTP_PASS / ADMIN_EMAILS
echo.
echo   注意：MYSQL_HOST 必须是能「原生 TCP 直连」的 MySQL 地址，
echo         https://3306-xxx 这类端口转发域名不能承载 MySQL 协议。
echo ********************************************************
echo.
echo   填好后重新双击「启动.bat」或「开发模式.bat」。
pause
exit /b 1

:env_fail
echo [错误] 无法创建 .env.local，请检查本文件夹是否有写入权限。
pause
exit /b 1

:deps
REM ---------- 3. npm dependencies ----------
if exist "node_modules\next" goto :database
echo [提示] 首次运行，正在安装依赖（npm install）...
call npm install
if errorlevel 1 goto :deps_fail
echo [OK] 依赖已安装
goto :database

:deps_fail
echo [错误] 依赖安装失败，请检查网络后重试。
pause
exit /b 1

:database
REM ---------- 4. MySQL schema ----------
if /i "%SKIP_DB_CHECK%"=="1" goto :skip_db
echo [检查] 正在连接 MySQL 并初始化表结构（npm run db:init）...
call npm run db:init
if errorlevel 1 goto :db_fail
echo [OK] 数据库已就绪
echo.
exit /b 0

:db_fail
echo.
echo [错误] MySQL 连接或建表失败。
echo    请检查 .env.local 里的 MYSQL_* 配置：
echo      - 需要能原生 TCP 直连的 MySQL（host:3306），数据库服务要先启动
echo      - HTTPS 端口转发域名不能承载 MySQL 协议
echo      - 确认账号密码正确，且防火墙 / 安全组已放行 3306
echo    单独诊断：npm run db:check
echo    临时跳过检查：先执行 set SKIP_DB_CHECK=1，再重新双击脚本
echo.
pause
exit /b 1

:skip_db
echo [提示] 已跳过数据库检查（SKIP_DB_CHECK=1），应用启动仍需要数据库可用。
echo.
exit /b 0
