import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const preview = process.argv.includes('--dist');
const page = [preview ? 'dist/index.html' : 'src/page.html', 'text/html'];
const files = { '/': page, '/index.html': page };
if (!preview) Object.assign(files, {
  '/src/app.js': ['src/app.js', 'text/javascript'],
  '/src/model.js': ['src/model.js', 'text/javascript'],
  '/src/content.js': ['src/content.js', 'text/javascript'],
  '/src/styles.css': ['src/styles.css', 'text/css'],
});
const server = createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost');
  const file = Object.hasOwn(files, url.pathname) && files[url.pathname];
  if (!file) {
    response.writeHead(404).end();
    return;
  }
  try {
    const bytes = await readFile(new URL(file[0], root));
    response.writeHead(200, { 'Content-Type': file[1] + '; charset=utf-8', 'Cache-Control': 'no-store' }).end(bytes);
  } catch {
    response.writeHead(404).end('Run the build command before previewing dist.');
  }
});
const portIndex = process.argv.indexOf('--port');
const port = portIndex < 0 ? 5173 : Number(process.argv[portIndex + 1]);
server.listen(port, '127.0.0.1', () => {
  console.log('獨立 독립의 길 — http://127.0.0.1:' + server.address().port);
});
