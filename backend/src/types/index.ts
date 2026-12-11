import type { Request } from 'express'

export type AuthenticatedUser = {
  id: string
  email: string
  name: string
  isVerified: boolean
}

export interface AuthRequest extends Request {
  user?: AuthenticatedUser
}

export function getRouteParam(req: Request, name: string): string {
  const value = req.params[name]
  return Array.isArray(value) ? value[0] : value
}
