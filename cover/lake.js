// A silver swan on the lake. Coordinates are in the 1600 by 900 title frame.
const canvas = document.querySelector('canvas')
const ctx = canvas.getContext('2d', {alpha: false, willReadFrequently: true})
const scale = canvas.width / 1600
ctx.scale(scale, scale)
ctx.lineCap = 'round'
ctx.lineJoin = 'round'

let seed = 1949
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 4294967296
}

function wash(x, y, u, v, ...colors) {
  const gradient = ctx.createLinearGradient(x, y, u, v)
  colors.forEach((color, i) => gradient.addColorStop(i / (colors.length - 1), color))
  return gradient
}

function draw(shape, fill, stroke, width = 1) {
  const path = typeof shape === 'string' ? new Path2D(shape) : shape
  if (fill) {
    ctx.fillStyle = fill
    ctx.fill(path)
  }
  if (stroke) {
    ctx.lineWidth = width
    ctx.strokeStyle = stroke
    ctx.stroke(path)
  }
}

function oval(x, y, rx, ry, fill, stroke, width) {
  const path = new Path2D()
  path.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI)
  draw(path, fill, stroke, width)
}

function sky() {
  const light = ctx.createRadialGradient(1160, 580, 50, 1160, 430, 1210)
  light.addColorStop(0, '#239583')
  light.addColorStop(.47, '#075752')
  light.addColorStop(1, '#032d31')
  ctx.fillStyle = light
  ctx.fillRect(0, 0, 1600, 900)
  oval(1138, 302, 245, 245, wash(1080, 65, 1190, 532, '#ff5028', '#ff732e', '#ffbc54'))
  for (let i = 0; i < 430; i++) {
    const x = 1600 * random(), y = 670 * random()
    oval(x, y, 1.45 * random(), .94, '#ffecaf58')
  }
}

const paper = '#fff7dc'
const ink = '#062e33'
const gold = '#ffce68'

function swan() {
  const silhouette = new Path2D(`M 986 701
    C 837 666 849 547 1000 445
    C 1100 377 1172 269 1094 218
    C 1061 197 1037 217 1019 251
    C 1005 279 978 298 937 291
    L 911 254
    C 939 220 929 182 1005 148
    C 1100 106 1236 169 1220 297
    C 1210 383 1102 475 1129 517
    C 1296 450 1450 510 1660 413
    L 1660 717 Z`)
  draw(silhouette, wash(977, 370, 1180, 568, '#fff9e1', '#fff5d9', '#d2dfc8', '#68a6a1', '#166267'), paper, 2)
  ctx.save()
  ctx.clip(silhouette)
  // Engraved curves follow the bend from the crown to the breast.
  const etching = wash(965, 202, 1140, 239, '#19696b00', '#19696b77', '#19696bb0')
  for (let i = 0; i < 39; i++) {
    const t = i / 39
    draw(`M ${938+66*t} ${202+66*t}
      C ${993+69*t} ${99+67*t} ${1236-87*t} ${149+75*t} ${1215-87*t} ${296-12*t}
      C ${1198-91*t} ${420-51*t} ${1040-328*t} ${487+83*t} ${1150-210*t} 683`,
      null, i % 4 ? etching : '#fffbe1bb', .8 + (1-t)**2 * 1.7)
  }
  ctx.restore()

  // The orange bill, black basal knob and white catchlight.
  draw('M913 249 Q887 265 842 348 Q837 358 851 354 L936 302 L952 275Z',
    wash(878, 296, 895, 320, '#ffb449', '#fa5a1d', '#d83b1c'), ink, 2)
  draw('M847 343 Q877 323 931 290 Q888 326 855 349 Q836 366 840 350Z', ink)
  draw('M920 267 Q892 250 918 233 Q939 219 948 244 L969 235 Q965 248 945 262 Q929 283 937 304 Q924 297 901 284Z', ink)
  draw('M873 303 Q878 290 897 281 Q885 295 873 303', ink)
  oval(965, 238, 10, 10, ink, '#ecae4e', 2)
  oval(968, 234, 2.8, 2.8, paper)
}

