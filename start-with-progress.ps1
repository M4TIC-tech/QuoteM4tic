param([switch]$Console)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$url = 'http://127.0.0.1:3000'
$timeoutSeconds = 45
$title = 'Preventivo Nitida'
$form = $null
$process = $null
$client = $null
$mutex = [System.Threading.Mutex]::new($false, 'Local\PreventiviNitidaPort3000')
$held = $false

function Update-Window {
    if ($form) { [System.Windows.Forms.Application]::DoEvents() }
}

function Get-BackendResponse {
    return $client.GetAsync("$url/", [System.Net.Http.HttpCompletionOption]::ResponseHeadersRead)
}

function Show-StartupError {
    param([string]$Message)
    if ($Console) {
        Write-Host "Errore: $Message"
        foreach ($log in 'data\backend.log', 'data\backend-error.log') {
            if (Test-Path -LiteralPath $log) {
                Write-Host "Log: $((Resolve-Path -LiteralPath $log).Path)"
            }
        }
    } elseif ($form) {
        $heading.Text = "Errore: $Message"
        $heading.ForeColor = [System.Drawing.Color]::Firebrick
        $detail.Text = ''
        $progressBar.Style = 'Blocks'
        $displayTime = [System.Diagnostics.Stopwatch]::StartNew()
        while ($displayTime.Elapsed.TotalSeconds -lt 5) {
            Update-Window
            Start-Sleep -Milliseconds 50
        }
    } else {
        Add-Type -AssemblyName System.Windows.Forms
        [void][System.Windows.Forms.MessageBox]::Show($Message, $title, 'OK', 'Error')
    }
}

try {
    try { $held = $mutex.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $held = $true }
    if (-not $held) { exit 0 }

    Add-Type -AssemblyName System.Net.Http
    $handler = [System.Net.Http.HttpClientHandler]::new()
    $handler.UseProxy = $false
    $handler.AllowAutoRedirect = $false
    $client = [System.Net.Http.HttpClient]::new($handler)
    $client.Timeout = [TimeSpan]::FromSeconds(2)
    $request = Get-BackendResponse
    while (-not $request.IsCompleted) { Start-Sleep -Milliseconds 50 }
    if ($request.Status -eq 'RanToCompletion') {
        $request.Result.Dispose()
        Start-Process $url
        exit 0
    }

    $entry = 'packages\backend\dist\index.js'
    if (-not (Test-Path -LiteralPath $entry -PathType Leaf)) {
        Show-StartupError "Il backend non è stato compilato. Esegui 'pnpm build' dalla cartella del progetto, poi riprova."
        exit 1
    }
    $node = Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $node) {
        Show-StartupError 'Node.js non installato. Contatta il supporto.'
        exit 1
    }

    if (-not $Console) {
        Add-Type -AssemblyName System.Windows.Forms, System.Drawing
        [System.Windows.Forms.Application]::EnableVisualStyles()
        $form = [System.Windows.Forms.Form]::new()
        $form.Text = $title
        $form.ClientSize = [System.Drawing.Size]::new(420, 140)
        $form.StartPosition = 'CenterScreen'
        $form.FormBorderStyle = 'FixedDialog'
        $form.MaximizeBox = $false
        $form.MinimizeBox = $false
        $form.ControlBox = $false
        $form.TopMost = $true
        $form.Icon = [System.Drawing.SystemIcons]::Information

        $heading = [System.Windows.Forms.Label]::new()
        $heading.Font = [System.Drawing.Font]::new('Segoe UI', 11, [System.Drawing.FontStyle]::Bold)
        $heading.Text = 'Avvio del sistema in corso...'
        $heading.SetBounds(20, 16, 380, 48)
        $detail = [System.Windows.Forms.Label]::new()
        $detail.Font = [System.Drawing.Font]::new('Segoe UI', 9)
        $detail.ForeColor = [System.Drawing.SystemColors]::GrayText
        $detail.Text = 'Potrebbe richiedere fino a 45 secondi al primo avvio.'
        $detail.SetBounds(20, 66, 380, 24)
        $progressBar = [System.Windows.Forms.ProgressBar]::new()
        $progressBar.Style = 'Marquee'
        $progressBar.MarqueeAnimationSpeed = 30
        $progressBar.SetBounds(20, 96, 380, 20)
        $form.Controls.AddRange(@($heading, $detail, $progressBar))
        $form.Show()
        Update-Window
    }

    [void][System.IO.Directory]::CreateDirectory((Join-Path $PSScriptRoot 'data'))
    $clock = [System.Diagnostics.Stopwatch]::StartNew()
    $startOptions = @{
        FilePath = $node.Source
        ArgumentList = $entry
        WorkingDirectory = $PSScriptRoot
        WindowStyle = 'Hidden'
        PassThru = $true
        RedirectStandardOutput = 'data\backend.log'
        RedirectStandardError = 'data\backend-error.log'
    }
    $process = Start-Process @startOptions
    $request = $null
    $nextProbe = 0
    $lastSecond = -1
    while ($clock.Elapsed.TotalSeconds -lt $timeoutSeconds) {
        Update-Window
        if ($process.HasExited) {
            Show-StartupError "Il backend si è chiuso durante l'avvio."
            exit 1
        }
        $second = [int][Math]::Floor($clock.Elapsed.TotalSeconds)
        if ($Console -and $second -ne $lastSecond) {
            Write-Host "Avvio del sistema... attendere ($($second + 1)/$timeoutSeconds)"
            $lastSecond = $second
        }
        if ($request -and $request.IsCompleted) {
            if ($request.Status -eq 'RanToCompletion') {
                $request.Result.Dispose()
                Start-Process $url
                exit 0
            }
            $request = $null
        }
        if (-not $request -and $clock.ElapsedMilliseconds -ge $nextProbe) {
            $request = Get-BackendResponse
            $nextProbe = $clock.ElapsedMilliseconds + 1000
        }
        Start-Sleep -Milliseconds 50
    }
    Show-StartupError 'Il sistema non ha risposto entro 45 secondi. Riprova.'
    exit 1
} catch {
    Show-StartupError 'Impossibile avviare Preventivo Nitida. Contatta il supporto.'
    if ($Console) { Write-Host $_.Exception.Message }
    exit 1
} finally {
    if ($form) { $form.Close(); $form.Dispose() }
    if ($client) { $client.Dispose() }
    if ($process) { $process.Dispose() }
    if ($held) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
