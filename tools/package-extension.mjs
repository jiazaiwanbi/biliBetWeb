import {readFile, writeFile, mkdir} from 'node:fs/promises';
import {createPrivateKey, createPublicKey, generateKeyPairSync, createHash} from 'node:crypto';
import {homedir} from 'node:os';
import path from 'node:path';
import {buildExtension} from './build-extension.mjs';
import {zip, crx3, extensionId} from './extension-binary.mjs';

const destination = path.resolve(process.argv[2] || 'dist');
const keyPath = path.resolve(process.env.BILIBETWEB_SIGNING_KEY || path.join(homedir(), '.codex', 'local-signing', 'biliBetWeb-extension.pem'));
await mkdir(path.dirname(keyPath), {recursive: true});
try { await readFile(keyPath); } catch (error) {
  if (error.code !== 'ENOENT') throw error;
  const pair = generateKeyPairSync('rsa', {modulusLength: 2048});
  await writeFile(keyPath, pair.privateKey.export({type: 'pkcs8', format: 'pem'}), {mode: 0o600, flag: 'wx'});
}
const privateKey = createPrivateKey(await readFile(keyPath));
const publicKey = createPublicKey(privateKey).export({type: 'spki', format: 'der'});
const {files, manifest} = await buildExtension(path.join(destination, 'biliBetWeb-extension'), publicKey);
const archive = zip(files), packed = crx3(archive, privateKey), base = `biliBetWeb-extension-v${manifest.version}`;
await writeFile(path.join(destination, `${base}.zip`), archive);
await writeFile(path.join(destination, `${base}.crx`), packed);
const report = {version: manifest.version, extensionId: extensionId(publicKey), files: files.map(([name]) => name),
  sha256: {[`${base}.zip`]: createHash('sha256').update(archive).digest('hex'), [`${base}.crx`]: createHash('sha256').update(packed).digest('hex')}};
await writeFile(path.join(destination, 'package-info.json'), JSON.stringify(report, null, 2) + '\n');
await writeFile(path.join(destination, '安装说明.md'), await readFile(new URL('../extension/README.md', import.meta.url)));
console.log(JSON.stringify({...report, output: destination, signingKey: keyPath}, null, 2));
