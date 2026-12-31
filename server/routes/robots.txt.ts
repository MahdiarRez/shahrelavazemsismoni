// server/routes/robots.txt.ts

export default defineEventHandler(event => {
  setHeader(event, 'Content-Type', 'text/plain; charset=utf-8');
  const { origin } = getRequestURL(event);
  return `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /en/admin\nDisallow: /api/admin\nSitemap: ${origin}/sitemap.xml\n`;
});
