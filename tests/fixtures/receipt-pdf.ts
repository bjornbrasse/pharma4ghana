import { inflateSync } from "node:zlib";

export function extractReceiptPdfText(pdf: Buffer) {
  const text: string[] = [];
  for (const [, stream] of pdf.toString("latin1").matchAll(/stream\n([\s\S]*?)\nendstream/g)) {
    const content = inflateSync(Buffer.from(stream, "latin1")).toString("latin1");
    for (const [, hex] of content.matchAll(/<([0-9a-f]+)>/gi)) {
      text.push(Buffer.from(hex, "hex").toString("latin1"));
    }
  }
  return text.join("");
}
