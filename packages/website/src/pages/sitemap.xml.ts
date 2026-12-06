import { PUBLIC_PAGES, SITE_URL } from '../site-config';
const LASTMOD = new Date().toISOString().slice(0, 10);
export function GET() {
  const urls = PUBLIC_PAGES.map(path => `<url><loc>${new URL(path, SITE_URL).href}</loc><lastmod>${LASTMOD}</lastmod></url>`).join('');
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
}
