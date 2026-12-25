"""Rewrites the module list in an entry page, so the browser fetches every file at once instead of level by level.
Run in games/ after adding or removing a module:  python3 tools/preload.py dustfront.html garrison.html"""
import os, re, sys

BARE = {'three': 'shared/vendor/three.module.min.js'}

def walk(path, seen):
    if path in seen: return
    seen.append(path); src = open(path, encoding='utf-8').read()
    for spec in re.findall(r'''(?:^|[;\n}\s])(?:import|export)\s*(?:[\w*${},\s]+?from\s*)?["']([^"']+)["']''', src):
        walk(BARE.get(spec) or os.path.normpath(os.path.join(os.path.dirname(path), spec)), seen)

for page in sys.argv[1:]:
    html = open(page, encoding='utf-8').read(); seen = []; walk(re.search(r'<script type="module" src="\./([^"]+)"', html).group(1), seen)
    block = '<!-- modules: written by tools/preload.py -->\n' + '\n'.join(f'<link rel="modulepreload" href="./{p}">' for p in seen) + '\n<!-- /modules -->'
    if '<!-- modules:' in html: html = re.sub(r'<!-- modules:.*?<!-- /modules -->', lambda m: block, html, flags=re.S)
    else: html = html.replace('</script>\n</head>', '</script>\n' + block + '\n</head>', 1)
    open(page, 'w', encoding='utf-8').write(html); print(page, len(seen), 'modules', sum(os.path.getsize(p) for p in seen) // 1024, 'KB')
