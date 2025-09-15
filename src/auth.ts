
import jwt from 'jsonwebtoken'
import { Request, Response, NextFunction } from 'express'
const secret = process.env.JWT_SECRET || 'dev'
export function signJwt(payload: object) {
  return jwt.sign(payload, secret, { expiresIn: '7d' })
}
export function auth(req: Request, res: Response, next: NextFunction) {
  const h = req.headers.authorization || ''
  const t = h.startsWith('Bearer ') ? h.slice(7) : null
  if (!t) return res.status(401).json({ error: 'unauthorized' })
  try {
    const data = jwt.verify(t, secret) as any
    ;(req as any).userId = data.sub
    next()
  } catch {
    return res.status(401).json({ error: 'unauthorized' })
  }
}
