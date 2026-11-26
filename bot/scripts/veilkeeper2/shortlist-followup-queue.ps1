param([Parameter(Mandatory=$true)][int]$PreviousWorker)
$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '../..')
$report=Join-Path (Resolve-Path '../.reports').Path 'shortlist-nov26'
$env:VK2_CONVERSATION_EVAL='1'
$env:OLLAMA_NO_CLOUD='1'
$queue=[ordered]@{startedAt=(Get-Date).ToUniversalTime().ToString('o');status='waiting_for_initial_queue';workerPid=$PID;previousWorker=$PreviousWorker;models=@()}
$statusPath=Join-Path $report 'qualification-followup.json'
function SaveQueue {$queue|ConvertTo-Json -Depth 8|Set-Content -Encoding UTF8 $statusPath}
function AssertIdle {
 if(Get-CimInstance Win32_Process -Filter "Name='node.exe'"|Where-Object {$_.CommandLine -match 'veilkeeper2.*quality\.mjs|native-start\.js'}){throw 'Existing inference workload detected'}
}
function RunProfile($id,$profile,$model){
 AssertIdle
 $row=[ordered]@{id=$id;profile=$profile;model=$model;status='pending';startedAt=(Get-Date).ToUniversalTime().ToString('o')}
 $queue.models+=,$row;SaveQueue
 if(Test-Path (Join-Path $report ($id+'-'+$profile+'-quality/result.json'))){$row.status='existing_artifact_not_repeated';SaveQueue;return}
 $row.status='testing';SaveQueue
 node scripts/veilkeeper2/shortlist-quality.mjs $id $profile
 $row.exitCode=$LASTEXITCODE
 $row.status=if($row.exitCode -eq 0){'evaluation_complete'}else{'evaluation_error'}
 $row.finishedAt=(Get-Date).ToUniversalTime().ToString('o');SaveQueue
 ollama stop $model
}
SaveQueue
$deadline=(Get-Date).AddHours(8)
$job=$null
try{
 while(Get-Process -Id $PreviousWorker -ErrorAction SilentlyContinue){
  if((Get-Date) -gt $deadline){throw 'Previous queue wait exceeded deadline'}
  Start-Sleep -Seconds 5
 }
 $previous=Get-Content (Join-Path $report 'qualification-queue.json') -Raw -Encoding UTF8|ConvertFrom-Json
 if($previous.workerPid -ne $PreviousWorker -or $previous.status -ne 'finished'){throw 'Initial queue did not finish cleanly; no competing inference launched'}
 AssertIdle
 $queue.status='running_followup';SaveQueue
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

 $p=Join-Path $report 'qwen27-iq3xs-quality/result.json'
 if(Test-Path $p){
  $a=Get-Content $p -Raw -Encoding UTF8|ConvertFrom-Json
  $calls=@(@($a.preflight)+@($a.holdout)|ForEach-Object {$_.calls})
  $exhausted=@($calls|Where-Object {$_.response.done_reason -eq 'length'}).Count
  $timeouts=@($calls|Where-Object {$_.transportError.name -eq 'TimeoutError'}).Count
  $queue.qwen27InitialEvidence=@{lengthExhaustions=$exhausted;requestTimeouts=$timeouts;holdoutSkipped=$a.holdoutSkipped};SaveQueue
  if($a.finishedAt -and ($a.holdoutSkipped -or $exhausted -ge 2 -or $timeouts -ge 2)){
   AssertIdle
   $raw=@(ollama show $a.model --modelfile|Where-Object {$_ -match '^FROM '})
   $native=@(ollama show veilkeeper-qwen9:q8-native --modelfile|Where-Object {$_ -match '^(TEMPLATE|RENDERER|PARSER|PARAMETER) '})
   if($raw.Count -lt 1 -or $raw.Count -gt 2 -or !($native -match '^RENDERER qwen3.5$') -or !($native -match '^PARSER qwen3.5$')){throw 'Unexpected Qwen27 model components'}
   $mf=Join-Path $report 'qwen27-iq3xs-native.Modelfile'
   [IO.File]::WriteAllLines($mf,[string[]]($raw+$native),[Text.UTF8Encoding]::new($false))
   ollama create veilkeeper-qwen27:iq3xs-native -f $mf
   if($LASTEXITCODE -ne 0){throw 'Qwen27 native import failed'}
   $show=ollama show veilkeeper-qwen27:iq3xs-native
   $show|Set-Content -Encoding UTF8 (Join-Path $report 'qwen27-iq3xs-native-show.txt')
   if(!($show -match 'quantization\s+IQ3_XS') -or !($show -match 'renderer\s+qwen3.5')){throw 'Native model metadata not verified'}
   RunProfile 'qwen27-iq3xs' 'native-plain' 'veilkeeper-qwen27:iq3xs-native'
  }else{$queue.qwen27Repair='not_triggered';SaveQueue}
 }else{$queue.qwen27Repair='missing_initial_artifact';SaveQueue}
 RunProfile 'qwen14-q5' 'imported-plain' 'hf.co/Qwen/Qwen3-14B-GGUF:Q5_K_M'
 RunProfile 'gemma26-iq3m' 'native-plain' 'veilkeeper-gemma26:iq3m-native'
 $queue.status='finished';$queue.finishedAt=(Get-Date).ToUniversalTime().ToString('o');SaveQueue
}catch{$queue.status='error';$queue.error=$_.Exception.Message;SaveQueue;throw}
finally{if($job){Stop-Job $job -ErrorAction SilentlyContinue;Remove-Job $job -Force -ErrorAction SilentlyContinue}}
