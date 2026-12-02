import type { MetadataRoute } from 'next'

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/api/',
          '/auth/',
          '/login',
          '/signup',
          '/forgot-password',
          '/reset-password',
          '/unauthorized',
          '/platform/',
          '/workspace/',
          '/client/',
          '/clients/',
          '/client-unavailable',
        ],
      },
    ],
  }
}
