import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { ButtonLoader } from './Loaders'
type Props = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary'|'dark'|'outline'|'lavender'|'danger'; loading?: boolean; children: ReactNode }
export default function Button({ variant = 'primary', loading, disabled, children, className = '', ...props }: Props) {
  return <button className={`btn btn-${variant} ${className}`} disabled={disabled || loading} {...props}>{loading ? <ButtonLoader>{typeof children === 'string' ? children : 'Working...'}</ButtonLoader> : children}</button>
}
