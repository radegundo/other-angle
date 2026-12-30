/* Two pinhole views of one intentionally illustrated, synthetic court. Units in metres. */
function court(canvas, side) {
  const W = 720,
    H = 526,
    pi = Math.PI,
    TAU = 2 * pi
  canvas.width = W
  canvas.height = H
  const staticLayer = document.createElement('canvas')
  staticLayer.width = W
  staticLayer.height = H
  let g = staticLayer.getContext('2d')
  const unit = (a) => {
      let m = Math.hypot(...a)
      return a.map((v) => v / m)
    },
    dot = (a, b) => a.reduce((s, n, i) => s + n * b[i], 0)
  const sub = (a, b) => a.map((v, i) => v - b[i]),
    cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const eye = side ? [-1.85, -3.35, 2.38] : [-4.8, -2.15, 1.56]
  const forward = unit(sub(side ? [-0.47, 0, 3.04] : [-0.86, 0, 2.96], eye))
  const right = unit(cross(forward, [0, 0, 1])),
    up = cross(right, forward)
  const f = side ? 781 : 861
  function xy(a) {
    const v = sub(a, eye),
      r = f / dot(v, forward)
    return [W * 0.5 + r * dot(v, right), H * 0.49 - r * dot(v, up), r]
  }
  function path(pts, stroke, lw = 1, fill = null, close = false) {
    g.beginPath()
    for (let i = 0; i < pts.length; i++) g[i ? 'lineTo' : 'moveTo'](pts[i][0], pts[i][1])
    if (close) g.closePath()
    if (fill) {
      g.fillStyle = fill
      g.fill()
    }
    if (stroke) {
      g.strokeStyle = stroke
      g.lineWidth = lw
      g.stroke()
    }
  }
  const line = (pts, c, lw, fill, close) => path(pts.map(xy), c, lw, fill, close)
  function sky(stops) {
    let c = g.createLinearGradient(0, 0, 0, H)
    for (const [x, v] of stops) c.addColorStop(x, v)
    return c
  }
  function dot2(x, y, r, c) {
    g.fillStyle = c
    g.beginPath()
    g.arc(x, y, r, 0, TAU)
    g.fill()
  }
  const rand = (() => {
    let a = side ? 92 : 17
    return () => {
      a = Math.imul(a, 48271) >>> 0
      return a / 4294967296
    }
  })()
  g.fillStyle = sky([
    [0, side ? '#414c83' : '#5e639e'],
    [0.33, '#c186a5'],
    [0.58, '#ffb888'],
    [0.81, '#ffe0a6'],
    [1, '#b5728a'],
  ])
  g.fillRect(0, 0, W, H)
  const sx = side ? 98 : 579,
    sy = side ? 307 : 309
  let glare = g.createRadialGradient(sx, sy, 7, sx, sy, 190)
  glare.addColorStop(0, '#ffeda1cc')
  glare.addColorStop(1, '#ffe39a00')
  dot2(sx, sy, 190, glare)
  dot2(sx, sy, 29, '#ffe8b5')
  for (let i = 0; i < 19; i++) {
    const x = rand() * 940 - 100,
      y = 75 + rand() * 245,
      h = 2 + rand() * 7,
      w = 70 + rand() * 140
    path(
      [
        [x - w * 0.44, y],
        [x, y - h],
        [x + w * 0.15, y - h * 0.33],
        [x + w * 0.62, y - 5],
        [x + w, y],
        [x - 8, y + 1],
      ],
      null,
      1,
      'rgba(255,215,181,' + (0.065 + rand() * 0.16) + ')',
      true,
    )
  }
  for (let depth = 0; depth < 3; depth++) {
    for (let x = -15; x < W;) {
      const w = 17 + rand() * 57,
        h = 30 + rand() * (100 + depth * 15),
        base = 410 + depth * 55,
        top = base - h
      g.fillStyle = ['#a06581', '#714e71', '#3e3857'][depth]
      g.fillRect(x, top, w, h + 115)
      if (rand() > 0.36) {
        g.fillRect(x + w * 0.16, top - 10, w * 0.41, 11)
        g.fillRect(x + w * 0.26, top - 24, 2, 20)
      }
      g.fillStyle = '#ffb68b36'
      g.fillRect(x, top, w * 0.14, h)
      for (let xx = x + 6; xx < x + w - 3; xx += 9)
        for (let yy = top + 8; yy < Math.min(base, H); yy += 13)
          if (rand() > 0.67) {
            g.fillStyle = rand() > 0.42 ? '#ffc687b5' : '#ffd6914d'
            g.fillRect(xx, yy, 4.7, 6)
          }
      x += w - 0.7
    }
  }
  const lightx = side ? 638 : 87,
    lighty = side ? 178 : 187
  g.lineCap = 'round'
  g.lineJoin = 'round'
  path(
    [
      [lightx, 540],
      [lightx, lighty + 19],
    ],
    '#353052',
    7,
  )
  path(
    [
      [lightx - 39, lighty + 14],
      [lightx + 35, lighty + 8],
    ],
    '#38354b',
    12,
  )
  g.save()
  g.shadowBlur = 15
  g.shadowColor = '#fff2bc'
  for (let j = 0; j < 6; j++) {
    dot2(lightx - 34 + 12 * j, lighty + 11 - j, 4.2, '#fff6d5')
    dot2(lightx - 34 + 12 * j, lighty + 2 - j, 3.8, '#fff5ce')
  }
  g.restore()
  for (let i = -650; i < 1200; i += 16) {
    path(
      [
        [i, 362],
        [i + 136, H],
      ],
      '#27274448',
      1.25,
    )
    path(
      [
        [i, 362],
        [i - 136, H],
      ],
      '#27274448',
      1.25,
    )
  }
  for (let x = side ? 50 : 9; x < W; x += 178)
    path(
      [
        [x, 358],
        [x, H],
      ],
      '#302b48',
      5.5,
    )
  path(
    [
      [0, 362],
      [W, 362],
    ],
    '#302b48',
    4,
  )
  g.fillStyle = '#26243b'
  g.fillRect(0, H - 38, W, 40)
  for (let i = 0; i < 175; i++) {
    dot2(rand() * W, H - 14 - rand() * 54, rand() * 21, '#2e2a41')
  }
  const pole = [
    [0.53, 0, 3.1],
    [1.14, 0, 3.1],
    [1.44, 0, 2.8],
    [1.44, 0, 0.7],
  ]
  line(pole, '#242840', 40)
  line(pole, '#4e4b69', 22)
  line(
    [
      [0.55, 0, 3.28],
      [1.12, 0, 3.1],
    ],
    '#30314a',
    14,
  )
  line(
    [
      [0.43, -0.9, 2.9],
      [0.43, 0.9, 2.9],
      [0.43, 0.9, 3.97],
      [0.43, -0.9, 3.97],
    ],
    '#242a44',
    14,
    '#5d638e80',
    true,
  )
  line(
    [
      [0.43, -0.88, 2.92],
      [0.43, 0.88, 2.92],
      [0.43, 0.88, 3.95],
      [0.43, -0.88, 3.95],
    ],
    '#ffddbd',
    5.4,
    null,
    true,
  )
  line(
    [
      [0.425, -0.28, 3.07],
      [0.425, 0.28, 3.07],
      [0.425, 0.28, 3.51],
      [0.425, -0.28, 3.51],
    ],
    '#fff4dc',
    6,
    null,
    true,
  )
  line(
    [
      [0.42, -0.8, 3.94],
      [0.42, 0.7, 3.94],
      [0.42, 0.89, 3.51],
    ],
    null,
    1,
    '#e7ebff15',
    true,
  )
  line(
    [
      [0.44, 0, 3.03],
      [0.22, 0, 3.045],
    ],
    '#942d21',
    13,
  )
  const theta = Math.atan2(eye[1], eye[0])
  function hoop(front, t) {
    const half = theta - pi / 2 + (front ? 0 : pi)
    function node(a, j) {
      const z = j / 6,
        sw = t <= 0 ? 0 : Math.min(1, t / 0.085) * Math.exp(-3.4 * t)
      const r =
        0.229 -
        0.117 * Math.sin(z * 1.73) +
        0.048 * sw * Math.exp(-((z - Math.min(1, t * 8)) ** 2) / 0.085)
      return [
        r * Math.cos(a) + sw * 0.125 * z,
        r * Math.sin(a) - 0.022 * sw * z,
        3.05 - 0.417 * z - 0.06 * z * sw,
      ]
    }
    for (let i = 0; i < 9; i++) {
      for (let sign of [-1, 1]) {
        let pts = []
        for (let j = 0; j <= 6; j++)
          pts.push(node(half + ((i + 0.5 + sign * (j % 2) * 0.5) * pi) / 9, j))
        line(pts, front ? '#fff5e3eb' : '#d7c8c3ad', front ? 2.45 : 1.75)
      }
    }
    const pts = Array.from({ length: 51 }, (_, i) => node(half + (pi * i) / 50, 0))
    line(pts, '#902015', 9)
    line(pts, '#fa471c', 5.4)
  }
  hoop(false, 0)
  const pos = xy([0, 0, 3.05])
  function ball(t) {
    const vx = 3.45
    let x, z
    if (t <= 0) {
      x = t * vx
      z = 3.05 - 3.85 * t - 4.905 * t * t
    } else {
      x = 0.07 * (1 - Math.exp((-t * vx) / 0.07)) + 0.22 * t
      z = 3.05 - 2.85 * t - 4.4 * t * t
    }
    const [u, v, s] = xy([x, 0, z]),
      r = 0.122 * s
    if (u + r < 0 || u - r > W || v - r > H) return
    g.save()
    g.translate(u, v)
    const c = g.createRadialGradient(-r * 0.37, -r * 0.51, 0, 0, 0, r)
    c.addColorStop(0, '#ffba47')
    c.addColorStop(0.38, '#ff7623')
    c.addColorStop(0.78, '#cf4015')
    c.addColorStop(1, '#60232c')
    dot2(0, 0, r, c)
    g.beginPath()
    g.arc(0, 0, r, 0, TAU)
    g.clip()
    g.rotate(-t * 9.5 + side * 0.78 + 0.12)
    g.strokeStyle = '#492634'
    g.lineWidth = Math.max(1.7, r * 0.082)
    for (let k of [-1, 1]) {
      g.beginPath()
      g.moveTo(-r * 0.87, k * r * 0.78)
      g.bezierCurveTo(-r * 0.2, k * r * 0.09, r * 0.42, k * r * 0.24, r * 0.78, k * r * 0.72)
      g.stroke()
    }
    g.beginPath()
    g.moveTo(0, -r)
    g.bezierCurveTo(-0.29 * r, -0.4 * r, -0.29 * r, 0.4 * r, 0, r)
    g.stroke()
    g.beginPath()
    g.moveTo(-r, 0)
    g.bezierCurveTo(-0.52 * r, -0.1 * r, 0.5 * r, -0.12 * r, r, 0)
    g.stroke()
    g.restore()
  }
  g = canvas.getContext('2d')
  g.lineJoin = 'round'
  g.lineCap = 'round'
  function draw(sec) {
    const t = sec - 2.42
    g.drawImage(staticLayer, 0, 0)
    ball(t)
    hoop(true, t)
    if (!side) {
      const x = pos[0] + 2
      g.save()
      g.translate(x, H * 0.5)
      g.rotate(-0.021)
      const p = g.createLinearGradient(-57, 0, 57, 0)
      p.addColorStop(0, '#352f42')
      p.addColorStop(0.08, '#262638')
      p.addColorStop(0.22, '#1a1d2b')
      p.addColorStop(0.86, '#131829')
      p.addColorStop(1, '#39304b')
      g.shadowColor = '#10121d77'
      g.shadowBlur = 8
      g.fillStyle = p
      g.fillRect(-57, -H, 114, H * 2)
      g.shadowBlur = 0
      g.fillStyle = '#ffffff12'
      g.fillRect(-34, -H, 2, H * 2)
      g.fillStyle = '#0f1123'
      g.fillRect(-61, -165, 122, 37)
      g.fillStyle = '#403750'
      g.fillRect(-61, -165, 122, 3)
      dot2(-30, -146, 6, '#5b5364')
      dot2(-30, -144, 5, '#2a2a3e')
      g.restore()
    }
    g.fillStyle = sky([
      [0, '#18112d42'],
      [0.27, '#18112d00'],
      [0.79, '#10152900'],
      [1, '#0e122c6e'],
    ])
    g.fillRect(0, 0, W, H)
  }
  return draw
}
module.exports = court
