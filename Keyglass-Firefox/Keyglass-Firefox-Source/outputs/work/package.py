from pathlib import Path
import json,zipfile
root=Path('outputs')
chromium=root/'Keyglass'
manifest=json.loads((chromium/'manifest.json').read_text(encoding='utf-8'))
manifest.pop('minimum_chrome_version')
manifest['permissions']=['storage','webNavigation','webRequest','webRequestBlocking']
manifest['background']={'scripts':['core.js','background.js']}
manifest['browser_specific_settings']={'gecko':{'id':'keyglass@local.invalid','strict_min_version':'153.0','data_collection_permissions':{'required':['none']}}}
with zipfile.ZipFile(root/'Keyglass-Firefox.zip','w',zipfile.ZIP_DEFLATED) as fx, zipfile.ZipFile(root/'Keyglass-Chromium.zip','w',zipfile.ZIP_DEFLATED) as cr:
    for f in sorted(chromium.iterdir()):
        if not f.is_file():continue
        cr.write(f,'Keyglass/'+f.name)
        if f.name=='manifest.json':fx.writestr(f.name,json.dumps(manifest,indent=2))
        elif f.name=='background.js':fx.write('work/firefox-background.js',f.name)
        elif f.suffix=='.js':
            body=f.read_text(encoding='utf-8').replace('globalThis.chrome?', 'globalThis.browser?').replace('chrome.', 'browser.')
            fx.writestr(f.name,body)
        else:fx.write(f,f.name)

