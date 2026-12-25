// A real, tiny PDF for tests (not a route): one line of Helvetica text per
// page, with a correct xref table, so unpdf (pdf.js) parses it like any
// PDF. PDF DROPPER tests (owner, 2026-12-25).
//   tinyPdf(['Miami City Guide', 'Page two'])  -> Uint8Array
export function tinyPdf(pages = ['Guide']) {
  const esc = (t) => String(t).replace(/[\\()]/g, (c) => `\\${c}`);
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', null, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  const kids = [];
  for (const text of pages) {
    const s = `BT /F1 12 Tf 72 720 Td (${esc(text)}) Tj ET`;
    objs.push(`<< /Length ${s.length} >>\nstream\n${s}\nendstream`);
    const contents = objs.length;
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${contents} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`);
    kids.push(objs.length);
  }
  objs[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
  let out = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}

// A Storage bucket stand-in with the calls api/_lib/guideDropper.js makes.
//   const bucket = fakeBucket({ 'guide_uploads/u/a.pdf': bytes });
//   bucket.files is a Map of path -> { bytes, meta }.
export function fakeBucket(initial = {}, name = 'demo-bucket') {
  const files = new Map(Object.entries(initial).map(([p, bytes]) => [p, { bytes: Buffer.from(bytes), meta: { size: String(bytes.length), contentType: 'application/pdf' } }]));
  return {
    name,
    files,
    file: (path) => ({
      exists: async () => [files.has(path)],
      getMetadata: async () => {
        if (!files.has(path)) throw new Error('No such object');
        return [files.get(path).meta];
      },
      download: async () => {
        if (!files.has(path)) throw new Error('No such object');
        return [files.get(path).bytes];
      },
      save: async (bytes, opts = {}) => {
        files.set(path, { bytes: Buffer.from(bytes), meta: { size: String(bytes.length), ...(opts.metadata || {}) } });
      },
      delete: async () => {
        if (!files.delete(path)) throw new Error('No such object');
      },
    }),
  };
}
