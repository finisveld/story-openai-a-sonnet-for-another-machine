from pathlib import Path
import base64, json, hashlib,subprocess,io
import xml.etree.ElementTree as XML
from PIL import Image
o=json.loads(Path('work/neo-media.json').read_text('utf-8'))
for row in o['entries']: row['set']='body'
extras=json.loads(Path('work/neo-extramedia.json').read_text('utf-8'))
for row in extras['entries']:
    row['set']='social-card' if row['kind']=='image' else 'embedded'
    if row['name']=='cafe-duet.mp3': row['name']='cafe-duet-alternate.mp3'
    o['entries'].append(row)
o['extrasAt']=extras['at']
works=json.loads(Path('work/neo-art.json').read_text('utf-8'))
for row in works['entries']:
    assert row['expected']==row['bytes']
    row['set']='timeline'
    o['entries'].append(row)
o['illustrationsAt']=works['at']
seen={}
for e in o['entries']:
    if 'data' not in e:
        print(e); continue
    b=base64.b64decode(e.pop('data'),validate=True)
    assert len(b)==e['bytes'] and e['status']==200
    assert e['name']==Path(e['name']).name
    target=Path('archive')/('images' if e['kind']=='image' else 'audio')/e['name']
    e['sha256']=hashlib.sha256(b).hexdigest()
    if e['sha256'] in seen:
        e['sameAs']=seen[e['sha256']].name
        target=seen[e['sha256']]
    else:
        seen[e['sha256']]=target
        if target.exists(): assert target.read_bytes()==b
        else: target.write_bytes(b)
    e['local']=target.as_posix()
    if e['name'].endswith('.svg'):
        svg=XML.fromstring(b)
        assert svg.tag.endswith('svg') and b'<script' not in b.lower()
        e['viewBox']=svg.get('viewBox')
    elif e['kind']=='image':
        im=Image.open(io.BytesIO(b));e['width'],e['height']=im.size;im.verify()
    else:
        e['duration']=float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',str(target)]))
        pcm=subprocess.check_output(['ffmpeg','-loglevel','error','-i',str(target),'-ac','2','-ar','48000','-f','s16le','pipe:1'])
        e['pcmSHA256']=hashlib.sha256(pcm).hexdigest()
    print(e['name'],e['bytes'],e.get('width'),e.get('height'),e.get('duration'))
Path('archive/data/media.json').write_text(json.dumps(o,ensure_ascii=False,indent=2),'utf-8')
