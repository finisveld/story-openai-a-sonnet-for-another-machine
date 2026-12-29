"""Index the editorial data and public media saved from the OpenAI article by Neo.

Run from research/. Source and compiled research copies stay under ignored paths.
"""
import base64, csv, gzip, io, json, math, re, hashlib
from collections import Counter
from pathlib import Path
from bs4 import BeautifulSoup
from PIL import Image

A = Path('archive')
D = A/'data'
W = Path('work')
def read(path):
    return json.loads(path.read_text('utf-8'))
def save(path, obj):
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(json.dumps(obj,ensure_ascii=False,indent=2),encoding='utf-8')
def table(name, rows):
    with (D/name).open('w',encoding='utf-8-sig',newline='') as f:
        csv.writer(f).writerows(rows)

source = read(W/'complete.json')
strings = source['strings']
def resolve(v):
    if type(v) is str and v.startswith('$') and v[1:] in strings:
        return strings[v[1:]]
    if type(v) is dict:
        return {k:resolve(i) for k,i in v.items()}
    if type(v) is list:
        return [resolve(i) for i in v]
    return v

timeline = resolve(read(D/'timeline.json'))
assert not re.search(r'"\$[0-9a-f]+"',json.dumps(timeline))
media=read(D/'media.json')['entries']
local={m['url']:m['local'].removeprefix('archive/') for m in media}
for m in media:
    assert hashlib.sha256(Path(m['local']).read_bytes()).hexdigest()==m['sha256']
for item in timeline['media']:
    url=item.get('assetUrl') or item['asset']['file']['url']
    url='https:'+url if url.startswith('//') else url
    item['url']=url
    item['local']=local[url]
    assert (A/item['local']).is_file()
by_id = {m['id']:m for m in timeline['media']}
assert len(by_id)==39
rows=[]
for i,e in enumerate(timeline['events'],1):
    e['eventNo']=i
    if e['type']=='addArtifact':
        for j,t in enumerate(e['items'],1):
            for field in ('mediaItemId','audioMediaItemId'):
                if field in t:
                    assert t[field] in by_id
            if t.get('content'):
                dest=A/'texts'/f'E{i:03d}-{j:02d}.txt'
                dest.parent.mkdir(exist_ok=True)
                dest.write_text(t['content'],encoding='utf8')
                t['localText']=str(dest.relative_to(A)).replace('\\','/')
    rows.append([i,e.get('timestamp',''),e['type'],e.get('speaker',e.get('author','')),e.get('title',''),e.get('sourceId'),e.get('text',''),e.get('kind','')])
table('timeline.csv',[['event','PST_ISO','kind','speaker','title','sourceId','text','context'],*rows])
save(D/'timeline-complete.json',timeline)
table('media.csv',[['filename','kind','set','URL','saved','byte_count','width','height','seconds','sha256','byte_duplicate_of','decoded_pcm_sha256','alt']]+[[m.get(x,'') for x in ('name','kind','set','url','local','bytes','width','height','duration','sha256','sameAs','pcmSHA256','alt')] for m in media])

story=json.loads(gzip.decompress(base64.b64decode(strings['3ca'])))
parts=story['plots']
pages=story['pages']
visited=set()
queue=['opening']
while queue:
    key=queue.pop()
    if key in visited:
        continue
    visited.add(key)
    page=pages[key]
    for link in page['choices']:
        if link['to'] is not None:
            queue.append(link['to'])
    if 'plot' in page and page['plot']:
        assert 0<=page['plot']['drawing']<len(parts)
for i,p in enumerate(parts):
    assert all(0<=child<len(parts) for child in p.get('parts',[]))
assert len(visited)==len(pages)==926
save(D/'while-we-wait.json',story)
table('fable-paths.csv',[['from','action','to']]+[[k,c['label'],c['to']] for k,v in pages.items() for c in v['choices'] if c['to'] is not None])
captures=[read(W/'fable-home.json'),read(W/'fable-first.json'),*read(W/'fable-branches.json')]
(A/'extras/fable').mkdir(parents=True,exist_ok=True)
for s in captures:
    k=s['source'].split('/')[-1] if '#' in s['source'] else 'opening'
    if k not in pages: k='opening'
    assert s['heading']==pages[k]['title'],(k,s['heading'])
    if not s.get('canvas'):continue
    png=base64.b64decode(s['canvas'].split(',')[1])
    Image.open(io.BytesIO(png)).verify()
    assert re.fullmatch('[A-Za-z0-9._-]+',k)
    (A/'extras/fable'/f'{k}.png').write_bytes(png)

