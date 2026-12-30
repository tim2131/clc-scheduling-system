import { randomInt } from 'node:crypto'

// 去掉容易看錯的字：0 O、1 l I
const SETS = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghjkmnpqrstuvwxyz', '23456789', '!@#$%&*']
const LENGTH = 12
const pick = (s: string) => s[randomInt(s.length)]!

/** 臨時密碼：大小寫英文、數字、符號都至少一個 */
export function tempPassword() {
  const p = SETS.map(pick)
  while (p.length < LENGTH) p.push(pick(SETS[0]! + SETS[1]! + SETS[2]!))
  for (let i = p.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[p[i], p[j]] = [p[j]!, p[i]!]
  }
  return p.join('')
}
