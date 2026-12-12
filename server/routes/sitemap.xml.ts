// server/routes/sitemap.xml.ts

function resolveSiteOrigin(event: any): string {
  const siteUrl = (useRuntimeConfig().public.siteUrl || '').replace(/\/$/, '');
  const isLocal = (u: string) =>
    !u || u.includes('localhost') || u.includes('127.0.0.1') || !u.startsWith('http');

  if (!isLocal(siteUrl)) return siteUrl;
  const reqOrigin = getRequestURL(event).origin;
  if (!isLocal(reqOrigin)) return reqOrigin;
  return 'https://shahrsismoony.ir';
}

export default defineEventHandler(event => {
  setHeader(event, 'Content-Type', 'application/xml; charset=utf-8');
  const origin = resolveSiteOrigin(event);
  const routes = ['/', '/shop', '/categories'];
  const body = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'];
  for (const r of routes) body.push(`  <url><loc>${origin}${r}</loc></url>`);
  body.push('</urlset>');
  return body.join('\n');
});
