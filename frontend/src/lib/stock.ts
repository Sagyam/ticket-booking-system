/** Each tier prints on its own colour of ticket stock, on the list and on the issued tickets. */
export type Stock = 'rose' | 'sea' | 'bone'

const KNOWN: Record<string, Stock> = { vip: 'rose', front_row: 'sea', ga: 'bone' }
const CYCLE: Stock[] = ['rose', 'sea', 'bone']

export function stockFor(code: string, index: number): Stock {
  return KNOWN[code] ?? CYCLE[index % CYCLE.length]!
}
