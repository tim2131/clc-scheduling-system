import { Icon } from '../ui/Icon'

/** 頁尾：聯絡資訊全部是示範資料 */
export function Footer() {
  return (
    <footer className="foot">
      <div className="in2">
        <div className="lg">
          <div style={{ height: 54, marginBottom: 22 }}>
            <svg
              viewBox="0 0 330 54"
              height="54"
              preserveAspectRatio="xMinYMid meet"
              style={{ maxWidth: '100%' }}
              role="img"
              aria-label="示範大學 智慧排課與分班系統"
            >
              <text x="0" y="24" fill="#fff" fontSize="22" fontWeight="700" letterSpacing="2">
                示範大學 智慧排課與分班系統
              </text>
              <text x="0" y="46" fill="#fff" fontSize="12" letterSpacing="1" opacity=".9">
                Smart Scheduling &amp; Placement (Demo)
              </text>
            </svg>
          </div>
          <div className="soc">
            <a href="#" aria-label="Facebook（示範）" onClick={(e) => e.preventDefault()}>
              <Icon n="fb" />
            </a>
            <a href="#" aria-label="Instagram（示範）" onClick={(e) => e.preventDefault()}>
              <Icon n="ig" />
            </a>
            <a href="#" aria-label="LINE（示範）" onClick={(e) => e.preventDefault()}>
              <Icon n="line" />
            </a>
            <a href="#" aria-label="YouTube（示範）" onClick={(e) => e.preventDefault()}>
              <Icon n="yt" />
            </a>
          </div>
        </div>
        <div>
          <h4>聯絡我們</h4>
          <p>電話：(02) 0000-0000 分機 1234</p>
          <p>傳真：(02) 0000-0001</p>
          <p>信箱：scheduling@demo-university.example</p>
          <p>地址：示範市大學路 1 號 本部校區 教學大樓 3F</p>
        </div>
      </div>
      <hr />
      <div className="cp">
        © {new Date().getFullYear()} Demo University · Smart Scheduling &amp; Placement
        <span>（作品集示範，資料皆為虛構）</span>
      </div>
    </footer>
  )
}
