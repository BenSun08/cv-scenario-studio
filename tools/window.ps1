param([int]$AppId, [string]$Workspace, [string]$Runtime, [string]$Mode, [string]$Program)
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes

function Find-Element([string]$Name, $Pattern = $null) {
    $filter = [System.Windows.Automation.PropertyCondition]::new(
        [System.Windows.Automation.AutomationElement]::NameProperty, $Name)
    $seconds = if ($Mode -eq 'orders-scale') { 120 } else { 20 }
    $limit = [datetime]::UtcNow.AddSeconds($seconds)
    do {
        $process = Get-Process -Id $AppId
        if ($process.MainWindowHandle -ne 0) {
            if ($Mode -in @('startup','orders-startup') -and $null -eq $script:windowAtMs) {
                $script:windowAtMs = $watch.ElapsedMilliseconds
            }
            $script:window = [System.Windows.Automation.AutomationElement]::FromHandle($process.MainWindowHandle)
            $matches = $script:window.FindAll([System.Windows.Automation.TreeScope]::Descendants, $filter)
            foreach ($item in $matches) {
                if (!$item.Current.IsEnabled) { continue }
                if (!$Pattern) { return $item }
                # A label can precede its input and have the same accessible name.
                # Only accept a control implementing one of the requested patterns.
                foreach ($candidate in $Pattern) {
                    $action = $null
                    if ($item.TryGetCurrentPattern($candidate, [ref]$action)) { return $action }
                }
            }
        }
        Start-Sleep -Milliseconds 150
    } until ([datetime]::UtcNow -gt $limit)
    if ($script:window) {
        $script:window.FindAll([System.Windows.Automation.TreeScope]::Descendants,
            [System.Windows.Automation.Condition]::TrueCondition) | Select-Object -First 160 | ForEach-Object {
            Write-Host $_.Current.ClassName $_.Current.Name.Substring(0, [Math]::Min(40, $_.Current.Name.Length))
        }
    }
    throw "No enabled control named $Name"
}

function Invoke-Button([string]$Name) {
    $button = Find-Element $Name ([System.Windows.Automation.InvokePattern]::Pattern)
    $button.Invoke()
}

# The workbench buttons expose aria-pressed through WebView2's Toggle pattern.
# Start, close and save remain ordinary Invoke controls.
function Select-Workbench([string]$Name) {
    $tab = Find-Element $Name ([System.Windows.Automation.TogglePattern]::Pattern)
    if ($tab.Current.ToggleState -ne 'Off') { throw "Unexpected active workbench $Name" }
    $tab.Toggle()
    $limit = [datetime]::UtcNow.AddSeconds(20)
    do {
        $active = Find-Element $Name ([System.Windows.Automation.TogglePattern]::Pattern)
        if ($active.Current.ToggleState -eq 'On') { return }
        Start-Sleep -Milliseconds 100
    } until ([datetime]::UtcNow -gt $limit)
    throw "Workbench was not selected: $Name"
}

