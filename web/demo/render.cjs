/* Generate original demo clips. Only the sound, never the offset, enters the matcher. */
const { createCanvas } = require('@napi-rs/canvas')
const { spawn, execFileSync } = require('node:child_process')
const fs = require('node:fs')
const { once } = require('node:events')
const path = require('node:path')
const os = require('node:os')
const { scene } = require('../../engine/reference.cjs')
const court = require('./court.cjs')
global.document = { createElement: () => createCanvas(720, 526) }
const ff =
  process.env.FFMPEG ||
  execFileSync('python', ['-c', 'import imageio_ffmpeg as f; print(f.get_ffmpeg_exe())'])
    .toString()
    .trim()
const out = path.resolve(__dirname, '../public/demo')
const r = 8000,
  fps = 30,
  tau = 2 * Math.PI
function noise(seed) {
  let state = seed
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2147483648 - 1
  }
}
function soundtrack(sec, offset, side) {
  const detail = scene(77)
  const rand = noise(175),
    sensor = noise(23 + side)
  const track = new Float32Array(5 * r)
  for (let i = 0; i < track.length; i++) {
    const t = i / r
    let y = 0.33 * detail[i]
    // Distant court ambience and three impacts with decaying resonances.
    for (const strike of [0.32, 0.83, 1.22, 3.98, 4.4]) {
      const dt = t - strike
      if (dt >= 0 && dt < 0.28)
        y +=
          Math.exp(-dt * 20) *
          (0.24 * Math.sin(tau * (117 * dt - 65 * dt * dt)) +
            0.18 * Math.sin(tau * 72 * dt) +
            0.11 * rand())
    }
    for (const mark of [1.01, 1.53, 3.76]) {
      const dt = t - mark
      if (dt >= 0 && dt < 0.14)
        y += 0.03 * Math.sin((Math.PI * dt) / 0.14) ** 2 * Math.sin(tau * (785 * dt + 2240 * dt * dt))
    }
    if (t > 2.56 && t < 3.12) y += rand() * 0.21 * Math.sin(((t - 2.56) / 0.56) * Math.PI) ** 2
    track[i] = y
  }
  const result = new Int16Array(r * sec)
  for (let i = 0; i < result.length; i++) {
    const n = i - Math.round(offset * r)
    const sound =
      (track[n] || 0) * (side ? 0.74 : 1) +
      (track[n - 4] || 0) * 0.05 +
      (track[n - 188] || 0) * (side ? 0.14 : 0.03)
    result[i] = Math.round(31000 * Math.max(-1, Math.min(1, sound + sensor() * (side ? 0.014 : 0.009))))
  }
  return result
}
async function render(dir, side, duration, offset) {
  const name = side ? 'court_b' : 'court_a'
  const audio = path.join(dir, name + '.s16')
  fs.writeFileSync(audio, Buffer.from(soundtrack(duration, offset, side).buffer))
  const canvas = createCanvas(720, 526)
  const draw = court(canvas, side)
  const child = spawn(
    ff,
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgba',
      '-s',
      '720x526',
      '-r',
      String(fps),
      '-i',
      'pipe:0',
      '-f',
      's16le',
      '-ar',
      String(r),
      '-ac',
      '1',
      '-i',
      audio,
      '-c:v',
      'libx264',
      '-preset',
      'medium',
      '-threads',
      '2',
      '-pix_fmt',
      'yuv420p',
      '-crf',
      '17',
      '-g',
      '120',
      '-c:a',
      'aac',
      '-ar',
      '48000',
      '-b:a',
      '80k',
      '-movflags',
      '+faststart',
      path.join(out, name + '.mp4'),
    ],
    { stdio: ['pipe', 'ignore', 'inherit'] },
  )
  const complete = once(child, 'exit')
  for (let i = 0; i < duration * fps; i++) {
    const t = i / fps - offset
    const time = 2.42 + (Math.max(-1, t) - 2.65) * 0.32
    draw(time)
    if (i === Math.round((offset + 2.35) * fps))
      fs.writeFileSync(path.join(out, name + '.webp'), canvas.toBuffer('image/webp', 92))
    if (!child.stdin.write(Buffer.from(canvas.data()))) await once(child.stdin, 'drain')
  }
  child.stdin.end()
  if ((await complete)[0] !== 0) throw Error('Encoding failed')
  console.log('Created', name, duration, 'seconds')
}
;(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oa-render-'))
  fs.mkdirSync(out, { recursive: true })
  try {
    await render(dir, 0, 6, 0)
    await render(dir, 1, 14, 7.34)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
