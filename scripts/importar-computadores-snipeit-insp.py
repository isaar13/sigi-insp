#!/usr/bin/env python3
"""Reconcile reviewed computer scans with Snipe-IT; dry-run unless --apply."""
import argparse
import base64
import csv
import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import unicodedata
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
SOURCE = Path.home() / "Documents" / "Resultados"
HOST = "10.72.48.223"
SSH = [
    "ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=8",
    "-o", "StrictHostKeyChecking=yes", "-o", "HostKeyAlias=10.72.48.198",
    f"inspadmin@{HOST}", "docker", "exec", "-i", "snipeit-app-1", "php",
]
PLACEHOLDERS = {"systemserialnumber", "systemproductname", "systemmanufacturer"}
ALIASES = {
    "asset_tag": ("Asset Tag", "Nº Inventário", "Nº de Inventário"),
    "host": ("Name", "Nome Atual / Hostname"),
    "serial": ("Serial", "Nº de Série"),
    "model": ("Model Name", "Modelo"),
    "manufacturer": ("Manufacturer", "Marca"),
    "type": ("Tipo de Equipamento",),
    "location": ("Default Location", "Localização"),
    "condition": ("Condição física", "Condição"),
    "os": ("Sistema Operativo",),
    "ram": ("RAM (GB)",),
    "os_version": ("Versão SO",),
    "cpu": ("Processador",),
    "storage": ("Armazenamento",),
    "ip": ("IP",),
    "mac": ("MAC Address",),
}
CUSTOM_FIELDS = {
    "os": "Sistema Operativo",
    "ram": "RAM (GB)",
    "os_version": "Versão SO",
    "cpu": "Processador",
    "storage": "Armazenamento",
    "ip": "IP",
    "mac": "MAC Address",
    "type": "Tipo de Equipamento",
    "condition": "Condição física",
}


def normalized(value):
    value = unicodedata.normalize("NFKD", str(value or "").casefold())
    return "".join(char for char in value if not unicodedata.combining(char) and char.isalnum())


def read_env():
    env = {}
    for line in (ROOT / ".env").read_text().splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            env[key] = value.strip().strip("\"'")
    return env


def read_csv(path):
    raw = path.read_bytes()
    text = None
    for encoding in ("utf-8-sig", "cp1252"):
        try:
            text = raw.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    if text is None:
        raise ValueError(f"Encoding não reconhecido: {path.name}")
    try:
        dialect = csv.Sniffer().sniff(text[:4096], delimiters=",;\t")
    except csv.Error:
        dialect = csv.excel
    return list(csv.DictReader(text.splitlines(), dialect=dialect))


def get_value(row, field):
    values = {normalized(key): value for key, value in row.items() if key is not None}
    for alias in ALIASES[field]:
        value = values.get(normalized(alias))
        if value is not None and str(value).strip():
            return str(value).strip()
    return ""


def clean_value(field, value):
    if not value:
        return None
    value = re.sub(r"\s+", " ", value).strip()
    if normalized(value) in PLACEHOLDERS:
        return None
    if field == "mac":
        compact = re.sub(r"[^a-fA-F0-9]", "", value)
        if len(compact) != 12:
            return None
        return ":".join(compact[index:index + 2] for index in range(0, 12, 2)).upper()
    if field == "ram" and not re.fullmatch(r"\d{1,3}", value):
        return None
    return value


