// 平板、手機：欄位多的資料表改成卡片（每一列一張卡、每格前面標上欄名），不用左右滑。
// 這裡只負責標記：4 欄以內直接縮進畫面（.fit），其他加上 .ctbl 與欄名；什麼寬度變成卡片由 CSS 決定。
// 在 MutationObserver 裡同步處理，畫面出現前就標好，不會先閃一下表格
const name = (th: Element) => (th.textContent ?? '').trim()

function mark(t: HTMLTableElement) {
  if (t.matches('.ctbl:not([data-cards]),.avm')) return
  const rows = t.querySelectorAll('thead tr')
  const th = rows.length === 1 ? Array.from(rows[0]!.children) : []
  if (!th.length) return
  // classList.add 就算沒有變化也會觸發 MutationObserver，一定要先判斷，不然會無限循環
  if (th.length <= 4) {
    if (!t.classList.contains('fit')) t.classList.add('fit')
    return
  }
  // 彈窗裡的表格維持原樣；以星期為欄的對照表可以左右滑
  if ((t.closest('.mask') && !t.classList.contains('bwtbl')) || th.some((x) => /^(週一|Mon)$/.test(name(x)))) return
  if (!t.dataset.cards) t.dataset.cards = '1'
  if (!t.classList.contains('ctbl')) t.classList.add('ctbl')
  for (const r of t.querySelectorAll('tbody tr')) {
    let ttl = false
    Array.from(r.children).forEach((d, i) => {
      const n = th[i] ? name(th[i]!) : ''
      let c = ''
      let l = ''
      if (!n && d.querySelector('input[type=checkbox]')) c = 'ck'
      else if (!ttl) {
        ttl = true
        c = 'ttl'
      } else if (/^(操作|操作項目|功能|處理|Actions?)$/.test(n)) c = 'opc'
      else if (!name(d) && !d.querySelector('input,select,svg')) c = 'emp'
      else l = n.replace(/^下一季課程／級數$/, '下一季').replace(/（.*）$/, '')
      for (const k of ['ck', 'ttl', 'opc', 'emp'])
        if (d.classList.contains(k) !== (k === c)) d.classList.toggle(k, k === c)
      if (((d as HTMLElement).dataset.l ?? '') !== l) {
        if (l) (d as HTMLElement).dataset.l = l
        else delete (d as HTMLElement).dataset.l
      }
    })
  }
}
const run = () => document.querySelectorAll<HTMLTableElement>('#main .tbl, .mask .tbl').forEach(mark)

export function initTableCards() {
  run()
  new MutationObserver(run).observe(document.getElementById('app') ?? document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['class'],
  })
}
