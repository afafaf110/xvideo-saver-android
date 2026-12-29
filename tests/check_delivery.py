"""Check final build evidence and migration instructions without running migration commands."""
from pathlib import Path
import hashlib
import re
import subprocess
import os

os.chdir(Path(__file__).resolve().parents[1])
subprocess.run(['python3', 'tests/contract.py'],check=True)
build=Path('build')
report=(build/'ACCEPTANCE.md').read_text()
plan=(build/'MIGRATION.md').read_text()
log=(build/'verify.log').read_text()
comparison=(build/'comparison.log').read_text()
for link in re.findall(r'\]\(([^)]+)\)', report):
    assert (build/link).is_file(),link
for file, expected in [('build/xvideo-saver.apk', (report,plan,log)),
                       ('build/xvideo-saver-qa.apk',(report,log,comparison)),
                       ('daemon/clipvault.sh',(plan,log))]:
    checksum=hashlib.sha256(Path(file).read_bytes()).hexdigest()
    assert all(checksum in text for text in expected), file
    print('PASS',file,checksum)
for block in re.findall(r'~~~bash\n(.*?)\n~~~',plan,re.S)+re.findall("migration_command <<'ANDROID'\n(.*?)\nANDROID",plan,re.S):
    subprocess.run(['bash','-n'],input=block,text=True,check=True)
for step in ('QA fixture removed','PASS 535 QA rows'):
    assert step in comparison
for step in ('result=PASS','PASS reader'):
    assert step in (build/'instrument.log').read_text()
assert 'SUMMARY 51 / 51' in (build/'ui/check.log').read_text()
assert 'PASS highest bitrate' in (build/'ui/queue.log').read_text()
print('PASS report links, syntax, checksums, test evidence and QA cleanup')
