import type { MetadataRoute } from 'next';
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Tashmak Design & Print', short_name: 'Tashmak', description: 'Quotes, jobs and production', start_url: '/', scope: '/', display: 'standalone', orientation: 'portrait',
    background_color: '#0d1214', theme_color: '#0d1214',
    icons: [
      { src: '/brand/app-icon-64.png?v=20261217-bold-mark', sizes: '64x64', type: 'image/png', purpose: 'any' },
      { src: '/brand/icon-192.png?v=20261217-bold-mark', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/brand/icon-512.png?v=20261217-bold-mark', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/brand/icon-maskable-512.png?v=20261217-bold-mark', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
    ]
  };
}
