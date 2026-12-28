"""Publish the INSP PDF-export profile on the persistent Snipe-IT asset list."""
import base64
import json
from pathlib import Path
import subprocess


root = Path(__file__).resolve().parents[1]
source = root / "assets/snipeit-insp/native/native-hardware-index.blade.php"
logo_source = root / "assets/snipeit-insp/insp-pdf-logo.png"
payload = base64.b64encode(source.read_bytes()).decode()
logo_payload = base64.b64encode(logo_source.read_bytes()).decode()
if logo_source.stat().st_size > 100_000:
    raise SystemExit("The compact PDF logo must be smaller than 100 KB")

remote = r"""
import base64, datetime, hashlib, json, os, pathlib, subprocess, tempfile, time, urllib.request

root = pathlib.Path('/home/inspadmin/snipeit')
target = root / 'insp-theme/hardware-index.blade.php'
container = 'snipeit-app-1'
expected_before = {
    '32b54b5b1fca25e1ac840b5909617f4c65819afacb76e08302a743d7c79ac681',
    'd779b5f2768ec281e07f236dfd45884814348d9cce4d5a413231a6eae7258de7',
    'ecf3c17e3ab4afa6e4c95932651f9d42fb128c7381aab12a52f585e40d716e5f',
}
new = base64.b64decode('__PAYLOAD__')
logo = base64.b64decode('__LOGO__')
logo_hash = hashlib.sha256(logo).hexdigest()

def run(args, data=None):
    return subprocess.run(args, input=data, capture_output=True, check=True, cwd=root).stdout

def exec_app(args, data=None):
    return run(['docker', 'exec'] + (['--user', 'docker'] if args and args[0] == 'php' else []) +
               (['-i'] if data is not None else []) + [container] + args, data)

mounts = json.loads(run(['docker', 'inspect', container]))[0]['Mounts']
mount = next((item for item in mounts if item['Destination'] == '/var/www/html/resources/views/hardware/index.blade.php'), None)
if not mount or mount['Type'] != 'bind' or mount['RW'] or pathlib.Path(mount['Source']) != target:
    raise RuntimeError('The expected read-only asset-template mount is not active')
if target.is_symlink() or not target.is_file():
    raise RuntimeError('The mounted asset template must be a regular file')
details = json.loads(run(['docker', 'inspect', container]))[0]
project = details['Config']['Labels'].get('com.docker.compose.project')
if not project:
    raise RuntimeError('Could not identify the Snipe-IT Compose project')
compose = ['docker', 'compose', '--project-name', project]

old = target.read_bytes()
new_hash = hashlib.sha256(new).hexdigest()
old_hash = hashlib.sha256(old).hexdigest()
if (b"exportOptions.jspdf" not in new or b"refreshOptions" not in new
        or b"beforePageContent" not in new or b"afterPageContent" not in new):
    raise RuntimeError('The local template is missing the reviewed PDF profile')
if b"insp-pdf-logo.png" not in new:
    raise RuntimeError('The local template does not reference the compact PDF logo')
if old_hash != new_hash and old_hash not in expected_before:
    raise RuntimeError('The mounted template changed since review; refusing to overwrite it')

logo_php = r'''<?php
chdir('/var/www/html');
require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
$bytes = base64_decode('__LOGO__', true);
$info = $bytes === false ? false : getimagesizefromstring($bytes);
if ($info === false || $info[0] > 600 || $info[1] > 600 || $info['mime'] !== 'image/png') {
    throw new RuntimeException('The PDF logo must be a compact PNG image');
}
$disk = Illuminate\Support\Facades\Storage::disk('public');
$name = 'insp-pdf-logo.png';
$hash = hash('sha256', $bytes);
$created = false;
if ($disk->exists($name)) {
    if (!hash_equals($hash, hash('sha256', $disk->get($name)))) {
        throw new RuntimeException('An unexpected PDF logo already exists; refusing to overwrite it');
    }
} else {
    if (!$disk->put($name, $bytes)) {
        throw new RuntimeException('Could not write the compact PDF logo');
    }
    $created = true;
}
echo json_encode(['created' => $created, 'sha256' => $hash]);
'''.replace('__LOGO__', base64.b64encode(logo).decode())
logo_result = json.loads(exec_app(['php'], logo_php.encode()).decode())
if logo_result.get('sha256') != logo_hash:
    raise RuntimeError('The compact PDF logo hash does not match the local asset')
logo_created = logo_result['created']

if old_hash == new_hash:
    print(json.dumps({
        'status': 'already_applied',
        'sha256': new_hash,
        'pdf_logo_sha256': logo_hash,
    }))
    raise SystemExit(0)

backup_root = pathlib.Path('/home/inspadmin/.snipeit-template-backups')
backup_root.mkdir(mode=0o700, parents=True, exist_ok=True)
os.chmod(backup_root, 0o700)
backup_dir = pathlib.Path(tempfile.mkdtemp(
    prefix='before-insp-pdf-export-' + datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ') + '-',
    dir=backup_root,
))
backup_file = backup_dir / 'hardware-index.blade.php'
backup_file.write_bytes(old)
os.chmod(backup_file, 0o600)
(backup_dir / 'manifest.json').write_text(json.dumps({
    'created_at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
    'target': str(target),
    'before_sha256': old_hash,
    'after_sha256': new_hash,
    'pdf_logo_sha256': logo_hash,
}, indent=2))
os.chmod(backup_dir / 'manifest.json', 0o600)

def write_atomic(path, data):
    fd, temporary = tempfile.mkstemp(prefix='.hardware-index-', dir=path.parent)
    try:
        with os.fdopen(fd, 'wb') as stream:
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
        os.chmod(temporary, 0o644)
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)

def validate():
    run(compose + ['up', '-d', '--no-deps', '--no-build', '--pull', 'never', '--force-recreate', 'app'])
    exec_app(['php', 'artisan', 'view:clear'])
    compiler = r'''<?php
chdir('/var/www/html');
require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
$path = $app['view']->getFinder()->find('hardware.index');
$compiler = $app['blade.compiler'];
$compiler->compile($path);
$compiled = $compiler->getCompiledPath($path);
if (!str_contains(file_get_contents($compiled), 'beforePageContent')
    || !str_contains(file_get_contents($compiled), 'afterPageContent')
    || !str_contains(file_get_contents($compiled), 'insp-pdf-logo.png')) {
    throw new RuntimeException('The PDF export profile is missing from compiled Blade');
}
echo $compiled;
'''
    compiled = exec_app(['php'], compiler.encode()).decode().strip()
    exec_app(['php', '-l', compiled])
    ready = False
    for _ in range(20):
        try:
            with urllib.request.urlopen('http://127.0.0.1:8000/login', timeout=3) as response:
                if response.status == 200:
                    ready = True
                    break
        except Exception:
            time.sleep(1)
    if not ready:
        raise RuntimeError('Snipe-IT did not respond after clearing the view cache')

try:
    write_atomic(target, new)
    validate()
except BaseException as error:
    write_atomic(target, old)
    try:
        run(compose + ['up', '-d', '--no-deps', '--no-build', '--pull', 'never', '--force-recreate', 'app'])
        exec_app(['php', 'artisan', 'view:clear'])
    except subprocess.CalledProcessError:
        pass
    if logo_created:
        remove_logo = r'''<?php
chdir('/var/www/html');
require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
$disk = Illuminate\Support\Facades\Storage::disk('public');
$name = 'insp-pdf-logo.png';
if ($disk->exists($name) && hash_equals('__HASH__', hash('sha256', $disk->get($name)))) {
    $disk->delete($name);
}
'''.replace('__HASH__', logo_hash)
        try:
            exec_app(['php'], remove_logo.encode())
        except subprocess.CalledProcessError:
            pass
    if isinstance(error, subprocess.CalledProcessError):
        print(error.stdout.decode(errors='replace'))
        print(error.stderr.decode(errors='replace'))
    raise

print(json.dumps({
    'status': 'applied',
    'backup': str(backup_file),
    'sha256': new_hash,
    'pdf_logo_sha256': logo_hash,
    'validated': ['persistent container mount', 'compact PDF logo', 'Blade compile', 'PHP lint', 'Snipe-IT login health'],
}))
""".replace("__PAYLOAD__", payload).replace("__LOGO__", logo_payload)

result = subprocess.run(
    [
        "ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=8",
        "-o", "StrictHostKeyChecking=yes", "-o", "HostKeyAlias=10.72.48.198",
        "inspadmin@10.72.48.223", "python3 -",
    ],
    input=remote,
    text=True,
    capture_output=True,
)
print(result.stdout.strip())
if result.stderr:
    print(result.stderr.strip())
raise SystemExit(result.returncode)
