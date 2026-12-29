import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Điện Lạnh Minh Nhật – Dịch vụ điện lạnh tại Cần Thơ',
    short_name: 'Minh Nhật',
    description: 'Sửa chữa, vệ sinh, lắp đặt máy lạnh, máy giặt, tủ lạnh và điện nước tận nơi tại Cần Thơ.',
    start_url: '/',
    display: 'standalone',
    background_color: '#F2F7FF',
    theme_color: '#F2F7FF',
    orientation: 'portrait',
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
      },
      {
        src: '/icons/apple-touch-icon.png',
        sizes: '180x180',
        type: 'image/png',
      },
    ],
  };
}
