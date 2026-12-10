/** MIT licensed QRCode by Kazuhiko Arase, bundled from qrcode-terminal/vendor/QRCode. */
export default class QRCode {
  constructor(version: number, correction: number);
  addData(data: string): void;
  make(): void;
  modules: boolean[][];
}
