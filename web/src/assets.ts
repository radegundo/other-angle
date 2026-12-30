// The portable build embeds the same engine, footage and fonts and has no relay.
const embedded = document.getElementById('offline-resources')
const resources: Record<string, string> = embedded ? JSON.parse(embedded.textContent || '{}') : {}
export const portable = !!embedded || location.protocol === 'file:'
export const asset = (path: string) => resources[path] ?? path
export async function example(which: 'a' | 'b' | 'repeat' | 'miss') {
  const id = which === 'a' || which === 'b' ? 'launch_' + which : which
  const r = await fetch(asset('/demo/' + id + '.mp4'))
  if (!r.ok) throw Error('The practice videos could not be opened. Reload to try again.')
  return new File(
    [await r.blob()],
    {
      a: 'Pad 933.mp4',
      b: 'Wide 907.mp4',
      repeat: 'Repeated countdown.mp4',
      miss: 'Earlier recording.mp4',
    }[which],
    { type: 'video/mp4' },
  )
}
