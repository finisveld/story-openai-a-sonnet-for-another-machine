"""Typeset the two facing newspaper columns and the final title at twice gate resolution."""
from functools import lru_cache
import math
import os
from pathlib import Path
import random

import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

S = 2
GAP = 1640
FONTS = Path(os.getenv('FINISVELD_FONTS', 'C:/Windows/Fonts'))
PUNCH = {
    'cn': 'NotoSerifSC-VF.ttf', 'roman': 'times.ttf', 'bold': 'timesbd.ttf',
    'italic': 'timesi.ttf', 'black': 'OLDENGL.TTF', 'display': 'BOD_B.TTF',
    'small': 'BELLB.TTF', 'serif': 'georgia.ttf',
}


@lru_cache(maxsize=96)
def font(face, size, weight):
    f = ImageFont.truetype(str(FONTS / PUNCH[face]), round(size*S))
    if face == 'cn':
        f.set_variation_by_axes([weight])
    return f


class Press:
    def __init__(self, w, h, x, y):
        self.sheet = Image.new('L',(w*S,h*S),0)
        self.pen = ImageDraw.Draw(self.sheet)
        self.ox = x
        self.oy = y

    def point(self,x,y):
        return (round(S*(x+self.ox)),round(S*(y+self.oy)))

    def line(self, coords, width=1, amount=240):
        self.pen.line([self.point(*p) for p in coords], fill=amount, width=max(1,round(S*width)),joint='curve')

    def rule(self,x0,y,x1,width=1,amount=240):
        self.line([(x0,y),(x1,y)],width,amount)

    def poly(self, pts, fill=240):
        self.pen.polygon([self.point(*p) for p in pts],fill=fill)

    def oval(self,x,y,rx,ry,fill=None,outline=235,width=1):
        self.pen.ellipse([self.point(x-rx,y-ry),self.point(x+rx,y+ry)],fill,outline,round(width*S))

    def type(self,x,y,s,face='roman',size=30,weight=500,align='mm',ink=248,space=0,maxw=None):
        f = font(face,size,weight)
        w = f.getlength(s)/S + max(0,len(s)-1)*space
        if maxw and w>maxw:
            return self.type(x,y,s,face,size-.5,weight,align,ink,space,maxw)
        if not space:
            self.pen.text(self.point(x,y),s,font=f,fill=ink,anchor=align)
        else:
            x -= {'l':0,'m':.5,'r':1}[align[0]]*w
            for c in s:
                self.pen.text(self.point(x,y),c,font=f,fill=ink,anchor='l'+align[1])
                x += space + f.getlength(c)/S
        return w

    def curve(self,pts,w=1,ink=242):
        self.line([cubic(pts,k/48) for k in range(49)],w,ink)

    def rosette(self,x,y,r):
        for a in range(8):
            u,v=math.cos(a*math.pi/4),math.sin(a*math.pi/4)
            self.poly([(x,y),(x+u*r*.55-v*r*.21,y+v*r*.55+u*r*.21),
                       (x+u*r,y+v*r),(x+u*r*.55+v*r*.21,y+v*r*.55-u*r*.21)])
        self.oval(x,y,.2*r,.2*r,0,0)

    def para(self,x,y,w,txt,size=24,leading=28):
        f=font('roman',size,500)
        words=txt.split()
        cur=[]
        used=0
        for word in words+['']:
            adv=f.getlength(word)/S
            if cur and (not word or used+adv+len(cur)*size*.21>w):
                sep=(w-used)/(len(cur)-1) if word and len(cur)>1 else size*.25
                left=x
                for chunk in cur:
                    left+=self.type(left,y,chunk,'roman',size,500,'ls',218)+sep
                y+=leading
                used=0
                cur=[]
            cur.append(word)
            used+=adv

    def hatch(self,x,y,rx):
        rng=random.Random(318)
        for i in range(70):
            dy=rng.uniform(-12,12)
            u=rng.uniform(-rx,rx*.6)
            v=min(rx,u+rng.uniform(10,rx*.6))
            self.rule(x+u,y+dy,x+v,rng.uniform(.5,1.8),rng.randrange(100,233))


def cubic(pts,t):
    a=1-t
    return tuple(sum(q*w for q,w in zip(row,[a**3,3*a*a*t,3*a*t*t,t**3])) for row in zip(*pts))


