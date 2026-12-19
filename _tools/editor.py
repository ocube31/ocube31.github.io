"""Run after bundle exec jekyll build. Writes require --publish."""
import base64
import datetime
import json
import re
import subprocess
import sys
import tempfile
import uuid
from http.server import SimpleHTTPRequestHandler, HTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REPO = 'ocube31/ocube31.github.io'
HOST = '127.0.0.1:47942'


def render(data, key):
    if 'css' in data:
        css = data['css']
        pattern = (r'\.post-card-title \{ color: #[a-f0-9]{6}; font-size: '
                   r'(?:1[2-9]|[23][0-9]|40)px; \}\n\.post-grid \{ gap: '
                   r'(?:[0-9]|[1-5][0-9]|6[0-4])px; \}')
        if css != '' and not re.fullmatch(pattern, css):
            raise ValueError()
        return {'assets/owner.css': (css+'\n').encode()}
    title = data['title'].strip()
    category = data['category']
    if (not title or len(title)>120 or re.search(r'[<>{}\x00-\x1f]', title)
            or category not in ('archive','diary','food')):
        raise ValueError()
    now = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9)))
    header = ['---','layout: post','title: '+json.dumps(title, ensure_ascii=False),
              f'date: {now:%Y-%m-%d %H:%M:%S %z}',f'categories: [{category}]']
    files = {}
    body = []
    for part in data['parts']:
        if isinstance(part, str):
            # Encode punctuation before Liquid and Markdown processing.
            body.append(''.join(c if c.isalnum() or c==' ' else
                                '<br>' if c=='\n' else f'&#{ord(c)};' for c in part))
        else:
            raw = base64.b64decode(part['image'], validate=True)
            if not raw.startswith(b'\xff\xd8\xff') or not raw.endswith(b'\xff\xd9'):
                raise ValueError()
            name = f'assets/img/{key}/{len(files)+1}.jpg'
            if not files:
                header.append('image: /'+name)
            files[name] = raw
            body.append(f'\n\n![](/{name})\n\n')
    if not ''.join(body).strip():
        raise ValueError()
    path = f'_posts/{now:%Y-%m-%d}-{key}.md'
    files[path] = ('\n'.join(header+['---','', ''.join(body),''])).encode()
    return files


def publish(data):
    key = uuid.uuid4().hex[:16]
    files = render(data, key)
    branch = 'editor/'+key
    with tempfile.TemporaryDirectory() as folder:
        def run(*args):
            return subprocess.check_output(args, cwd=folder, text=True).strip()
        run('gh','repo','clone',REPO,'.','--','--depth','1','--branch','main')
        run('git','switch','-c',branch)
        for name, content in files.items():
            path = Path(folder)/name
            if not path.resolve().is_relative_to(Path(folder).resolve()):
                raise ValueError()
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(content)
        run('git','add','--',*files)
        run('git','commit','-m','Update archive via owner editor')
        run('git','-c','credential.helper=','-c','credential.helper=!gh auth git-credential',
            'push','origin',branch)
        return run('gh','pr','create','--repo',REPO,'--base','main','--head',branch,
                   '--title','첫 화면 디자인' if 'css' in data else '새 글 발행',
                   '--body','변경 내용을 확인하고 병합하면 Pages에 반영됩니다.')


class Editor(SimpleHTTPRequestHandler):
    def __init__(self,*args):
        super().__init__(*args,directory=str(ROOT/'_site'))

    def end_headers(self):
        if '--publish' in sys.argv: self.send_header('X-Frame-Options','DENY')
        self.send_header('Cache-Control','no-store')
        super().end_headers()

    def do_POST(self):
        if (sys.argv[1:] != ['--publish'] or self.path != '/publish'
                or self.headers.get('Host') != HOST
                or self.headers.get('Origin') != 'http://'+HOST
                or self.headers.get('Content-Type') != 'application/json'):
            return self.send_error(403)
        try:
            length = int(self.headers['Content-Length'])
            if not 0 < length <= 24000000:
                return self.send_error(413)
            result = publish(json.loads(self.rfile.read(length)))
        except Exception:
            return self.send_error(400)
        self.send_response(200)
        self.end_headers()
        self.wfile.write(result.encode())


if __name__ == '__main__':
    HTTPServer(('127.0.0.1',47942),Editor).serve_forever()
