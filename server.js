// Optional local preview. Only serve the six public front-end files.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const types = {
  '/index.html': 'text/html', '/styles.css': 'text/css',
  '/matches.js': 'text/javascript', '/app.js': 'text/javascript',
  '/assets/icons.js': 'text/javascript', '/assets/fes.jpg': 'image/jpeg'
};

http.createServer((request, response) => {
  const file = request.url === '/' ? '/index.html' : request.url;
  if (!Object.hasOwn(types, file)) {
    response.writeHead(404).end();
    return;
  }
  fs.readFile(path.join(__dirname, file), (error, data) => {
    if (error) return response.writeHead(404).end();
    response.writeHead(200, { 'Content-Type': types[file], 'Cache-Control': 'no-store' });
    response.end(data);
  });
}).listen(4317, '127.0.0.1', () => console.log('MatchUp at http://127.0.0.1:4317'));