def load_source():
    groups = {}
    hashes = {}
    warning_by_file = {}
    for warning in SOURCE.glob("*_avisos.txt"):
        warning_by_file[warning.name.removesuffix("_avisos.txt") + ".csv"] = warning.read_text(
            encoding="utf-8-sig", errors="replace"
        )
        hashes[warning.name] = hashlib.sha256(warning.read_bytes()).hexdigest()
    for path in sorted(SOURCE.glob("*.csv")):
        if path.name.startswith("."):
            continue
        content = path.read_bytes()
        hashes[path.name] = hashlib.sha256(content).hexdigest()
        for row in read_csv(path):
            host = get_value(row, "host")
            if not host:
                continue
            if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,79}", host):
                raise ValueError(f"Hostname inválido em {path.name}: {host!r}")
            entry = groups.setdefault(normalized(host), {"host": host, "rows": [], "files": [], "warnings": []})
            if normalized(entry["host"]) != normalized(host):
                raise ValueError(f"Hostnames divergentes após normalização: {entry['host']} / {host}")
            entry["rows"].append({field: clean_value(field, get_value(row, field)) for field in ALIASES if field != "asset_tag" and field != "host"})
            if path.name not in entry["files"]:
                entry["files"].append(path.name)
            warning = warning_by_file.get(path.name, "")
            if warning and warning not in entry["warnings"]:
                entry["warnings"].append(warning)

    records = []
    for entry in groups.values():
        merged = {}
        conflicts = {}
        for field in ALIASES:
            if field in ("asset_tag", "host"):
                continue
            values = {}
            for row in entry["rows"]:
                value = row.get(field)
                if value:
                    values.setdefault(normalized(value), value)
            if len(values) > 1:
                conflicts[field] = list(values.values())
            elif values:
                merged[field] = next(iter(values.values()))
        if conflicts:
            entry["held"] = "Valores divergentes entre ficheiros de origem."
            entry["source_conflicts"] = conflicts
        manufacturer = merged.get("manufacturer")
        if manufacturer:
            manufacturer_names = {
                "dell": "DELL", "dellinc": "DELL", "dellcomputer": "DELL",
                "hp": "HP", "hewlettpackard": "HP", "hewlettpackardcompany": "HP",
                "lenovo": "LENOVO", "asus": "ASUS", "asustek": "ASUS",
                "asustekcomputerinc": "ASUS", "fuj": "FUJITSU",
                "fujitsu": "FUJITSU", "ms": "MS", "msi": "MS",
                "microstarinternational": "MS", "microstarinternationalcoltd": "MS",
            }
            mapped = manufacturer_names.get(normalized(manufacturer))
            if mapped:
                merged["manufacturer"] = mapped
            else:
                entry["held"] = entry.get("held") or f"Fabricante não reconhecido: {manufacturer}."
        source_type = normalized(merged.get("type"))
        if source_type not in {"desktop", "laptop", "portatil"}:
            entry["held"] = entry.get("held") or "Tipo de equipamento ausente ou não reconhecido."
        merged["type"] = "Laptop" if source_type in {"laptop", "portatil"} else "Desktop"
        if any("Várias placas ativas" in warning or "Varias placas ativas" in warning for warning in entry["warnings"]):
            entry.setdefault("skip_fields", []).extend(["ip", "mac"])
        entry["source"] = merged
        entry.pop("rows")
        records.append(entry)

    for field in ("ip", "mac", "serial"):
        owners = {}
        for entry in records:
            value = entry["source"].get(field)
            if value:
                owners.setdefault(normalized(value), set()).add(normalized(entry["host"]))
        for entry in records:
            value = entry["source"].get(field)
            if value and len(owners[normalized(value)]) > 1:
                if field in ("ip", "mac"):
                    entry.setdefault("skip_fields", []).append(field)
                else:
                    entry["held"] = "Número de série repetido entre computadores da origem."

    for entry in records:
        entry["skip_fields"] = sorted(set(entry.get("skip_fields", [])))
        entry["source"]["custom"] = {
            CUSTOM_FIELDS[field]: value
            for field, value in entry["source"].items()
            if field in CUSTOM_FIELDS and value and field not in entry["skip_fields"]
        }
        entry["source"].pop("ip", None)
        entry["source"].pop("mac", None)
    return records, hashes


def fetch_inventory(base_url, token):
    rows = []
    offset = 0
    total = None
    while total is None or offset < total:
        query = urlencode({"limit": 100, "offset": offset})
        request = Request(
            f"{base_url.rstrip('/')}/api/v1/hardware?{query}",
            headers={"Authorization": f"Bearer {token}", "Accept": "application/json"},
            method="GET",
        )
        with urlopen(request, timeout=15) as response:
            body = json.load(response)
        if not isinstance(body.get("rows"), list) or not isinstance(body.get("total"), int):
            raise ValueError("Resposta inválida do Snipe-IT.")
        if total is None:
            total = body["total"]
        elif body["total"] != total:
            raise ValueError("O inventário mudou durante a reconciliação.")
        rows.extend(body["rows"])
        if not body["rows"] and offset < total:
            raise ValueError("A API devolveu uma página vazia antes do fim do inventário.")
        offset += len(body["rows"])
    if len(rows) != total:
        raise ValueError("A consulta do inventário está incompleta.")
    return rows


