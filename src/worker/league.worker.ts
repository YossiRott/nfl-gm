import { handle } from './host';
self.onmessage = (e: MessageEvent) => handle(e.data, (m) => self.postMessage(m));
