"""Publish persistent, server-side asset type filters in the native asset list."""
import base64,json,subprocess
from pathlib import Path

partial=Path('assets/snipeit-insp/insp-asset-groups.blade.php').read_bytes()
encoded=base64.b64encode(partial).decode()
remote=r"""
import base64,datetime,json,pathlib,subprocess,tempfile
root=pathlib.Path('/home/inspadmin/snipeit');container='snipeit-app-1'
def run(args,data=None):return subprocess.run(args,input=data,capture_output=True,check=True,cwd=root).stdout
def exe(args,data=None):return run(['docker','exec']+(['-i'] if data is not None else [])+[container]+args,data)
original=exe(['cat','/var/www/html/resources/views/hardware/index.blade.php']).decode()
compose=root/'docker-compose.yml';oldCompose=compose.read_bytes()
backupRoot=pathlib.Path('/home/inspadmin/.snipeit-template-backups');backupRoot.mkdir(mode=0o700,exist_ok=True)
backup=pathlib.Path(tempfile.mkdtemp(prefix='before-asset-groups-'+datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')+'-',dir=backupRoot))
(backup/'hardware-index.blade.php').write_text(original);(backup/'docker-compose.yml').write_bytes(oldCompose);(backup/'docker-compose.yml').chmod(0o600)
definitions=r'''
@php
    // Build category filters from the active Snipe-IT asset catalog.
    $inspCategories = \App\Models\Category::where('category_type', 'asset')
        ->whereNull('deleted_at')
        ->orderBy('name')
        ->get(['id', 'name']);
    $inspRawCategoryId = filter_var(request()->query('insp_category'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
    $inspCategory = $inspRawCategoryId === false
        ? null
        : $inspCategories->first(fn ($category) => (int) $category->id === $inspRawCategoryId);
    $inspCategoryCounts = [];
    foreach ($inspCategories as $category) {
        $inspCategoryCounts[$category->id] = \App\Models\Asset::InCategory([(int) $category->id])->count();
    }
    $inspPendingId = \App\Models\Category::where('category_type', 'asset')->where('name', 'Computadores — tipo por confirmar')->value('id');
    $inspGroups = [
        'all' => ['label' => 'Todos os artigos', 'ids' => null],
        'tablets' => ['label' => 'Tablets', 'ids' => [3]],
        'computers' => ['label' => 'Computadores', 'ids' => array_values(array_filter([2, $inspPendingId]))],
        'laptops' => ['label' => 'Portáteis', 'ids' => [5]],
        'desktops' => ['label' => 'Computadores de secretária', 'ids' => [2]],
    ];
    $inspRawGroup = request()->query('insp_group');
    $inspGroup = is_string($inspRawGroup) && isset($inspGroups[$inspRawGroup]) ? $inspRawGroup : 'all';
    $inspCategoryIds = $inspCategory
        ? [(int) $inspCategory->id]
        : $inspGroups[$inspGroup]['ids'];
    $inspCounts = [];
    foreach ($inspGroups as $key => $group) {
        $inspCounts[$key] = $group['ids'] === null ? \App\Models\Asset::count() : \App\Models\Asset::InCategory($group['ids'])->count();
    }
    $inspPendingCount = $inspPendingId ? \App\Models\Asset::InCategory([$inspPendingId])->count() : 0;
    $inspFilterParams = array_filter(request()->only(['status_type', 'order_number', 'company_id', 'status_id', 'past_eol']), fn ($value) => is_scalar($value));
@endphp
'''
marker='// Build category filters from the active Snipe-IT asset catalog.'
if marker in original:
 start=original.rfind('@php',0,original.index(marker))
 end=original.index('@endphp',original.index(marker))+len('@endphp')
 if start<0 or original.count(marker)!=1:raise RuntimeError('Unexpected installed category-filter block')
 patched=original[:start]+definitions.strip()+original[end:]
 oldTitle="  @if ($inspGroup !== 'all')\n    {{ $inspGroups[$inspGroup]['label'] }}\n  @else"
 newTitle="  @if ($inspCategory)\n    {{ $inspCategory->name }}\n  @elseif ($inspGroup !== 'all')\n    {{ $inspGroups[$inspGroup]['label'] }}\n  @else"
 if oldTitle in patched:patched=patched.replace(oldTitle,newTitle,1)
 elif newTitle not in patched:raise RuntimeError('Unexpected installed asset-list title')
 oldReport="var reportTitle = @json('Inventário de equipamentos · '.$inspGroups[$inspGroup]['label']);"
 newReport="var reportTitle = @json('Inventário de equipamentos · '.($inspCategory ? $inspCategory->name : $inspGroups[$inspGroup]['label']));"
 if oldReport in patched:patched=patched.replace(oldReport,newReport,1)
 elif newReport not in patched:raise RuntimeError('Unexpected installed PDF report title')
else:
 anchor="@extends('layouts/default')"
 if original.count(anchor)!=1:raise RuntimeError('Unexpected base layout')
 patched=original.replace(anchor,anchor+'\n'+definitions,1)
 titleAnchor='  @if (is_scalar($requestCompanyId)'
 if patched.count(titleAnchor)!=1:raise RuntimeError('Unexpected native title')
 patched=patched.replace(titleAnchor,"  @if ($inspCategory)\n    {{ $inspCategory->name }}\n  @elseif ($inspGroup !== 'all')\n    {{ $inspGroups[$inspGroup]['label'] }}\n  @else\n"+titleAnchor,1)
 patched=patched.replace('@stop','  @endif\n@stop',1)
 containerAnchor='    <x-container>\n'
 if patched.count(containerAnchor)!=1:raise RuntimeError('Unexpected native content wrapper')
 patched=patched.replace(containerAnchor,containerAnchor+"        @include('partials.insp-asset-groups')\n",1)
 routeAnchor="'status_type' => is_scalar($requestStatusType)"
 if patched.count(routeAnchor)!=1:raise RuntimeError('Unexpected native table route')
 patched=patched.replace(routeAnchor,"'category_id' => $inspCategoryIds,\n                    "+routeAnchor,1)
theme=root/'insp-theme';theme.mkdir(exist_ok=True)
files={'hardware-index.blade.php':patched.encode(),'insp-asset-groups.blade.php':base64.b64decode('__PARTIAL__')}
oldThemeFiles={}
for name,data in files.items():
 p=theme/name
 oldThemeFiles[name]=p.read_bytes() if p.exists() else None
 if oldThemeFiles[name] is not None:(backup/name).write_bytes(oldThemeFiles[name])
 p.write_bytes(data);p.chmod(0o644)
mounts=[
'      - ./insp-theme/hardware-index.blade.php:/var/www/html/resources/views/hardware/index.blade.php:ro',
'      - ./insp-theme/insp-asset-groups.blade.php:/var/www/html/resources/views/partials/insp-asset-groups.blade.php:ro',
]
config=oldCompose.decode();anchor='      - storage:/var/lib/snipeit'
for mount in mounts:
 if config.count(mount)>1:raise RuntimeError('Duplicate Snipe-IT template mount')
 if mount not in config:
  if config.count(anchor)!=1:raise RuntimeError('Unexpected Compose storage mount')
  config=config.replace(anchor,anchor+'\n'+mount,1)
composeChanged=config!=oldCompose.decode()
details=json.loads(run(['docker','inspect',container]))[0];project=details['Config']['Labels']['com.docker.compose.project']
cmd=['docker','compose','--project-name',project]
try:
 if composeChanged:
  compose.write_text(config);run(cmd+['config','--quiet'])
  run(cmd+['up','-d','--no-deps','--no-build','--pull','never','--force-recreate','app'])
 else:
  run(cmd+['config','--quiet'])
 exe(['php','artisan','view:clear'])
 # Compile both Blade templates and lint the resulting PHP without changing records.
 check=r'''<?php chdir('/var/www/html');require 'vendor/autoload.php';$app=require 'bootstrap/app.php';$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();foreach(['hardware.index','partials.insp-asset-groups'] as $name){$path=$app['view']->getFinder()->find($name);$app['blade.compiler']->compile($path);$compiled=$app['blade.compiler']->getCompiledPath($path);passthru('php -l '.escapeshellarg($compiled),$status);if($status)exit($status);}'''
 exe(['php'],check.encode())
except Exception as error:
 for name,old in oldThemeFiles.items():
  p=theme/name
  if old is None:p.unlink(missing_ok=True)
  else:p.write_bytes(old)
 compose.write_bytes(oldCompose)
 if composeChanged:run(cmd+['up','-d','--no-deps','--no-build','--pull','never','--force-recreate','app'])
 exe(['php','artisan','view:clear'])
 if isinstance(error,subprocess.CalledProcessError):print(error.stdout.decode(errors='replace'));print(error.stderr.decode(errors='replace'))
 raise
print(json.dumps({'backup':str(backup),'project':project,'category_filters':'dynamic'}))
""".replace('__PARTIAL__',encoded)
result=subprocess.run(['ssh','-o','BatchMode=yes','-o','ConnectTimeout=5','-o','StrictHostKeyChecking=yes','-o','HostKeyAlias=10.72.48.198','inspadmin@10.72.48.223','python3 -'],input=remote,text=True,capture_output=True)
print(result.stdout.strip())
if result.stderr:print(result.stderr.strip())
raise SystemExit(result.returncode)