# A closed editor alone does not prove its browser processes have exited.
# Follow only this editor's descendants. Never stop unrelated WebViews.
function Close-TrialEditor([Diagnostics.Process]$Child) {
    $views = @(Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" -Property ProcessId,ParentProcessId)
    $tracked = @($Child.Id)
    do {
        $next = @($views | Where-Object {
            $_.ParentProcessId -in $tracked -and $_.ProcessId -notin $tracked
        } | ForEach-Object { $_.ProcessId })
        $tracked += $next
    } while ($next.Count -gt 0)
    $Child.Refresh()
    if ($Child.HasExited) { throw 'Editor closed unexpectedly' }
    $null = $Child.CloseMainWindow()
    if (!$Child.WaitForExit(10000)) {
        $Child.Kill()
        $Child.WaitForExit()
        throw 'Editor did not close normally'
    }
    if ($tracked.Count -lt 2) { throw 'No WebView2 child observed before close' }
    $limit = [datetime]::UtcNow.AddSeconds(10)
    do {
        $live = @(Get-Process -Id $tracked -ErrorAction SilentlyContinue |
            Where-Object { $_.ProcessName -eq 'msedgewebview2' })
        if ($live.Count -eq 0) {
            Write-Host 'Confirmed clean editor exit and WebView2 processes closed' ($tracked.Count - 1)
            return
        }
        Start-Sleep -Milliseconds 100
    } until ([datetime]::UtcNow -gt $limit)
    throw 'A WebView2 child was still running at the next launch boundary'
}

if ($Mode -eq 'missing') {
    # Read the actual error presented to a user, independently of --check-runtime.
    $child = Start-Process -FilePath $Program -WorkingDirectory (Split-Path $Program) -PassThru `
        -ArgumentList ('--workspace "' + $Workspace + '"')
    try {
        $AppId = $child.Id
        $null = $child.Handle
        $null = Find-Element '未找到可用的 WebView2。请在获准且已有兼容运行时的电脑上使用轻量包，或联系管理员。程序不会联网安装。'
        $child.Refresh()
        if (!$child.CloseMainWindow() -or !$child.WaitForExit(10000) -or $child.ExitCode -ne 2) {
            throw 'Unexpected missing runtime dialog exit'
        }
        if (Test-Path -LiteralPath $Workspace) { throw 'Missing runtime trial touched the workspace' }
        Write-Host 'Confirmed missing runtime guidance and exit without opening the workspace'
    } finally {
        if (!$child.HasExited) { $child.Kill() }
    }
    exit 0
}

function Confirm-OrderRoundTrip {
    Invoke-Button '新建订单'
    $number = Find-Element '新订单号' ([System.Windows.Automation.ValuePattern]::Pattern)
    $number.SetValue('DEMO-ARCH-001')
    Invoke-Button '建立工程'
    $enable = Find-Element '初态 · 乘客自助开门使能' ([System.Windows.Automation.TogglePattern]::Pattern)
    if ($enable.Current.ToggleState -ne 'Off') { throw 'Unexpected template input' }
    $enable.Toggle()
    Select-Workbench '车辆与门'
    $null = Find-Element '更换车型' ([System.Windows.Automation.InvokePattern]::Pattern)
    Select-Workbench '设备与场景'
    $null = Find-Element '添加设备' ([System.Windows.Automation.InvokePattern]::Pattern)
    Select-Workbench '参数矩阵'
    $outside = Find-Element '2 号门车外延时（秒）' ([System.Windows.Automation.ValuePattern]::Pattern)
    if ($outside.Current.Value -ne '5') { throw 'Unexpected initial outside timer' }
    $outside.SetValue('3')
    Invoke-Button '核对修改'
    Invoke-Button '确认套用'
    Invoke-Button '保存工程'
    $null = Find-Element '保存成功 · 已回读验证'
    Invoke-Button '返回订单库'
    Invoke-Button '打开工程'
    $enabled = Find-Element '初态 · 乘客自助开门使能' ([System.Windows.Automation.TogglePattern]::Pattern)
    if ($enabled.Current.ToggleState -ne 'On') { throw 'Reopened order lost the input' }
    Write-Host 'M4 verified blank creation, vehicle view, devices, save and reopen'
    Select-Workbench '参数矩阵'
    $outside = Find-Element '2 号门车外延时（秒）' ([System.Windows.Automation.ValuePattern]::Pattern)
    $inside = Find-Element '2 号门车内延时（秒）' ([System.Windows.Automation.ValuePattern]::Pattern)
    if ($outside.Current.Value -ne '3' -or $inside.Current.Value -ne '7') { throw 'M5 timer readback failed' }
    Write-Host 'M5 verified W2 edit and readback, door 2 outside 3 s, inside 7 s'
    Select-Workbench '流程编排'
    $null = Find-Element 'F3 录制新流程' ([System.Windows.Automation.InvokePattern]::Pattern)
    Select-Workbench '独立验证'
    $null = Find-Element '演示流程 · 不适用'
    $null = Find-Element '关键规则缺证 · 阻断'
    Invoke-Button '新建独立用例'
    $null = Find-Element '建立用例' ([System.Windows.Automation.InvokePattern]::Pattern)
    Invoke-Button '取消'
    Write-Host 'M6 verified recorder, zero-flow rule gate and blank private case editor'
}

if ($Mode -in @('startup','orders-startup')) {
    $orders = $Mode -eq 'orders-startup'
    $label = if ($orders) { 'M6' } else { 'M2' }
    $suffix = if ($orders) { '' } else { ' --m2' }
    $control = if ($orders) { '新建订单' } else { '减少一秒' }
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $role = [Security.Principal.WindowsPrincipal]::new($identity)
    Write-Host 'Runner administrator role' ($role.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator))
    Write-Host 'CPU' (Get-CimInstance Win32_Processor | Select-Object -First 1).Name
    Write-Host 'Graphics' (Get-CimInstance Win32_VideoController | Select-Object -First 1).Name
    $samples = @()
    foreach ($i in 1..5) {
        $child = $null
        $script:window = $null
        $script:windowAtMs = $null
        $spawnedAtMs = $null
        $env:WEBVIEW2_USER_DATA_FOLDER = Join-Path $Workspace "$label-profile-$i"
        $path = Join-Path $Workspace "$label 启动验证 $i"
        try {
            $watch = [Diagnostics.Stopwatch]::StartNew()
            $child = Start-Process -FilePath $Program -WorkingDirectory (Split-Path $Program) -PassThru `
                -ArgumentList ('--workspace "' + $path + '"' + $suffix)
            $spawnedAtMs = $watch.ElapsedMilliseconds
            $AppId = $child.Id
            $null = Find-Element $control ([System.Windows.Automation.InvokePattern]::Pattern)
            $watch.Stop()
            if ($null -eq $script:windowAtMs -or $spawnedAtMs -gt $script:windowAtMs -or
                    $script:windowAtMs -gt $watch.ElapsedMilliseconds) { throw 'Invalid startup timeline' }
            if ($orders) {
                Confirm-OrderRoundTrip
            } else {
                $null = Find-Element '车外延时 5 秒'
                Invoke-Button '减少一秒'
                $null = Find-Element '车外延时 4 秒'
            }
            $child.Refresh()
            Write-Host $label 'startup milestones' $i 'process returned ms' $spawnedAtMs 'window observed ms' $script:windowAtMs 'control enabled ms' $watch.ElapsedMilliseconds
            Write-Host $label 'cold startup' $i 'ms' $watch.ElapsedMilliseconds 'editor process peak bytes' $child.PeakWorkingSet64
            $samples += $watch.ElapsedMilliseconds
        } catch {
            $saved = Test-Path -LiteralPath (Join-Path $path 'DEMO-ARCH-001.cvproj')
            Write-Host $label 'cold startup failed' $i ($_.Exception.GetType().Name) 'process returned ms' $spawnedAtMs 'window observed ms' $script:windowAtMs 'initial project written' $saved
        } finally {
            if ($child) { Close-TrialEditor $child }
        }
    }
    if ($samples.Count -ne 5) { throw 'Incomplete cold startup observations' }
    Write-Host $label 'cold startup maximum ms' ($samples | Measure-Object -Maximum).Maximum
    exit 0
}

