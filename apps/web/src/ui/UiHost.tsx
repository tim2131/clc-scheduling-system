import { Fragment, useEffect, useRef } from 'react'
import { Icon } from './Icon'
import { closeDrawer, closeModal, closeSnack, openModal, registerConfirm, useUi, type ConfirmOpts } from './store'

function ConfirmBody({ o }: { o: ConfirmOpts }) {
  const danger = o.kind === 'danger'
  return (
    <div className={'note' + (danger ? ' red' : '')} style={{ fontSize: 16 }}>
      <Icon n={danger ? 'warn' : 'excl'} c={danger ? '#b83a2e' : '#28737d'} />
      <div>{o.msg}</div>
    </div>
  )
}

registerConfirm(
  (o) =>
    new Promise<boolean>((resolve) => {
      let done = false
      const finish = (v: boolean) => {
        if (done) return
        done = true
        resolve(v)
      }
      const close = openModal({
        title: o.title,
        cls: 'sm',
        body: <ConfirmBody o={o} />,
        foot: (
          <>
            <button
              className={'btn big ' + (o.kind === 'danger' ? 'red' : 'ok')}
              id="okBtn"
              autoFocus
              onClick={() => {
                finish(true)
                close()
              }}
            >
              {o.okText}
            </button>
            {!o.alert && (
              <button className="btn big grey" onClick={() => close()}>
                <Icon n="undo" /> 返回取消
              </button>
            )}
          </>
        ),
        onClose: () => finish(!!o.alert),
      })
    }),
)

/** 掛在最外層，負責顯示 toast、snack、彈窗與抽屜 */
export function UiHost() {
  const ui = useUi()
  const modalRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      closeModal()
      closeDrawer()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  // 彈窗開啟時把焦點移進去，關閉後還給原本的元素（鍵盤使用者友善）
  useEffect(() => {
    if (!ui.modal) return
    const prev = document.activeElement as HTMLElement | null
    const el = modalRef.current
    // 有指定 autofocus 的才聚焦；否則聚焦彈窗本身，避免長表單一打開就捲到中間
    const first = el?.querySelector<HTMLElement>('[autofocus]')
    ;(first ?? el)?.focus({ preventScroll: true })
    el?.parentElement?.scrollTo(0, 0)
    return () => prev?.focus?.()
  }, [ui.modal?.id])

  return (
    <>
      {ui.modal && (
        <div
          className="mask"
          id="mask"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !ui.modal?.cls?.includes('nox')) closeModal()
          }}
        >
          <div
            className={'modal ' + (ui.modal.cls ?? '')}
            role="dialog"
            aria-modal="true"
            ref={modalRef}
            tabIndex={-1}
            style={{ outline: 'none' }}
          >
            {/* key：接著開下一個視窗時內容整個重來，不會留著上一筆 */}
            <Fragment key={ui.modal.id}>
              <header>
                {ui.modal.title}
                {!ui.modal.cls?.includes('nox') && (
                  <button className="x" aria-label="關閉" onClick={closeModal}>
                    <Icon n="x" />
                  </button>
                )}
              </header>
              {ui.modal.raw ? (
                ui.modal.body
              ) : (
                <>
                  <div className="mb">{ui.modal.body}</div>
                  {ui.modal.foot && <div className="mf">{ui.modal.foot}</div>}
                </>
              )}
            </Fragment>
          </div>
        </div>
      )}
      {ui.drawer && (
        <aside className="drawer" id="drawer" key={ui.drawer.id}>
          <header>
            {ui.drawer.title}
            <button aria-label="關閉" onClick={closeDrawer}>
              <Icon n="x" />
            </button>
          </header>
          <div className="db">{ui.drawer.body}</div>
        </aside>
      )}
      {ui.toast && (
        <div className="toast" role="status" key={ui.toast.id}>
          <Icon n={ui.toast.warn ? 'excl' : 'check'} c={ui.toast.warn ? '#ffc46b' : '#7ee0b5'} />
          {ui.toast.msg}
        </div>
      )}
      {ui.snack && (
        <div className="gsnack" id="gsnack" role="status" key={ui.snack.id}>
          <span>{ui.snack.msg}</span>
          {ui.snack.undo && (
            <button
              id="gUndo"
              onClick={() => {
                const u = ui.snack!.undo!
                closeSnack()
                u()
              }}
            >
              復原
            </button>
          )}
          <button className="x" aria-label="關閉" onClick={closeSnack}>
            ×
          </button>
        </div>
      )}
    </>
  )
}
