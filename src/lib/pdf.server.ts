import { extractText, getDocumentProxy } from 'unpdf';

export interface PdfInfo {
  pages: number;
  /** Текстовият слой на PDF-а (null за сканирани документи без текст). */
  text: string | null;
}

// Чете броя страници и текстовия слой. При повреден PDF връща pages = 0.
export async function inspectPdf(data: Uint8Array): Promise<PdfInfo> {
  try {
    const pdf = await getDocumentProxy(new Uint8Array(data)); // копие: pdf.js може да „отнеме“ буфера
    const { totalPages, text } = await extractText(pdf, { mergePages: true });
    return { pages: totalPages, text: typeof text === 'string' ? text : null };
  } catch (e) {
    console.error('inspectPdf failed', e);
    return { pages: 0, text: null };
  }
}