def build_plan(records, assets):
    by_host = {}
    for asset in assets:
        for candidate in (asset.get("asset_tag"), asset.get("name")):
            if candidate:
                by_host.setdefault(normalized(candidate), {})[asset["id"]] = asset
    serial_ids = {}
    mac_ids = {}
    for asset in assets:
        if asset.get("serial"):
            serial_ids.setdefault(normalized(asset["serial"]), set()).add(asset["id"])
        custom = asset.get("custom_fields") or {}
        mac = next((value.get("value") if isinstance(value, dict) else value
                    for key, value in custom.items() if normalized(key) == normalized("MAC Address")), None)
        if mac:
            mac_ids.setdefault(normalized(mac), set()).add(asset["id"])

    plan = {"updates": [], "creates": [], "held": [], "source_hosts": len(records), "inventory_total": len(assets)}
    for entry in records:
        host = entry["host"]
        matches = list(by_host.get(normalized(host), {}).values())
        if entry.get("held"):
            plan["held"].append({"host": host, "reason": entry["held"], "files": entry["files"]})
            continue
        if len(matches) > 1:
            plan["held"].append({"host": host, "reason": "Mais de um ativo ativo tem esta etiqueta/nome.", "files": entry["files"]})
            continue
        asset = matches[0] if matches else None
        source = entry["source"]
        if not asset and not source.get("serial") and not source.get("model"):
            plan["held"].append({
                "host": host,
                "reason": "Registo incompleto: sem número de série e modelo identificáveis.",
                "files": entry["files"],
            })
            continue
        current_id = asset["id"] if asset else None
        serial = source.get("serial")
        conflicting_serials = serial_ids.get(normalized(serial), set()) - ({current_id} if current_id else set()) if serial else set()
        if conflicting_serials:
            plan["held"].append({"host": host, "reason": f"Número de série já registado noutro ativo (ID {min(conflicting_serials)}).", "files": entry["files"]})
            continue

        skip = set(entry["skip_fields"])
        source_mac = next((value for key, value in source.get("custom", {}).items()
                           if normalized(key) == normalized("MAC Address")), None)
        if source_mac and mac_ids.get(normalized(source_mac), set()) - ({current_id} if current_id else set()):
            skip.add("mac")
        custom = {
            key: value for key, value in source.get("custom", {}).items()
            if normalized(key) not in {normalized(CUSTOM_FIELDS[field]) for field in skip if field in CUSTOM_FIELDS}
        }
        raw_location = source.get("location")
        item = {
            "host": host,
            "asset_id": current_id,
            "source_files": entry["files"],
            "serial": serial,
            "model": source.get("model"),
            "manufacturer": source.get("manufacturer"),
            "type": source["type"],
            "custom": custom,
            "raw_location": raw_location,
            "skip_fields": sorted(skip),
            "create": asset is None,
        }
        if asset:
            plan["updates"].append(item)
        else:
            plan["creates"].append(item)
    return plan


