export async function drawPairQr(canvas: HTMLCanvasElement, url: string) {
  const { default: QRCode } = await import('../vendor/qrcode.js');
  const qr = new QRCode(-1, 1);
  qr.addData(url); qr.make();
  const size = qr.modules.length;
  canvas.width = canvas.height = (size + 8) * 4;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.fillStyle = 'white'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = 'black';
  qr.modules.forEach((row, y) => row.forEach((dark, x) => {
    if (dark) ctx.fillRect((x + 4) * 4, (y + 4) * 4, 4, 4);
  }));
}
