# LT2 Shop - tiny local web server (no dependencies)
# Usage: powershell -ExecutionPolicy Bypass -File serve.ps1 [-Port 8080]
param([int]$Port = 8080, [string[]]$ExtraHosts = @())

$root = $PSScriptRoot
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
foreach ($h in $ExtraHosts) {
    $listener.Prefixes.Add("http://$h/")
    $listener.Prefixes.Add("http://$h`:$Port/")
}
try {
    $listener.Start()
} catch {
    Write-Host "Could not start on port $Port - maybe it's already in use." -ForegroundColor Red
    exit 1
}
Write-Host "LT2 Shop running at http://localhost:$Port/  (Ctrl+C to stop)" -ForegroundColor Green

$mime = @{
    ".html" = "text/html"; ".css" = "text/css"; ".js" = "application/javascript";
    ".json" = "application/json"; ".png" = "image/png"; ".jpg" = "image/jpeg";
    ".ico" = "image/x-icon"; ".svg" = "image/svg+xml"
}

while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $path = $ctx.Request.Url.LocalPath
    if ($path -eq "/") { $path = "/index.html" }
    $file = Join-Path $root $path.TrimStart("/")
    $ctx.Response.ContentType = "text/plain"
    if ((Test-Path $file -PathType Leaf) -and $file.StartsWith($root)) {
        $ext = [IO.Path]::GetExtension($file).ToLower()
        $ctx.Response.ContentType = if ($mime[$ext]) { $mime[$ext] } else { "application/octet-stream" }
        $bytes = [IO.File]::ReadAllBytes($file)
        $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
    } else {
        $ctx.Response.StatusCode = 404
        $msg = [Text.Encoding]::UTF8.GetBytes("404 not found")
        $ctx.Response.OutputStream.Write($msg, 0, $msg.Length)
    }
    $ctx.Response.Close()
}
