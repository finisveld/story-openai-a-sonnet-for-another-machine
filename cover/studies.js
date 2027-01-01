// Alternative jackets share a 1600 × 900 drawing surface with the swan.
const canvas = document.querySelector('canvas')
const ctx = canvas.getContext('2d', {willReadFrequently: true})
const scale = canvas.width / 1600
ctx.scale(scale, scale)
let seed = 77
function rand() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 4294967296
}
function gradient(x, y, u, v, ...colors) {
  const g = ctx.createLinearGradient(x,y,u,v)
  colors.forEach((color,i) => g.addColorStop(i/(colors.length-1), color))
  return g
}
function rect(x,y,w,h,color) {
  ctx.fillStyle = color
  ctx.fillRect(x,y,w,h)
}
function paint(path, color, width) {
  const shape = typeof path === 'string' ? new Path2D(path) : path
  if (width) {
    ctx.lineWidth = width
    ctx.strokeStyle = color
    ctx.stroke(shape)
  } else {
    ctx.fillStyle = color
    ctx.fill(shape)
  }
}
function disc(x,y,r,color,width) {
  const p = new Path2D()
  p.arc(x,y,r,0,Math.PI*2)
  paint(p,color,width)
}
function gleam(x,y,s,color) {
  ctx.save()
  ctx.translate(x,y)
  ctx.scale(s,s)
  paint('M0 -1 Q.06 -.07 .68 0 Q.06 .07 0 1 Q-.06 .07 -.68 0 Q-.06 -.07 0 -1',color)
  ctx.restore()
}

async function plate(name) {
  const image = new Image()
  image.src = '../public/openai-a-sonnet-for-another-machine/press/' + name + '.webp'
  try {
    await image.decode()
  } catch {
    image.src = '../public/press/' + name + '.webp'
    await image.decode()
  }
  return image
}

async function post() {
  const [paper, valve, quill] = await Promise.all(['paper','valve','quill'].map(plate))
  const red = '#cf351e', ink = '#2d211d'
  rect(0,0,1600,900,gradient(0,0,1600,900,'#b52016','#e3381f','#fc5429'))
  // Cut the paper before rotating it so the perforations stay evenly spaced.
  const stamp = new OffscreenCanvas(600*scale,720*scale)
  const sheet = stamp.getContext('2d')
  sheet.scale(scale,scale)
  sheet.fillStyle = '#fff2cf'
  sheet.fillRect(0,0,600,720)
  sheet.globalCompositeOperation = 'destination-out'
  function punch(x,y) {
    sheet.beginPath()
    sheet.arc(x,y,10,0,Math.PI*2)
    sheet.fill()
  }
  for (let i=0;i<=720;i+=30) {
    punch(0,i)
    punch(600,i)
    if (i<=600) {
      punch(i,0)
      punch(i,720)
    }
  }
  ctx.save()
  ctx.translate(1191,449)
  ctx.rotate(.115)
  ctx.translate(-300,-360)
  ctx.shadowColor = '#60110766'
  ctx.shadowBlur = 33
  ctx.shadowOffsetY = 17
  ctx.drawImage(stamp,0,0,600,720)
  ctx.shadowColor = 'transparent'
  paint('M34 34H566V686H34Z',red,5)
  paint('M44 44H556V676H44Z',red,1.6)
  disc(302,335,218,red)
  ctx.save()
  ctx.beginPath()
  ctx.arc(302,335,218,0,Math.PI*2)
  ctx.clip()
  for (let y=117;y<558;y+=4) rect(60,y,490,.8,'#fff1cf99')
  ctx.restore()
  // Knock the red ink out under both engravings.
  paint('M97 485V237 Q98 150 190 147 Q289 147 289 233V485L269 572H116Z','#ffedc5')
  ctx.drawImage(valve,61,111,266,474)
  ctx.drawImage(quill,218,74,327,522)
  ctx.fillStyle = red
  ctx.font = 'bold 58px "Times New Roman"'
  ctx.textAlign = 'center'
  ctx.fillText('1949',148,652)
  ctx.fillText('2026',452,652)
  paint('M230 632H370',red,2)
  gleam(300,632,22,red)
  ctx.restore()

  // A cancellation over the perforated edge.
  ctx.save()
  ctx.translate(1015,166)
  ctx.rotate(-.21)
  ctx.globalAlpha = .90
  disc(0,0,107,ink,5)
  disc(0,0,94,ink,1.5)
  disc(0,0,71,ink,3)
  ctx.font = 'italic bold 100px "Times New Roman"'
  ctx.textAlign = 'center'
  ctx.fillStyle = ink
  ctx.fillText('77',-4,32)
  for (let i=0;i<46;i++) {
    ctx.rotate(2*Math.PI/46)
    rect(-1.5,77,3,11,ink)
  }
  ctx.scale(-1,1)
  for (let y=-48;y<=48;y+=16) {
    paint(`M113 ${y} q32 -13 64 0 t64 0`,ink,4)
  }
  ctx.restore()
  ctx.globalCompositeOperation = 'multiply'
  ctx.globalAlpha = .58
  ctx.fillStyle = ctx.createPattern(paper,'repeat')
  ctx.fillRect(0,0,1600,900)
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
}