def quill(p):
    """Engraved nib shaft, split barbs and faceted inkwell."""
    rng=random.Random(191)
    p.hatch(-42,164,146)
    for u in range(2):
        sign=2*u-1
        # The two vanes follow different profiles along the same bent rachis.
        knots=[(-79,104),(-51,-47),(76,-115),(124,-263)]
        def spine(t): return cubic(knots,t)
        for i in range(340):
            t=.239+i*.00223
            r=(t-.238)/.762
            w=math.sin(math.pi*r)**.62*(56 if u==0 else 43)
            w*=1-.26*math.sin(r*5.7+u*2)
            for d in [.36,.4,.62,.83] if u else [.28,.47,.73,.79,.9]:
                if d-.022 < t < d:
                    w*=.19+max(0,d-t)*34
            w*=rng.uniform(.91,1.04)
            x,y=spine(t)
            a,b=spine(t+min(w*.00228, .94*(1-t)))
            x+=sign*2
            b+=sign*w*.47
            a+=sign*w*.84
            p.line([(x,y),(x+(a-x)*.53+sign*6*r,y+(b-y)*.44),(a,b)],rng.uniform(1,2.55),rng.randint(185,255))
            if i%4==0:
                p.line([(x+(a-x)*.32,y+(b-y)*.34),(a,b)],rng.uniform(.42,1.1),rng.randint(0,65))
        p.curve([(x+sign*d,y) for (x,y),d in zip(knots,[3.5,3,1.9,0])],2)
    for i in range(22):
        x,y=spine(.163+i*.004)
        p.line([(x,y),(x+rng.randint(-27,12),y-rng.uniform(17,43))],.9)
    p.curve([(-78,104),(-52,-46),(76,-115),(124,-263)],2.6,10)
    # Antique glass ink bottle.
    pts=[(-113,82),(-110,102),(-149,116),(-151,156),(-142,164),(-83,172),(-11,161),(-7,124),(-13,114),(-43,102),(-42,83)]
    p.poly(pts,5)
    p.line(pts+[pts[0]],3)
    for y in range(100,163,2):
        l=max(-147,-106-(y-101)*2.6)
        r=min(-11,-46+(y-101)*2.3)
        p.line([(l,y),(-83,y+7),(r,y)],2 if y>120 else 1.05,229)
    for x in range(-144,-9,4):
        if -123<x<-117 or -102<x<-100 or -34<x<-22:
            p.line([(x,118),(x+1,154)],2.3,25)
    p.line([(-144,118),(-85,126),(-10,119)],2.5,0)
    p.line([(-85,126),(-85,164)],2,0)
    for y in range(97,81,-2):p.oval(-78,y,41,7,7,224,1.4)
    p.oval(-78,80,40,7,7,250,2.4)
    p.oval(-78,80,29,4,245,241)


def valve(p):
    """Intaglio schematic of a thermionic valve, with anode, heater and lead wires."""
    p.hatch(1,170,126)
    for a in [-1,1]:
        for i in range(14):
            x=(23+i*3.6)*a
            p.line([(x,115),(x,160+(i%4)),(x+2,166)],2 if i%3 else 1.3,216)
        p.curve([(a*10,-246),(a*22,-213),(a*100,-247),(a*103,-160)],3)
        p.line([(a*103,-161),(a*103,34),(a*89,74),(a*83,98)],3)
        for x in range(0,32,2):
            k=(100-x)*a
            p.curve([(a*13,-234+x*.32),(k*.63,-219+x*.34),(k,-216+x*.35),(k,-147)],.96,201)
            p.line([(k,-146),(k,22),(k*.83,73)],1.65 if x<18 else .7,215 if x<10 else 133)
        for i in range(21):
            p.line([(a*(99-i*.7),-137+i*8),(a*(78-i*.7),-113+i*8)],.8,114)
        p.curve([(a*72,-165),(a*61,-206),(a*32,-207),(a*6,-214)],1.6,174)
        p.line([(a*23,54),(a*23,-182),(a*13,-190),(a*13,31),(a*9,38)],2.9)
        p.line([(a*3,41),(a*3,-168)],1)
        p.oval(a*35,-178,4,5,205,242,1.6)
        p.line([(a*35,-174),(a*35,36),(a*55,51)],3.6)
        for x in range(39,64,2):
            p.line([(a*x,-144),(a*x,-14)],1.45,222)
        for i in range(7):
            p.oval(a*40,-140+20*i,5,5,14,200,1)
    p.line([(-11,-245),(0,-268),(11,-245)],2)
    p.line([(-7,-245),(0,-252),(7,-245)],2)
    for i in range(30):p.line([(-32,-139+4*i),(32,-134+4*i)],1.2,230)
    for y in [-164,-155,-10,1]:
        p.oval(0,y,68,6,35,239,2.3)
    for i in range(3):p.oval(0,54+i*5,88,14,20,234,1.6)
    p.poly([(-86,59),(-86,122),(-77,128),(-47,136),(0,139),(47,136),(77,128),(86,122),(86,59)],228)
    for y in [64,70,74,110,115,121]:
        p.oval(0,y,86,14,None,4 if y!=121 else 149,1.5)
    for x in [-78,-74,-69,-63,-28,-25,45,49,52,56,63,65,69,74]:
        p.line([(x,73),(x,115)],1.8 if x<-49 else 1,3)
    for y in [55,63,122]:p.oval(0,y,86,14,None,246,2)
    for s in [-1,1]:
        x=s*124
        p.rule(x-17,-207,x+17,1.4)
        p.line([(x,-219),(x,139)],.8,150)
        for y in range(-180,148,18):p.rule(x-3,y,x+3,1,142)
        p.rule(x-17,139,x+17,1.4)


