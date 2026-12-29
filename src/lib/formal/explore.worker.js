import { explore } from './explore.js';
self.onmessage = (e) => { const { b, g, opts } = e.data; self.postMessage(explore(b, g, opts)); };
