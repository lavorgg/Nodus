@echo off
setlocal
title Nodus - iniciando
cd /d "%~dp0"

rem ==========================================================
rem  Nodus: liga o banco (5433), a API (3333) e o site (3000)
rem  e abre http://localhost:3000 no navegador.
rem  Para desligar: feche as janelas "Nodus Site", "Nodus API" e "Nodus Banco".
rem ==========================================================

if not exist "backend\package.json" goto :wrongfolder
if not exist "frontend\package.json" goto :wrongfolder

where node >nul 2>nul
if errorlevel 1 goto :nonode

rem Ja esta no ar? So abre o navegador.
call :isup 3000
if not errorlevel 1 (
  echo O Nodus ja esta rodando. Abrindo o navegador...
  start "" http://localhost:3000
  exit /b 0
)

rem ---- Configuracao inicial, so na primeira vez ----
if not exist "backend\.env" copy /y "backend\.env.example" "backend\.env" >nul
if not exist "frontend\.env.local" copy /y "frontend\.env.example" "frontend\.env.local" >nul

if not exist "backend\node_modules\" (
  echo [1/4] Instalando dependencias da API, so na primeira vez...
  pushd backend
  call npm install
  if errorlevel 1 goto :fail_popd
  popd
)

if not exist "frontend\node_modules\" (
  echo [2/4] Instalando dependencias do site, so na primeira vez...
  pushd frontend
  call npm install
  if errorlevel 1 goto :fail_popd
  popd
)

rem ---- Banco: Postgres embutido (porta 5433), na janela "Nodus Banco" ----
call :isup 5433
if errorlevel 1 start "Nodus Banco" /D "%~dp0backend" cmd /k npm run db:local
echo Aguardando o banco de dados...
set /a tries=0
:waitdb
call :isup 5433
if not errorlevel 1 goto :dbready
timeout /t 2 /nobreak >nul
set /a tries+=1
if %tries% lss 45 goto :waitdb
echo O banco nao respondeu. Veja a janela "Nodus Banco".
pause
exit /b 1

:dbready
rem Aplica migracoes; banco vazio + prisma\dev.db antigo = copia seus dados; senao, conta demo.
echo [3/4] Preparando o banco...
pushd backend
call npm run db:bootstrap
if errorlevel 1 goto :fail_popd
popd

rem ---- Sobe API e site, cada um na sua janela ----
echo [4/4] Ligando a API e o site...
call :isup 3333
if errorlevel 1 start "Nodus API" /D "%~dp0backend" cmd /k npm run dev
start "Nodus Site" /D "%~dp0frontend" cmd /k npm run dev

echo Aguardando o site responder, ate 2 minutos...
set /a tries=0
:wait
timeout /t 2 /nobreak >nul
call :isup 3000
if not errorlevel 1 goto :ready
set /a tries+=1
if %tries% lss 60 goto :wait
echo.
echo O site nao respondeu em 2 minutos. Veja as janelas "Nodus API" e "Nodus Site".
pause
exit /b 1

:ready
call :isup 3333
if errorlevel 1 echo AVISO: a API ainda nao respondeu. Veja a janela "Nodus API".
echo Pronto: http://localhost:3000
start "" http://localhost:3000
exit /b 0

rem ---- Responde 0 se algo atende em localhost:%1 ----
:isup
powershell -NoProfile -Command "try { $c = New-Object Net.Sockets.TcpClient; $c.Connect('127.0.0.1', %1); $c.Close(); exit 0 } catch { exit 1 }" >nul 2>nul
exit /b %errorlevel%

:wrongfolder
echo Este arquivo precisa ficar na pasta do Nodus, ao lado de "backend" e "frontend".
pause
exit /b 1

:nonode
echo Node.js nao encontrado. Instale o Node 22.12 ou mais novo: https://nodejs.org
pause
exit /b 1

:fail_popd
popd
echo.
echo Algo falhou acima. Leia a mensagem de erro e tente de novo.
pause
exit /b 1
