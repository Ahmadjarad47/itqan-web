// Dev-server proxy: /api and /hubs (WebSocket) go to the API. API_TARGET points it elsewhere (the browser tests use their own stack).
const target = process.env.API_TARGET ?? 'http://localhost:8080';

module.exports = {
  '/api': { target, secure: false },
  '/hubs': { target, secure: false, ws: true },
};