function book() {
  rect(0,0,1600,900,gradient(0,0,0,900,'#040625','#0e1658','#060625'))
  function shine(x,y,r,color) {
    const light = ctx.createRadialGradient(x,y,0,x,y,r)
    light.addColorStop(0,color)
    light.addColorStop(1,'#00000000')
    rect(0,0,1600,900,light)
  }
  ctx.globalCompositeOperation = 'lighter'
  shine(411,535,473,'#0067b1')
  shine(1200,549,510,'#7f1bb5')
  shine(800,684,315,'#2d37b7')
  for(let i=0;i<1400;i++) {
    const x = rand()*1600, y = rand()*900
    disc(x,y,.3+rand()**3*1.7,'#a3edff77')
    if (i%83===0) gleam(x,y,5+rand()*9,'#a9dcff')
  }
  // A stack of open leaves. The spine is shared, but each loose page
  // curls higher and turns towards the viewer at a different rate.
  for (const side of [-1,1]) {
    ctx.save()
    ctx.translate(800,0)
    ctx.scale(side,1)
    const edge = side<0 ? '#26dcff' : '#ff6ee5'
    const light = gradient(0,0,740,0,'#f9ddff','#728aff',edge,'#fdfcff')
    for (let i=0;i<96;i++) {
      const t = i/95
      const x = 745-80*t-295*t**3, y = 696-84*t-320*t**3
      const wave = Math.sin(5*t+.38)*115
      const start = 763-46*t
      const top = 481+wave-112*t
      const path = `M0 ${start} C165 ${top-24} ${x*.69} ${top+80} ${x} ${y}`
      ctx.globalAlpha = .39+.35*t
      paint(path,light,i%8===0 ? 2.2 : 1.1)
      ctx.globalAlpha = .32
      const turn = 1-t**3
      paint(`M${x} ${y} l${-99*turn} ${-125*turn}`,light,1)
      if (i%8===0) {
        ctx.globalAlpha=.9
        disc(x,y,3,edge)
      }
    }
    ctx.globalAlpha = .65
    for(let i=0;i<32;i++) {
      const t = i/31
      paint(`M0 ${764+30*t} C159 ${594+45*t} 451 ${650+39*t} 752 ${702+36*t}`,light,1.2)
    }
    ctx.restore()
  }
  shine(800,715,85,'#beeaff')
  for(let i=0;i<590;i++) {
    const y = 290 + rand()*430
    const x = 800 + (rand()-.5)*(758-y)*1.7
    disc(x,y,rand()**3*2.8,'#dfb3ff9a')
  }
  shine(800,431,96,'#746afa')
  gleam(800,431,74,'#fffaff')
  ctx.globalCompositeOperation = 'source-over'
}

