// Word-by-word program editing. The cursor rests on a word, a comment or the
// EOB at the end of each line.
export type Word = { line: number; index: number; start: number; end: number; text: string }

const pattern = /\([^)]*\)?|[A-Z:]\s*[+-]?[\d.]*|[^\sA-Z(]+/gi
export function lineWords(line: string) {
  return Array.from(line.replace(/;.*$/, '').matchAll(pattern), (m) => ({
    text: m[0].trim(),
    start: m.index,
    end: m.index + m[0].trimEnd().length,
  }))
}
export function programWords(source: string): Word[] {
  const words: Word[] = []
  let offset = 0
  source.split('\n').forEach((line, i) => {
    const list = lineWords(line)
    list.forEach((w, index) =>
      words.push({ line: i, index, start: offset + w.start, end: offset + w.end, text: w.text }),
    )
    const end = offset + line.replace(/\s*;?\s*$/, '').length
    words.push({ line: i, index: list.length, start: end, end: offset + line.length, text: ';' })
    offset += line.length + 1
  })
  return words
}
// Typed text with one space between words and a line break for every EOB.
export function normalize(input: string) {
  return input
    .split(';')
    .map((part) =>
      lineWords(part)
        .map(({ text }) => text.replace(/^([A-Z:])\s+/i, '$1'))
        .join(' '),
    )
    .join('\n')
}
export type Edited = { text: string; at: number }
// `at` is the offset of the last inserted word, where the cursor goes. Text that
// ends in EOB leaves the cursor there, so that the next word begins a new block.
export function insertWords(source: string, word: Word | undefined, input: string): Edited {
  let added = normalize(input)
  const ended = added.endsWith('\n')
  if (!word || !source.trim()) {
    const text = added.replace(/\n$/, '')
    return { text, at: ended ? text.length : text.length - 1 }
  }
  const eob = word.text === ';'
  const head = source.slice(0, word.end),
    tail = source.slice(word.end)
  if (eob) {
    // After an EOB the text begins a new block. Without its own EOB it joins the next one.
    const last = !tail
    const ownBlock = ended || last
    added = added.replace(/\n$/, '')
    const rest = last ? '' : tail.slice(1)
    return {
      text: head + '\n' + added + (last ? '' : ownBlock ? '\n' + rest : ' ' + rest),
      at: head.length + added.length + (ended ? 1 : 0),
    }
  }
  const rest = tail.replace(/^ +/, '')
  const closes = !rest || rest.startsWith('\n')
  if (closes) added = added.replace(/\n$/, '')
  const separator = !added ? '' : added.startsWith('\n') ? '' : ' '
  return {
    text: head + separator + added + (closes || added.endsWith('\n') ? rest : ' ' + rest),
    at: head.length + separator.length + Math.max(0, added.trimEnd().length - (ended ? 0 : 1)),
  }
}
export function alterWord(source: string, word: Word, input: string): Edited {
  const added = normalize(input).replace(/\n$/, '')
  if (word.text === ';') return insertWords(source, word, input)
  return {
    text: source.slice(0, word.start) + added + source.slice(word.end),
    at: word.start + Math.max(0, added.length - 1),
  }
}
export function deleteWord(source: string, word: Word): Edited {
  if (word.text === ';') {
    const next = source.slice(word.end + 1).trimStart()
    const head = source.slice(0, word.start)
    return { text: head + (head && next && !head.endsWith('\n') ? ' ' : '') + next, at: word.start }
  }
  const head = source.slice(0, word.start),
    tail = source.slice(word.end)
  const text = /(^|\n)$/.test(head) ? head + tail.replace(/^ +/, '') : head.trimEnd() + tail
  return { text, at: Math.min(word.start, text.length) }
}
export function deleteBlock(source: string, word: Word): Edited {
  const end = source.indexOf('\n', word.start)
  return { text: source.slice(0, word.start) + (end < 0 ? '' : source.slice(end + 1)), at: word.start }
}
