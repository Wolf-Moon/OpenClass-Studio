const fs = require('node:fs');
const path = require('node:path');
const { X509Certificate, createPrivateKey } = require('node:crypto');

function findServerPair(directory) {
  const certificates = [];
  const keys = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (!entry.isFile() || !/\.(pem|crt|cer|key)$/i.test(entry.name)) continue;
    const filename = path.join(directory, entry.name);
    let bytes;
    try {
      if (fs.statSync(filename).size > 1024 * 1024) continue;
      bytes = fs.readFileSync(filename);
      if (bytes.includes('-----BEGIN CERTIFICATE-----')) {
        const certificate = new X509Certificate(bytes);
        if (!certificate.ca) certificates.push({ filename, certificate });
      }
      if (bytes.includes('PRIVATE KEY-----')) {
        keys.push({ filename, key: createPrivateKey(bytes) });
      }
    } catch {
      // Unreadable, unsupported or encrypted files can still be selected manually.
    } finally {
      if (bytes) bytes.fill(0);
    }
  }
  const pairs = [];
  for (const { filename, certificate } of certificates) {
    for (const candidate of keys) {
      if (certificate.checkPrivateKey(candidate.key)) pairs.push([filename, candidate.filename]);
    }
  }
  return pairs.length === 1 ? pairs[0] : [];
}

if (require.main === module) {
  for (const filename of findServerPair(process.cwd())) console.log(filename);
}
module.exports = { findServerPair };
