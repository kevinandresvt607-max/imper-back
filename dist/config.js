"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getFrontOrigin = getFrontOrigin;
function getFrontOrigin() {
    const value = process.env.IMPER_FRONT_ORIGIN || 'http://localhost:3000';
    let url;
    try {
        url = new URL(value);
    }
    catch {
        throw new Error('IMPER_FRONT_ORIGIN debe ser el origen local de Next.js.');
    }
    const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    const loopback = host === 'localhost' || host === '127.0.0.1' || host === '::1';
    if (!loopback || !['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
        url.pathname !== '/' || url.search || url.hash) {
        throw new Error('IMPER_FRONT_ORIGIN sólo puede ser el origen HTTP(S) local de Next.js (localhost/127.0.0.1).');
    }
    return url.origin;
}
//# sourceMappingURL=config.js.map