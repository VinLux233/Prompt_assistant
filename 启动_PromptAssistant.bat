@echo off
chcp 65001 >nul
title Prompt_assistant - ComfyUI 级联提示词资产引擎
set "APP_DIR=D:\AI_Project\Asscet_Obsidian_cwh\30-Local_web_application\Prompt_assistant"
set "URL=http://localhost:12833/"

netstat -ano | findstr ":12833 " | findstr "LISTENING" >nul
if %errorlevel%==0 (
    echo [Prompt_assistant] 检测到本地服务已在运行，正在打开浏览器...
    start "" "%URL%"
    exit /b 0
)

echo [Prompt_assistant] 正在启动 Vite 本地开发服务器...
start "" /b cmd /c "timeout /t 2 /nobreak >nul & start "" "%URL%""
cd /d "%APP_DIR%"
npm run dev
pause
