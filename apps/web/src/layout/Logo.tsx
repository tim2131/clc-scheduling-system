// 去識別化的示範標誌（取代原學校校徽），白色線條放在橘色頁首上
export function Logo({ title = '示範大學 華語中心' }: { title?: string }) {
  return (
    <svg viewBox="0 0 650 110" height="100%" role="img" aria-label={title} style={{ display: 'block', width: 'auto' }}>
      <g fill="none" stroke="#fff" strokeWidth="5">
        <circle cx="55" cy="55" r="44" />
        <path d="M30 70V44l25-14 25 14v26" strokeLinejoin="round" />
        <path d="M42 70V54h26v16M24 74h62" strokeLinecap="round" />
      </g>
      <text
        x="118"
        y="58"
        fill="#fff"
        fontSize="40"
        fontWeight="700"
        letterSpacing="3"
        fontFamily="'Noto Sans TC',sans-serif"
      >
        示範大學 華語中心
      </text>
      <text x="120" y="88" fill="#fff" fontSize="17" letterSpacing="1.2" opacity=".92" fontFamily="Inter,sans-serif">
        DEMO UNIVERSITY · CHINESE LANGUAGE CENTER
      </text>
    </svg>
  )
}
