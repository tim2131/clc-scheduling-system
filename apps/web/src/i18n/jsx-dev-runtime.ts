// 開發模式用的版本（保留 React 的除錯資訊）
import { type ElementType, type Key } from 'react'
import * as R from 'react/jsx-dev-runtime'
import { localize } from './localize'

type Props = Record<string, unknown>
type JsxDev = (type: ElementType, props: Props, key: Key | undefined, ...rest: unknown[]) => unknown
const dev = (R as unknown as { jsxDEV: JsxDev }).jsxDEV
export const Fragment = R.Fragment
export const jsxDEV: JsxDev = (type, props, key, ...rest) => dev(type, localize(type, props), key, ...rest)
