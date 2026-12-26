import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { App } from './App'
import { initLang, useLang } from './i18n'
import './styles/palette.css'
import './styles/app.css'
import './styles/extra.css'
import './styles/phone.css'
import { initTableCards } from './ui/tableCards'

// 與原型相同：桌機依 1920 寬等比縮放，手機與平板維持原尺寸
function fitZoom() {
  const w = window.innerWidth
  const desk = w >= 1100
  const h = document.documentElement
  h.classList.toggle('dz', desk)
  const z = desk ? Math.min(1, Math.max(0.7, w / 1920)) : 1
  h.style.zoom = desk ? String(z) : ''
  h.style.setProperty('--z', String(z))
}
fitZoom()
window.addEventListener('resize', fitZoom)
const onScroll = () => document.documentElement.classList.toggle('scrolled', window.scrollY > 40)
window.addEventListener('scroll', onScroll, { passive: true })
initTableCards()

const qc = new QueryClient({
  defaultOptions: {
    queries: { refetchOnWindowFocus: false, retry: (n, e) => n < 1 && !(e as { status?: number }).status },
  },
})

/** 換語言時整個重新產生一次，所有文字都會是新的語言 */
function Root() {
  return <App key={useLang()} />
}
const root = createRoot(document.getElementById('app')!)
initLang().finally(() =>
  root.render(
    <StrictMode>
      <QueryClientProvider client={qc}>
        <BrowserRouter>
          <Root />
        </BrowserRouter>
      </QueryClientProvider>
    </StrictMode>,
  ),
)
