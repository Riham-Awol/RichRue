// Per-request context (who is calling, what may they use) without threading it through every function.
import { AsyncLocalStorage } from 'node:async_hooks';

export const als = new AsyncLocalStorage();
export const reqCtx = () => als.getStore() || {};