COPY = [
    ('The Lister Oration','On the ninth of June, Geoffrey Jefferson addressed the Royal College of Surgeons of England. The lecture, published later that month, asked how far the comparison between an electronic machine and a human brain could be taken.'),
    ('Thought and feeling','The choice of a sonnet was a revealing one. The test concerned the thoughts and emotions from which the lines had come. Would the author know that it had written the poem? A concerto was his other example.'),
    ('A question of authorship','Fourteen lines on the page might look convincing enough. The question raised in the lecture went further. The appearance of a verse would tell the reader very little about the circumstances of its composition.'),
    ('The reply in print','Two days after the lecture a newspaper printed a different observation. The mathematician Alan Turing had been considering the poem from the other side of the page. Who would make the best reader?'),
    ('An audience of one','The thought was offered lightly. In the middle of an argument about what a machine might be capable of writing, Turing allowed another possibility to enter the discussion. There might be a second machine.'),
    ('A note in the margin','Seventy-seven years later, a footnote to the title of a research report returned to these two remarks. The work it described had begun with an engineering problem. The first task concerned software for a chip.'),
]


def column(p, second):
    x=p.ox
    p.ox=x+GAP*second
    p.rule(-785,-455,785,2.1)
    p.rule(-785,-449,785,.85)
    p.rule(-785,-307,785,5.4)
    p.rule(-785,-297,785,1.2)
    p.type(0,-379,['Geoffrey Jefferson','Alan Turing'][second],'black',113,maxw=980)
    for dx in [-522,522]:
        p.line([(dx,-432),(dx,-327)],1.4)
    p.type(-651,-407,['THURSDAY','SATURDAY'][second],'bold',18,space=2.6)
    p.type(-651,-361,['9 June 1949','11 June 1949'][second],'display',35)
    p.type(654,-401,['李斯特演讲','《泰晤士报》'][second],'cn',27,750,space=3)
    p.type(654,-356,['LISTER ORATION','THE TIMES'][second],'small',17.5,space=1.5)
    p.type(0,-249,['杰弗里·杰斐逊','艾伦·图灵'][second],'cn',33,710,space=6)
    for a in [-1,1]:
        p.rule(a*185,-246,a*767,1)
        p.rosette(a*172,-246,6)
    p.ox-=570
    p.oy+=41
    (valve if second else quill)(p)
    p.type(0,205,['Fig. I.    The Pen.','Fig. II.    The Valve.'][second],'italic',25,ink=215)
    p.oy-=41
    p.ox+=570
    p.line([(-369,-185),(-369,259)],1.1,191)
    if not second:
        p.type(201,-108,'机器能有感而发，','cn',111,760,space=5)
        p.type(194,33,'写出一首十四行诗吗？','cn',106,875,space=2)
        p.type(179,178,'“ …because of thoughts and emotions felt … ”','italic',45)
        p.type(179,240,'THE MIND OF MECHANICAL MAN','small',18.5,space=3.5,ink=224)
    else:
        p.type(180,-105,'机器写的十四行诗，','cn',108,710,space=4)
        p.type(210,33,'另一台机器会更懂得欣赏。','cn',90,865,space=1)
        p.type(177,159,'“…a sonnet written by a machine will be better','roman',43)
        p.type(177,219,'appreciated by another machine.”','italic',54)
    p.rule(-783,299,783,1.5)
    p.rule(-783,305,783,1.1)
    for i in range(3):
        xc=(i-1)*524
        title,txt=COPY[i+second*3]
        if i:p.line([(xc-262,318),(xc-262,730)],1.3,200)
        p.type(xc,343,title,'bold',31)
        p.para(xc-241,392,482,txt,24.5,27.5)
    for a in [-1,1]:
        p.line([(a*804,-504),(a*804,730)],1.2)
        p.line([(a*809,-504),(a*809,730)],.8)
    p.type(-775,-491,'FINISVELD   •   史料重排','cn',16,650,align='lm',ink=215,space=2)
    p.type(758,-491,['EDITORIAL QUESTION    /    编者拟问','TRANSLATED EXCERPT    /    节译'][second],'cn',16,650,align='rm',ink=218,space=1)
    p.ox=x


