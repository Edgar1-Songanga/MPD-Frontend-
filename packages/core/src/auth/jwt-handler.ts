/**
 * @deprecated Do not use this class for platform authentication.
 * Supabase Auth is the authoritative identity and session provider.
 * This file remains temporarily for source compatibility while old
 * domain code is migrated; it is intentionally not exported by auth/index.
 */
import jwt, { type Secret, type SignOptions } from 'jsonwebtoken'
import type { RequestContext } from '../types/index.js'

export class JWTHandler {
  constructor(
    private readonly secret: Secret,
    private readonly expiresIn: SignOptions['expiresIn'] = '24h'
  ) {}

  async sign(context: Partial<RequestContext>): Promise<string> {
    return jwt.sign(context, this.secret, {
      expiresIn: this.expiresIn,
      algorithm: 'HS256',
    })
  }

  async verify(token: string): Promise<RequestContext> {
    try {
      const decoded = jwt.verify(token, this.secret, {
        algorithms: ['HS256'],
      }) as RequestContext
      return decoded
    } catch {
      throw new Error('Invalid token')
    }
  }
}
