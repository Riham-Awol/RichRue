// Screenshot → job text. Claude vision when available; offline Tesseract OCR otherwise.
import { createRequire } from 'node:module';
import { aiEnabled, AiError } from './ai.js';
import { aiExtractFromImages } from './jobExtract.js';

const require = createRequire(import.meta.url);

export async function ocrImages(images) {
  const { createWorker } = await import('tesseract.js');
  let langPath;
  try { langPath = require('@tesseract.js-data/eng').langPath; } catch { /* download from CDN */ }
  const worker = await createWorker('eng', 1, { ...(langPath ? { langPath, gzip: true } : {}), cacheMethod: 'none' });
  try {
    const texts = [];
    for (const img of images) {
      const { data } = await worker.recognize(img.buffer);
      texts.push(data.text);
    }
    return texts.join('\n\n');
  } finally {
    await worker.terminate();
  }
}

/** Returns { text, aiJob|null, method, aiError } */
export async function readScreenshots(images) {
  let aiError = null;
  if (aiEnabled()) {
    try {
      const r = await aiExtractFromImages(images);
      return { text: r.transcribedText, aiJob: r.job, method: 'ai-vision', aiError: null };
    } catch (e) {
      aiError = e instanceof AiError ? e.message : 'AI vision failed';
    }
  }
  const text = await ocrImages(images);
  return { text, aiJob: null, method: 'ocr', aiError };
}
