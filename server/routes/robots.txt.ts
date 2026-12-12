// server/routes/robots.txt.ts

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
  setHeader(event, 'Content-Type', 'text/plain; charset=utf-8');
  const origin = resolveSiteOrigin(event);
  return `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`;
});
