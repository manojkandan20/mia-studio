@echo off
rem Mia Studio for Windows - one-time setup.
rem Installs the free parts it needs (picture drawing, voices, video saving) and puts
rem a "Mia Studio" shortcut on your desktop.
setlocal
cd /d "%~dp0"
echo.
echo  Setting up Mia Studio for Windows...
echo.

set "PY="
rem prefer a Python the picture library supports (3.10 - 3.14)
if exist "%USERPROFILE%\anaconda3\python.exe" set "PY="%USERPROFILE%\anaconda3\python.exe""
for %%V in (3.13 3.12 3.14 3.11 3.10) do (
  if not defined PY py -%%V -c "1" >nul 2>nul && set "PY=py -%%V"
)
if not defined PY where python >nul 2>nul && set "PY=python"
if not defined PY (
  echo  Python is needed. Installing it now with winget...
  winget install -e --id Python.Python.3.13 --accept-package-agreements --accept-source-agreements
  set "PY="%LOCALAPPDATA%\Programs\Python\Python313\python.exe""
)

%PY% -c "import sys; assert sys.version_info >= (3, 10)" 2>nul
if errorlevel 1 (
  echo  Python 3.10 or newer is needed. Get it from https://www.python.org/downloads/ and run setup.bat again.
  pause
  exit /b 1
)

echo  Installing the parts Mia Studio needs (this takes a minute the first time)...
%PY% -m pip install --disable-pip-version-check -r requirements.txt
if errorlevel 1 (
  echo  Could not install the parts. Check the internet connection and run setup.bat again.
  pause
  exit /b 1
)

%PY% "%~dp0make_shortcut.py"
if errorlevel 1 (
  pause
  exit /b 1
)
echo.
echo  Done! Open "Mia Studio" from your desktop.
echo.
start "" %PY% "%~dp0MiaStudio.pyw"
timeout /t 5 >nul