def php_script(payload, apply):
    encoded = base64.b64encode(json.dumps(payload, ensure_ascii=False).encode()).decode()
    php = r'''<?php
chdir('/var/www/html');require 'vendor/autoload.php';$app=require 'bootstrap/app.php';$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
set_exception_handler(function($e){fwrite(STDERR,get_class($e).': '.$e->getMessage().PHP_EOL);exit(1);});
$plan=json_decode(base64_decode('__PAYLOAD__'),true,512,JSON_THROW_ON_ERROR);$apply=__APPLY__;
$preferSource=!empty($plan['prefer_source']);
$normal=function($v){$v=mb_strtolower((string)$v,'UTF-8');$v=iconv('UTF-8','ASCII//TRANSLIT//IGNORE',$v);return preg_replace('/[^a-z0-9]/','',$v);};
$fieldset=App\Models\CustomFieldset::where('name','Computadores INSP')->sole();
$categories=['Desktop'=>App\Models\Category::where('name','PC DESKTOP')->whereNull('deleted_at')->sole(),'Laptop'=>App\Models\Category::where('name','PC PORTÁTIL')->whereNull('deleted_at')->sole()];
$status=App\Models\Statuslabel::where('name','Pendente de validação')->whereNull('deleted_at')->sole();
$ram=App\Models\CustomField::where('name','RAM (GB)')->get();if($ram->count()>1)throw new RuntimeException('Campo RAM duplicado');
if($ram->count()===1&&($ram[0]->field_encrypted||$ram[0]->format!=='NUMERIC'||$ram[0]->element!=='text'))throw new RuntimeException('Campo RAM existente tem configuração inesperada');
$ramColumn=$ram->first()?->db_column;
$manufacturerIds=[];foreach(['HP','DELL','LENOVO','ASUS','MS','FUJITSU'] as $name){$m=App\Models\Manufacturer::where('name',$name)->whereNull('deleted_at')->first();if($m)$manufacturerIds[$name]=$m->id;}
$requested=[];$currentAssets=[];$rowModels=[];$targetIds=array_column($plan['updates'],'asset_id');
foreach(array_merge($plan['updates'],$plan['creates']) as $row){
 $asset=null;if(!$row['create']){$asset=App\Models\Asset::whereKey($row['asset_id'])->whereNull('deleted_at')->first();if(!$asset||$asset->asset_tag!==$row['host'])throw new RuntimeException('Ativo mudou desde a reconciliação: '.$row['host']);$currentAssets[$asset->id]=$asset;}
 $manufacturer=$row['manufacturer'];if(!$manufacturer&&!$row['model']&&$asset&&$asset->model?->manufacturer_id)$manufacturer=App\Models\Manufacturer::find($asset->model->manufacturer_id)?->name;
 $modelName=$row['model'];
 if(!$modelName){$modelName=$manufacturer?($manufacturer.' - Computador (modelo por confirmar)'):($row['type']==='Laptop'?'Computador portátil — modelo por confirmar':'Computador — modelo por confirmar');}
 $manufacturerId=$manufacturer?($manufacturerIds[$manufacturer]??null):null;
 if($manufacturer&&!$manufacturerId)throw new RuntimeException('Fabricante não existe no Snipe-IT: '.$manufacturer);
 $categoryId=$categories[$row['type']]->id;
 $key=$normal($modelName).'|'.($manufacturerId??'0').'|'.$categoryId;
 $requested[$key]=['name'=>$modelName,'manufacturer_id'=>$manufacturerId,'category_id'=>$categoryId,'key'=>$key];
 $rowModels[$normal($row['host'])]=$key;
}
$modelIds=[];$modelPlan=[];$modelAssets=[];foreach($requested as $key=>$spec){$matches=App\Models\AssetModel::where('category_id',$spec['category_id'])->where('manufacturer_id',$spec['manufacturer_id'])->whereNull('deleted_at')->get()->filter(fn($model)=>$normal($model->name)===$normal($spec['name']));if($matches->count()>1)throw new RuntimeException('Modelos duplicados no Snipe-IT: '.$spec['name']);$existing=$matches->first();if($existing&&$existing->fieldset_id&&$existing->fieldset_id!=$fieldset->id)throw new RuntimeException('Modelo associado a outro conjunto de campos: '.$spec['name']);if($existing&&!$existing->fieldset_id&&App\Models\Asset::where('model_id',$existing->id)->whereNull('deleted_at')->whereNotIn('id',$targetIds)->exists())throw new RuntimeException('Modelo com ativos não relacionados não pode receber o conjunto de campos: '.$spec['name']);$modelIds[$key]=$existing?->id;if($existing)$modelAssets[$existing->id]=true;$modelPlan[]=['name'=>$spec['name'],'manufacturer_id'=>$spec['manufacturer_id'],'category_id'=>$spec['category_id'],'existing_id'=>$existing?->id,'fieldset_id'=>$existing?->fieldset_id];}
$preflightConflicts=[];foreach($plan['updates'] as $row){$asset=$currentAssets[$row['asset_id']];if($row['serial']&&$asset->serial&&$normal($asset->serial)!==$normal($row['serial']))throw new RuntimeException('Número de série atual diverge: '.$row['host']);$spec=$requested[$rowModels[$normal($row['host'])]];$currentModel=$asset->model;if($currentModel&&!preg_match('/por confirmar|tipo por confirmar|modelo por confirmar/i',$currentModel->name)&&$normal($currentModel->name)!==$normal($spec['name']))$preflightConflicts[]=['host'=>$row['host'],'field'=>'Model Name','current'=>$currentModel->name,'source'=>$spec['name'],'action'=>$preferSource?'replace_from_scan':'preserve'];foreach($row['custom'] as $label=>$value){$field=App\Models\CustomField::where('name',$label)->first();if(!$field&&$label==='RAM (GB)'&&$ram->isEmpty())continue;if(!$field)throw new RuntimeException('Campo personalizado não existe: '.$label);if(!$field->db_column||!Illuminate\Support\Facades\Schema::hasColumn('assets',$field->db_column))throw new RuntimeException('Campo personalizado sem coluna: '.$label);$current=$asset->{$field->db_column};$same=$normal($current)===$normal($value);if($label==='Sistema Operativo'){$equiv=fn($v)=>str_replace(['microsoftwindows','windows','win'],'win',$normal($v));$same=$equiv($current)===$equiv($value);}if($current!==null&&$current!==''&&!$same)$preflightConflicts[]=['host'=>$row['host'],'field'=>$label,'current'=>$current,'source'=>$value,'action'=>$preferSource?'replace_from_scan':'preserve'];}}
if(!$apply){echo json_encode(['stage'=>'preflight','inventory_total'=>$plan['inventory_total'],'updates'=>count($plan['updates']),'creates'=>count($plan['creates']),'held'=>$plan['held'],'source_conflict_policy'=>$preferSource?'replace_from_scan':'preserve_existing','preserved_conflicts'=>$preflightConflicts,'models'=>$modelPlan,'ram_field_exists'=>$ram->count()===1,'ram_fieldset_id'=>$fieldset->id,'create_status'=>['id'=>$status->id,'name'=>$status->name]],JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR),PHP_EOL;exit;}

$assetIds=App\Models\Asset::withTrashed()->orderBy('id')->pluck('id')->map(fn($id)=>(int)$id)->all();
$allAssets=App\Models\Asset::withTrashed()->orderBy('id')->get()->keyBy('id');
$allModels=App\Models\AssetModel::withTrashed()->orderBy('id')->get()->keyBy('id');
$beforeModels=[];foreach($allModels as $id=>$model)$beforeModels[$id]=$model->getRawOriginal();
$snapshot=['created_at'=>gmdate('c'),'source_hashes'=>$plan['source_hashes'],'plan'=>$plan,'assets'=>[],'asset_ids'=>$assetIds,'models'=>$beforeModels,'custom_field'=>$ram->first()?->getAttributes(),'fieldset_fields'=>$fieldset->fields()->get()->map(fn($field)=>['id'=>$field->id,'pivot'=>$field->pivot->getAttributes()])->all()];
foreach($currentAssets as $id=>$asset)$snapshot['assets'][(string)$id]=$asset->getRawOriginal();
$backupDir='/var/lib/snipeit/import-backups';if(!is_dir($backupDir)&&!mkdir($backupDir,0700,true))throw new RuntimeException('Não foi possível criar a pasta de cópias');
$backup=$backupDir.'/computadores-insp-'.gmdate('Ymd\THis\Z').'-'.bin2hex(random_bytes(3)).'.json';
if(file_put_contents($backup,json_encode($snapshot,JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR),LOCK_EX)===false)throw new RuntimeException('Cópia de segurança não criada');chmod($backup,0600);
if(!is_array(json_decode(file_get_contents($backup),true,512,JSON_THROW_ON_ERROR)))throw new RuntimeException('Cópia de segurança não passou a conferência');
if(!$ramColumn){
 $field=new App\Models\CustomField();foreach(['name'=>'RAM (GB)','element'=>'text','format'=>'NUMERIC','field_encrypted'=>false,'auto_add_to_fieldsets'=>false,'show_in_listview'=>false,'show_in_requestable_list'=>false,'show_in_email'=>false,'display_in_user_view'=>true,'is_unique'=>false,'help_text'=>'Memória RAM instalada, em gigabytes, conforme o inventário técnico.'] as $key=>$value)$field->{$key}=$value;
 if(!$field->save())throw new RuntimeException('Não foi possível criar o campo RAM: '.json_encode($field->getErrors()->all(),JSON_UNESCAPED_UNICODE));$field->refresh();$ramColumn=$field->db_column;
}
if(!$ramColumn||!Illuminate\Support\Facades\Schema::hasColumn('assets',$ramColumn))throw new RuntimeException('Coluna do campo RAM não existe');
$actor=App\Models\User::findOrFail(1);Illuminate\Support\Facades\Auth::setUser($actor);
$beforeAssets=$allAssets->map(fn($asset)=>$asset->getRawOriginal())->all();$preserved=[];$result=Illuminate\Support\Facades\DB::transaction(function()use($plan,$requested,$modelIds,$modelPlan,$rowModels,$ramColumn,$fieldset,$status,$categories,$actor,$normal,$beforeAssets,$beforeModels,$assetIds,$modelAssets,$backup,$targetIds,$preferSource,&$preserved){
 $lock=Illuminate\Support\Facades\DB::selectOne("SELECT GET_LOCK('insp-computer-import',10) AS acquired");if((int)$lock->acquired!==1)throw new RuntimeException('Não foi possível obter o bloqueio da importação');
 $resolved=[];foreach($requested as $key=>$spec){$model=isset($modelIds[$key])&&$modelIds[$key]?App\Models\AssetModel::findOrFail($modelIds[$key]):new App\Models\AssetModel();if(!$model->exists){$model->name=$spec['name'];$model->manufacturer_id=$spec['manufacturer_id'];$model->category_id=$spec['category_id'];$model->created_by=$actor->id;}if(!$model->fieldset_id)$model->fieldset_id=$fieldset->id;if(!$model->save())throw new RuntimeException('Falha ao guardar modelo '.$spec['name'].': '.json_encode($model->getErrors()->all(),JSON_UNESCAPED_UNICODE));$resolved[$key]=$model;}
 $maxOrder=0;foreach($fieldset->fields()->get() as $existingField)$maxOrder=max($maxOrder,(int)($existingField->pivot->order??0));$ramField=App\Models\CustomField::where('name','RAM (GB)')->sole();$fieldset->fields()->syncWithoutDetaching([$ramField->id=>['required'=>false,'order'=>$maxOrder+1]]);
 $updated=[];$created=[];$expectedCustom=[];$expectedModels=[];
  foreach($plan['updates'] as $row){$asset=App\Models\Asset::whereKey($row['asset_id'])->whereNull('deleted_at')->lockForUpdate()->firstOrFail();if($asset->asset_tag!==$row['host'])throw new RuntimeException('Etiqueta mudou: '.$row['host']);$key=$rowModels[$normal($row['host'])];$spec=$requested[$key];$model=$resolved[$key];$currentModel=$asset->model;
   if($row['serial']&&$asset->serial&&$normal($asset->serial)!==$normal($row['serial']))throw new RuntimeException('Número de série atual diverge; atualização cancelada para '.$row['host']);
    if($currentModel&&!preg_match('/por confirmar|tipo por confirmar|modelo por confirmar/i',$currentModel->name)&&$normal($currentModel->name)!==$normal($spec['name'])&&!$preferSource){$preserved[]=['host'=>$row['host'],'field'=>'Model Name','current'=>$currentModel->name,'source'=>$spec['name']];$expectedModels[$row['host']]=$asset->model_id;}else{$asset->model_id=$model->id;$expectedModels[$row['host']]=$model->id;}
   if($row['serial']&&!$asset->serial)$asset->serial=$row['serial'];
    foreach($row['custom'] as $label=>$value){$field=App\Models\CustomField::where('name',$label)->sole();$column=$field->db_column;if(!$column||!Illuminate\Support\Facades\Schema::hasColumn('assets',$column))throw new RuntimeException('Campo personalizado sem coluna: '.$label);$current=$asset->{$column};$same=$normal($current)===$normal($value);if($label==='Sistema Operativo'){$equiv=fn($v)=>str_replace(['microsoftwindows','windows','win'],'win',$normal($v));$same=$equiv($current)===$equiv($value);}if($current!==null&&$current!==''&&$same){$expectedCustom[$row['host']][$column]=$current;continue;}if($current!==null&&$current!==''&&!$same&&!$preferSource){$preserved[]=['host'=>$row['host'],'field'=>$label,'current'=>$current,'source'=>$value];$expectedCustom[$row['host']][$column]=$current;continue;}$asset->{$column}=$value;$expectedCustom[$row['host']][$column]=$value;}
   if($asset->isDirty()){if(!$asset->save())throw new RuntimeException('Falha ao atualizar '.$row['host'].': '.json_encode($asset->getErrors()->all(),JSON_UNESCAPED_UNICODE));$updated[]=['id'=>$asset->id,'host'=>$row['host']];}
 }
 foreach($plan['creates'] as $row){$key=$rowModels[$normal($row['host'])];$model=$resolved[$key];if(App\Models\Asset::where('asset_tag',$row['host'])->whereNull('deleted_at')->exists())throw new RuntimeException('Etiqueta já existe: '.$row['host']);$asset=new App\Models\Asset();$asset->asset_tag=$row['host'];$asset->name=$row['host'];$asset->model_id=$model->id;$asset->status_id=$status->id;$asset->serial=$row['serial'];$asset->created_by=$actor->id;if($row['raw_location']){$location=App\Models\Location::whereRaw('LOWER(name)=?', [mb_strtolower(trim($row['raw_location']))])->whereNull('deleted_at')->first();if($location)$asset->location_id=$location->id;}$notes='Importado a partir do inventário técnico INSP: '.implode(', ',$row['source_files']).'.';if($row['raw_location']&&!$asset->location_id)$notes.=' Localização indicada na fonte, por confirmar: '.$row['raw_location'].'.';$asset->notes=$notes;
   foreach($row['custom'] as $label=>$value){$field=App\Models\CustomField::where('name',$label)->sole();$asset->{$field->db_column}=$value;$expectedCustom[$row['host']][$field->db_column]=$value;}
   if(!$asset->save())throw new RuntimeException('Falha ao criar '.$row['host'].': '.json_encode($asset->getErrors()->all(),JSON_UNESCAPED_UNICODE));$created[]=['id'=>$asset->id,'host'=>$row['host'],'model_id'=>$model->id];$expectedModels[$row['host']]=$model->id;
 }
 $allowedFields=['model_id','serial','updated_at'];$managedFields=['Sistema Operativo','RAM (GB)','Versão SO','Processador','Armazenamento','IP','MAC Address','Tipo de Equipamento','Condição física'];foreach(App\Models\CustomField::whereIn('name',$managedFields)->get() as $field)$allowedFields[]=$field->db_column;$targetSet=array_fill_keys(array_map('intval',$targetIds),true);
 $afterAssets=App\Models\Asset::withTrashed()->orderBy('id')->get()->keyBy('id');$newIds=[];foreach($created as $item)$newIds[]=(int)$item['id'];$existingIds=$afterAssets->keys()->map(fn($id)=>(int)$id)->filter(fn($id)=>!in_array($id,$newIds,true))->values()->all();if($existingIds!==$assetIds)throw new RuntimeException('Conjunto de ativos alterado fora das criações previstas');
 foreach($beforeAssets as $id=>$before){$after=$afterAssets->get($id)?->getRawOriginal();if(!$after)throw new RuntimeException('Ativo existente desapareceu: '.$id);foreach($before as $attribute=>$value){if((int)$id&&isset($targetSet[(int)$id])&&in_array($attribute,$allowedFields,true))continue;if(($after[$attribute]??null)!==$value)throw new RuntimeException('Campo não previsto alterado no ativo ID '.$id.': '.$attribute);}}
 foreach(array_merge($plan['updates'],$plan['creates']) as $row){$assetId=$row['asset_id']??null;if(!$assetId)foreach($created as $item)if($item['host']===$row['host']){$assetId=$item['id'];break;}$asset=$afterAssets->get($assetId);if(!$asset||$asset->asset_tag!==$row['host']||(int)$asset->model_id!==(int)$expectedModels[$row['host']])throw new RuntimeException('Verificação de identidade/modelo falhou: '.$row['host']);if($row['serial']&&$asset->serial!==$row['serial'])throw new RuntimeException('Verificação de série falhou: '.$row['host']);foreach($expectedCustom[$row['host']]??[] as $column=>$value)if($asset->getRawOriginal($column)!==$value)throw new RuntimeException('Verificação de campo personalizado falhou: '.$row['host'].' '.$column);if($row['create']&&((int)$asset->status_id!==(int)$status->id||$asset->assigned_to!==null))throw new RuntimeException('Estado inicial da criação inesperado: '.$row['host']);}
 foreach($plan['updates'] as $row){$asset=$afterAssets->get($row['asset_id']);$before=$beforeAssets[$row['asset_id']];foreach(['status_id','location_id','assigned_to','assigned_type'] as $field)if(($before[$field]??null)!==$asset->{$field})throw new RuntimeException('Estado, localização ou atribuição mudou: '.$row['host'].' '.$field);}
 $afterModels=App\Models\AssetModel::withTrashed()->orderBy('id')->get()->keyBy('id');foreach($beforeModels as $id=>$before){$after=$afterModels->get($id)?->getRawOriginal();if(!$after)throw new RuntimeException('Modelo existente desapareceu: '.$id);foreach($before as $attribute=>$value){if(isset($modelAssets[$id])&&in_array($attribute,['fieldset_id','updated_at'],true))continue;if(($after[$attribute]??null)!==$value)throw new RuntimeException('Modelo não previsto alterado: '.$id.' '.$attribute);}}
 return ['updated'=>$updated,'created'=>$created,'preserved_conflicts'=>$preserved,'models'=>$modelPlan,'backup'=>$backup];
});
echo json_encode(['stage'=>'applied','created'=>$result['created'],'updated'=>$result['updated'],'preserved_conflicts'=>$preserved,'models'=>$modelPlan,'backup'=>$backup],JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR),PHP_EOL;
?>'''
    php = php.replace("__PAYLOAD__", encoded).replace("__APPLY__", "true" if apply else "false")
    return php


