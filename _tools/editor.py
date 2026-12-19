"""Run after bundle exec jekyll build. Writes require --publish."""
import base64
import datetime
import json
import re
import subprocess
import shutil
import sys
import tempfile
import uuid
from http.server import SimpleHTTPRequestHandler, HTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REPO = 'ocube31/ocube31.github.io'
HOST = '127.0.0.1:47943'


def render(data, key):
    if 'css' in data:
        layout = data.get('layout', {})
        for mode, entries in layout.items():
            if mode not in ('small','large'):
                raise ValueError()
            for name, values in entries.items():
                if name not in ('archive-title','category-menu','archive-calendar') and not re.fullmatch(
                        r'/[a-zA-Z0-9_./%~-]{1,500}', name):
                    raise ValueError()
                x,y,scale = values
                if not all(type(v) in (int,float) for v in values) or not (
                        -80 <= x <= 80 and -500 <= y <= 500 and 60 <= scale <= 130):
                    raise ValueError()
        files = {'_data/owner_layout.json': (json.dumps(layout,indent=2)+'\n').encode()}
        css = data['css']
        if css is None:
            return files
        pattern = (r'\.post-card-title \{ color: #[a-f0-9]{6}; font-size: '
                   r'(?:1[2-9]|[23][0-9]|40)px; \}\n\.post-grid \{ gap: '
                   r'(?:[0-9]|[1-5][0-9]|6[0-4])px; \}')
        if css != '' and not re.fullmatch(pattern, css):
            raise ValueError()
        files['assets/owner.css'] = (css+'\n').encode()
        return files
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
        super().__init__(*args,directory=str(ROOT/'_admin_site'))

    def do_GET(self):
        if self.headers.get('Host') != HOST:
            return self.send_error(403)
        super().do_GET()

    def end_headers(self):
        if '--publish' in sys.argv: self.send_header('X-Frame-Options','DENY')
        self.send_header('Cache-Control','no-store')
        super().end_headers()

    def do_POST(self):
        if (sys.argv[1:] != ['--publish'] or self.path != '/publish'
                or self.headers.get('Host') != HOST
                or self.headers.get('Origin') != 'http://'+HOST
                or self.headers.get('X-Owner-Editor') != 'publish'
                or self.headers.get('Sec-Fetch-Site','same-origin') != 'same-origin'
                or self.headers.get('Content-Type') != 'application/json'):
            return self.send_error(403)
        try:
            length = int(self.headers['Content-Length'])
            if not 0 < length <= 24000000:
                return self.send_error(413)
            data = json.loads(self.rfile.read(length))
            files = render(data, 'preview')
            print('발행 요청', ascii(data.get('title','design')), len(files), 'files')
            if input('공개 브랜치와 PR을 만들려면 PUBLISH 입력 > ') != 'PUBLISH':
                return self.send_error(403)
            result = publish(data)
        except Exception:
            return self.send_error(400)
        self.send_response(200)
        self.end_headers()
        self.wfile.write(result.encode())


if __name__ == '__main__':
    # Build from a private copy so Pages never sees the editor routes.
    with tempfile.TemporaryDirectory() as folder:
        source = Path(folder)/'source'
        shutil.copytree(ROOT,source,ignore=shutil.ignore_patterns(
            '.git','_site','_admin_site','.jekyll-cache','vendor','_tools'))
        shutil.copytree(ROOT/'_tools/admin',source,dirs_exist_ok=True)
        config = source/'_config.yml'
        with config.open('a') as f:
            f.write('\nlocal_editor: true\n')
        subprocess.run(['bundle','exec','jekyll','build','--source',str(source),
                        '--destination',str(ROOT/'_admin_site')],cwd=ROOT,check=True)
    HTTPServer(('127.0.0.1',47943),Editor).serve_forever()
