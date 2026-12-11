// Vercel serverless entry: every /api/* request is rewritten here (vercel.json) and handed to the
// NestJS app, built once per function instance. `npm run vercel-build` compiles apps/api/dist first.
const { createApp } = require('../apps/api/dist/app.factory.js');

let server;

module.exports = async function handler(req, res) {
  server ??= createApp().then(async (app) => {
    await app.init();
    return app.getHttpAdapter().getInstance();
  });
  try {
    const express = await server;
    express(req, res);
  } catch (err) {
    // A bad deploy (e.g. missing env var): retry the build on the next request, answer 500 now.
    server = undefined;
    console.error(
      JSON.stringify({ level: 'fatal', msg: err instanceof Error ? err.message : String(err) }),
    );
    res.statusCode = 500;
    res.setHeader('content-type', 'application/problem+json');
    res.end(JSON.stringify({ title: 'Server not configured', status: 500 }));
  }
};
