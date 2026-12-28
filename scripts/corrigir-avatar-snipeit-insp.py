"""Repair the institutional account avatar without changing other accounts."""
import subprocess

php = r'''<?php
chdir('/var/www/html');
require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
$result = Illuminate\Support\Facades\DB::transaction(function () {
    $user = App\Models\User::query()->lockForUpdate()->findOrFail(1);
    if ($user->display_name !== 'Instituto Nacional de Saude Publica Cabo Verde') throw new RuntimeException('Unexpected account');
    $newName = 'insp-branding-logo.png';
    if ($user->avatar && $user->avatar !== $newName) throw new RuntimeException('Account already has a custom avatar');
    $disk = Illuminate\Support\Facades\Storage::disk('public');
    $logo = $disk->get($newName);
    if (!$logo) throw new RuntimeException('Institutional logo missing');
    $target = 'avatars/'.$newName;
    if ($disk->exists($target) && hash('sha256', $disk->get($target)) !== hash('sha256', $logo)) throw new RuntimeException('Avatar filename already used');
    $backupFile = '/var/lib/snipeit/branding-backups/before-avatar-insp-'.gmdate('Ymd\THis\Z').'-'.bin2hex(random_bytes(3)).'.json';
    $before = ['user_id' => $user->id, 'avatar' => $user->getRawOriginal('avatar'), 'updated_at' => $user->getRawOriginal('updated_at'), 'new_avatar_preexisted' => $disk->exists($target)];
    if (file_put_contents($backupFile, json_encode($before, JSON_PRETTY_PRINT), LOCK_EX) === false) throw new RuntimeException('Avatar backup failed');
    chmod($backupFile, 0600);
    if (json_decode(file_get_contents($backupFile), true) !== $before) throw new RuntimeException('Backup verification failed');
    if (!$disk->put($target, $logo)) throw new RuntimeException('Avatar upload failed');
    Illuminate\Support\Facades\DB::table('users')->where('id', $user->id)->update(['avatar' => $newName]);
    $user->refresh();
    return ['user_id' => $user->id, 'image_url' => $user->present()->gravatar(), 'backup' => $backupFile];
});
echo json_encode($result, JSON_UNESCAPED_SLASHES)."\n";
'''
result = subprocess.run(
    ['ssh', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8',
     '-o','StrictHostKeyChecking=yes','-o','HostKeyAlias=10.72.48.198','inspadmin@10.72.48.223', 'docker exec -i snipeit-app-1 php'],
    input=php, text=True, capture_output=True, check=True,
)
print(result.stdout.strip())
if result.stderr:
    print(result.stderr.strip())
