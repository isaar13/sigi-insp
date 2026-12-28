#!/usr/bin/env python3
"""Check out computers to the uniquely matched people named in the source CSVs."""
import argparse
import base64
import csv
import hashlib
import json
import os
from pathlib import Path
import subprocess
import unicodedata
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
SOURCE = Path.home() / "Documents" / "Resultados"
SSH = [
    "ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=8",
    "-o", "StrictHostKeyChecking=yes", "-o", "HostKeyAlias=10.72.48.198",
    "inspadmin@10.72.48.223", "docker", "exec", "-i", "snipeit-app-1", "php",
]

# These identities are cross-checked against active Snipe-IT accounts. Entries
# whose source values name a room, institution, or an unresolved person are
# intentionally omitted.
ASSIGNMENTS = {
    "RAI-GV-INSP-86": ("janilza", 44, "Janilza Solange Gomes Silveira Silva"),
    "PC-INSP-05": ("rafael", 61, "Rafael Lima dos Reis"),
    "PC-INSP-02": ("leila", 48, "Leila Leite Lima"),
    "PC-INSP-03": ("jailson", 4, "Jailson Valdique Semedo Lopes"),
    "PC-INSP-04": ("ngibo", 57, "Ngibo Mubeta Fernandes"),
    "DESKTOP-0ODV8CS": ("aderitowgoncalves", 7, "Aderitow Augusto Vieira Gonçalves"),
    "DESKTOP-Q7J6FGO": ("cindycarvalho", 20, "Cindy Nazaré Morais de Carvalho"),
    "RAI-GV-INSP-112": ("anabarros", 13, "Ana Luísa Celeste de Barros"),
    "RAI-GV-INSP-111": ("helidapires", 39, "Hélida Ariane Rodrigues Freitas Pires"),
    "RAI-GV-INSP-80": ("davidsonmonteiro", 22, "Davidson Daniel Sousa Monteiro"),
    "RAI-GV-INSP-96": ("silvaniaveiga", 64, "Silvânia da Veiga Leal"),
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


def read_source(source):
    entries = {}
    hashes = {}
    for path in sorted(source.glob("*.csv")):
        if path.name.startswith("."):
            continue
        raw = path.read_bytes()
        hashes[path.name] = hashlib.sha256(raw).hexdigest()
        text = None
        for encoding in ("utf-8-sig", "cp1252"):
            try:
                text = raw.decode(encoding)
                break
            except UnicodeDecodeError:
                continue
        if text is None:
            raise ValueError(f"Encoding CSV não reconhecido: {path.name}")
        try:
            dialect = csv.Sniffer().sniff(text[:4096], delimiters=",;\t")
        except csv.Error:
            dialect = csv.excel
        for row in csv.DictReader(text.splitlines(), dialect=dialect):
            headers = {normalized(key): value for key, value in row.items() if key is not None}
            host = str(headers.get("name") or "").strip()
            person = str(headers.get("assettag") or "").strip()
            if not host or not person:
                continue
            item = entries.setdefault(host, {"aliases": {}, "files": []})
            item["aliases"].setdefault(normalized(person), person)
            if path.name not in item["files"]:
                item["files"].append(path.name)
    if not hashes:
        raise ValueError(f"Não foram encontrados CSVs em {source}.")

    plan = []
    for host, (expected_alias, user_id, expected_name) in ASSIGNMENTS.items():
        item = entries.get(host)
        if not item:
            raise ValueError(f"O computador {host} já não consta dos CSVs de origem.")
        if len(item["aliases"]) != 1 or next(iter(item["aliases"])) != expected_alias:
            raise ValueError(f"O nome de pessoa em {host} mudou ou diverge entre CSVs.")
        plan.append({
            "host": host,
            "source_alias": next(iter(item["aliases"].values())),
            "user_id": user_id,
            "expected_user_name": expected_name,
            "source_files": item["files"],
        })
    source_aliases = {
        host: list(item["aliases"].values())
        for host, item in entries.items()
    }
    return plan, hashes, source_aliases


def fetch_pages(base_url, token, endpoint):
    rows = []
    offset = 0
    total = None
    while total is None or offset < total:
        query = urlencode({"limit": 100, "offset": offset})
        request = Request(
            f"{base_url.rstrip('/')}/api/v1/{endpoint}?{query}",
            headers={"Authorization": f"Bearer {token}", "Accept": "application/json"},
            method="GET",
        )
        with urlopen(request, timeout=15) as response:
            body = json.load(response)
        if not isinstance(body.get("rows"), list) or not isinstance(body.get("total"), int):
            raise ValueError(f"Resposta inválida da API Snipe-IT ({endpoint}).")
        if total is None:
            total = body["total"]
        elif body["total"] != total:
            raise ValueError(f"A lista de {endpoint} mudou durante a conferência.")
        rows.extend(body["rows"])
        if not body["rows"] and offset < total:
            raise ValueError(f"A API devolveu uma página vazia em {endpoint}.")
        offset += len(body["rows"])
    if len(rows) != total:
        raise ValueError(f"Consulta incompleta de {endpoint}.")
    return rows


def php_script(payload, apply):
    encoded = base64.b64encode(json.dumps(payload, ensure_ascii=False).encode()).decode()
    php = r'''<?php
chdir('/var/www/html');require 'vendor/autoload.php';$app=require 'bootstrap/app.php';$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
set_exception_handler(function($e){fwrite(STDERR,get_class($e).': '.$e->getMessage().PHP_EOL);exit(1);});
$input=json_decode(base64_decode('__PAYLOAD__'),true,512,JSON_THROW_ON_ERROR);$apply=__APPLY__;
$assetsByTag=[];$users=[];$validated=[];
foreach($input['assignments'] as $row){
 $found=App\Models\Asset::where('asset_tag',$row['host'])->whereNull('deleted_at')->get();if($found->count()!==1)throw new RuntimeException('Etiqueta ativa ausente ou duplicada: '.$row['host']);$asset=$found->first();
 $user=App\Models\User::whereKey($row['user_id'])->whereNull('deleted_at')->first();if(!$user||$user->name!==$row['expected_user_name'])throw new RuntimeException('Conta Snipe-IT não corresponde à validação da pessoa: '.$row['host']);
 if($asset->assigned_to&&($asset->assigned_type!==App\Models\User::class||(int)$asset->assigned_to!==(int)$user->id))throw new RuntimeException('O ativo já está atribuído a outra entidade: '.$row['host']);
 if(!$asset->assigned_to&&(!$asset->availableForCheckout()||!$asset->canCheckoutTo($user)))throw new RuntimeException('Snipe-IT não permite atribuir o ativo a esta pessoa: '.$row['host']);
 $row['asset_id']=$asset->id;$row['already_assigned']=(bool)$asset->assigned_to;$row['current_status_id']=$asset->status_id;$row['current_location_id']=$asset->location_id;$row['current_checkout_counter']=$asset->checkout_counter;$assetsByTag[$row['host']]=$asset;$users[$user->id]=$user;$validated[]=$row;
}
$input['assignments']=$validated;
$status=App\Models\Statuslabel::where('name','Em uso / Atribuído')->where('deployable',1)->sole();
$preflight=array_map(fn($row)=>['host'=>$row['host'],'asset_id'=>$row['asset_id'],'user_id'=>$row['user_id'],'user_name'=>$row['expected_user_name'],'already_assigned'=>$row['already_assigned'],'status_id'=>$row['current_status_id'],'location_id'=>$row['current_location_id']],$input['assignments']);
if(!$apply){echo json_encode(['stage'=>'preflight','assigned_status'=>['id'=>$status->id,'name'=>$status->name],'assignments'=>$preflight],JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR),PHP_EOL;exit;}

$before=[];foreach($assetsByTag as $tag=>$asset)$before[(string)$asset->id]=$asset->getRawOriginal();
$snapshot=['created_at'=>gmdate('c'),'source_hashes'=>$input['source_hashes'],'assignments'=>$preflight,'assets'=>$before];
$backupDir='/var/lib/snipeit/import-backups';if(!is_dir($backupDir)&&!mkdir($backupDir,0700,true))throw new RuntimeException('Não foi possível criar a pasta de cópias');
$backup=$backupDir.'/computer-assignments-'.gmdate('Ymd\THis\Z').'-'.bin2hex(random_bytes(3)).'.json';
if(file_put_contents($backup,json_encode($snapshot,JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR),LOCK_EX)===false)throw new RuntimeException('Cópia de segurança não criada');chmod($backup,0600);
if(!is_array(json_decode(file_get_contents($backup),true,512,JSON_THROW_ON_ERROR)))throw new RuntimeException('Cópia de segurança não passou a conferência');
$actor=App\Models\User::findOrFail(1);Illuminate\Support\Facades\Auth::setUser($actor);
$changed=Illuminate\Support\Facades\DB::transaction(function()use($input,$before,$status,$actor){
 $lock=Illuminate\Support\Facades\DB::selectOne("SELECT GET_LOCK('insp-computer-assignments',10) AS acquired");if((int)$lock->acquired!==1)throw new RuntimeException('Não foi possível bloquear a operação de alocação');
 $updated=[];
 foreach($input['assignments'] as $row){
  $asset=App\Models\Asset::whereKey($row['asset_id'])->lockForUpdate()->firstOrFail();
  if($asset->getRawOriginal()!==$before[(string)$asset->id])throw new RuntimeException('O ativo mudou desde a cópia de segurança: '.$row['host']);
  $user=App\Models\User::whereKey($row['user_id'])->whereNull('deleted_at')->firstOrFail();
  if($asset->assigned_to){if($asset->assigned_type!==App\Models\User::class||(int)$asset->assigned_to!==(int)$user->id|| (int)$asset->status_id!==(int)$status->id)throw new RuntimeException('A alocação existente mudou ou tem estado inconsistente: '.$row['host']);continue;}
  if(!$asset->availableForCheckout()||!$asset->canCheckoutTo($user))throw new RuntimeException('O ativo deixou de estar disponível para esta alocação: '.$row['host']);
  $user->setRelation('location',null);
  $asset->status_id=$status->id;$asset->requestable=false;
  $note='Atribuição registada com base no CSV '.implode(', ',$row['source_files']).'.';
  if(!$asset->checkOut($user,$actor,now()->format('Y-m-d H:i:s'),null,$note,$asset->name,$asset->location_id))throw new RuntimeException('Checkout Snipe-IT falhou para '.$row['host'].': '.json_encode($asset->getErrors()->all(),JSON_UNESCAPED_UNICODE));
  $updated[]=['id'=>$asset->id,'host'=>$row['host'],'user_id'=>$user->id,'user_name'=>$user->name];
 }
 foreach($input['assignments'] as $row){$asset=App\Models\Asset::withTrashed()->findOrFail($row['asset_id']);$beforeLocation=isset($before[(string)$asset->id]['location_id'])?(int)$before[(string)$asset->id]['location_id']:null;$afterLocation=$asset->location_id?(int)$asset->location_id:null;if((int)$asset->assigned_to!==(int)$row['user_id']||$asset->assigned_type!==App\Models\User::class||(int)$asset->status_id!==(int)$status->id||$afterLocation!==$beforeLocation)throw new RuntimeException('Verificação da alocação falhou para '.$row['host']);$after=$asset->getRawOriginal();$allowed=['assigned_to','assigned_type','status_id','last_checkout','checkout_counter','requestable','updated_at'];foreach($before[(string)$asset->id] as $key=>$value)if(!in_array($key,$allowed,true)&&($after[$key]??null)!==$value)throw new RuntimeException('Campo alheio à alocação mudou em '.$row['host'].': '.$key);if(isset($before[(string)$asset->id]['checkout_counter'])&&(int)$asset->checkout_counter!==(int)$before[(string)$asset->id]['checkout_counter']+($row['already_assigned']?0:1))throw new RuntimeException('Contador de checkout divergente em '.$row['host']);}
 return $updated;
});
echo json_encode(['stage'=>'applied','assigned'=>$changed,'already_assigned'=>array_values(array_map(fn($row)=>['host'=>$row['host'],'user_id'=>$row['user_id'],'user_name'=>$row['expected_user_name']],array_filter($input['assignments'],fn($row)=>$row['already_assigned']))),'assignment_count'=>count($input['assignments']),'backup'=>$backup],JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR),PHP_EOL;
?>'''
    return php.replace("__PAYLOAD__", encoded).replace("__APPLY__", "true" if apply else "false")


def run_remote(payload, apply):
    result = subprocess.run(
        SSH, input=php_script(payload, apply), text=True, capture_output=True, timeout=180
    )
    if result.returncode:
        raise RuntimeError((result.stdout + result.stderr).strip() or "Operação Snipe-IT falhou.")
    return json.loads(result.stdout.strip().splitlines()[-1])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=SOURCE)
    parser.add_argument("--apply", action="store_true", help="Regista os checkouts no Snipe-IT.")
    args = parser.parse_args()
    env = read_env()
    if env.get("INSP_INTEGRATIONS_ENABLED") != "1":
        raise RuntimeError("Integração Snipe-IT não está ativa.")
    token = env.get("SNIPEIT_READ_TOKEN", "").strip()
    if not token:
        raise RuntimeError("SNIPEIT_READ_TOKEN não está configurado.")
    assignments, hashes, source_aliases = read_source(args.source.resolve())
    base_url = env.get("SNIPEIT_URL", "http://10.72.48.223:8000")
    assets = fetch_pages(base_url, token, "hardware")
    users = fetch_pages(base_url, token, "users")
    asset_by_tag = {}
    for asset in assets:
        if asset.get("asset_tag") in ASSIGNMENTS:
            asset_by_tag.setdefault(asset["asset_tag"], []).append(asset)
    users_by_id = {user["id"]: user for user in users}
    for row in assignments:
        matches = asset_by_tag.get(row["host"], [])
        if len(matches) != 1:
            raise ValueError(f"Etiqueta ativa ausente ou duplicada na API: {row['host']}")
        user = users_by_id.get(row["user_id"])
        if not user or normalized(user.get("name")) != normalized(row["expected_user_name"]):
            raise ValueError(f"A conta ativa de {row['host']} mudou desde a validação.")
        assigned = matches[0].get("assigned_to")
        if assigned and (
            assigned.get("type") != "user"
            or int(assigned.get("id", -1)) != int(row["user_id"])
        ):
            raise ValueError(f"{row['host']} já está atribuído a outra pessoa; não foi alterado.")
        row["asset_id"] = matches[0]["id"]
        row["already_assigned"] = bool(assigned)
        row["api_before"] = {
            "assigned_to": assigned,
            "location": matches[0].get("location"),
            "status_label": matches[0].get("status_label"),
            "checkout_counter": matches[0].get("checkout_counter"),
        }
    payload = {"assignments": assignments, "source_hashes": hashes}
    preflight = run_remote(payload, False)
    if not args.apply:
        print(json.dumps({
            "mode": "dry-run",
            "source_csvs": len(hashes),
            "assignments": preflight,
            "source_aliases_not_changed": {
                host: source_aliases.get(host, [])
                for host in (
                    "PC-INSP-01", "RAI-GV-INSP-36", "RAI-GV-INSP-98",
                    "RAI-GV-INSP-85", "DESKTOP-AMF7EMR", "PC-INSP-SALAREU",
                )
            },
        }, ensure_ascii=False, indent=2))
        return

    report_dir = ROOT / "instance" / "imports" / "alocacoes-computadores-snipeit-20261110"
    report_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
    os.chmod(report_dir, 0o700)
    plan_path = report_dir / "plano.json"
    plan_path.write_text(json.dumps({"payload": payload, "preflight": preflight}, ensure_ascii=False, indent=2) + "\n")
    os.chmod(plan_path, 0o600)
    result = run_remote(payload, True)
    after_assets = fetch_pages(base_url, token, "hardware")
    after_by_id = {asset["id"]: asset for asset in after_assets}
    for row in assignments:
        after = after_by_id.get(row["asset_id"])
        assigned = after.get("assigned_to") if after else None
        if (
            not after
            or not assigned
            or assigned.get("type") != "user"
            or int(assigned.get("id", -1)) != int(row["user_id"])
            or (after.get("status_label") or {}).get("name") != "Em uso / Atribuído"
            or after.get("location") != row["api_before"]["location"]
        ):
            result["api_verification"] = {
                "verified": False,
                "host": row["host"],
                "reason": "Alocação, estado ou localização não corresponde ao esperado.",
            }
            result_path = report_dir / "resultado.json"
            result_path.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
            os.chmod(result_path, 0o600)
            raise RuntimeError(f"Verificação final falhou para {row['host']}.")
    result["api_verification"] = {"verified": True, "verified_assignments": len(assignments)}
    result_path = report_dir / "resultado.json"
    result_path.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
    os.chmod(result_path, 0o600)
    print(json.dumps({"result": result, "local_report": str(result_path)}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
