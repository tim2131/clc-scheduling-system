// 平板、手機：資料表比畫面寬時改成卡片（每一列一張卡、每格前面標上欄名），
// 不用左右滑、右邊的操作按鈕也不會被切掉。只處理真的放不下的表格；行事曆、課表不處理。
const SKIP = '.calwrap, .stu-week'
let raf = 0

function label(table: HTMLTableElement) {
  const heads = Array.from(table.querySelectorAll<HTMLTableCellElement>('thead tr:last-child th'))
  if (!heads.length) return
  const names = heads.flatMap((th) => Array(th.colSpan || 1).fill((th.textContent || '').trim()))
  table.querySelectorAll<HTMLTableRowElement>('tbody tr').forEach((tr) => {
    let i = 0
    Array.from(tr.cells).forEach((td) => {
      const n = names[i] || ''
      if (td.dataset.label !== n) td.dataset.label = n
      i += td.colSpan || 1
    })
  })
}

function update() {
  raf = 0
  const narrow = window.innerWidth < 1100
  document.querySelectorAll<HTMLElement>('.scroll').forEach((wrap) => {
    if (wrap.matches(SKIP)) return
    const table = wrap.querySelector<HTMLTableElement>(':scope > table')
    if (!table) return
    label(table)
    if (!narrow) { table.classList.remove('tbl-cards'); return }
    // 先用一般表格量寬度，放不下才改成卡片
    const was = table.classList.contains('tbl-cards')
    if (was) table.classList.remove('tbl-cards')
    const tooWide = table.scrollWidth > wrap.clientWidth + 4
    table.classList.toggle('tbl-cards', tooWide)
    wrap.classList.toggle('scroll-cards', tooWide)
  })
}
const schedule = () => { if (!raf) raf = requestAnimationFrame(update) }

export function initTableCards() {
  schedule()
  window.addEventListener('resize', schedule)
  new MutationObserver((list) => {
    // 只在表格或頁面內容變動時重算（自己改 class／data-label 不會觸發 childList）
    if (list.some((m) => m.type === 'childList')) schedule()
  }).observe(document.getElementById('app') || document.body, { childList: true, subtree: true })
}