if ($Mode -eq 'orders-restore') {
    $null = Find-Element '恢复工程' ([System.Windows.Automation.InvokePattern]::Pattern)
    Write-Host "Usable controls observed at epoch ms" ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())
    Invoke-Button '恢复工程'
    Invoke-Button '恢复为新副本'
    $switch = Find-Element '初态 · 乘客自助开门使能' ([System.Windows.Automation.TogglePattern]::Pattern)
    if ($switch.Current.ToggleState -ne 'On') { throw 'Recovered draft lost the switch' }
    $null = Find-Element '有未保存修改'
    Invoke-Button '保存工程'
    $null = Find-Element '保存成功 · 已回读验证'
    Close-TrialEditor (Get-Process -Id $AppId)
    exit 0
}

if ($Mode -eq 'orders-rules') {
    $null = Find-Element '打开工程' ([System.Windows.Automation.InvokePattern]::Pattern)
    Write-Host "Usable controls observed at epoch ms" ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())
    Invoke-Button '打开工程'
    Select-Workbench '业务规则'
    Invoke-Button '编辑规则'
    $title = Find-Element '规则名称' ([System.Windows.Automation.ValuePattern]::Pattern)
    $title.SetValue('M5-TAIL')
    Invoke-Button '展开判定表'
    Invoke-Button '核对规则'
    Invoke-Button '确认变更'
    $null = Find-Element '选择规则 M5-TAIL' ([System.Windows.Automation.TogglePattern]::Pattern)
    Select-Workbench '参数矩阵'
    $outside = Find-Element '2 号门车外延时（秒）' ([System.Windows.Automation.ValuePattern]::Pattern)
    if ($outside.Current.Value -ne '4.1') { throw 'Unexpected ORBIT timer' }
    $outside.SetValue('3')
    Invoke-Button '核对修改'
    Invoke-Button '确认套用'
    Select-Workbench '车门控制'
    Invoke-Button '编辑 2 号门车外'
    $numeric = @(
        [System.Windows.Automation.RangeValuePattern]::Pattern
        [System.Windows.Automation.ValuePattern]::Pattern
    )
    $delay = Find-Element '关门延时（毫秒）' $numeric
    $ms = $delay.Current.Value
    if ($ms -ne '3000') { throw 'Door control disagrees with matrix' }
    Write-Host 'M5 verified G2 delay ms' $ms 'via' ($delay.GetType().Name)
    Invoke-Button '取消'
    Select-Workbench '来源核实'
    Invoke-Button '批量核实'
    $basis = Find-Element '核实依据' ([System.Windows.Automation.ValuePattern]::Pattern)
    $basis.SetValue('M5-ORBIT-SYNTHETIC')
    Invoke-Button '确认所选'
    Select-Workbench '试演与反查'
    Invoke-Button '开始试演'
    $null = Find-Element '试演中'
    Invoke-Button '关闭试演'
    $null = Find-Element '试演已关闭'
    Invoke-Button '保存工程'
    $null = Find-Element '保存成功 · 已回读验证'
    Close-TrialEditor (Get-Process -Id $AppId)
    exit 0
}

