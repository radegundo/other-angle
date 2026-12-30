import { PACKET_BYTES, type Audio, type Bytes } from './model'
type Engine = {
  memory: WebAssembly.Memory
  source: (samples: number) => number
  request: () => number
  encode: () => number
  valid: () => number
  scan: () => number
  scores: () => number
}
export type Job = { operation: 'query' | 'scan' | 'validate'; samples?: Audio; packet?: Bytes }
self.onmessage = async ({ data }: MessageEvent<Job & { wasm: ArrayBuffer }>) => {
  try {
    const { operation, samples, packet, wasm } = data
    const engine = (await WebAssembly.instantiate(wasm)).instance.exports as unknown as Engine
    if (samples) {
      const offset = engine.source(samples.length)
      if (!offset) throw Error('Choose a video between 5 seconds and 5 minutes.')
      new Float32Array(engine.memory.buffer, offset, samples.length).set(samples)
    }
    const packetView = () => {
      const address = engine.request()
      return new Uint8Array(engine.memory.buffer, address, PACKET_BYTES)
    }
    if (operation === 'query') {
      if (!engine.encode())
        throw Error(
          'This moment is too quiet or steady. Choose a section with a voice, a beat or a cheer.',
        )
      self.postMessage({ result: packetView().slice() })
      return
    }
    if (!packet || packet.length !== PACKET_BYTES) throw Error('Choose a valid .angle request.')
    packetView().set(packet)
    if (!engine.valid())
      throw Error('This sound request is invalid or too quiet. Ask for a different moment.')
    if (operation === 'validate') self.postMessage({ result: packetView().slice() })
    else {
      const count = engine.scan()
      if (!count) throw Error('This recording could not be compared.')
      self.postMessage({
        result: new Float32Array(engine.memory.buffer, engine.scores(), count).slice(),
      })
    }
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'Could not run sound search.' })
  }
}
