/* Recut the two original NASA camera segments from a local 4K master.
 * See docs/footage.md. Do not fetch a multi-GB file during a normal build.
 * Neither clip's timecode nor its framing enters the audio search.
 */
const { execFileSync } = require('node:child_process')
const path = require('node:path')
const fs = require('node:fs')
const ff =
  process.env.FFMPEG ||
  execFileSync('python', ['-c', 'import imageio_ffmpeg as f; print(f.get_ffmpeg_exe())'])
    .toString()
    .trim()
const master = process.argv[2] || process.env.ARTEMIS_MASTER
if (!master || !fs.existsSync(master))
  throw new Error('Provide the NASA master with ARTEMIS_MASTER. See docs/footage.md.')
const out = path.resolve(__dirname, '../public/demo')
function transcode(args) {
  execFileSync(ff, ['-loglevel', 'error', '-nostdin', '-xerror', '-y', ...args], {
    stdio: ['ignore', 'ignore', 'inherit'],
  })
}
function shot(name, start, duration, poster) {
  const dst = path.join(out, name)
  transcode([
    '-ss',
    String(start),
    '-threads',
    '3',
    '-i',
    master,
    '-map',
    '0:v:0',
    '-map',
    '0:a:0',
    '-map_metadata',
    '-1',
    '-t',
    String(duration),
    '-vf',
    'fps=30,scale=1280:720:flags=lanczos,setsar=1',
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-threads',
    '3',
    '-crf',
    '20',
    '-maxrate',
    '5M',
    '-bufsize',
    '8M',
    '-pix_fmt',
    'yuv420p',
    '-g',
    '15',
    '-keyint_min',
    '15',
    '-sc_threshold',
    '0',
    '-movflags',
    '+faststart',
    '-c:a',
    'aac',
    '-ac',
    '1',
    '-ar',
    '44100',
    '-b:a',
    '112k',
    dst + '.mp4',
  ])
  transcode([
    '-ss',
    String(poster),
    '-i',
    dst + '.mp4',
    '-frames:v',
    '1',
    '-c:v',
    'libwebp',
    '-quality',
    '90',
    dst + '.webp',
  ])
}
shot('launch_a', 1065.8, 6, 70 / 30)
shot('launch_b', 238.6910884, 14, 7.34 + 70 / 30)