if ($Mode -eq 'orders-scale') {
    $open = Find-Element '打开工程' ([System.Windows.Automation.InvokePattern]::Pattern)
    Write-Host "Usable controls observed at epoch ms" ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())
    $watch = [Diagnostics.Stopwatch]::StartNew()
    $open.Invoke()
    $enable = Find-Element '初态 · 乘客自助开门使能' ([System.Windows.Automation.TogglePattern]::Pattern)
    $opened = $watch.ElapsedMilliseconds
    if ($enable.Current.ToggleState -ne 'Off') { throw 'Unexpected scale input' }
    $watch.Restart()
    $enable.Toggle()
    $null = Find-Element '有未保存修改'
    $edited = $watch.ElapsedMilliseconds
    $vehicle = Find-Element '车辆与门' ([System.Windows.Automation.TogglePattern]::Pattern)
    if ($vehicle.Current.ToggleState -ne 'Off') { throw 'Unexpected active workbench before switching' }
    $watch.Restart()
    $vehicle.Toggle()
    $null = Find-Element '更换车型' ([System.Windows.Automation.InvokePattern]::Pattern)
    $switched = $watch.ElapsedMilliseconds
    $shown = Find-Element '车辆与门' ([System.Windows.Automation.TogglePattern]::Pattern)
    if ($shown.Current.ToggleState -ne 'On') { throw 'Vehicle workbench was not selected' }
    # Exercise L1 then cancel so the independent M4 disk comparison stays exact.
    Select-Workbench '业务规则'
    Invoke-Button '编辑规则'
    $title = Find-Element '规则名称' ([System.Windows.Automation.ValuePattern]::Pattern)
    if ($title.Current.Value -eq 'M5-SCALE') { throw 'Stale rule title' }
    $watch.Restart()
    $title.SetValue('M5-SCALE')
    $title = Find-Element '规则名称' ([System.Windows.Automation.ValuePattern]::Pattern)
    if ($title.Current.Value -ne 'M5-SCALE') { throw 'Rule edit did not reach the input' }
    $ruleMs = $watch.ElapsedMilliseconds
    Invoke-Button '取消'
    $watch.Restart()
    Select-Workbench '参数矩阵'
    $outside = Find-Element '2 号门车外延时（秒）' ([System.Windows.Automation.ValuePattern]::Pattern)
    if ($outside.Current.Value -ne '5') { throw 'Unexpected scale matrix value' }
    $matrixMs = $watch.ElapsedMilliseconds
    Write-Host 'M5 scale UIA ms rule title input' $ruleMs 'matrix' $matrixMs
    # An automatic recovery write may already be in progress.
    $watch.Restart()
    $save = Find-Element '保存工程' ([System.Windows.Automation.InvokePattern]::Pattern)
    $wait = $watch.ElapsedMilliseconds
    $watch.Restart()
    $save.Invoke()
    $null = Find-Element '保存成功 · 已回读验证'
    $saved = $watch.ElapsedMilliseconds

    # Keep the original save and its independent readback unchanged. Time
    # preview readiness separately from an actual key press reaching D3.
    $tier = Split-Path -Leaf $Workspace
    Select-Workbench '试演与反查'
    $startPreview = Find-Element '开始试演' ([System.Windows.Automation.InvokePattern]::Pattern)
    $watch.Restart()
    $startPreview.Invoke()
    if ($tier -eq 'large') {
        $null = Find-Element '播放器数据超过 64,000,000 个编码字符。请减少已用图案的大小后重试。草稿仍在。'
        $refusalMs = $watch.ElapsedMilliseconds
        $null = Find-Element '开始试演' ([System.Windows.Automation.InvokePattern]::Pattern)
        Write-Host 'M5 scale UIA large refused encoded payload ms' $refusalMs
    } else {
        $null = Find-Element '试演中'
        $null = Find-Element '当前无生效来源'
        $scene = Find-Element '前厢普通下车' ([System.Windows.Automation.TogglePattern]::Pattern)
        $previewMs = $watch.ElapsedMilliseconds
        if ($scene.Current.ToggleState -ne 'Off') { throw 'Unexpected initial player scene' }
        $scene.Toggle()
        $press = Find-Element '按下普通下车请求' ([System.Windows.Automation.InvokePattern]::Pattern)
        $watch.Restart()
        $press.Invoke()
        $null = Find-Element '普通下车请求 · #1'
        $responseMs = $watch.ElapsedMilliseconds
        Invoke-Button '关闭试演'
        $null = Find-Element '试演已关闭'
        Write-Host 'M5 scale UIA' $tier 'preview ms' $previewMs 'D3 response ms' $responseMs
    }
    Select-Workbench '订单与初态'
    $again = Find-Element '初态 · 乘客自助开门使能' ([System.Windows.Automation.TogglePattern]::Pattern)
    if ($again.Current.ToggleState -ne 'On') { throw 'Scale preview changed the draft' }
    $editor = Get-Process -Id $AppId
    Write-Host 'M4 scale UIA ms indexed-open' $opened 'edit' $edited 'view' $switched 'save-wait' $wait 'save' $saved 'editor process peak bytes' $editor.PeakWorkingSet64
    Close-TrialEditor $editor
    exit 0
}

