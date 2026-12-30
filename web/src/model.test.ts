import { describe, expect, it } from 'vitest'
import { audioPadding, levels, peaks, rank, time, type Recording } from './model'

const video = {
  levels: [],
  seconds: 12,
  pcm: new Float32Array(40000),
  file: new File([], 'First'),
} as Recording
const trace = (...entries: number[][]) => {
  const t = new Float32Array(101)
  for (const [i, v] of entries) t[i] = v
  return t
}
describe('choosing a moment', () => {
  it('respects the half-second exclusion and 20ms time step', () => {
    const [a, b] = peaks(video, trace([12, 0.85], [37, 0.843], [38, 0.4]))
    expect(a.seconds).toBe(0.24)
    expect(b.seconds).toBe(0.76)
  })
  it('rejects silence and weak or invalid retention', () => {
    expect(rank([], 0).hits).toEqual([])
    for (const score of [0, 0.24, Number.NaN]) {
      expect(rank(peaks(video, trace([0, score])), 1).state).toBe('absent')
    }
  })
  it('requires a choice for close peaks and for two similar files', () => {
    expect(rank(peaks(video, trace([1, 0.8], [50, 0.76])), 1).state).toBe('ambiguous')
    const audio = peaks(video, trace([2, 0.75], [60, 0.37]))
    const other = peaks({ ...video }, trace([80, 0.73], [90, 0.72]))
    expect(rank([...audio, ...other], 2).state).toBe('ambiguous')
    expect(rank(audio, 1).state).toBe('found')
  })
  it('compares a recording with only one legal window', () => {
    const result = rank(peaks(video, new Float32Array([0.8])), 1)
    expect(result.state).toBe('found')
    expect(result.hits[0].seconds).toBe(0)
  })
  it('puts all comparisons on one sorted scale', () => {
    const a = peaks(video, trace([2, 0.7], [68, 0.59]))
    const b = peaks({ ...video }, trace([5, 0.95], [54, 0.6]))
    const best = rank([...a, ...b], 2)
    expect(best.state).toBe('found')
    expect(best.hits[0].seconds).toBe(0.1)
  })
})
describe('timeline labels', () => {
  it('rounds centiseconds without displaying :60', () => {
    expect(time(59.999)).toEqual('01:00.00')
    expect(time(7.34)).toEqual('00:07.34')
  })
  it('draws a finite baseline at silence', () => {
    const waveform = levels(new Float32Array(40000))
    expect(waveform).toHaveLength(240)
    expect(waveform.every(Number.isFinite)).toBe(true)
  })
})

describe('mapping samples onto the video clock', () => {
  it('pads a late track without double-counting silence added by the decoder', () => {
    expect(audioPadding(0.8, 14.8, 14)).toBe(6400)
    expect(audioPadding(0.8, 14.8, 14.8)).toBe(0)
    expect(audioPadding(0.8, 14.8, 14.3)).toBe(4000)
  })
  it('ignores negative AAC priming and longer decoded tracks', () => {
    expect(audioPadding(-0.021, 14, 14)).toBe(0)
    expect(audioPadding(0.05, 14.05, 14.06)).toBe(0)
  })
})
