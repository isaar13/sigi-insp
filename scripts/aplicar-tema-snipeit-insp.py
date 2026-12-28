"""Apply only the approved INSP branding; back up previous values first."""
import base64
import json
from pathlib import Path
import subprocess

root = Path(__file__).resolve().parents[1]
payload = {
    "css": (root / "assets/snipeit-insp/tema-insp.css").read_text(),
    "logo": base64.b64encode((root / "static/logo-insp.png").read_bytes()).decode(),
}
encoded = base64.b64encode(json.dumps(payload).encode()).decode()
php = r'''<?php
chdir('/var/www/html');
require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
$payload = json_decode(base64_decode('__PAYLOAD__'), true, 512, JSON_THROW_ON_ERROR);
$fields = ['site_name', 'brand', 'logo', 'header_color', 'nav_link_color', 'link_light_color', 'link_dark_color', 'custom_css'];
$backupDir = '/var/lib/snipeit/branding-backups';
if (!is_dir($backupDir) && !mkdir($backupDir, 0700, true)) throw new RuntimeException('Cannot create backup directory');
$backupFile = $backupDir.'/before-insp-'.gmdate('Ymd\THis\Z').'-'.bin2hex(random_bytes(3)).'.json';
$result = Illuminate\Support\Facades\DB::transaction(function () use ($payload, $fields, $backupFile) {
    $setting = App\Models\Setting::query()->lockForUpdate()->firstOrFail();
    $before = [];
    foreach ($fields as $field) {
        if (!array_key_exists($field, $setting->getAttributes())) throw new RuntimeException('Unknown setting: '.$field);
        $before[$field] = $setting->getRawOriginal($field);
    }
    $disk = Illuminate\Support\Facades\Storage::disk('public');
    $logoName = 'insp-branding-logo.png';
    $bytes = base64_decode($payload['logo'], true);
    if ($disk->exists($logoName) && hash('sha256', $disk->get($logoName)) !== hash('sha256', $bytes)) {
        throw new RuntimeException('Logo name already used by a different file');
    }
    $snapshot = ['setting_id' => $setting->id, 'created_at' => gmdate('c'), 'values' => $before, 'new_logo' => $logoName, 'new_logo_preexisted' => $disk->exists($logoName)];
    if (file_put_contents($backupFile, json_encode($snapshot, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE), LOCK_EX) === false) throw new RuntimeException('Backup failed');
    chmod($backupFile, 0600);
    if (json_decode(file_get_contents($backupFile), true)['values'] !== $before) throw new RuntimeException('Backup verification failed');
    if (!$disk->put($logoName, $bytes)) throw new RuntimeException('Logo upload failed');
    $setting->site_name = 'INSP · Gestão de Património';
    $setting->brand = '3';
    $setting->logo = $logoName;
    $setting->header_color = '#153f60';
    $setting->nav_link_color = '#ffffff';
    $setting->link_light_color = '#086b9b';
    $setting->link_dark_color = '#80ccf1';
    $marker = '/* INSP · Snipe-IT v8.8.0.';
    $oldCss = $before['custom_css'] ?? '';
    $position = strpos($oldCss, $marker);
    if ($position !== false) $oldCss = substr($oldCss, 0, $position);
    $setting->custom_css = rtrim($oldCss)."\n".$payload['css'];
    if (!$setting->save()) throw new RuntimeException('Settings validation failed: '.$setting->getErrors());
    $setting->refresh();
    if (strpos($setting->show_custom_css(), 'insp-branding-logo.png') === false) throw new RuntimeException('CSS sanitizer removed logo');
    return ['site_name' => $setting->site_name, 'logo_url' => $disk->url($logoName), 'backup' => $backupFile, 'css_sha256' => hash('sha256', $setting->custom_css)];
});
echo json_encode($result, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)."\n";
'''.replace('__PAYLOAD__', encoded)
result = subprocess.run(
    ['ssh', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8',
     '-o','StrictHostKeyChecking=yes','-o','HostKeyAlias=10.72.48.198','inspadmin@10.72.48.223', 'docker exec -i snipeit-app-1 php'],
    input=php, text=True, capture_output=True, check=True,
)
print(result.stdout.strip())
if result.stderr:
    print(result.stderr.strip())
