const fs = require('node:fs'),
  path = require('node:path')
const { createCanvas, loadImage } = require('@napi-rs/canvas')
const out = path.resolve(__dirname, '../public')
;(async () => {
  const mark = await loadImage(path.join(out, 'mark.svg'))
  for (const n of [192, 512]) {
    const canvas = createCanvas(n, n)
    canvas.getContext('2d').drawImage(mark, 0, 0, n, n)
    fs.writeFileSync(path.join(out, 'icon-' + n + '.png'), canvas.toBuffer('image/png'))
  }
})()
