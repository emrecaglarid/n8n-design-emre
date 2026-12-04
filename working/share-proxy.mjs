// Basic-auth proxy that shares the local prototype over Tailscale. Local only, not for commit.
// - Asks for the user and password in ~/.n8n-agent-gym/share-login.env (SHARE_USER, SHARE_PASS).
// - After a good login it sets a signed cookie, so websockets and fetches work in every browser.
// - /__be/* goes to the backend (:5680).
// - Everything else comes from a production build in ~/.n8n-agent-gym/share-dist (built with
//   VUE_APP_URL_BASE_API=/__be/). Vite dev needs ~3000 requests per first load, which takes minutes
//   over the Funnel relay. Rebuild the dist to share new frontend edits (see working/notes.md).
// - SHARE_MODE=dev forwards to vite (:8080) instead. Vite serves
//   `VUE_APP_URL_BASE_API: "http://localhost:5680/"`, and the proxy rewrites it to "/__be/".
import http from 'node:http';
import net from 'node:net';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const ENV_FILE = path.join(os.homedir(), '.n8n-agent-gym/share-login.env');
const env = Object.fromEntries(
	fs
		.readFileSync(ENV_FILE, 'utf8')
		.split('\n')
		.filter((l) => l.includes('='))
		.map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
);
const USER = env.SHARE_USER;
const PASS = env.SHARE_PASS;
if (!USER || !PASS) throw new Error(`SHARE_USER and SHARE_PASS are required in ${ENV_FILE}`);

const PORT = Number(process.env.SHARE_PORT ?? 8790);
const FE = { host: '127.0.0.1', port: 8080 };
const BE = { host: '127.0.0.1', port: 5680 };
const BE_PREFIX = '/__be';
const STATIC_DIR =
	process.env.SHARE_MODE === 'dev'
		? null
		: (process.env.SHARE_STATIC_DIR ?? path.join(os.homedir(), '.n8n-agent-gym/share-dist'));
const TYPES = {
	'.html': 'text/html; charset=utf-8',
	'.js': 'text/javascript; charset=utf-8',
	'.mjs': 'text/javascript; charset=utf-8',
	'.css': 'text/css; charset=utf-8',
	'.json': 'application/json',
	'.svg': 'image/svg+xml',
	'.png': 'image/png',
	'.ico': 'image/x-icon',
	'.woff2': 'font/woff2',
	'.woff': 'font/woff',
	'.ttf': 'font/ttf',
	'.wasm': 'application/wasm',
	'.webp': 'image/webp',
	'.map': 'application/json',
};
const gzCache = new Map();

function fillIndex(html) {
	const b64 = (v) => Buffer.from(v).toString('base64');
	const tags =
		`<meta name="n8n:config:rest-endpoint" content="${b64('rest')}">` +
		`<meta name="n8n:config:sentry" content="${b64(JSON.stringify({ dsn: '', environment: 'development' }))}">`;
	return html
		.replaceAll('%CONFIG_TAGS%', tags)
		.replaceAll('/{{BASE_PATH}}/', '/')
		.replaceAll('{{REST_ENDPOINT}}', 'rest')
		.replaceAll(' nonce="{{CSP_NONCE}}"', '');
}

function serveStatic(req, res, extraHeaders) {
	const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
	let file = path.join(STATIC_DIR, path.normalize(urlPath).replace(/^(\.\.[/\\])+/, ''));
	if (!file.startsWith(STATIC_DIR)) file = path.join(STATIC_DIR, 'index.html');
	let isFile = false;
	try {
		isFile = fs.statSync(file).isFile();
	} catch {}
	// Missing assets must 404, not fall back to the SPA page.
	if (!isFile && urlPath.startsWith('/assets/')) {
		res.writeHead(404, extraHeaders);
		return res.end();
	}
	if (!isFile) file = path.join(STATIC_DIR, 'index.html');
	const ext = path.extname(file);
	const isIndex = file.endsWith(`${path.sep}index.html`);
	const headers = {
		...extraHeaders,
		'content-type': TYPES[ext] ?? 'application/octet-stream',
		'cache-control': isIndex ? 'no-cache' : urlPath.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
	};
	let body = fs.readFileSync(file);
	if (isIndex) body = Buffer.from(fillIndex(body.toString('utf8')));
	else if (ext === '.js' || ext === '.css') {
		// Same placeholder the n8n backend fills at startup (see commands/start.ts).
		const text = body.toString('utf8');
		if (text.includes('/{{BASE_PATH}}/')) body = Buffer.from(text.replaceAll('/{{BASE_PATH}}/', '/'));
	}
	const gzipOk = /\bgzip\b/.test(req.headers['accept-encoding'] ?? '') && /text|javascript|json|svg|wasm/.test(headers['content-type']);
	if (gzipOk) {
		const key = isIndex ? null : file;
		let gz = key && gzCache.get(key);
		if (!gz) {
			gz = zlib.gzipSync(body);
			if (key) gzCache.set(key, gz);
		}
		headers['content-encoding'] = 'gzip';
		headers.vary = 'accept-encoding';
		body = gz;
	}
	res.writeHead(200, headers);
	res.end(req.method === 'HEAD' ? undefined : body);
}
const COOKIE = 'gym_share';
const cookieValue = crypto.createHmac('sha256', PASS).update(`ok:${USER}`).digest('hex');

