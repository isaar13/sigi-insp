"""Keep type controls outside the floated table grid and add native sidebar links."""
import base64, subprocess
from pathlib import Path
encoded = base64.b64encode(Path('assets/snipeit-insp/insp-asset-groups.blade.php').read_bytes()).decode()
remote = r"""
import base64, datetime, pathlib, subprocess, tempfile
root=pathlib.Path('/home/inspadmin/snipeit'); theme=root/'insp-theme'
def run(args,data=None):
 return subprocess.run(args,input=data,capture_output=True,check=True,cwd=root).stdout
def exe(args,data=None):
 return run(['docker','exec']+(['-i'] if data is not None else [])+['snipeit-app-1']+args,data)
compose=root/'docker-compose.yml'; oldCompose=compose.read_bytes()
hardware=theme/'hardware-index.blade.php'; oldHardware=hardware.read_bytes()
partial=theme/'insp-asset-groups.blade.php'; oldPartial=partial.read_bytes()
layout=exe(['cat','/var/www/html/resources/views/layouts/default.blade.php']).decode()
if 'insp-tablets-sidenav' in layout: raise RuntimeError('Already applied: inspect before updating')
anchor="    <x-container>\n        @include('partials.insp-asset-groups')"
patched=oldHardware.decode()
assert patched.count(anchor)==1
patched=patched.replace(anchor,"    @include('partials.insp-asset-groups')\n    <x-container>",1)
sidebar=r'''
                                    {{-- INSP equipment types; links reset the status filter. --}}
                                    @foreach (['tablets' => 'Tablets', 'computers' => 'Computadores', 'laptops' => 'Portáteis'] as $inspSidebarKey => $inspSidebarLabel)
                                        <li id="insp-{{ $inspSidebarKey }}-sidenav" class="{{ request()->is('hardware') && request()->query('insp_group') === $inspSidebarKey ? 'active' : '' }}">
                                            <a href="{{ route('hardware.index', ['insp_group' => $inspSidebarKey]) }}">
                                                <x-icon type="assets" class="fa-fw" />
                                                <span>{{ $inspSidebarLabel }}</span>
                                            </a>
                                        </li>
                                    @endforeach
'''
anchor="                                    <?php $status_navs ="
assert layout.count(anchor)==1
layout=layout.replace(anchor,sidebar+'\n'+anchor,1)
layout=layout.replace("!request()->query('status_type') && (request()->is('hardware'))", "!request()->query('status_type') && !request()->query('insp_group') && (request()->is('hardware'))",1)
backupRoot=pathlib.Path('/home/inspadmin/.snipeit-template-backups');backupRoot.mkdir(mode=0o700,exist_ok=True)
backup=pathlib.Path(tempfile.mkdtemp(prefix='filter-visibility-'+datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')+'-',dir=backupRoot))
for name,data in [('docker-compose.yml',oldCompose),('hardware-index.blade.php',oldHardware),('insp-asset-groups.blade.php',oldPartial),('default.blade.php',exe(['cat','/var/www/html/resources/views/layouts/default.blade.php']))]:
 p=backup/name;p.write_bytes(data);p.chmod(0o600)
layoutPath=theme/'default.blade.php'
hardware.write_text(patched); partial.write_bytes(base64.b64decode('__PARTIAL__')); layoutPath.write_text(layout)
for p in [hardware,partial,layoutPath]:p.chmod(0o644)
mount='      - ./insp-theme/default.blade.php:/var/www/html/resources/views/layouts/default.blade.php:ro'
anchor='      - storage:/var/lib/snipeit'
assert oldCompose.decode().count(anchor)==1
config=oldCompose.decode().replace(anchor,anchor+'\n'+mount,1)
cmd=['docker','compose','--project-name','snipeit']
try:
 compose.write_text(config);run(cmd+['config','--quiet'])
 run(cmd+['up','-d','--no-deps','--no-build','--pull','never','--force-recreate','app'])
 exe(['php','artisan','view:clear'])
except Exception:
 hardware.write_bytes(oldHardware);partial.write_bytes(oldPartial);compose.write_bytes(oldCompose)
 run(cmd+['up','-d','--no-deps','--no-build','--pull','never','--force-recreate','app'])
 raise
print('Backup: '+str(backup))
""".replace('__PARTIAL__',encoded)
result=subprocess.run(['ssh','-o','BatchMode=yes','-o','ConnectTimeout=5','-o','StrictHostKeyChecking=yes','-o','HostKeyAlias=10.72.48.198','inspadmin@10.72.48.223','python3 -'],input=remote,text=True,capture_output=True)
print(result.stdout);print(result.stderr);raise SystemExit(result.returncode)
