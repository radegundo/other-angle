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
if (!input || !fs.existsSync(path.join(input, 'replay-089.png')))
  throw Error('Set OA_FILM_FRAMES=1 and OA_SCREENSHOTS for the recovery test. See docs/interview.md.')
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
// The only pictures are the two camera excerpts and the browser under test.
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
for (const [file, alias] of [
  ['@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', 'Inter'],
  ['@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2', 'Plex'],
])
  assert(GlobalFonts.registerFromPath(path.join(root, 'web/node_modules', file), alias))

const paper = '#f5f5f6',
  quiet = '#b6b6bb',
  yellow = '#ffcc32',
  dark = '#121213'
const clamp = (x) => Math.max(0, Math.min(1, x))
function ramp(i, start, end) {
  const u = clamp((i - start) / (end - start))
  return u * u * (3 - 2 * u)
}
function type(text, x, y, size, color = paper, weight = 500, family = 'Inter', limit = 1250 - x) {
  ctx.fillStyle = color
  ctx.font = weight + ' ' + size + 'px ' + family
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  ctx.letterSpacing = (family === 'Plex' ? 0 : -0.026 * size) + 'px'
  const measured = ctx.measureText(text).width
  assert(measured <= limit, 'Caption too wide: ' + text + ' ' + measured)
  ctx.fillText(text, x, y)
}
function fill(x, y, w, h, color) {
  ctx.fillStyle = color
  ctx.fillRect(x, y, w, h)
}
function lockup(x, y, s) {
  ctx.drawImage(stills.mark, x - s * 0.2, y - s * 0.75, s * 1.35, s * 1.35)
  type('Other Angle', x + s * 1.2, y + s * 0.12, s * 0.77, paper, 600)
}
function loadCapture(name) {
  return loadImage(path.join(input, name + '.png'))
}
const motion = (take, index) => loadCapture(take + '-' + String(index).padStart(3, '0'))

