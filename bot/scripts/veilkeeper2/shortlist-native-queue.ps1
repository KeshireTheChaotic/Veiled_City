$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '../..')
$report=Join-Path (Resolve-Path '../.reports').Path 'shortlist-nov26'
$env:VK2_CONVERSATION_EVAL='1'
$env:OLLAMA_NO_CLOUD='1'
$statusPath=Join-Path $report 'qualification-native.json'
if(Test-Path $statusPath){throw 'Existing native queue status; preserve evidence'}
$queue=[ordered]@{workerPid=$PID;startedAt=(Get-Date).ToUniversalTime().ToString('o');status='running';models=@()}
function SaveQueue {$queue|ConvertTo-Json -Depth 8|Set-Content -Encoding UTF8 $statusPath}
function AssertIdle {
 if(Get-CimInstance Win32_Process -Filter "Name='node.exe'"|Where-Object {$_.CommandLine -match 'veilkeeper2.*quality\.mjs|native-start\.js'}){throw 'Existing inference workload detected'}
 if(@(ollama ps|Select-Object -Skip 1|Where-Object {$_.Trim()}).Count){throw 'Ollama model already loaded; avoid competing workloads'}
}
$specs=@(
 @{id='gemma-thinking';model='veilkeeper-gemma26:iq3m-native';profile='thinking'},
 @{id='qwen27-plain';model='veilkeeper-qwen27:iq3xs-native';profile='plain'},
 @{id='qwen9-q6-plain';model='veilkeeper-qwen9:q6-native';profile='plain'},
 @{id='qwen9-q8-plain';model='veilkeeper-qwen9:q8-native';profile='plain'},
 @{id='gemma-plain';model='veilkeeper-gemma26:iq3m-native';profile='plain'}
)
SaveQueue
$job=$null
try{
 AssertIdle
 $job=Start-Job -ArgumentList (Join-Path $report 'qualification-gpu.jsonl') -ScriptBlock {
  param($out)
  while($true){
   try{
    $runners=@(Get-CimInstance Win32_Process|Where-Object {$_.Name -in @('ollama.exe','llama-server.exe')})
    $ids=@($runners.ProcessId)
    $gpu=@(Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory|Where-Object {$_.Name -match '^pid_(\d+)_' -and [int]$Matches[1] -in $ids}|Select Name,DedicatedUsage,SharedUsage,TotalCommitted)
    $os=Get-CimInstance Win32_OperatingSystem
    Add-Content -LiteralPath $out -Encoding UTF8 -Value (@{at=(Get-Date).ToUniversalTime().ToString('o');runners=@($runners|Select ProcessId,Name,CommandLine);gpu=$gpu;systemFreeGiB=[math]::Round($os.FreePhysicalMemory/1MB,3)}|ConvertTo-Json -Depth 6 -Compress)
   }catch{Add-Content -LiteralPath $out -Encoding UTF8 -Value (@{at=(Get-Date).ToUniversalTime().ToString('o');error=$_.Exception.Message}|ConvertTo-Json -Compress)}
   Start-Sleep -Seconds 3
  }
 }
 foreach($spec in $specs){
  foreach($scenario in @('sluice','tram')){
   AssertIdle
   $label='shortlist-nov26-'+$spec.id+'-'+$scenario
   $artifact=Join-Path (Resolve-Path '../.reports').Path ('native-conversation-'+$label)
   if(Test-Path $artifact){throw "Existing artifact: $label"}
   $row=[ordered]@{id=$spec.id;model=$spec.model;profile=$spec.profile;scenario=$scenario;label=$label;status='testing';startedAt=(Get-Date).ToUniversalTime().ToString('o')}
   $queue.models+=,$row;SaveQueue
   node scripts/veilkeeper2/native-conversation-quality.mjs $label $spec.profile $spec.model $scenario
   $row.exitCode=$LASTEXITCODE
   $row.status=if($row.exitCode -eq 0){'evaluation_complete'}else{'evaluation_failed_checks'}
   $row.finishedAt=(Get-Date).ToUniversalTime().ToString('o');SaveQueue
   ollama stop $spec.model
   if($LASTEXITCODE -ne 0){throw 'Model unload failed'}
  }
 }
 $queue.status='finished';$queue.finishedAt=(Get-Date).ToUniversalTime().ToString('o');SaveQueue
}catch{$queue.status='error';$queue.error=$_.Exception.Message;SaveQueue;throw}
finally{if($job){Stop-Job $job -ErrorAction SilentlyContinue;Remove-Job $job -Force -ErrorAction SilentlyContinue}}
