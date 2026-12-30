import {
  BlobSource,
  BufferTarget,
  CanvasSink,
  CanvasSource,
  Input,
  MP4,
  QTFF,
  WEBM,
  MATROSKA,
  Mp4OutputFormat,
  Output,
  WebMOutputFormat,
  canEncodeVideo,
} from 'mediabunny'
import { LENGTH, MAX_APPROVED, readyToEncode, type Tick } from './model'

export async function excerpt(
  file: File,
  start: number,
  signal: AbortSignal,
  tick: Tick,
): Promise<Blob> {
  if (!readyToEncode())
    throw Error(
      'Video export needs a browser with WebCodecs on HTTPS or localhost. You can still compare on this device.',
    )
  const input = new Input({ source: new BlobSource(file), formats: [MP4, QTFF, WEBM, MATROSKA] })
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track || !(await track.canDecode()))
      throw Error('This browser cannot re-encode the recording. Try an H.264 MP4 or WebM file.')
    const w = await track.getDisplayWidth(),
      h = await track.getDisplayHeight()
    const scale = Math.min(1, 1280 / Math.max(w, h))
    const width = Math.max(2, Math.round((w * scale) / 2) * 2),
      height = Math.max(2, Math.round((h * scale) / 2) * 2)
    const fps = 30,
      frames = LENGTH * fps
    const options = { width, height, frameRate: fps, bitrate: 3_000_000 }
    const mp4 = await canEncodeVideo('avc', options)
    if (!mp4 && !(await canEncodeVideo('vp8', options)))
      throw Error('No supported video encoder was found. Try a current desktop browser.')
    signal.throwIfAborted()
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) throw Error('This browser cannot draw the video frames.')
    const output = new Output({
      format: mp4 ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(),
      target: new BufferTarget(),
    })
    const source = new CanvasSource(canvas, {
      codec: mp4 ? 'avc' : 'vp8',
      bitrate: options.bitrate,
      keyFrameInterval: 1,
    })
    output.setMetadataTags({ creationTime: null })
    output.addVideoTrack(source, { frameRate: fps })
    // Decode from the keyframe but draw only frames whose PTS begins inside the approved interval.
    // Rebuilding a single video track also drops audio, thumbnails, edit lists and source metadata.
    const sink = new CanvasSink(track, { width, height, fit: 'contain', poolSize: 2 })
    await output.start()
    try {
      let written = 0,
        last: number | undefined
      async function fill(to: number) {
        while (written < to && written < frames) {
          signal.throwIfAborted()
          await source.add(written / fps, 1 / fps)
          written++
          if (written % 4 === 0) tick('Rendering a silent preview', written / frames)
        }
      }
      for await (const sample of sink.canvases(start, start + LENGTH)) {
        signal.throwIfAborted()
        const t = sample.timestamp - start
        if (t < -0.000001 || t >= LENGTH - 0.000001) continue
        if (last === undefined && t > 0.25)
          throw Error('This video has a gap at the chosen start. Choose another moment.')
        if (last !== undefined) await fill(Math.max(0, Math.ceil(t * fps - 0.00001)))
        ctx.drawImage(sample.canvas, 0, 0, width, height)
        last = t + sample.duration
      }
      if (last === undefined || Number(last) < LENGTH - 0.25)
        throw Error('The video ends before the full excerpt. Try another part.')
      await fill(frames)
      source.close()
      await output.finalize()
    } catch (error) {
      await output.cancel().catch(() => {})
      throw error
    }
    signal.throwIfAborted()
    const buffer = output.target.buffer
    if (!buffer || buffer.byteLength > MAX_APPROVED) throw Error('The exported clip exceeds 32 MiB.')
    return new Blob([buffer], { type: mp4 ? 'video/mp4' : 'video/webm' })
  } finally {
    input.dispose()
  }
}
