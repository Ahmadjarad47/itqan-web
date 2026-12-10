// Dev-server proxy: /api and /hubs (WebSocket) go to the API. API_TARGET points it elsewhere (the browser tests use their own stack).
// /office goes to a local OnlyOffice Document Server (OFFICE_TARGET), prefix stripped; X-Forwarded-Host tells it its public address.
const target = process.env.API_TARGET ?? 'http://localhost:8080';
const officeTarget = process.env.OFFICE_TARGET ?? 'http://localhost:8085';
const officeHost = `${process.env.OFFICE_PUBLIC_HOST ?? 'localhost:4200'}/office`;

module.exports = {
  '/api': { target, secure: false },
  '/hubs': { target, secure: false, ws: true },
  '/office': {
    target: officeTarget,
    secure: false,
    ws: true,
    changeOrigin: true,
    pathRewrite: { '^/office': '' },
    headers: { 'X-Forwarded-Host': officeHost, 'X-Forwarded-Proto': 'http' },
  },
};
