"""Cache the public reading playlist selected in the official player. Run in research/."""
from concurrent.futures import ThreadPoolExecutor, as_completed
import hashlib
import json
from pathlib import Path
import re
import subprocess
import threading
import time
import requests

ROOT = Path('archive')
CLIPS = ROOT / 'audio' / 'reading'
CLIPS.mkdir(parents=True, exist_ok=True)
tracks = json.loads((ROOT / 'data' / 'narration-playlist.json').read_text('utf8'))['files']
unique = list(dict.fromkeys(t['url'] for t in tracks))
local = threading.local()
pattern = re.compile(r'https://cdn-azalea-tts-[a-z0-9]+\.a01\.azurefd\.net/tts-prod/[a-zA-Z0-9]+/cedar/[0-9a-f]{32}\.mp3')

def cache(pair):
    n, url = pair
    if not pattern.fullmatch(url):
        raise ValueError('Playlist points outside the selected public narration')
    dest = CLIPS / f'part-{n:03d}.mp3'
    if not hasattr(local, 'http'):
        local.http = requests.Session()
    for trial in range(3):
        try:
            if dest.is_file():
                blob = dest.read_bytes()
            else:
                resp = local.http.get(url, timeout=(7, 30), allow_redirects=False)
                if resp.status_code in (401,403,404):
                    return n,None,f'HTTP {resp.status_code}'
                resp.raise_for_status()
                if resp.status_code != 200:
                    return n,None,f'HTTP {resp.status_code}'
                blob = resp.content
            if len(blob) < 400 or (not blob.startswith(b'ID3') and not(blob[0] == 255 and blob[1] & 224 == 224)):
                raise ValueError('Unexpected audio payload')
            if not dest.is_file():
                dest.write_bytes(blob)
            return n,{'file':dest.name,'sha256':hashlib.sha256(blob).hexdigest(),'bytes':len(blob)},None
        except (ValueError, requests.RequestException) as ex:
            if trial == 2:
                return n,None,str(ex)[:150]
            time.sleep(2**(trial+1))

def main():
    head=cache((0,unique[0]))
    if head[2]:
        raise RuntimeError(head[2])
    print('First segment verified.', flush=True)
    receipts={}
    missed=[]
    with ThreadPoolExecutor(max_workers=3) as workers:
        jobs=[workers.submit(cache,p) for p in enumerate(unique)]
        for done,job in enumerate(as_completed(jobs),1):
            n,meta,error=job.result()
            if error:
                missed.append((n,error))
            else:
                receipts[unique[n]]=meta
            if done%40==0 or done==len(jobs):
                print('Downloaded',len(receipts),'of',len(unique),'errors',len(missed),flush=True)
                (Path('work')/'narration-progress.json').write_text(json.dumps({'done':len(receipts),'errors':missed},indent=2))
    if missed:
        raise RuntimeError(str(missed[:3]))
    listing=[receipts[t['url']]|{'seq':t['i'],'duration':t['duration']} for t in tracks]
    (ROOT/'data'/'narration-local.json').write_text(json.dumps(listing,indent=2))
    lines=['ffconcat version 1.0']+["file '"+item['file']+"'" for item in listing]
    (CLIPS/'parts.ffconcat').write_text('\n'.join(lines)+'\n',encoding='ascii')
    subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','concat','-safe','1','-i',str(CLIPS/'parts.ffconcat'),'-map','0:a:0','-c:a','copy','-metadata','title=A sonnet for another machine · concatenated source clips','-metadata','artist=OpenAI · Cedar',str(CLIPS.parent/'report-reading.mp3')],check=True)
    subprocess.run(['ffmpeg','-nostdin','-loglevel','error','-xerror','-i',str(CLIPS.parent/'report-reading.mp3'),'-f','null','-'],check=True)

if __name__=='__main__':
    main()