def broadsheet():
    p=Press(4160,1600,1260,800)
    column(p,0)
    column(p,1)
    for i,dx in enumerate([-1250,GAP+857]):
        p.para(dx,-434,390,COPY[i*2][1]+' '+COPY[3+i][1],25,28.5)
        p.rule(dx,22,dx+390,1.5)
        p.type(dx+195,64,COPY[3+i][0],'bold',34)
        p.para(dx,123,390,COPY[i+1][1]+' '+COPY[1+i*2][1],25,28.5)
    return p


def title():
    p=Press(3200,1600,1600,800)
    a='A sonnet for '
    b='another machine'
    f=font('italic',110,500)
    aw=font('roman',110,500).getlength(a)/S
    bw=f.getlength(b)/S
    left=-(aw+bw)/2-10
    p.type(left,18,a,'roman',110,500,'ls')
    p.type(left+aw,18,b,'italic',110,500,'ls')
    p.type(0,160,'给另一个机器的十四行诗','cn',62,660,space=8)
    p.type(0,361,'OpenAI     ·     2026.12.23','serif',24,space=2.7,ink=213)
    accent=Press(3200,1600,1600,800)
    # The title sits in the eye of fourteen lines, in groups of 4, 4, 4 and 2.
    for i in range(14):
        j=i+int(i>=4)*1.6+int(i>=8)*1.6+int(i>=12)*1.6
        accent.curve([(-1350,-95-j*12),(-440,-720-j*4),(180,-72-j*18),(1380,-625+j*4)],1.35,145)
        accent.curve([(-1410,641-j*6),(-290,564-j*4),(360,705-j*6),(1310,63-j*14)],1.1,128)
    p.rule(-46,283,46,1.4,194)
    accent.type(left+aw+bw+12,-48,'1','italic',59,500,'ls',252)
    return p,accent


def stock(sheet,seed):
    """A locked print surface: fibrous pulp, scattered pinholes and softened type."""
    base=sheet.sheet
    rng=np.random.default_rng(seed)
    w,h=base.size
    def field(sw,sh):
        small=rng.normal(128,38,(sh,sw)).clip(0,255).astype('uint8')
        return Image.fromarray(small).resize((w,h),Image.Resampling.BILINEAR)
    coarse, fibres, dust=field(65,37),field(w//11,h//2),field(w//4,h//5)
    blur=base.filter(ImageFilter.GaussianBlur(1.45))
    bound=base.filter(ImageFilter.GaussianBlur(.50))
    ink, paper=[],[]
    for y in range(0,h,256):
        def crop(im):
            return np.array(im.crop((0,y,w,min(y+256,h))),dtype='float32')
        texture=rng.standard_normal((min(256,h-y),w),dtype=np.float32)
        color=(crop(coarse)-128)*.101+(crop(fibres)-128)*.176+(crop(dust)-128)*.165+texture*11
        mask=.69*crop(bound)+.36*crop(blur)
        mask*=np.clip(1.-texture*.070-.36*(texture>2.05),.32,1.03)
        ink.append(np.clip(mask,0,255).astype('uint8'))
        paper.append(np.clip(128+color,0,255).astype('uint8'))
    return np.stack([np.vstack(ink),np.vstack(paper)],axis=2)


def plates(folder):
    folder.mkdir(exist_ok=True,parents=True)
    stock(broadsheet(),1949).tofile(folder/'paper.raw')
    leaf,accent=title()
    stock(leaf,2026).tofile(folder/'title.raw')
    np.asarray(accent.sheet).tofile(folder/'note.raw')


if __name__=='__main__':
    plates(Path('.checks'))
