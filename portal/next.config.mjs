/** @type {import('next').NextConfig} */
const nextConfig = {
  devIndicators: false,
  // Server mode: portal dilayani `next start` di belakang nginx, sama seperti dashboard.
  // Tidak ada backend di portal ini — halaman tidak boleh memegang token agent.
  trailingSlash: true,
  images: { unoptimized: true },
};

export default nextConfig;
