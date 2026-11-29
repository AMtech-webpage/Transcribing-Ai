import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import { jsPDF } from 'jspdf';

function sanitizeFileName(title: string): string {
  return (
    title
      .trim()
      .replace(/[^a-z0-9\-_\s]/gi, '')
      .replace(/\s+/g, '_')
      .slice(0, 64) || 'whisperx_transcript'
  );
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportTranscriptAsTxt(title: string, content: string): void {
  const header = `${title}\nExported from WHISPERX\n${'='.repeat(40)}\n\n`;
  const blob = new Blob([header + content], { type: 'text/plain;charset=utf-8' });
  triggerDownload(blob, `${sanitizeFileName(title)}.txt`);
}

export function exportTranscriptAsPdf(title: string, content: string): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 48;
  const maxWidth = pageWidth - margin * 2;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  const titleLines = doc.splitTextToSize(title, maxWidth);
  doc.text(titleLines, margin, 56);

  let y = 56 + titleLines.length * 20 + 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(110);
  doc.text('WHISPERX — Every Word Matters.', margin, y);

  y += 24;
  doc.setFontSize(11);
  doc.setTextColor(25);

  const paragraphs = content.split(/\n+/);
  for (const paragraph of paragraphs) {
    const lines = doc.splitTextToSize(paragraph.trim() || ' ', maxWidth);
    for (const line of lines) {
      if (y > pageHeight - margin) {
        doc.addPage();
        y = margin;
      }
      doc.text(line, margin, y);
      y += 16;
    }
    y += 6;
  }

  doc.save(`${sanitizeFileName(title)}.pdf`);
}

export async function exportTranscriptAsDocx(title: string, content: string): Promise<void> {
  const paragraphs = content.split(/\n+/).map(
    (para) =>
      new Paragraph({
        spacing: { after: 160 },
        children: [
          new TextRun({
            text: para,
            size: 22,
          }),
        ],
      })
  );

  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            heading: HeadingLevel.HEADING_1,
            spacing: { after: 120 },
            children: [new TextRun({ text: title, bold: true })],
          }),
          new Paragraph({
            spacing: { after: 280 },
            children: [
              new TextRun({
                text: 'WHISPERX — Every Word Matters.',
                italics: true,
                color: '666666',
                size: 18,
              }),
            ],
          }),
          ...paragraphs,
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerDownload(blob, `${sanitizeFileName(title)}.docx`);
}