if ($Mode -in @('orders-enable', 'orders-receive')) {
    $null = Find-Element '打开工程' ([System.Windows.Automation.InvokePattern]::Pattern)
    Write-Host "Usable controls observed at epoch ms" ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())
    $null = Find-Element '重建索引' ([System.Windows.Automation.InvokePattern]::Pattern)
    Invoke-Button '重建索引'
    $search = Find-Element '按订单号' ([System.Windows.Automation.ValuePattern]::Pattern)
    $search.SetValue('ORBIT-417')
    Invoke-Button '打开工程'
    $switch = Find-Element '初态 · 乘客自助开门使能' ([System.Windows.Automation.TogglePattern]::Pattern)
    if ($Mode -eq 'orders-enable') {
        if ($switch.Current.ToggleState -ne 'Off') { throw 'Unexpected initial switch setting' }
        $switch.Toggle()
        $null = Find-Element '有未保存修改'
        $null = Find-Element '自动恢复副本已写入'
        $null = Find-Element '有未保存修改'
        Invoke-Button '保存工程'
        $null = Find-Element '保存成功 · 已回读验证'
        Invoke-Button '写出交换副本'
        $null = Find-Element '已保存副本'
        $limit = [datetime]::UtcNow.AddSeconds(20)
        do {
            $files = @(Get-ChildItem -LiteralPath (Join-Path $Workspace 'exchange') -Filter 'ORBIT-417-*.cvproj')
            if ($files.Count -eq 1) { break }
            Start-Sleep -Milliseconds 150
        } until ([datetime]::UtcNow -gt $limit)
        if ($files.Count -ne 1) { throw 'Exchange file missing' }
        $null = Find-Element ('交换副本已写入 exchange/' + $files[0].Name)
    } elseif ($switch.Current.ToggleState -ne 'On') {
        throw 'Receiving workspace lost the switch setting'
    } else {
        Select-Workbench '试演与反查'
        Invoke-Button '开始试演'
        $null = Find-Element '试演中'
        $null = Find-Element '当前无生效来源'
        Invoke-Button '关闭试演'
        $null = Find-Element '试演已关闭'
        Select-Workbench '订单与初态'
        $again = Find-Element '初态 · 乘客自助开门使能' ([System.Windows.Automation.TogglePattern]::Pattern)
        if ($again.Current.ToggleState -ne 'On') { throw 'Player changed the engineering draft' }
        Write-Host 'M4 trial: isolated player status, D3, close, draft and transferred bytes'
    }
    Close-TrialEditor (Get-Process -Id $AppId)
    exit 0
}