const safeEqual = (a, b) => {
	const x = Buffer.from(a);
	const y = Buffer.from(b);
	return x.length === y.length && crypto.timingSafeEqual(x, y);
};

function authState(req) {
	const cookies = Object.fromEntries(
		(req.headers.cookie ?? '').split(';').map((c) => {
			const i = c.indexOf('=');
			return [c.slice(0, i).trim(), c.slice(i + 1).trim()];
		}),
	);
	if (cookies[COOKIE] && safeEqual(cookies[COOKIE], cookieValue)) return 'cookie';
	const h = req.headers.authorization ?? '';
	if (h.startsWith('Basic ')) {
		const [u, ...rest] = Buffer.from(h.slice(6), 'base64').toString().split(':');
		if (safeEqual(u, USER) && safeEqual(rest.join(':'), PASS)) return 'basic';
	}
	return null;
}

function route(req) {
	if (req.url === BE_PREFIX || req.url.startsWith(`${BE_PREFIX}/`)) {
		return { target: BE, url: req.url.slice(BE_PREFIX.length) || '/' };
	}
	return { target: FE, url: req.url };
}

function upstreamHeaders(req, target) {
	const h = { ...req.headers };
	delete h.authorization;
	for (const k of Object.keys(h)) if (k.startsWith('x-forwarded-') || k === 'forwarded') delete h[k];
	// Make Host and Origin look local, so vite's host check and n8n's push origin check pass.
	h.host = `localhost:${target.port}`;
	if (h.origin) h.origin = `http://localhost:${target.port}`;
	// Drop our own cookie before it reaches n8n.
	if (h.cookie) {
		h.cookie = h.cookie
			.split(';')
			.filter((c) => !c.trim().startsWith(`${COOKIE}=`))
			.join(';');
		if (!h.cookie.trim()) delete h.cookie;
	}
	return h;
}

const server = http.createServer((req, res) => {
	const state = authState(req);
	if (!state) {
		res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="agent-gym prototype", charset="UTF-8"' });
		return res.end('Login required');
	}
	const { target, url } = route(req);
	if (target === FE && STATIC_DIR) {
		const extra =
			state === 'basic'
				? { 'set-cookie': `${COOKIE}=${cookieValue}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000` }
				: {};
		return serveStatic(req, res, extra);
	}
	const headers = upstreamHeaders(req, target);
	const rewrite = target === FE;
	if (rewrite) headers['accept-encoding'] = 'identity';

	const up = http.request({ ...target, method: req.method, path: url, headers }, (upRes) => {
		const out = { ...upRes.headers };
		const setCookie = [].concat(out['set-cookie'] ?? []);
		if (state === 'basic') {
			setCookie.push(`${COOKIE}=${cookieValue}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000`);
		}
		if (setCookie.length) out['set-cookie'] = setCookie;
		const type = String(out['content-type'] ?? '');
		if (rewrite && /javascript|typescript|html|json/.test(type)) {
			const chunks = [];
			upRes.on('data', (c) => chunks.push(c));
			upRes.on('end', () => {
				const raw = Buffer.concat(chunks);
				const text = raw.toString('utf8');
				const body = text.replaceAll(
					'"VUE_APP_URL_BASE_API": "http://localhost:5680/"',
					`"VUE_APP_URL_BASE_API": "${BE_PREFIX}/"`,
				);
				if (body !== text) {
					delete out['content-length'];
					delete out.etag;
					out['cache-control'] = 'no-cache';
				}
				res.writeHead(upRes.statusCode, out);
				res.end(body === text ? raw : body);
			});
			return;
		}
		res.writeHead(upRes.statusCode, out);
		upRes.pipe(res);
	});
	up.on('error', (e) => {
		if (!res.headersSent) res.writeHead(502);
		res.end(`Upstream error: ${e.message}`);
	});
	req.pipe(up);
});

server.on('upgrade', (req, socket, head) => {
	if (!authState(req)) {
		socket.end('HTTP/1.1 401 Unauthorized\r\n\r\n');
		return;
	}
	const { target, url } = route(req);
	const headers = upstreamHeaders(req, target);
	const up = net.connect(target.port, target.host, () => {
		const lines = [`${req.method} ${url} HTTP/1.1`];
		for (const [k, v] of Object.entries(headers)) for (const vv of [].concat(v)) lines.push(`${k}: ${vv}`);
		up.write(`${lines.join('\r\n')}\r\n\r\n`);
		if (head?.length) up.write(head);
		up.pipe(socket);
		socket.pipe(up);
	});
	up.on('error', () => socket.destroy());
	socket.on('error', () => up.destroy());
});

server.listen(PORT, '127.0.0.1', () => console.log(`share proxy on http://127.0.0.1:${PORT}, frontend: ${STATIC_DIR ?? 'vite :8080'}`));