function dusk() {
  rect(0,0,1600,900,gradient(0,0,0,625,'#ef98a0','#ffc1a8','#ffe0b2'))
  const sun = '#fff1bb'
  disc(1089,385,243,sun)
  // Receding banks with ridgelines at increasingly fine scales.
  function ridge(base,amplitude,phase,from,to) {
    const path = new Path2D()
    path.moveTo(0,base+250)
    let rock = 0
    for (let x=0;x<=1600;x++) {
      rock = rock*.91 + 3*(rand()-.5)
      const h = Math.sin(x/219+phase) + .37*Math.cos(x/86-phase) + .16*Math.sin(x/35+phase) + .032*Math.cos(x/9)
      path.lineTo(x,base+h*amplitude+rock+172*Math.max(0,1-x/835))
    }
    path.lineTo(1600,base+250)
    path.closePath()
    paint(path,gradient(0,base-amplitude,0,base+amplitude,from,to))
  }
  ridge(463,82,5.2,'#ec9286','#ffe0ac')
  ridge(516,76,4.3,'#c26779','#ffb08a')
  ridge(557,61,3.8,'#77395e','#ef8f80')
  rect(0,588,1600,312,gradient(0,588,0,900,'#ffbd98','#f98d89','#965072'))
  for(let i=0;i<2600;i++) {
    const x = 1600*rand(), y = 589+312*rand()
    const shine = Math.abs(x-1089)<rand()*236
    rect(x,y,3+rand()**4*97,rand()*2.5,shine?'#ffefbbac':i%2?'#ffcd976b':'#a8526a38')
  }
  rect(0,0,900,900,gradient(0,0,858,0,'#ffd6b8aa','#ffceac77','#ffceac00'))
  paint('M0 673Q234 679 347 702T702 741L0 742Z','#924467')
  paint('M1600 434Q1510 454 1453 510T1265 607L1600 609Z','#84355b')
  paint('M0 686Q193 686 349 728T770 788L0 788Z','#582952')
  paint('M0 708Q226 721 510 805T966 906H0Z','#351e40')
  // A single late boat under two red battened sails.
  ctx.save()
  ctx.translate(1089,724)
  const ink = '#381d3b'
  paint('M-143 -25 Q-40 -3 155 -29 L110 3 H-113Z',ink)
  paint('M-53 -21V-46H45V-22Z',ink)
  for (let x=-47;x<=39;x+=12) rect(x,-39,6,11,sun)
  paint('M-76 -41 L-48 -56H44L67 -41Z',ink)
  function sail(x,y,w,h) {
    rect(x-2,y-14,4,15-y,ink)
    const cloth = new Path2D(`M${x} ${y} q${w} ${h*.25} ${w*.91} ${h*.94} L${x-w*.25} ${y+h}Z`)
    paint(cloth,'#c42138')
    ctx.save()
    ctx.clip(cloth)
    for (let i=0;i<8;i++) {
      const v=y+i*h/8
      paint(`M${x-w} ${v-9}l${w*2} ${26-i*5}`,'#681d37',2)
    }
    ctx.restore()
  }
  sail(-34,-229,103,165)
  sail(78,-160,68,115)
  for(let i=0;i<90;i++) {
    const y=rand()*118
    ctx.globalAlpha = .8*(1-y/118)
    rect((rand()-.56)*(237-y),y,rand()*57,2+rand()*3,y<18?ink:'#bc213a')
  }
  ctx.restore()
  for(const [x,y,s] of [[705,256,1],[766,225,.66],[790,265,.42],[1243,174,.7],[1281,148,.5]]) {
    ctx.save()
    ctx.translate(x,y)
    ctx.scale(s,s)
    paint('M-30 -9Q-7 -8 0 3Q8 -8 24 -12Q9 -4 0 11Q-13 -5 -30 -9','#552445')
    ctx.restore()
  }
}

window.coverReady = (async () => {
  await ({post,book,dusk})[art]()
  if (art === 'post') return // The press paper supplies its own grain.
  const frame = ctx.getImageData(0,0,canvas.width,canvas.height)
  for (let i=0;i<frame.data.length;i+=4) {
    const grain = (rand()+rand()-1)*(art==='book'?12:23)
    for(let c=0;c<3;c++) frame.data[i+c]+=grain
  }
  ctx.putImageData(frame,0,0)
})()
