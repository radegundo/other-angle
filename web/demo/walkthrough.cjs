/* A captioned portfolio film from the real lost-response browser test.
 * Only run with the captured practice fixture. Never include a participant's media or invitation. */
const { createCanvas, loadImage, GlobalFonts, ImageData } = require('@napi-rs/canvas')
const { spawn, execFileSync } = require('node:child_process')
const { once } = require('node:events')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createHash } = require('node:crypto')
const assert = require('node:assert/strict')
const root = path.resolve(__dirname, '../..')
const input = process.env.OA_SCREENSHOTS
if (!input) throw Error('Run the recovery test with OA_SCREENSHOTS set to a private, empty directory.')
const report = JSON.parse(fs.readFileSync(path.join(input, 'transfer.json')))
const b = path.join(input, 'launch-approved.bin')
const a = path.join(root, 'web/public/demo/launch_a.mp4')
assert.equal(fs.statSync(b).size, report.size)
assert.equal(createHash('sha256').update(fs.readFileSync(b)).digest('hex'), report.sha256)
assert.equal(report.offsets[1], 131072)
assert.equal(new Set(report.offsets).size, report.offsets.length)
const encoder =
  process.env.FFMPEG ||
  execFileSync('python', ['-c', 'import imageio_ffmpeg as f; print(f.get_ffmpeg_exe())'])
    .toString()
    .trim()
const target = path.resolve(process.env.OA_FILM || path.join(root, 'artifacts/OtherAngle-demo.mp4'))
const bg = '#10101c',
  white = '#f8f7ff',
  soft = '#c4c3db',
  violet = '#b6a7ff',
  lime = '#d3ff65',
  coral = '#ffac9e'
for (const [file, alias] of [
  ['space-grotesk', 'Space'],
  ['manrope', 'Manrope'],
]) {
  assert(
    GlobalFonts.registerFromPath(
      path.join(
        root,
        'web/node_modules/@fontsource-variable',
        file,
        'files',
        file + '-latin-wght-normal.woff2',
      ),
      alias,
    ),
  )
}
const scale = 1.5,
  width = 1280 * scale,
  height = 720 * scale,
  fps = 30,
  seconds = 32
