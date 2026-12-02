import type { MetadataRoute } from 'next'

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/api',
          '/api/',
          '/auth/',
          '/login',
          '/signup',
          '/forgot-password',
          '/reset-password',
          '/unauthorized',
          '/platform',
          '/platform/',
          '/workspace',
          '/workspace/',
          '/client',
          '/client/',
          '/clients',
          '/clients/',
          '/client-unavailable',
          '/notifications',
        ],
      },
    ],
  }
}
