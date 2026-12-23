// 取代 React 內建的 jsx()：先換成目前的語言再產生元素（在 vite.config.ts 的 jsxImportSource 指定）
import { type ElementType, type Key } from 'react'
import * as R from 'react/jsx-runtime'
import { localize } from './localize'

type Props = Record<string, unknown>
export const Fragment = R.Fragment
export const jsx = (type: ElementType, props: Props, key?: Key) => R.jsx(type, localize(type, props), key)
export const jsxs = (type: ElementType, props: Props, key?: Key) => R.jsxs(type, localize(type, props), key)