const cinema = createCanvas(width, height)
const ctx = cinema.getContext('2d')
ctx.scale(scale, scale)
ctx.imageSmoothingQuality = 'high'
const stills = {}
function pane(x, y, w, h, r = 0) {
  ctx.beginPath()
  if (r) ctx.roundRect(x, y, w, h, r)
  else ctx.rect(x, y, w, h)
}
function box(x, y, w, h, r, c) {
  pane(x, y, w, h, r)
  ctx.fillStyle = c
  ctx.fill()
}
function words(
  str,
  x,
  y,
  size,
  color = white,
  weight = 700,
  face = 'Space',
  spacing = -0.04,
  align = 'left',
) {
  ctx.fillStyle = color
  ctx.font = weight + ' ' + size + 'px ' + face
  ctx.textAlign = align
  ctx.textBaseline = 'alphabetic'
  ctx.letterSpacing = (size * spacing).toFixed(2) + 'px'
  ctx.fillText(str, x, y)
  const len = ctx.measureText(str).width
  assert(align === 'right' ? x - len >= 0 : x + len <= 1279, 'Text outside the composition: ' + str)
  return len
}
function sub(line, x, y, color = soft) {
  return words(line, x, y, 25, color, 500, 'Manrope', -0.017)
}
function note(line, x, y, color = violet, align) {
  return words(line, x, y, 15, color, 700, 'Manrope', 0.085, align)
}
const bound = (n) => Math.min(1, Math.max(0, n))
const smooth = (n) => {
  n = bound(n)
  return n * n * (3 - 2 * n)
}
function badge(x, y, text) {
  box(x, y, 146, 34, 8, 'rgba(14,14,30,.89)')
  note(text, x + 14, y + 23, white)
}
function sceneBase(t, idx, label) {
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, 1280, 720)
  let haze = ctx.createRadialGradient(946, 353, 60, 916, 357, 665)
  haze.addColorStop(0, '#383058')
  haze.addColorStop(0.52, '#1c1b33')
  haze.addColorStop(1, bg)
  ctx.fillStyle = haze
  ctx.fillRect(0, 0, 1280, 720)
  ctx.save()
  ctx.translate(64, 58)
  ctx.rotate(0.61)
  box(-4, -13, 7, 26, 0, lime)
  box(8, -13, 7, 21, 0, lime)
  ctx.restore()
  words('Other Angle', 93, 68, 31)
  note('0' + idx + '   /   ' + label, 58, 149, idx === 5 ? coral : violet)
  box(58, 662, 514, 2, 1, '#38384b')
  box(58, 662, 514 * (t / seconds), 2, 1, lime)
}
function phone(name, t, from = 0, to = 0, duration = 3) {
  const img = stills[name]
  const factor = 0.895
  const w = 390 * factor,
    h = 634
  const x = 915 - w / 2 + 18 * (1 - smooth(t / 0.55)),
    y = 43
  const shift = from + (to - from) * smooth((t - 0.92) / (duration - 1.6))
  assert(img.width === 390 && Math.max(from, to) + h / factor <= img.height + 1)
  ctx.save()
  ctx.shadowColor = '#0808129c'
  ctx.shadowBlur = 42
  ctx.shadowOffsetY = 20
  box(x - 8, y - 8, w + 16, h + 16, 31, '#45445e')
  ctx.restore()
  ctx.save()
  pane(x, y, w, h, 24)
  ctx.clip()
  ctx.drawImage(img, 0, shift, 390, h / factor, x, y, w, h)
  ctx.restore()
}
function heading(t, lines, size = 74, firstY = 257) {
  const n = smooth(t / 0.34)
  for (const [i, l] of lines.entries()) {
    const width = words(l[0], 56 + (1 - n) * 14, firstY + i * size, size, l[1] || white)
    assert(width <= 661 || lines.length === 1, 'Title too wide: ' + l[0])
  }
}
function annotation(lines, y) {
  lines.forEach((v, i) => {
    const w = sub(v, 59, y + i * 37)
    assert(w <= 661, 'Text too wide: ' + v)
  })
}
function clock(t) {
  const val = Math.round(100 * t)
  return (
    '00:' + String(Math.floor(val / 100)).padStart(2, '0') + '.' + String(val % 100).padStart(2, '0')
  )
}
function shot(video, x, y, w, h, label) {
  ctx.save()
  pane(x, y, w, h, 19)
  ctx.clip()
  ctx.drawImage(video, x, y, w, h)
  ctx.restore()
  badge(x + 18, y + 18, label)
}
function waveform(data, t) {
  const stop = bound((t - 0.16) / 3.18)
  const count = 82
  for (let i = 0; i < count; i++) {
    const h = 7 + 78 * data[i]
    box(59 + i * 6.1, 541 - h / 2, 4, h, 2, i / count < stop ? lime : '#5b537c')
  }
  box(59 + stop * 500, 489, 2, 104, 1, white)
  note('00:00', 59, 613, soft)
  note('00:05', 562, 613, soft, 'right')
}
function timeline() {
  box(59, 515, 552, 80, 14, '#25243b')
  const w = 510
  box(80, 548, w, 8, 4, '#565371')
  box(80 + (w * 7.34) / 14, 548, (w * 5) / 14, 8, 4, lime)
  box(80 + (w * 7.34) / 14 - 1, 541, 2, 32, 1, white)
  note('START', 80, 538, soft)
  note('07.34', 80 + (w * 7.34) / 14, 538, lime)
  note('14.00', 590, 538, soft, 'right')
}
function draw(t, first, other, wave) {
  if (t < 5) {
    sceneBase(t, 1, 'NEAR SIDELINE')
    heading(t, [['Did it'], ['go in?', lime]], 94, 283)
    annotation(['A post blocked my shot.', 'A friend filmed it too.'], 458)
    shot(first, 510, 99, 720, 526, 'CAMERA A')
    box(538, 590, 664, 5, 3, '#4e4e67')
    box(538, 590, (664 * t) / 5, 5, 3, lime)
    words(clock(t), 60, 588, 34, soft, 600)
  } else if (t < 9.5) {
    const u = t - 5
    sceneBase(t, 2, 'PRIVATE REQUEST')
    heading(u, [['Find it'], ['by sound.', lime]], 81)
    annotation(['Five seconds become a 7,144-byte request.', 'My recording stays on my device.'], 406)
    waveform(wave, u)
    phone('walk-inbox', u, 0, 112, 4.5)
  } else if (t < 13.5) {
    const u = t - 9.5
    sceneBase(t, 3, 'SECOND CAMERA')
    heading(u, [['Found at'], ['00:07.34', lime]], 83)
    annotation(['My friend’s browser matches the sound', 'inside a longer recording.'], 414)
    timeline()
    phone('walk-found', u, 110, 154, 4)
  } else if (t < 17.5) {
    const u = t - 13.5
    sceneBase(t, 4, 'PERMISSION')
    heading(u, [['Review before'], ['sending.', lime]], 74)
    annotation(['My friend checks the exact frames', 'and approves a silent five-second clip.'], 409)
    note('SELECTED RANGE', 59, 542, soft)
    words('00:07.34 – 00:12.34', 57, 591, 42)
    phone('walk-review', u, 110, 174, 4)
  } else if (t < 22.5) {
    const u = t - 17.5
    sceneBase(t, 5, 'RECOVERY TEST')
    heading(u, [['A reply gets'], ['lost.', coral]], 78)
    annotation(
      [
        'We drop the first upload response',
        'and reload the page. The server tells',
        'the browser where to resume.',
      ],
      400,
    )
    const offset = report.offsets[1]
    box(59, 532, 510, 8, 4, '#393951')
    box(59, 532, (510 * offset) / report.size, 8, 4, lime)
    words('Resume at byte ' + offset.toLocaleString('en-US'), 58, 587, 33, lime)
    if (u < 2) phone('paused', u, 0, 0, 2)
    else phone('walk-resume', u - 2, 110, 165, 3)
  } else if (t < 27.5) {
    const u = t - 22.5
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, 1280, 720)
    words('Same play. Two views.', 55, 78, 43)
    words(clock(u), 1222, 75, 29, soft, 600, 'Space', -0.015, 'right')
    shot(first, 38, 116, 598, (598 * 526) / 720, 'CAMERA A')
    shot(other, 644, 116, 598, (598 * 526) / 720, 'CAMERA B')
    const answer = u >= 2.93
    words(answer ? 'It went in.' : 'Watch the rim.', 55, 631, 47, answer ? lime : white)
    note('APPROVED CLIP', 1222, 627, soft, 'right')
    box(58, 662, 1164, 3, 2, '#38384b')
    box(58, 662, (1164 * u) / 5, 3, 2, lime)
  } else {
    const u = t - 27.5
    sceneBase(t, 6, 'VERIFIED DELIVERY')
    words('One clip, verified byte for byte.', 55, 220, 57)
    const end = stills['walk-replay']
    const s = 0.856
    const x = 58,
      y = 250 + 12 * (1 - smooth(u / 0.48))
    ctx.save()
    pane(x, y, 1164, 395, 19)
    ctx.clip()
    box(58, 249, 1164, 404, 17, bg)
    ctx.drawImage(end, 52, 276, 710, 438, x, y, 710 * s, 438 * s)
    ctx.drawImage(end, 801, 276, 427, 333, x + 660, y + 17, 427 * 1.12, 333 * 1.12)
    ctx.restore()
  }
}
// Original instrumental cue for the walkthrough. The exchanged clip itself has no audio.
function music(dir) {
  const rate = 48000,
    pcm = new Float32Array(seconds * rate * 2)
  let seed = 127
  const jitter = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2147483648 - 1
  const tau = 2 * Math.PI
  function cue(start, duration, generate, pan = 0) {
    const count = Math.floor(duration * rate),
      lead = Math.round(start * rate)
    for (let n = 0; n < count && lead + n < seconds * rate; n++) {
      const t = n / rate,
        k = (lead + n) * 2
      const x = generate(t) * Math.min(1, t * 280, (duration - t) * 25)
      pcm[k] += x * (1 - pan) * 0.8
      pcm[k + 1] += x * (1 + pan) * 0.8
    }
  }
  function tone(time, midi, gain, length, pan, fade) {
    const hz = 440 * 2 ** ((midi - 69) / 12)
    cue(
      time,
      length,
      (t) => {
        const a = tau * hz * t
        return (
          gain *
          Math.exp(-t * fade) *
          (1 - Math.exp(-t * 80)) *
          (Math.sin(a) +
            0.21 * Math.sin(2 * a + 0.11 * Math.sin(7 * t)) +
            0.09 * Math.sin(3.008 * a) * Math.exp(-t * 9))
        )
      },
      pan,
    )
  }
  const harmony = [
    [38, 57, 61, 64, 66],
    [42, 57, 61, 64, 68],
    [35, 54, 57, 61, 64],
    [31, 55, 59, 62, 69],
  ]
  for (let bar = 0; bar < 16; bar++) {
    const chords = harmony[bar % 4],
      start = bar * 2
    const lift = bar === 9 || bar === 10 ? 0.55 : 1
    tone(start, chords[0], 0.17 * lift, 1.9, 0, 1.2)
    for (let k = 1; k < 5; k++)
      tone(start + 0.023 * k, chords[k], 0.048 * lift, 2.4, (k - 2.5) * 0.24, 0.85)
    for (const [j, key] of [
      [0, 2],
      [3, 4],
      [5, 3],
      [6, 1],
    ]) {
      if (bar === 15 && j > 0) continue
      const at = start + j * 0.25
      tone(at, chords[key] + 12, 0.08 * lift, 0.9, 0.2 * Math.sin(at), 5.3)
      tone(at + 0.375, chords[key] + 12, 0.019 * lift, 0.65, -0.3, 6)
    }
    if (bar !== 15 && bar !== 9)
      for (const step of [0, 3, 5]) {
        const at = start + step * 0.25
        cue(
          at,
          0.37,
          (t) => 0.2 * Math.exp(-t * 12) * Math.sin(tau * (54 * t + 1.93 * (1 - Math.exp(-31 * t)))),
        )
      }
    if (bar >= 2 && bar < 15)
      for (const step of [1, 3, 5, 7]) {
        let previous = 0
        cue(
          start + step * 0.25,
          0.105,
          (t) => {
            const x = jitter(),
              hi = x - previous
            previous = x
            return 0.023 * lift * hi * Math.exp(-t * 37)
          },
          step % 3 ? 0.38 : -0.35,
        )
      }
  }
  for (const change of [5, 9.5, 13.5, 17.5, 22.5, 27.5]) {
    let filtered = 0
    cue(
      change - 0.32,
      0.45,
      (t) => {
        filtered += 0.18 * (jitter() - filtered)
        return Math.sin((Math.PI * t) / 0.45) ** 2 * filtered * 0.064
      },
      0,
    )
  }
  tone(25.28, 78, 0.115, 1.12, -0.17, 2.85)
  tone(25.52, 81, 0.082, 1.25, 0.25, 2.8)
  let maximum = 0
  for (let k = 0; k < pcm.length; k++) {
    const t = k / (2 * rate)
    pcm[k] *= Math.min(1, t * 8, (seconds - t) / 1.2)
    maximum = Math.max(maximum, Math.abs(pcm[k]))
  }
  for (let k = 0; k < pcm.length; k++) pcm[k] *= 0.72 / maximum
  const out = path.join(dir, 'score.raw')
  fs.writeFileSync(out, Buffer.from(pcm.buffer))
  return out
}
function frames(src, tmp, name) {
  const file = path.join(tmp, name + '.rgba')
  const w = 720,
    h = 526,
    stride = w * h * 4
  execFileSync(encoder, [
    '-hide_banner',
    '-loglevel',
    'error',
    '-threads',
    '2',
    '-i',
    src,
    '-an',
    '-t',
    '5',
    '-vf',
    'fps=30,scale=720:526',
    '-pix_fmt',
    'rgba',
    '-threads',
    '1',
    '-f',
    'rawvideo',
    file,
  ])
  assert.equal(fs.statSync(file).size, 150 * stride)
  const fd = fs.openSync(file, 'r'),
    buffer = Buffer.alloc(stride)
  const surface = createCanvas(w, h)
  const layer = surface.getContext('2d')
  return {
    at(n) {
      assert.equal(stride, fs.readSync(fd, buffer, 0, stride, n * stride))
      layer.putImageData(
        new ImageData(new Uint8ClampedArray(buffer.buffer, buffer.byteOffset, buffer.byteLength), w, h),
        0,
        0,
      )
      return surface
    },
    close() {
      fs.closeSync(fd)
    },
  }
}
function peaks() {
  const raw = execFileSync(encoder, [
    '-loglevel',
    'error',
    '-i',
    a,
    '-t',
    '5',
    '-ac',
    '1',
    '-ar',
    '8000',
    '-f',
    'f32le',
    'pipe:1',
  ])
  const samples = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4)
  const bars = Array.from({ length: 82 }, (_, i) => {
    let n = 0
    for (
      let j = Math.floor((i * samples.length) / 82);
      j < Math.floor(((i + 1) * samples.length) / 82);
      j++
    )
      n += samples[j] ** 2
    return n ** 0.32
  })
  const high = Math.max(...bars)
  return bars.map((x) => x / high)
}
async function render(tmp) {
  for (const name of [
    'walk-found',
    'walk-inbox',
    'walk-review',
    'walk-replay',
    'paused',
    'walk-resume',
  ]) {
    stills[name] = await loadImage(path.join(input, name + '.png'))
  }
  const near = frames(a, tmp, 'near'),
    far = frames(b, tmp, 'received'),
    wave = peaks()
  const sample = process.env.OA_SAMPLE_FRAMES
  let child, done
  if (sample) fs.mkdirSync(sample, { recursive: true })
  else {
    const audio = music(tmp)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    child = spawn(
      encoder,
      [
        '-nostdin',
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        '-f',
        'rawvideo',
        '-pix_fmt',
        'rgba',
        '-video_size',
        width + 'x' + height,
        '-r',
        String(fps),
        '-i',
        'pipe:0',
        '-f',
        'f32le',
        '-ar',
        '48000',
        '-ac',
        '2',
        '-i',
        audio,
        '-map_metadata',
        '-1',
        '-c:v',
        'libx264',
        '-preset',
        'fast',
        '-threads',
        '3',
        '-crf',
        '16',
        '-pix_fmt',
        'yuv420p',
        '-g',
        '60',
        '-c:a',
        'aac',
        '-b:a',
        '160k',
        '-movflags',
        '+faststart',
        target,
      ],
      { stdio: ['pipe', 'ignore', 'inherit'] },
    )
    done = once(child, 'exit')
  }
  try {
    for (let i = 0; i < fps * seconds; i++) {
      if (sample && ![64, 201, 363, 493, 563, 646, 746, 783, 890].includes(i)) continue
      const t = i / fps
      let l, r
      if (i < 150) l = near.at(i)
      if (i >= 675 && i < 825) {
        l = near.at(i - 675)
        r = far.at(i - 675)
      }
      draw(t, l, r, wave)
      if (sample)
        fs.writeFileSync(path.join(sample, 'shot-' + i + '.png'), cinema.toBuffer('image/png'))
      else {
        const data = cinema.data()
        if (!child.stdin.write(data)) await once(child.stdin, 'drain')
        if (i % 150 === 0) console.log('Frame ' + i + ' / ' + fps * seconds)
      }
    }
    if (child) {
      child.stdin.end()
      assert.equal((await done)[0], 0)
    }
  } finally {
    if (child && child.exitCode === null) child.kill('SIGTERM')
    near.close()
    far.close()
  }
}
const tmp = fs.mkdtempSync(path.join(process.env.SAPO_BULK || os.tmpdir(), 'other-angle-film-'))
render(tmp)
  .finally(() => fs.rmSync(tmp, { recursive: true, force: true }))
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
