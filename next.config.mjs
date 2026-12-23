const preview = process.env.LABCARE_PREVIEW === '1'
export default {
  poweredByHeader: false,
  devIndicators: false,
  experimental: { cpus: 2, optimizePackageImports: ['lucide-react'] },
  ...(preview
    ? { output: 'export', pageExtensions: ['jsx', 'tsx'] }
    : {
        async headers() {
          return [
            {
              source: '/:path*',
              headers: [
                { key: 'X-Frame-Options', value: 'DENY' },
                { key: 'X-Content-Type-Options', value: 'nosniff' },
                { key: 'Referrer-Policy', value: 'no-referrer' },
                { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
              ],
            },
            {
              source: '/studio.svg',
              headers: [
                { key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' },
              ],
            },
          ]
        },
      }),
  env: { NEXT_PUBLIC_LAB_PREVIEW: preview ? '1' : '0' },
}
