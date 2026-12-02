import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import './globals.css'

const configuredOrigin = process.env.APP_URL
const metadataOrigin =
  configuredOrigin && /^https?:\/\//i.test(configuredOrigin)
    ? configuredOrigin
    : 'http://localhost:3000'

export const metadata: Metadata = {
  metadataBase: new URL(metadataOrigin),
  title: {
    default: 'Magestade Pura Digital',
    template: '%s | Magestade Pura Digital',
  },
  description: 'Serviços empresariais geridos, com processos, pessoas e operações acompanhados numa plataforma segura.',
  applicationName: 'Magestade Pura Digital',
  openGraph: {
    type: 'website',
    locale: 'pt_AO',
    siteName: 'Magestade Pura Digital',
    title: 'Magestade Pura Digital',
    description: 'Serviços empresariais geridos, com processos, pessoas e operações acompanhados numa plataforma segura.',
  },
}

export default function RootLayout({
  children,
}: {
  children: ReactNode
}) {
  return (
    <html lang="pt">
      <body>{children}</body>
    </html>
  )
}