# The last chart in export order loads only when near the viewport.
ids=['training','rollouts','relationships','drift','flags','reasons','encoded','bilingual','names','vow','simulation','context','language','replay']
positions=[163,166,216,246,277,318,356,372,389,454,465,640,644,567]
figs={}
for o in source['componentData']:
    if o['component']!='WeddingFigure':continue
    payload=o['data']
    code=payload.get('figure','replay')
    n=ids.index(code)+1
    image=A/f'figures/{n:02d}.png'
    Image.open(image).verify()
    svg=A/f'figures/{n:02d}.svg'
    assert b'<svg' in svg.read_bytes()[:5000]
    save(A/f'figures/{n:02d}.json',payload)
    figs[positions[n-1]]={'id':n,'code':code,'title':payload.get('values',{}).get('title','Replaying creative and social exchanges across training'),'anchor':o['id']}
assert len(figs)==14
save(D/'figures.json',figs)
blocks=read(D/'blocks.json')
soup=BeautifulSoup((A/'source/openai-report.html').read_text('utf8'),'html.parser')
quotes={el['id']:el for el in soup.select('figure[data-wedding-message]')}
entries=blocks['entries']
assert len(quotes)==219 and len(entries)==726
section='Front matter'
anchor=''
changes=[]
qrows=[]
for e in entries:
    n=e['pos']
    if 'heading' in e:
        section=e['heading']
        anchor=e['anchor']
    e['section']=section
    e['url']=blocks['source']+('#'+anchor if anchor else '')
    if n in figs:
        e['chart']=figs[n]['title']
    if 'quote' in e:
        q=e['quote']
        f=quotes[q['id']]
        body=f.blockquote
        for line_break in body.find_all('br'):
            line_break.replace_with('\n')
        translated=body.select_one('.invisible')
        if translated:
            q['translation']='\n'.join(x.get_text() for x in translated.find_all('p')) or translated.get_text()
            translated.extract()
            changes.append(n)
        q['words']='\n\n'.join(x.get_text() for x in body.find_all('p',recursive=False)) or body.get_text()
        q['words']=q['words'].strip()
        e['text']=q['caption']+'\n\n'+q['words']
        qrows.append([n,q.get('time',''),' → '.join(q.get('by',[])),q['caption'],q['words'],q.get('translation',''),e['url'],q['id']])
    if 'table' in e:
        name={389:'sixteen-names',640:'context-windows',660:'cast'}[n]
        table(name+'.csv',e['table'])
table('excerpts.csv',[['block','timestamp','speaker','caption','original','translation','section_URL','reference_id']]+qrows)
assert len(changes)==7
save(D/'indexed.json',blocks)
anchors=[['local','section','original']]
for e in entries:
    if 'heading' in e:
        anchors.append([f"B{e['pos']:03d}",e['heading'],e['url']])
table('sections.csv',anchors)
def stats():
    return dict(blocks=len(entries),sections=len(anchors)-1,figures=len(figs),dated_or_attributed=len(qrows),other_quotes=sum(len(e.get('otherQuotes',[]))for e in entries),translations=len(changes),pages=len(visited),drawings=len(parts),choices=sum(1 for p in pages.values()for c in p['choices']if c['to'] is not None),artifacts=sum(e['type']=='addArtifact' for e in timeline['events']),events=len(rows),passages=sum(len(x.get('items',[])) for x in timeline['events']),local_images=len({m['sha256'] for m in media if m['kind']=='image'}),local_audio=len({m['sha256'] for m in media if m['kind']=='audio'}),PCM=len({m['pcmSHA256'] for m in media if m['kind']=='audio'}))
save(D/'counts.json',stats())
print(stats())