if ($Mode -eq 'orders') {
    $null = Find-Element '打开工程' ([System.Windows.Automation.InvokePattern]::Pattern)
    Write-Host "Usable controls observed at epoch ms" ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())
    Invoke-Button '打开工程'
    $note = Find-Element '工程备注' ([System.Windows.Automation.ValuePattern]::Pattern)
    $note.SetValue('M4-REHEARSAL')
    Invoke-Button '应用备注'
    $null = Find-Element '有未保存修改'
    Invoke-Button '保存工程'
    $null = Find-Element '保存成功 · 已回读验证'
    Invoke-Button '返回订单库'
    $null = Find-Element '打开工程' ([System.Windows.Automation.InvokePattern]::Pattern)
    Invoke-Button '打开工程'
    $reopened = Find-Element '工程备注' ([System.Windows.Automation.ValuePattern]::Pattern)
    if ($reopened.Current.Value -ne 'M4-REHEARSAL') { throw 'M4 did not reopen the saved copy' }
    Close-TrialEditor (Get-Process -Id $AppId)
    exit 0
}

$null = Find-Element 'DEMO-ARCH-001'
Write-Host "Usable controls observed at epoch ms" ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())
if ($Mode -eq 'edit') {
    $null = Find-Element '车外延时 5 秒'
    Invoke-Button '减少一秒'
    $null = Find-Element '车外延时 4 秒'
    Invoke-Button '减少一秒'
    $null = Find-Element '车外延时 3 秒'
    Invoke-Button '保存工程'
    $null = Find-Element '保存成功 · 已回读验证'
    Invoke-Button '关闭工程'
    Invoke-Button '重新打开'
}
if ($Mode -eq 'rollback') {
    $filter = [System.Windows.Automation.PropertyCondition]::new(
        [System.Windows.Automation.AutomationElement]::NameProperty, '预览与导出')
    if ($script:window.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $filter)) {
        throw 'Unexpected current export control in the old editor'
    }
}
if ($Mode -in @('edit', 'reopen', 'rollback')) {
    $null = Find-Element '车外延时 3 秒'
    $null = Find-Element '车内延时 7 秒'
    Invoke-Button '开始仿真'
    $null = Find-Element '发现差异'
    $null = Find-Element '实际 3 秒'
    $null = Find-Element '预期 5 秒'
    Write-Host 'Confirmed 3 s outside, 7 s inside, expected 5 s' $Mode
}
if ($Mode -eq 'reopen') {
    Invoke-Button '预览与导出'
    $null = Find-Element '预览已就绪'
    $filter = [System.Windows.Automation.PropertyCondition]::new(
        [System.Windows.Automation.AutomationElement]::NameProperty, '导出独立 HTML')
    $download = $script:window.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $filter)
    if (!$download -or $download.Current.IsEnabled) { throw 'Unconfirmed download was available' }
    Invoke-Button '播放演示'
    $null = Find-Element '4.4 s'
    $null = Find-Element '实际 3 秒'
    $null = Find-Element '预期 5 秒'
    $inputBox = Find-Element '保留原因' ([System.Windows.Automation.ValuePattern]::Pattern)
    $inputBox.SetValue('M2-REHEARSAL-ONLY')
    $keep = Find-Element '确认保留差异' ([System.Windows.Automation.TogglePattern]::Pattern)
    $keep.Toggle()
    Invoke-Button '导出独立 HTML'
    $null = Find-Element '回读一致'
    Write-Host 'Windows isolated preview, difference decision and HTML readback OK'
    Invoke-Button '关闭预览'
}
Invoke-Button '检查工作区'
$null = Find-Element '工作区权限校验通过'
$probe = Join-Path $Workspace '中文路径验证.txt'
$limit = [datetime]::UtcNow.AddSeconds(10)
while (!(Test-Path -LiteralPath $probe)) {
    if ([datetime]::UtcNow -gt $limit) { throw 'Missing workspace probe' }
    Start-Sleep -Milliseconds 100
}
$webview = Get-CimInstance Win32_Process -Filter "ParentProcessId=$AppId AND Name='msedgewebview2.exe'" | Select-Object -First 1
if (!$webview.ExecutablePath) { throw "WebView2 child not found" }
if ($Runtime -and (Split-Path $webview.ExecutablePath) -ne $Runtime) { throw "Alternate runtime ignored" }
Write-Host "WebView2" (Get-Item $webview.ExecutablePath).VersionInfo.ProductVersion "UI Automation OK"
Close-TrialEditor (Get-Process -Id $AppId)
