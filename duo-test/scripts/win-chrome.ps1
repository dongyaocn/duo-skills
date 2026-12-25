# win-chrome.ps1 —— 在 Windows 侧起一个带调试端口的 Chrome 实例，供 WSL 侧经调试协议操作；窗口开在用户的 Windows 桌面上，用户看得到。
# 通常由 duo-test/scripts/win-chrome.sh 调用（它先把自己拷到 Windows 临时目录再执行）；也可以手工跑：
#   powershell.exe -NoProfile -ExecutionPolicy Bypass -File win-chrome.ps1 -Port 9334 -Url http://localhost:9600/
#   powershell.exe -NoProfile -ExecutionPolicy Bypass -File win-chrome.ps1 -Port 9334 -Front     # 把该实例的窗口提到前台
#   powershell.exe -NoProfile -ExecutionPolicy Bypass -File win-chrome.ps1 -Port 9334 -Stop      # 只结束该端口的调试实例
# 同一端口已有实例在跑时不另起进程：给了地址就在该实例里开一个页签，没给地址就什么都不做。
# 不碰用户平时用的 Chrome 配置目录；只复用 / 只结束命令行里带 --remote-debugging-port=<端口> 的那个实例。
# 输出一行：STARTED|<端口>|<程序>|<配置目录>|<主进程号> / RUNNING|… / OPENED|… / STOPPED|<端口>|<主进程号> / NOT_RUNNING|<端口> / FRONT|<端口>|<结果> / NO_CHROME
param(
  [int]$Port = 9334,
  [string]$Url = '',
  [string]$ProfileDir = '',
  [string]$WindowSize = '1400,860',
  [string]$WindowPosition = '60,40',
  [string]$Lang = 'zh-CN',
  [switch]$Front,
  [switch]$Stop
)
$ErrorActionPreference = 'Stop'

function Find-DebugChrome([int]$port) {
  Get-CimInstance Win32_Process -Filter "name='chrome.exe'" |
    Where-Object { $_.CommandLine -match ('--remote-debugging-port=' + $port + '(\s|$)') -and $_.CommandLine -notmatch '--type=' } |
    Select-Object -First 1
}

if ($Front) {
  Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices;
public class DuoWin {
  public delegate bool EnumProc(IntPtr h, IntPtr lp);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr lp);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  public static string Front(uint want) {
    string res = "no-window";
    EnumWindows(delegate(IntPtr h, IntPtr lp) {
      uint pid; GetWindowThreadProcessId(h, out pid);
      if (pid == want && IsWindowVisible(h)) {
        bool wasMin = IsIconic(h);
        if (wasMin) ShowWindowAsync(h, 9);
        bool ok = SetForegroundWindow(h);
        res = "wasMinimized=" + wasMin + " setForeground=" + ok;
        return false;
      }
      return true;
    }, IntPtr.Zero);
    return res;
  }
}
"@
  $p = Find-DebugChrome $Port
  if (-not $p) { Write-Output "NOT_RUNNING|$Port"; exit 3 }
  $r = [DuoWin]::Front([uint32]$p.ProcessId)
  Start-Sleep -Milliseconds 800
  Write-Output ("FRONT|{0}|{1}" -f $Port, $r)
  exit 0
}

if ($Stop) {
  $p = Find-DebugChrome $Port
  if (-not $p) { Write-Output "NOT_RUNNING|$Port"; exit 0 }
  $id = $p.ProcessId
  & taskkill.exe /PID $id /T /F 2>&1 | Out-Null
  Write-Output "STOPPED|$Port|$id"
  exit 0
}

$cands = @(
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
  "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
)
$chrome = $cands | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (-not $chrome) {
  $ap = (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe' -ErrorAction SilentlyContinue).'(default)'
  if ($ap -and (Test-Path -LiteralPath $ap)) { $chrome = $ap }
}
if (-not $chrome) { Write-Output 'NO_CHROME'; exit 2 }

if (-not $ProfileDir) {
  $suffix = ''
  if ($Port -ne 9334) { $suffix = "-$Port" }
  $ProfileDir = Join-Path $env:TEMP ('hsd-demo-chrome' + $suffix)
}
$running = Find-DebugChrome $Port
if ($running -and $Url -eq '') {
  Write-Output ("RUNNING|{0}|{1}|{2}|{3}" -f $Port, $chrome, $ProfileDir, $running.ProcessId)
  exit 0
}

# 远程调试必须用非默认的配置目录（新版 Chrome 拒绝在默认配置目录上开调试端口）
$a = @("--user-data-dir=`"$ProfileDir`"")
if (-not $running) {
  $a += @("--remote-debugging-port=$Port", '--no-first-run', '--no-default-browser-check', '--disable-session-crashed-bubble', "--window-size=$WindowSize", "--window-position=$WindowPosition", "--lang=$Lang")
}
if ($Url -ne '') { $a += $Url }
Start-Process -FilePath $chrome -ArgumentList $a
if (-not $running) { Start-Sleep -Seconds 3; $running = Find-DebugChrome $Port }
$state = 'OPENED'
if ($a -contains '--no-first-run') { $state = 'STARTED' }
$pidText = ''
if ($running) { $pidText = $running.ProcessId }
Write-Output ("{0}|{1}|{2}|{3}|{4}" -f $state, $Port, $chrome, $ProfileDir, $pidText)
