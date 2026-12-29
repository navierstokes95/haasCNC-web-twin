export interface NCProgram {
  name: string
  text: string
}
export function programTitle(source: string) {
  return source.match(/^\s*O\d+\s*\(([^)]*)\)/im)?.[1]
}
const load = (files: Record<string, string>): NCProgram[] =>
  Object.entries(files).map(([path, text]) => ({ name: path.split('/').pop()!, text: text.trim() }))
export const samples = load(
  import.meta.glob<string>('../../examples/*.nc', { query: '?raw', import: 'default', eager: true }),
)
export const icutSamples = load(
  import.meta.glob<string>('../../examples/icut4000/*.nc', { query: '?raw', import: 'default', eager: true }),
)
export const st10Samples = load(
  import.meta.glob<string>('../../examples/st10/*.nc', { query: '?raw', import: 'default', eager: true }),
)
