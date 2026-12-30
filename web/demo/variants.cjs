const { execFileSync } = require('node:child_process')
const path = require('node:path')
const ff =
  process.env.FFMPEG ||
  execFileSync('python', ['-c', 'import imageio_ffmpeg as f; print(f.get_ffmpeg_exe())'])
    .toString()
    .trim()
const dir = path.resolve(__dirname, '../public/demo')
function variant(name, before, after) {
  execFileSync(ff, [
    '-loglevel',
    'error',
    '-y',
    ...before,
    '-i',
    path.join(dir, 'launch_b.mp4'),
    ...after,
    '-vf',
    'scale=640:360:flags=lanczos',
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-threads',
    '2',
    '-crf',
    '25',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-b:a',
    '56k',
    '-movflags',
    '+faststart',
    path.join(dir, name + '.mp4'),
  ])
}
variant('repeat', ['-stream_loop', '1'], ['-ss', '5', '-t', '22'])
variant('miss', [], ['-t', '6'])
