import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(CURRENT_DIR, '..');
const OUT_ZIP = path.join(REPO_ROOT, 'dist', 'ai-knowledge-agensi.zip');

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let j = 0; j < 8; j++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name.replaceAll('\\', '/'), 'utf8');
    const dataBuf = entry.data;
    const compressed = zlib.deflateRawSync(dataBuf);
    const crc = crc32(dataBuf);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(dataBuf.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, nameBuf, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(dataBuf.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBuf);

    offset += local.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

const entries = [];
const addFile = (zipName, srcPath) => {
  if (!fs.existsSync(srcPath)) {
    throw new Error(`Missing required bundle asset: ${srcPath}`);
  }
  entries.push({ name: zipName, data: fs.readFileSync(srcPath) });
};

// 1. Required root SKILL.md + LICENSE
addFile('SKILL.md', path.join(REPO_ROOT, 'marketplace', 'agensi', 'SKILL.md'));
addFile('LICENSE', path.join(REPO_ROOT, 'LICENSE'));

// 2. All curated skills (.agents/skills/*/SKILL.md)
const skillsRoot = path.join(REPO_ROOT, '.agents', 'skills');
for (const dir of fs.readdirSync(skillsRoot, { withFileTypes: true })) {
  if (!dir.isDirectory()) continue;
  const skillMd = path.join(skillsRoot, dir.name, 'SKILL.md');
  if (fs.existsSync(skillMd)) {
    addFile(`skills/${dir.name}/SKILL.md`, skillMd);
  }
}

// 3. Templates
const templatesRoot = path.join(REPO_ROOT, 'marketplace', 'agensi', 'templates');
for (const file of fs.readdirSync(templatesRoot)) {
  addFile(`templates/${file}`, path.join(templatesRoot, file));
}

// 4. References
addFile('references/quickstart.md', path.join(REPO_ROOT, 'README.md'));
addFile('references/antigravity.md', path.join(REPO_ROOT, 'docs', 'adapters', 'antigravity.md'));
addFile(
  'references/claude-desktop.md',
  path.join(REPO_ROOT, 'docs', 'adapters', 'claude-desktop.md'),
);

// 5. Prebuilt Claude Desktop .mcpb bundle
const mcpbPath = path.join(REPO_ROOT, 'packages', 'mcp-stdio', 'dist', 'ai-knowledge.mcpb');
if (fs.existsSync(mcpbPath)) {
  addFile('bundles/ai-knowledge.mcpb', mcpbPath);
}

fs.mkdirSync(path.dirname(OUT_ZIP), { recursive: true });
const zipBuf = createZip(entries);
fs.writeFileSync(OUT_ZIP, zipBuf);

const sizeKb = Math.round((zipBuf.length / 1024) * 10) / 10;
process.stdout.write(
  `Built ${OUT_ZIP} (${String(sizeKb)} KB, ${String(entries.length)} files — Agensi.io limit: 50 MB)\n`,
);
