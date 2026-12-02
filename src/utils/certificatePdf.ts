import { jsPDF } from 'jspdf';
import { CertificateTemplate, IssuedCertificate } from '../types.ts';
import { Language } from '../i18n/translations.ts';

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawOrthodoxCross(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(2, size * 0.12);
  ctx.lineCap = 'round';

  const arm = size * 0.45;
  const flare = size * 0.16;

  // Vertical and horizontal arms
  ctx.beginPath();
  ctx.moveTo(cx, cy - arm);
  ctx.lineTo(cx, cy + arm);
  ctx.moveTo(cx - arm, cy);
  ctx.lineTo(cx + arm, cy);
  ctx.stroke();

  // Trifoliate / flared Orthodox tips
  const tips = [
    [cx, cy - arm],
    [cx, cy + arm],
    [cx - arm, cy],
    [cx + arm, cy],
  ];
  for (const [tx, ty] of tips) {
    ctx.beginPath();
    ctx.arc(tx, ty, flare * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }

  // Diagonal rays inside center halo
  const diag = arm * 0.46;
  ctx.lineWidth = Math.max(1.5, size * 0.06);
  ctx.beginPath();
  ctx.moveTo(cx - diag, cy - diag);
  ctx.lineTo(cx + diag, cy + diag);
  ctx.moveTo(cx + diag, cy - diag);
  ctx.lineTo(cx - diag, cy + diag);
  ctx.stroke();

  // Center jewel
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.11, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export async function downloadCertificatePdf(
  cert: IssuedCertificate,
  template: CertificateTemplate,
  certLang: Language
): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  // High-DPI A4 Landscape canvas (2400 x 1697 -> ~297mm x 210mm aspect ratio)
  const width = 2400;
  const height = 1697;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }

  const primary = template.primaryColor || '#8B1E1E';
  const accent = template.accentColor || '#C9A646';
  const ink = '#1B2234';
  const mutedInk = '#4A5568';

  // Warm parchment backdrop
  ctx.fillStyle = '#FAF5E8';
  ctx.fillRect(0, 0, width, height);

  // Subtle inner vignette gradient
  const grad = ctx.createRadialGradient(
    width / 2,
    height / 2,
    250,
    width / 2,
    height / 2,
    width * 0.65
  );
  grad.addColorStop(0, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(229, 212, 172, 0.25)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Outer crimson/navy border
  ctx.strokeStyle = primary;
  ctx.lineWidth = 18;
  ctx.strokeRect(54, 54, width - 108, height - 108);

  // Gold ornamental frame
  ctx.strokeStyle = accent;
  ctx.lineWidth = 6;
  ctx.strokeRect(82, 82, width - 164, height - 164);

  // Inner thin hairline border
  ctx.strokeStyle = primary;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(102, 102, width - 204, height - 204);

  // Woven Orthodox corner crosses
  const cornerOffset = 152;
  drawOrthodoxCross(ctx, cornerOffset, cornerOffset, 56, accent);
  drawOrthodoxCross(ctx, width - cornerOffset, cornerOffset, 56, accent);
  drawOrthodoxCross(ctx, cornerOffset, height - cornerOffset, 56, accent);
  drawOrthodoxCross(ctx, width - cornerOffset, height - cornerOffset, 56, accent);

  // Top Header Medallion
  ctx.save();
  ctx.beginPath();
  ctx.arc(width / 2, 200, 62, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = accent;
  ctx.stroke();
  drawOrthodoxCross(ctx, width / 2, 200, 74, primary);
  ctx.restore();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Church & Sunday School Name
  const schoolTitle =
    certLang === 'am'
      ? template.schoolNameAm
      : certLang === 'om'
      ? template.schoolNameOm
      : template.schoolNameEn;

  ctx.fillStyle = primary;
  ctx.font = '700 40px "Noto Sans Ethiopic", "Plus Jakarta Sans", Georgia, serif';
  ctx.fillText(schoolTitle, width / 2, 315);

  const secondarySubtitle =
    certLang === 'am'
      ? template.schoolNameEn
      : template.schoolNameAm;
  ctx.fillStyle = mutedInk;
  ctx.font = '500 24px "Noto Sans Ethiopic", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(secondarySubtitle, width / 2, 366);

  // Decorative divider
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(width / 2 - 420, 412);
  ctx.lineTo(width / 2 + 420, 412);
  ctx.stroke();

  // Certificate Header Title
  const headerTitle =
    certLang === 'am'
      ? template.headerTitleAm
      : certLang === 'om'
      ? template.headerTitleOm
      : template.headerTitleEn;

  ctx.fillStyle = ink;
  ctx.font = '800 64px "Noto Sans Ethiopic", "Plus Jakarta Sans", Georgia, serif';
  ctx.fillText(headerTitle, width / 2, 490);

  // "Presented to" label
  const awardedLabel =
    certLang === 'am'
      ? 'ይህ የምስክር ወረቀት የሚሰጠው ለ'
      : certLang === 'om'
      ? 'Waraqaan ragaa kun kan kennamuuf'
      : 'THIS CERTIFICATE IS PROUDLY PRESENTED TO';
  ctx.fillStyle = mutedInk;
  ctx.font = '600 28px "Noto Sans Ethiopic", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(awardedLabel, width / 2, 575);

  // Student Full Name
  ctx.fillStyle = primary;
  ctx.font = '800 72px "Noto Sans Ethiopic", "Plus Jakarta Sans", Georgia, serif';
  ctx.fillText(cert.studentName, width / 2, 668);

  // Baptismal Name
  if (cert.baptismalName) {
    const baptPrefix =
      certLang === 'am'
        ? 'የክርስትና ስም፡ '
        : certLang === 'om'
        ? 'Maqaa Qulqullummaa: '
        : 'Baptismal Name: ';
    ctx.fillStyle = '#7C5A10';
    ctx.font = '600 32px "Noto Sans Ethiopic", "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`${baptPrefix}${cert.baptismalName}`, width / 2, 735);
  }

  // Underline beneath recipient name
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(width / 2 - 500, 775);
  ctx.lineTo(width / 2 + 500, 775);
  ctx.stroke();

  // Body statement wrapped cleanly
  const bodyStatement =
    certLang === 'am'
      ? template.bodyStatementAm
      : certLang === 'om'
      ? template.bodyStatementOm
      : template.bodyStatementEn;
  ctx.fillStyle = ink;
  ctx.font = '400 31px "Noto Sans Ethiopic", "Plus Jakarta Sans", sans-serif';
  const statementLines = wrapText(ctx, bodyStatement, 1760);
  let yCursor = 840;
  for (const line of statementLines.slice(0, 3)) {
    ctx.fillText(line, width / 2, yCursor);
    yCursor += 46;
  }

  // Course Title Highlight Box
  const courseTitle =
    certLang === 'am'
      ? cert.courseTitleAm
      : certLang === 'om'
      ? cert.courseTitleOm || cert.courseTitle
      : cert.courseTitle;

  const boxY = Math.max(960, yCursor + 22);
  ctx.save();
  ctx.fillStyle = 'rgba(201, 166, 70, 0.14)';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.fillRect(width / 2 - 740, boxY, 1480, 128);
  ctx.strokeRect(width / 2 - 740, boxY, 1480, 128);

  ctx.fillStyle = ink;
  ctx.font = '700 44px "Noto Sans Ethiopic", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(courseTitle, width / 2, boxY + 64);
  ctx.restore();

  // Structured Metrics Row: Grade · Completion Date · Certificate ID
  const metricsY = boxY + 188;
  const gradeTitle =
    certLang === 'am'
      ? 'ውጤት / ደረጃ'
      : certLang === 'om'
      ? 'Qabxii / Sadarkaa'
      : 'Grade / Standing';
  const dateTitle =
    certLang === 'am'
      ? 'የተጠናቀቀበት ቀን'
      : certLang === 'om'
      ? 'Guyyaa Xumuraa'
      : 'Completion Date';
  const idTitle =
    certLang === 'am'
      ? 'የማረጋገጫ መለያ ቁጥር'
      : certLang === 'om'
      ? 'Lakkoofsa Mirkaneessaa'
      : 'Verification ID';

  const cols = [
    { label: gradeTitle, value: cert.gradeLabel },
    { label: dateTitle, value: cert.completionDate },
    { label: idTitle, value: cert.certificateCode },
  ];
  const colPositions = [width * 0.23, width * 0.5, width * 0.77];

  cols.forEach((col, i) => {
    const x = colPositions[i];
    ctx.fillStyle = mutedInk;
    ctx.font = '600 22px "Noto Sans Ethiopic", "Plus Jakarta Sans", sans-serif';
    ctx.fillText(col.label.toUpperCase(), x, metricsY);
    ctx.fillStyle = ink;
    ctx.font = '700 30px "Plus Jakarta Sans", "Noto Sans Ethiopic", monospace';
    ctx.fillText(col.value, x, metricsY + 46);
  });

  // Bottom Signatories & Official Circular Seal
  const sigY = height - 220;

  // Left Signatory Line
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(260, sigY);
  ctx.lineTo(780, sigY);
  ctx.stroke();

  const leftTitle =
    certLang === 'am'
      ? template.signatoryLeftTitleAm
      : certLang === 'om'
      ? template.signatoryLeftTitleOm
      : template.signatoryLeftTitleEn;
  ctx.fillStyle = ink;
  ctx.font = '600 26px "Noto Sans Ethiopic", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(leftTitle, 520, sigY + 42);

  // Center Official Circular Seal Stamp
  ctx.save();
  ctx.translate(width / 2, sigY - 12);
  ctx.beginPath();
  ctx.arc(0, 0, 88, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(201, 166, 70, 0.15)';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = accent;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, 74, 0, Math.PI * 2);
  ctx.lineWidth = 2;
  ctx.strokeStyle = primary;
  ctx.stroke();

  drawOrthodoxCross(ctx, 0, -14, 48, primary);
  ctx.fillStyle = primary;
  ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('OFFICIAL SEAL', 0, 42);
  ctx.restore();

  // Right Signatory Line
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(width - 780, sigY);
  ctx.lineTo(width - 260, sigY);
  ctx.stroke();

  const rightTitle =
    certLang === 'am'
      ? template.signatoryRightTitleAm
      : certLang === 'om'
      ? template.signatoryRightTitleOm
      : template.signatoryRightTitleEn;
  ctx.fillStyle = ink;
  ctx.font = '600 26px "Noto Sans Ethiopic", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(rightTitle, width - 520, sigY + 42);

  // Revoked Watermark if applicable
  if (cert.status === 'REVOKED') {
    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.rotate(-Math.PI / 6);
    ctx.fillStyle = 'rgba(185, 28, 28, 0.22)';
    ctx.strokeStyle = 'rgba(185, 28, 28, 0.55)';
    ctx.lineWidth = 10;
    ctx.strokeRect(-420, -90, 840, 180);
    ctx.font = '900 112px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('REVOKED', 0, 12);
    ctx.restore();
  }

  const dataUrl = canvas.toDataURL('image/png', 1.0);
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });
  doc.addImage(dataUrl, 'PNG', 0, 0, 297, 210);
  doc.save(`${cert.certificateCode}-${certLang}.pdf`);
}
