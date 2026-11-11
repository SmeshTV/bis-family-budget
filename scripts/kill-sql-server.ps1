Get-CimInstance Win32_Process -Filter "Name='node.exe'" | ForEach-Object {
  if ($_.CommandLine -match 'serve-sql') {
    Write-Output ("kill " + $_.ProcessId + " :: " + $_.CommandLine)
    Stop-Process -Id $_.ProcessId -Force
  } else {
    Write-Output ("keep " + $_.ProcessId)
  }
}