// This moves the crop between a shot and its exact viewer bounds in Chromium.
// The source image keeps its aspect ratio throughout the cut.
function pull(image, amount, top) {
  assert.equal(image.width, 1440)
  const full = Math.max(image.width, (image.height * 16) / 9)
  const scale = 1280 / (614 + (full - 614) * amount)
  const x = 238 * (1 - amount) + (image.width - full) * 0.5 * amount
  ctx.drawImage(
    image,
    -x * scale,
    -top * (1 - amount) * scale,
    image.width * scale,
    image.height * scale,
  )
}
function label(id, name, opacity) {
  ctx.save()
  ctx.globalAlpha = opacity
  const shade = ctx.createLinearGradient(0, 522, 0, 720)
  shade.addColorStop(0, 'rgba(0,0,0,0)')
  shade.addColorStop(1, 'rgba(0,0,0,0.87)')
  fill(0, 522, 1280, 198, shade)
  fill(54, 634, 31, 31, yellow)
  type(id, 63, 657, 21, dark, 600, 'Plex')
  type(name, 99, 659, 28, paper, 560)
  ctx.restore()
}
// Scroll a full-page screenshot, with the same scale across every guest view.
function guest(image, y, heading, detail, figure, unit) {
  assert.equal(image.width, 390)
  const w = 415,
    h = 720,
    r = w / 390
  const top = Math.max(0, Math.min(y, image.height - h / r))
  ctx.drawImage(image, 0, top, 390, h / r, 770, 0, w, h)
  lockup(85, 87, 28)
  type(heading, 85, 275, 45, paper, 590, 'Inter', 655)
  type(detail, 85, 321, 26, quiet, 430, 'Inter', 650)
  fill(85, 460, 594, 1, '#414145')
  type(figure, 83, 540, 49, yellow, 500, 'Plex', 655)
  type(unit, 86, 583, 22, quiet, 460, 'Inter', 650)
}
async function draw(i, near, far) {
  fill(0, 0, 1280, 720, dark)
  if (i < 150) {
    ctx.drawImage(near.at(i), 0, 0)
    label('A', 'Artemis I  /  Pad 933', 1 - ramp(i, 64, 71))
    label('A', 'The exhaust hides liftoff.', ramp(i, 71, 79) * (1 - ramp(i, 140, 149)))
  } else if (i < 240) {
    pull(stills['walk-source'], ramp(i, 150, 172), 136)
  } else if (i < 315) {
    guest(
      stills['walk-inbox'],
      0,
      'Ask for five seconds.',
      'The original stays on the first device.',
      '7,144 bytes',
      'Sound request received by the second device',
    )
  } else if (i < 410) {
    guest(
      stills['walk-found'],
      262 * ramp(i, 323, 382),
      'Match by sound.',
      'The guest searches their own footage.',
      '00:07.340',
      'Start of the same moment on the VAB roof',
    )
  } else if (i < 510) {
    guest(
      await motion('review', i - 380),
      272 * ramp(i, 427, 488),
      'Review before sending.',
      'The guest sees the exact file first.',
      '5.000 s',
      'Silent excerpt  /  ' + (report.size / 1048576).toFixed(2) + ' MiB',
    )
  } else if (i < 578) {
    guest(
      stills.paused,
      0,
      'The reply gets lost.',
      'We dropped it after the first write.',
      '128 KiB',
      'Saved by the server before the interruption',
    )
  } else if (i < 660) {
    guest(
      stills['walk-resume'],
      258,
      'Reload and resume.',
      'The server confirms where to continue.',
      report.offsets[1].toLocaleString('en-US'),
      'Upload offset in bytes after reloading',
    )
  } else if (i < 720) {
    // Leave the actual delivery receipt on screen before the synced replay.
    const first = stills['replay-000']
    const amount = ramp(i, 692, 719)
    const scale = 1280 / (616 + ((first.height * 16) / 9 - 616) * amount)
    ctx.drawImage(
      first,
      (((first.height * 16) / 9 - 1440) / 2) * amount * scale,
      720 - first.height * scale,
      1440 * scale,
      first.height * scale,
    )
  } else if (i < 810) {
    const shot = await motion('replay', i - 720)
    pull(shot, 1 - ramp(i, 794, 809), 139)
  } else if (i < 870) {
    ctx.drawImage(far.at(i - 720), 0, 0)
    label('B', 'VAB roof  /  Received clip', ramp(i, 810, 816))
  } else {
    lockup(85, 287, 68)
    type('github.com/radegundo/other-angle', 85, 384, 27, yellow, 500, 'Plex')
    type('Artemis I footage and launch audio courtesy of NASA.', 85, 602, 21, quiet)
    type('Both shots share a soundtrack. Replay uses audio from A.', 85, 635, 21, quiet)
  }
}
function frames(src, tmp, name, first, count) {
  const file = path.join(tmp, name + '.rgba')
  const w = 1280,
    h = 720,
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
    '-ss',
    String(first / fps),
    '-frames:v',
    String(count),
    '-vf',
    'fps=30,scale=1280:720',
    '-pix_fmt',
    'rgba',
    '-threads',
    '1',
    '-f',
    'rawvideo',
    file,
  ])
  assert.equal(fs.statSync(file).size, count * stride)
  const fd = fs.openSync(file, 'r'),
    buffer = Buffer.alloc(stride)
  const surface = createCanvas(w, h)
  const layer = surface.getContext('2d')
  return {
    at(n) {
      assert.equal(stride, fs.readSync(fd, buffer, 0, stride, (n - first) * stride))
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
async function render(tmp) {
  for (const name of [
    'walk-source',
    'walk-inbox',
    'walk-found',
    'paused',
    'walk-resume',
    'replay-000',
  ]) {
    stills[name] = await loadCapture(name)
  }
  stills.mark = await loadImage(path.join(root, 'web/public/icon-192.png'))
  const sample = process.env.OA_SAMPLE_FRAMES
  const near = frames(a, tmp, 'near', 0, 150)
  const far = frames(b, tmp, 'received', 90, 60)
  let child, done
  if (sample) fs.mkdirSync(sample, { recursive: true })
  else {
    fs.mkdirSync(path.dirname(target), { recursive: true })
    // Camera B is the verified, silent transfer. Use only A for both passes.
    const rate = 48000
    const excerpt = execFileSync(encoder, [
      '-nostdin',
      '-loglevel',
      'error',
      '-i',
      a,
      '-vn',
      '-t',
      '5',
      '-ac',
      '1',
      '-ar',
      String(rate),
      '-af',
      'volume=1dB,afade=t=in:st=0:d=0.07,afade=t=out:st=4.75:d=0.25',
      '-f',
      'f32le',
      'pipe:1',
    ])
    const perSecond = rate * 4
    assert.equal(excerpt.length, 5 * perSecond)
    const program = Buffer.alloc(seconds * perSecond)
    excerpt.copy(program, 0)
    excerpt.copy(program, 24 * perSecond)
    const track = path.join(tmp, 'launch-audio.f32')
    fs.writeFileSync(track, program)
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
        '-ac',
        '1',
        '-ar',
        String(rate),
        '-i',
        track,
        '-map',
        '0:v:0',
        '-map',
        '1:a:0',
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
    const samples = new Set([
      64, 147, 160, 201, 267, 363, 409, 428, 493, 524, 563, 609, 646, 683, 746, 783, 794, 803, 810, 852,
      890,
    ])
    for (let i = 0; i < fps * seconds; i++) {
      if (sample && !samples.has(i)) continue
      await draw(i, near, far)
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
