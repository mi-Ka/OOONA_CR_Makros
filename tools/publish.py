"""Veröffentlicht die Version aus manifest.json als Update auf GitHub.

Aufruf (im Ordner der Erweiterung):   python tools/publish.py            (prüfen, signieren, committen, pushen)
                                      python tools/publish.py --no-push  (nur update.json schreiben und committen)

Ablauf: Alle Dateien der Erweiterung (ohne tools/, .git und update.json) werden gehasht; die Liste wird mit dem
privaten Schlüssel signiert (OpenSSL, ECDSA P-256) und als update.json geschrieben. Dann: git commit, Tag v<Version>,
push von Branch und Tag. Die Erweiterungen der Nutzer lesen update.json vom Branch und die Dateien aus dem Tag.

Der private Schlüssel liegt in %USERPROFILE%\\.ooona-cr-makros\\signing-key.pem und gehört NIE ins Repository.
Ohne ihn kann niemand ein Update ausliefern, das die Erweiterung annimmt: gut aufbewahren (Backup).
"""
import base64
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KEY = os.path.join(os.path.expanduser('~'), '.ooona-cr-makros', 'signing-key.pem')
SKIP_DIRS = {'tools', '.git', '.github'}
SKIP_FILES = {'update.json'}


def die(msg):
    print('FEHLER: ' + msg)
    sys.exit(1)


def run(*args, check=True, capture=False):
    r = subprocess.run(args, cwd=ROOT, capture_output=capture, text=capture)
    if check and r.returncode:
        die('Befehl fehlgeschlagen: ' + ' '.join(args) + ('\n' + (r.stderr or '') if capture else ''))
    return r


def openssl():
    exe = shutil.which('openssl')
    if not exe:
        git = shutil.which('git')
        if git:   # Git für Windows bringt OpenSSL mit
            for c in (os.path.join(os.path.dirname(os.path.dirname(git)), 'usr', 'bin', 'openssl.exe'),
                      os.path.join(os.path.dirname(os.path.dirname(git)), 'mingw64', 'bin', 'openssl.exe')):
                if os.path.isfile(c):
                    exe = c
                    break
    if not exe:
        die('OpenSSL nicht gefunden (kommt mit Git für Windows).')
    return exe


def der_to_raw(der):
    """ECDSA-Signatur DER (OpenSSL) -> r||s mit je 32 Byte (WebCrypto)."""
    def read_int(b, i):
        if b[i] != 0x02:
            raise ValueError('DER')
        n = b[i + 1]
        return int.from_bytes(b[i + 2:i + 2 + n], 'big'), i + 2 + n
    if der[0] != 0x30:
        raise ValueError('DER')
    i = 3 if der[1] & 0x80 else 2
    r, i = read_int(der, i)
    s, _ = read_int(der, i)
    return r.to_bytes(32, 'big') + s.to_bytes(32, 'big')


def main():
    push = '--no-push' not in sys.argv
    with open(os.path.join(ROOT, 'manifest.json'), encoding='utf-8') as f:
        version = json.load(f)['version']
    if not re.fullmatch(r'\d+(\.\d+){1,3}', version):
        die('Version in manifest.json unlesbar: ' + version)
    with open(os.path.join(ROOT, 'update-config.js'), encoding='utf-8') as f:
        cfg = f.read()
    repo = re.search(r"repo:\s*'([^']*)'", cfg).group(1)
    branch = re.search(r"branch:\s*'([^']*)'", cfg).group(1)
    if repo == 'OWNER/REPO':
        die("In update-config.js ist noch kein Repository eingetragen (repo: 'OWNER/REPO').")
    if not os.path.isfile(KEY):
        die('Signaturschlüssel fehlt: ' + KEY)
    if not os.path.isdir(os.path.join(ROOT, '.git')):
        die('Der Ordner ist noch kein Git-Repository (siehe README, „Updates veröffentlichen“).')
    tag = 'v' + version
    if run('git', 'rev-parse', '-q', '--verify', 'refs/tags/' + tag, check=False, capture=True).returncode == 0:
        die(f'Tag {tag} gibt es schon: zuerst die Version in manifest.json erhöhen.')

    # Git soll die Bytes unverändert speichern (keine CRLF-Umwandlung), sonst passen die Prüfsummen nicht
    ga = os.path.join(ROOT, '.gitattributes')
    if not os.path.isfile(ga) or '* -text' not in open(ga, encoding='utf-8').read():
        with open(ga, 'a', encoding='utf-8', newline='\n') as f:
            f.write('* -text\n')
        run('git', 'add', '--renormalize', '.')

    files = {}
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = sorted(d for d in dirnames if d not in SKIP_DIRS and not d.startswith('.'))
        for name in sorted(filenames):
            rel = os.path.relpath(os.path.join(dirpath, name), ROOT).replace(os.sep, '/')
            if rel in SKIP_FILES or name.startswith('.'):
                continue
            if not re.fullmatch(r'[A-Za-z0-9_\-.]+(/[A-Za-z0-9_\-.]+)*', rel):
                die('Dateiname mit Sonderzeichen (bitte umbenennen): ' + rel)
            with open(os.path.join(dirpath, name), 'rb') as f:
                files[rel] = hashlib.sha256(f.read()).hexdigest()

    text = f'CRMAKROS1|{version}|{tag}|' + '\n'.join(f'{p}:{files[p]}' for p in sorted(files))
    r = subprocess.run([openssl(), 'dgst', '-sha256', '-sign', KEY], input=text.encode('utf-8'), capture_output=True)
    if r.returncode:
        die('Signieren fehlgeschlagen: ' + r.stderr.decode(errors='replace'))
    sig = base64.b64encode(der_to_raw(r.stdout)).decode()
    with open(os.path.join(ROOT, 'update.json'), 'w', encoding='utf-8', newline='\n') as f:
        json.dump({'version': version, 'ref': tag, 'files': files, 'sig': sig}, f, indent=1)
        f.write('\n')
    print(f'update.json für {version} geschrieben ({len(files)} Dateien).')

    run('git', 'add', '-A')
    if run('git', 'diff', '--cached', '--quiet', check=False).returncode:
        run('git', 'commit', '-q', '-m', 'Version ' + version)
    # was im Tag liegt, muss genau das Signierte sein
    for p, h in files.items():
        blob = subprocess.run(['git', 'show', 'HEAD:' + p], cwd=ROOT, capture_output=True).stdout
        if hashlib.sha256(blob).hexdigest() != h:
            die(f'{p}: der Commit weicht von der Datei ab (Zeilenenden?). Nichts getaggt oder gepusht.')
    run('git', 'tag', tag)
    print(f'Commit und Tag {tag} angelegt.')
    if push:
        run('git', 'push', '-q', 'origin', 'HEAD:' + branch)
        run('git', 'push', '-q', 'origin', tag)
        print(f'Auf GitHub veröffentlicht: https://github.com/{repo} – die Erweiterungen melden das Update innerhalb einer Stunde.')
    else:
        print('Nicht gepusht (--no-push). Zum Veröffentlichen: git push origin HEAD:' + branch + ' && git push origin ' + tag)


if __name__ == '__main__':
    main()