def run_remote(plan, apply):
    result = subprocess.run(
        SSH, input=php_script(plan, apply), text=True, capture_output=True, timeout=180
    )
    if result.returncode:
        raise RuntimeError((result.stdout + result.stderr).strip() or "Operação remota falhou.")
    return json.loads(result.stdout.strip().splitlines()[-1])


def main():
    global SOURCE
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="Aplica a reconciliação no Snipe-IT.")
    parser.add_argument("--source", type=Path, default=SOURCE)
    parser.add_argument(
        "--prefer-source",
        action="store_true",
        help="Substitui conflitos técnicos com os valores desta recolha.",
    )
    args = parser.parse_args()
    SOURCE = args.source.resolve()
    env = read_env()
    if env.get("INSP_INTEGRATIONS_ENABLED") != "1":
        raise RuntimeError("Integração Snipe-IT não está ativa.")
    if not env.get("SNIPEIT_READ_TOKEN", "").strip():
        raise RuntimeError("SNIPEIT_READ_TOKEN não está configurado.")
    records, hashes = load_source()
    assets = fetch_inventory(env.get("SNIPEIT_URL", "http://10.72.48.223:8000"), env["SNIPEIT_READ_TOKEN"])
    plan = build_plan(records, assets)
    plan["source_hashes"] = hashes
    plan["prefer_source"] = args.prefer_source
    remote = run_remote(plan, False)
    if not args.apply:
        summary = {
            "mode": "dry-run",
            "source_conflict_policy": "replace_from_scan" if args.prefer_source else "preserve_existing",
            "source_csvs": sum(name.endswith(".csv") for name in hashes),
            "warning_files": sum(name.endswith("_avisos.txt") for name in hashes),
            "unique_hosts": plan["source_hosts"],
            "active_inventory": plan["inventory_total"],
            "updates": [row["host"] for row in plan["updates"]],
            "creates": [row["host"] for row in plan["creates"]],
            "held": plan["held"],
            "source_field_skips": {
                row["host"]: row["skip_fields"] for row in plan["updates"] + plan["creates"] if row["skip_fields"]
            },
            "remote_preflight": remote,
        }
        print(json.dumps(summary, ensure_ascii=False, indent=2))
        return
    report_name = datetime.datetime.now(datetime.timezone.utc).strftime("computadores-snipeit-%Y%m%dT%H%M%SZ")
    report_dir = ROOT / "instance" / "imports" / report_name
    report_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
    os.chmod(report_dir, 0o700)
    plan_path = report_dir / "plano.json"
    plan_path.write_text(json.dumps({"plan": plan, "preflight": remote}, ensure_ascii=False, indent=2) + "\n")
    os.chmod(plan_path, 0o600)
    result = run_remote(plan, True)
    result_path = report_dir / "resultado.json"
    result_path.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
    os.chmod(result_path, 0o600)
    after_assets = fetch_inventory(env.get("SNIPEIT_URL", "http://10.72.48.223:8000"), env["SNIPEIT_READ_TOKEN"])
    expected_total = len(assets) + len(plan["creates"])
    if len(after_assets) != expected_total:
        result["api_verification"] = {"verified": False, "reason": f"Total {len(after_assets)}; esperado {expected_total}."}
        result_path.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
        raise RuntimeError(f"Total após a importação é {len(after_assets)}, esperado {expected_total}.")
    after_by_id = {asset["id"]: asset for asset in after_assets}
    for row in plan["updates"]:
        before = next(asset for asset in assets if asset["id"] == row["asset_id"])
        after = after_by_id.get(row["asset_id"])
        if not after or any(before.get(field) != after.get(field) for field in ("status_label", "location", "assigned_to")):
            result["api_verification"] = {"verified": False, "reason": f"Estado, localização ou atribuição mudou: {row['host']}."}
            result_path.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
            raise RuntimeError(f"Estado, localização ou atribuição mudou inesperadamente: {row['host']}.")
    for row in plan["creates"]:
        matches = [asset for asset in after_assets if asset.get("asset_tag") == row["host"]]
        if (
            len(matches) != 1
            or matches[0].get("serial") != row["serial"]
            or (matches[0].get("status_label") or {}).get("name") != "Pendente de validação"
            or matches[0].get("assigned_to") is not None
        ):
            result["api_verification"] = {"verified": False, "reason": f"Ativo criado não encontrado ou serial divergente: {row['host']}."}
            result_path.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
            raise RuntimeError(f"Verificação API não encontrou o novo ativo ou os seus dados de controlo divergem: {row['host']}.")
    result["api_verification"] = {"verified": True, "active_inventory": len(after_assets)}
    result_path.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
    os.chmod(result_path, 0o600)
    print(json.dumps({"result": result, "local_report": str(result_path)}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
