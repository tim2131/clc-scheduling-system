// 姓名拼音：王大明 → Wang Ta-Ming（威妥瑪式，臺灣護照常用）。
// 表裡沒有的字會整個維持中文，要支援新的字在下面加一組「字＋拼音」即可。
// 正式系統建議直接在教師資料加「英文姓名」欄位；學生資料本來就有，不會用到這裡
const SOUND = new Map(
  '作Tso 佩Pei 佳Chia 俊Chun 傑Chieh 冠Kuan 劉Liu 大Ta 君Chun 吳Wu 周Chou 品Pin 員Yuan 哲Che 妍Yen 妤Yu 婷Ting 子Tzu 宇Yu 宏Hung 宗Tsung 家Chia 建Chien 張Chang 志Chih 思Ssu 怡Yi 恩En 惠Hui 承Cheng 教Chiao 文Wen 明Ming 晴Ching 曾Tseng 李Li 林Lin 柏Po 楊Yang 欣Hsin 洪Hung 涵Han 淑Shu 王Wang 玲Ling 穎Ying 系Hsi 美Mei 翔Hsiang 翰Han 芬Fen 蔡Tsai 許Hsu 詩Shih 謝Hsieh 豪Hao 賴Lai 郭Kuo 鄭Cheng 陳Chen 雅Ya 黃Huang 小Hsiao 何Ho 阮Juan 金Chin 敏Min 佐Tso 藤Teng 咲Hsiao 華Hua 艾Ai 瑪Ma 布Pu 迪Ti 皮Pi 耶Yeh 安An 娜Na 生Sheng 測Tse 試Shih 新Hsin 同Tung 事Shih 潔Chieh 彥Yen 廷Ting 珊Shan 琪Chi 芳Fang 強Chiang 偉Wei 娟Chuan 慧Hui 心Hsin 如Ju 真Chen 玉Yu 秀Hsiu 英Ying 國Kuo 正Cheng 仁Jen 信Hsin 義Yi 高Kao 徐Hsu 孫Sun 朱Chu 胡Hu 葉Yeh 江Chiang 呂Lu 蘇Su 羅Lo 潘Pan 簡Chien 鍾Chung 游Yu 詹Chan 沈Shen 趙Chao 盧Lu 梁Liang 顏Yen 柯Ko 翁Weng 魏Wei 戴Tai 方Fang 宋Sung 范Fan 杜Tu 傅Fu 侯Hou 曹Tsao 薛Hsueh 丁Ting 馬Ma 董Tung 唐Tang 卓Cho 藍Lan 馮Feng 姚Yao 石Shih 田Tien 康Kang 汪Wang 白Pai 鄒Tsou 尤Yu 巫Wu 鐘Chung 涂Tu 龔Kung 嚴Yen 韓Han 黎Li 溫Wen 邱Chiu 彭Peng 廖Liao'
    .split(' ')
    .map((x) => [x[0]!, x.slice(1)]),
)
const SURNAMES =
  '陳林黃張李王吳劉蔡楊許鄭謝郭洪曾周賴何阮金徐孫朱胡葉江呂蘇羅潘簡鍾游詹沈趙盧梁顏柯翁魏戴方宋范杜傅侯曹薛丁馬董唐卓藍馮姚石田康汪白鄒尤巫鐘涂龔嚴韓黎溫高邱彭廖'

/** 不像姓名（或有不認得的字）就回傳空字串 */
export function romanize(s: string) {
  const l = [...s]
  if (l.length < 2 || l.length > 4 || !SURNAMES.includes(l[0]!) || !l.every((c) => SOUND.has(c))) return ''
  const [family, ...given] = l.map((c) => SOUND.get(c)!)
  return `${family} ${given.join('-')}`
}
/** 頭像上的一個字：王 → W */
export const initial = (s: string) => (s.length === 1 && SURNAMES.includes(s) ? SOUND.get(s)![0]! : '')