function wing() {
  // Each flight feather has a dark underside, fine barbs and a copper trace.
  for (let i = 0; i < 14; i++) {
    const t = i / 13
    const x = 1525 + 338 * t, y = 89 + 517 * t
    const a = 1026 + t * 121, b = 713 + t * 16
    const feather = new Path2D(`M ${a} ${b}
      C ${1070+182*t} ${353+224*t} ${x-132} ${y+307-234*t} ${x} ${y}
      C ${x-20} ${y+276-120*t} ${1276+278*t} ${677+80*t} ${a} ${b}`)
    draw(feather, wash(1180, b-155, 1280, b+12, '#fff8df', '#c2dcca', '#408c89', '#085359'), paper, 1.4)
    ctx.save()
    ctx.clip(feather)
    for (let j = 0; j < 18; j++) {
      const u = j / 18
      draw(`M ${a} ${b}
        C ${1070+182*t+130*u} ${353+224*t+227*u} ${x-132+117*u} ${y+307-234*t+u*(70*t-47)} ${x} ${y}`,
        null, j % 3 ? '#16666bb0' : '#fff9dc', 1.1)
    }
    ctx.restore()
  }
  for (let i = 0; i < 14; i++) {
    const x = 1123 + i * 30, y = 565 + 7 * i
    const bend = x + 42 + i*3
    const length = 113 + (i % 4) * 17
    const trace = `M ${x} ${y} L ${x+14} ${y-14} H ${bend} L ${bend+length} ${y-14-length}`
    draw(trace, null, '#06454ba8', 4.5)
    draw(trace, null, '#ffcf67', 2.3)
    oval(bend+length, y-14-length, 4.6, 4.6, gold, ink, 1.2)
    oval(x, y, 4.5, 4.5, ink, gold, 2.3)
  }
}

function lake() {
  const line = 681
  const source = new OffscreenCanvas(canvas.width, canvas.height)
  source.getContext('2d').drawImage(canvas, 0, 0)
  ctx.fillStyle = wash(0, line, 0, 900, '#0c5959', '#053739', '#032a30')
  ctx.fillRect(0, line, 1600, 220)
  const shore = Math.round(line * scale)
  ctx.save()
  ctx.resetTransform()
  for (let row = 0; row < canvas.height - shore; row += 3) {
    const d = row / scale
    const shift = (5 + .3*d) * (random() - .5 + .48 * Math.sin(d * .28))
    ctx.globalAlpha = (.46 + random() * .44) * Math.exp(-d/105)
    ctx.drawImage(source, 0, shore - 4 - row, canvas.width, 3, Math.round(shift*scale), shore+row, canvas.width, 3)
  }
  ctx.restore()
  for (let i = 0; i < 560; i++) {
    const x = random() * 1800 - 150, y = line + random()**2 * 230
    const w = 5 + random()**3 * 173
    oval(x, y, w, .3 + random()**2 * 1.9, i % 6 ? '#032e344f' : '#ffd98969')
  }
  // Let the lake disappear into the paper behind the series name.
  const blend = new OffscreenCanvas(canvas.width, canvas.height - shore)
  const foam = blend.getContext('2d')
  foam.drawImage(source, 0, -shore)
  foam.globalCompositeOperation = 'destination-in'
  foam.fillStyle = wash(340*scale, 0, 870*scale, 0, '#000', '#0000')
  foam.fillRect(0, 0, blend.width, blend.height)
  ctx.drawImage(blend, 0, line, 1600, 900 - line)
  for (const r of [48, 100, 191, 294]) oval(834, 696, r, r*.115, null, '#f9ce77da', 1.5)
  draw('M742 681 H1560', null, paper, 2)
  draw('M834 418 C837 459 839 464 862 468 C839 471 837 477 834 518 C831 477 829 471 806 468 C829 464 831 459 834 418', gold)
  oval(834, 696, 15, 2.6, gold)
}

sky()
swan()
wing()
lake()

// Seeded grain keeps the printed texture fixed across both editions.
const frame = ctx.getImageData(0, 0, canvas.width, canvas.height)
for (let i = 0; i < frame.data.length; i += 4) {
  const noise = (random() + random() - 1) * 15
  for (let c = 0; c < 3; c++) frame.data[i+c] += noise
}
ctx.putImageData(frame, 0, 0)
