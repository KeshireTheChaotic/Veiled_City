param([switch]$Q8NativeThinking,[int]$WaitForPid=0,[switch]$ContinuationRepairs)
$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '../..')
$report=Join-Path (Resolve-Path '../.reports').Path 'shortlist-nov26'
$env:VK2_CONVERSATION_EVAL='1'
$env:OLLAMA_NO_CLOUD='1'
$statusPath=Join-Path $report 'qualification-queue.json'
$models=Get-Content (Join-Path $report 'manifest.json') -Raw -Encoding UTF8|ConvertFrom-Json
$order=@('gemma26-iq3m','qwen9-q8','gemma26-iq4xs','mistral24-iq4xs','qwen9-q6','qwen14-q5','qwen27-iq3xs')
$queue=[ordered]@{startedAt=(Get-Date).ToUniversalTime().ToString('o');status='running_priority_queue';downloadPid=19836;workerPid=$PID;order=$order;downloadsConcurrent=$true;models=@()}
function SaveQueue {$queue|ConvertTo-Json -Depth 8|Set-Content -Encoding UTF8 $statusPath}
SaveQueue
$deadline=(Get-Date).AddHours(8)
$telemetry=Join-Path $report 'qualification-gpu.jsonl'
$job=Start-Job -ArgumentList $telemetry -ScriptBlock {
 param($out)
 while($true){
  try{
   $runners=@(Get-CimInstance Win32_Process|Where-Object {$_.Name -in @('ollama.exe','llama-server.exe')})
   $ids=@($runners.ProcessId)
   $gpu=@(Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory|Where-Object {$_.Name -match '^pid_(\d+)_' -and [int]$Matches[1] -in $ids}|Select Name,DedicatedUsage,SharedUsage,TotalCommitted)
   $os=Get-CimInstance Win32_OperatingSystem
   $sample=[ordered]@{at=(Get-Date).ToUniversalTime().ToString('o');runners=@($runners|Select ProcessId,Name,CommandLine);gpu=$gpu;systemFreeGiB=[math]::Round($os.FreePhysicalMemory/1MB,3)}
   Add-Content -LiteralPath $out -Value ($sample|ConvertTo-Json -Depth 6 -Compress) -Encoding UTF8
  }catch{Add-Content -LiteralPath $out -Value (@{at=(Get-Date).ToUniversalTime().ToString('o');error=$_.Exception.Message}|ConvertTo-Json -Compress) -Encoding UTF8}
  Start-Sleep -Seconds 3
 }
}
try{
 if($ContinuationRepairs){
  $queue.status='shortlist_compatibility_repairs';SaveQueue
  while($WaitForPid -gt 0 -and (Get-Process -Id $WaitForPid -ErrorAction SilentlyContinue)){
   if((Get-Date) -gt $deadline){throw 'Previous benchmark wait deadline exceeded'}
   Start-Sleep -Seconds 2
  }
  if(Get-CimInstance Win32_Process -Filter "Name='node.exe'"|Where-Object {$_.CommandLine -match 'veilkeeper2.*quality\.mjs|native-start\.js'}){throw 'Existing inference workload detected'}
  ollama stop veilkeeper-qwen9:q6-native
  foreach($spec in @(@{id='mistral24-iq4xs';profile='id9-continuation';model=($models|Where-Object id -eq 'mistral24-iq4xs').model},@{id='gemma26-iq3m';profile='native-thinking';model='veilkeeper-gemma26:iq3m-native'})){
   if(Get-CimInstance Win32_Process -Filter "Name='node.exe'"|Where-Object {$_.CommandLine -match 'veilkeeper2.*quality\.mjs|native-start\.js'}){throw 'Existing inference workload detected'}
   $repair=[ordered]@{id=($spec.id+'-'+$spec.profile);model=$spec.model;status='testing';startedAt=(Get-Date).ToUniversalTime().ToString('o');downloadsConcurrent=[bool](Get-Process -Id 19836 -ErrorAction SilentlyContinue)}
   $queue.models+=,$repair;SaveQueue
   if(!(Test-Path (Join-Path $report ($spec.id+'-'+$spec.profile+'-quality/result.json')))){
    node scripts/veilkeeper2/shortlist-quality.mjs $spec.id $spec.profile
    $repair.exitCode=$LASTEXITCODE
    $repair.status=if($repair.exitCode -eq 0){'evaluation_complete'}else{'evaluation_error'}
   }else{$repair.status='existing_artifact_not_repeated'}
   $repair.finishedAt=(Get-Date).ToUniversalTime().ToString('o');SaveQueue
   ollama stop $spec.model
  }
  $queue.status='running_priority_queue';SaveQueue
 }
 if($Q8NativeThinking){
  $queue.status='qwen_native_repair';SaveQueue
  while($WaitForPid -gt 0 -and (Get-Process -Id $WaitForPid -ErrorAction SilentlyContinue)){
   if((Get-Date) -gt $deadline){throw 'Previous benchmark wait deadline exceeded'}
   Start-Sleep -Seconds 2
  }
  if(Get-CimInstance Win32_Process -Filter "Name='node.exe'"|Where-Object {$_.CommandLine -match 'veilkeeper2.*quality\.mjs|native-start\.js'}){throw 'Existing inference workload detected'}
  $repair=[ordered]@{id='qwen9-q8-native-thinking';model='veilkeeper-qwen9:q8-native';status='testing';startedAt=(Get-Date).ToUniversalTime().ToString('o');downloadsConcurrent=[bool](Get-Process -Id 19836 -ErrorAction SilentlyContinue)}
  $queue.models+=,$repair;SaveQueue
  if(!(Test-Path (Join-Path $report 'qwen9-q8-native-thinking-quality/result.json'))){
   node scripts/veilkeeper2/shortlist-quality.mjs qwen9-q8 native-thinking
   $repair.exitCode=$LASTEXITCODE
   $repair.status=if($repair.exitCode -eq 0){'evaluation_complete'}else{'evaluation_error'}
  }else{$repair.status='existing_artifact_not_repeated'}
  $repair.finishedAt=(Get-Date).ToUniversalTime().ToString('o');SaveQueue
  ollama stop veilkeeper-qwen9:q8-native
  $queue.status='running_priority_queue';SaveQueue
 }
 foreach($id in $order){
  $m=$models|Where-Object id -eq $id
  if(!$m){throw "Missing candidate $id"}
  $row=[ordered]@{id=$id;model=$m.model;status='waiting_for_import';startedAt=(Get-Date).ToUniversalTime().ToString('o')}
  $queue.models+=,$row
  SaveQueue
  $path=Join-Path $report ($id+'-download.json')
  $d=$null
  while($true){
   if(Test-Path $path){try{$d=Get-Content $path -Raw -Encoding UTF8|ConvertFrom-Json}catch{}}
   if($d -and $d.status -ne 'pulling'){break}
   if(!(Get-Process -Id 19836 -ErrorAction SilentlyContinue) -or (Get-Date) -gt $deadline){break}
   Start-Sleep -Seconds 5
  }
  if(!$d -or $d.status -ne 'installed'){$row.status=if($d){'skipped_'+$d.status}else{'skipped_not_downloaded'};SaveQueue;continue}
  $active=Get-CimInstance Win32_Process -Filter "Name='node.exe'"|Where-Object {$_.CommandLine -match 'veilkeeper2.*quality\.mjs|native-start\.js'}
  if($active){$queue.status='blocked_existing_inference';SaveQueue;throw 'Existing inference workload detected'}
  if($id -eq 'qwen27-iq3xs'){ollama rm qwen3.5:27b;$queue.retiredQwen27Q4=($LASTEXITCODE -eq 0)}
  $result=Join-Path $report ($id+'-quality/result.json')
  if(Test-Path $result){$row.status='existing_artifact_not_repeated';SaveQueue;continue}
  $row.status='testing';$row.inferenceStartedAt=(Get-Date).ToUniversalTime().ToString('o');$row.downloadsConcurrent=[bool](Get-Process -Id 19836 -ErrorAction SilentlyContinue)
  SaveQueue
  Write-Output ('TEST '+$m.model)
  node scripts/veilkeeper2/shortlist-quality.mjs $id
  $row.exitCode=$LASTEXITCODE
  $row.status=if($row.exitCode -eq 0){'evaluation_complete'}else{'evaluation_error'}
  $row.finishedAt=(Get-Date).ToUniversalTime().ToString('o')
  SaveQueue
  ollama stop $m.model
  if($LASTEXITCODE -ne 0){$row.unloadWarning=$true;SaveQueue}
 }
 $queue.status='finished';$queue.finishedAt=(Get-Date).ToUniversalTime().ToString('o');SaveQueue
}catch{$queue.status='error';$queue.error=$_.Exception.Message;SaveQueue;throw}
finally{Stop-Job $job -ErrorAction SilentlyContinue;Remove-Job $job -Force -ErrorAction SilentlyContinue}
ollama list
Get-Date
