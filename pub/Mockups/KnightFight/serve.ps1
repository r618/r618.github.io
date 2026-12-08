# Minimal static file server for local testing:  powershell -ExecutionPolicy Bypass -File serve.ps1 [-Port 8765]
param([int]$Port = 8765)
$root = $PSScriptRoot
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
$listener.Start()
Write-Host "Serving $root at http://localhost:$Port/"
$types = @{ '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.css' = 'text/css; charset=utf-8'; '.png' = 'image/png'; '.jpg' = 'image/jpeg'; '.json' = 'application/json' }
while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  try {
    $path = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath.TrimStart('/'))
    if ($ctx.Request.HttpMethod -eq 'POST' -and $path -like '__shot/*') {
      # debug: save a canvas capture (base64 jpeg body) into _shots/
      $name = ($path.Substring(7) -replace '[^\w\-]', '') + '.jpg'
      $dir = Join-Path $root '_shots'; if (-not (Test-Path $dir)) { New-Item -ItemType Directory $dir | Out-Null }
      $body = (New-Object IO.StreamReader($ctx.Request.InputStream)).ReadToEnd()
      [IO.File]::WriteAllBytes((Join-Path $dir $name), [Convert]::FromBase64String($body.Substring($body.IndexOf(',') + 1)))
      $ctx.Response.Close(); continue
    }
    if ($path -eq '') { $path = 'index.html' }
    $file = [IO.Path]::GetFullPath((Join-Path $root $path))
    if ($file.StartsWith($root) -and (Test-Path $file -PathType Leaf)) {
      $bytes = [IO.File]::ReadAllBytes($file)
      $ext = [IO.Path]::GetExtension($file).ToLower()
      $ctx.Response.ContentType = if ($types[$ext]) { $types[$ext] } else { 'application/octet-stream' }
      $ctx.Response.Headers.Add('Cache-Control', 'no-store')
      $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
    } else { $ctx.Response.StatusCode = 404 }
  } catch { $ctx.Response.StatusCode = 500 }
  $ctx.Response.Close()
}
