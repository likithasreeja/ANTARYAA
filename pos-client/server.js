const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.POS_PORT || 5175;
const INDEX_PATH = path.join(__dirname, '..', 'client', 'counter-pos.html');

const server = http.createServer((req, res) => {
  fs.readFile(INDEX_PATH, (err, content) => {
    if (err) {
      res.writeHead(500);
      res.end('Error loading Counter POS');
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate'
    });
    res.end(content);
  });
});

server.listen(PORT, () => {
  console.log(`🧾 ANTARYA Counter POS running at http://localhost:${PORT}`);
});
