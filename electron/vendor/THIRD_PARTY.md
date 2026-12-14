# Local QR runtime

qrcode.cjs is the unmodified dist/qrcode.js from qrcode-generator 2.0.4 (npm registry package). Copyright 2009 Kazuhiko Arase, MIT. Upstream license notice retained in source. API documentation: https://www.npmjs.com/package/qrcode-generator

Downloaded only at development time. No remote QR service, CDN or runtime downloads. Student URL and classroom code are encoded locally; teacher pairing secret is not included.

tests/vendor/jsQR.cjs is jsqr 1.4.0, Apache-2.0; complete license in tests/vendor/jsQR-LICENSE. Used only to independently decode generated QR images in tests; not part of the shipped app.
