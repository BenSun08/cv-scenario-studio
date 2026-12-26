param([int]$AppId, [string]$Workspace, [string]$Runtime)
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes

function Find-Element([string]$Name) {
    $filter = [System.Windows.Automation.PropertyCondition]::new(
        [System.Windows.Automation.AutomationElement]::NameProperty, $Name)
    $limit = [datetime]::UtcNow.AddSeconds(20)
    do {
        $process = Get-Process -Id $AppId
        if ($process.MainWindowHandle -ne 0) {
            $script:window = [System.Windows.Automation.AutomationElement]::FromHandle($process.MainWindowHandle)
            $item = $script:window.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $filter)
            if ($item -and $item.Current.IsEnabled) { return $item }
        }
        Start-Sleep -Milliseconds 150
    } until ([datetime]::UtcNow -gt $limit)
    if ($script:window) {
        $script:window.FindAll([System.Windows.Automation.TreeScope]::Descendants,
            [System.Windows.Automation.Condition]::TrueCondition) | Select-Object -First 25 | ForEach-Object {
            Write-Host $_.Current.ClassName $_.Current.Name.Substring(0, [Math]::Min(40, $_.Current.Name.Length))
        }
    }
    throw "No enabled control named $Name"
}

function Invoke-Button([string]$Name) {
    $item = Find-Element $Name
    $item.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
}

$null = Find-Element 'DEMO-ARCH-001'
Invoke-Button '检查工作区'
$probe = Join-Path $Workspace '中文路径验证.txt'
$limit = [datetime]::UtcNow.AddSeconds(10)
while (!(Test-Path -LiteralPath $probe)) {
    if ([datetime]::UtcNow -gt $limit) { throw 'Missing workspace probe' }
    Start-Sleep -Milliseconds 100
}
$null = Find-Element '工作区权限校验通过'
$webview = Get-CimInstance Win32_Process -Filter "ParentProcessId=$AppId AND Name='msedgewebview2.exe'" | Select-Object -First 1
if (!$webview.ExecutablePath) { throw "WebView2 child not found" }
if ($Runtime -and (Split-Path $webview.ExecutablePath) -ne $Runtime) { throw "Alternate runtime ignored" }
Write-Host "WebView2" (Get-Item $webview.ExecutablePath).VersionInfo.ProductVersion "UI Automation OK"
