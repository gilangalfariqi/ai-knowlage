import { createRequire } from 'node:module';
import path from 'node:path';
import { Language, Parser } from 'web-tree-sitter';
import type { Node as SyntaxNode } from 'web-tree-sitter';
import { estimateTokens } from './tokens.js';

const require = createRequire(import.meta.url);

export interface ExtractedSymbol {
  name: string;
  kind: string;
  signature: string;
  startLine: number;
  endLine: number;
}

export interface ExtractedChunk {
  symbolName: string | null;
  kind: string;
  startLine: number;
  endLine: number;
  content: string;
  estTokens: number;
}

export interface ParsedFile {
  symbols: ExtractedSymbol[];
  chunks: ExtractedChunk[];
  imports: string[];
}

const MAX_CHUNK_TOKENS = 500;
const FALLBACK_BLOCK_LINES = 60;

const PRIORITY_GRAMMARS = new Set(['typescript', 'tsx', 'javascript', 'php', 'dart']);

let parserInitPromise: Promise<void> | null = null;
const loadedParsers = new Map<string, Parser | null>();

async function ensureParserReady(): Promise<void> {
  if (!parserInitPromise) {
    parserInitPromise = Parser.init();
  }
  await parserInitPromise;
}

function resolveGrammarWasmPath(language: string): string {
  const pkgJsonPath = require.resolve('tree-sitter-wasms/package.json');
  return path.join(path.dirname(pkgJsonPath), 'out', `tree-sitter-${language}.wasm`);
}

async function getParser(language: string): Promise<Parser | null> {
  if (!PRIORITY_GRAMMARS.has(language)) {
    return null;
  }
  const cached = loadedParsers.get(language);
  if (cached !== undefined) {
    return cached;
  }

  try {
    await ensureParserReady();
    const wasmPath = resolveGrammarWasmPath(language);
    const loaded = await Language.load(wasmPath);
    const parser = new Parser();
    parser.setLanguage(loaded);
    loadedParsers.set(language, parser);
    return parser;
  } catch {
    loadedParsers.set(language, null);
    return null;
  }
}

function firstLineSignature(text: string): string {
  const firstLine = text.split(/\r?\n/)[0]?.trim() ?? '';
  const cleaned = firstLine.replace(/\{\s*$/, '').trim();
  return cleaned.length > 140 ? `${cleaned.slice(0, 137)}...` : cleaned;
}

function splitLargeChunk(
  lines: string[],
  startLine: number,
  endLine: number,
  symbolName: string | null,
  kind: string,
): ExtractedChunk[] {
  const slice = lines.slice(startLine - 1, endLine);
  const fullContent = slice.join('\n');
  const fullTokens = estimateTokens(fullContent);

  if (fullTokens <= MAX_CHUNK_TOKENS || slice.length <= 10) {
    return [
      {
        symbolName,
        kind,
        startLine,
        endLine,
        content: fullContent,
        estTokens: fullTokens,
      },
    ];
  }

  const chunks: ExtractedChunk[] = [];
  let cursor = 0;
  while (cursor < slice.length) {
    let end = cursor;
    let accChars = 0;
    while (end < slice.length && accChars < MAX_CHUNK_TOKENS * 4) {
      accChars += (slice[end]?.length ?? 0) + 1;
      end += 1;
    }
    if (end === cursor) {
      end = cursor + 1;
    }
    const blockText = slice.slice(cursor, end).join('\n');
    chunks.push({
      symbolName,
      kind,
      startLine: startLine + cursor,
      endLine: startLine + end - 1,
      content: blockText,
      estTokens: estimateTokens(blockText),
    });
    cursor = end;
  }
  return chunks;
}

function buildFallbackChunks(content: string, language: string): ExtractedChunk[] {
  const lines = content.split(/\r?\n/);
  if (lines.length === 0 || (lines.length === 1 && lines[0] === '')) {
    return [];
  }

  if (language === 'markdown') {
    const chunks: ExtractedChunk[] = [];
    let currentStart = 1;
    let currentHeading: string | null = null;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i] ?? '';
      const match = /^#{1,6}\s+(.+)$/.exec(line);
      if (match && i + 1 > currentStart) {
        chunks.push(...splitLargeChunk(lines, currentStart, i, currentHeading, 'markdown_section'));
        currentStart = i + 1;
        currentHeading = match[1]?.trim() ?? null;
      } else if (match && i === 0) {
        currentHeading = match[1]?.trim() ?? null;
      }
    }
    chunks.push(
      ...splitLargeChunk(lines, currentStart, lines.length, currentHeading, 'markdown_section'),
    );
    return chunks;
  }

  const chunks: ExtractedChunk[] = [];
  for (let start = 1; start <= lines.length; start += FALLBACK_BLOCK_LINES) {
    const end = Math.min(lines.length, start + FALLBACK_BLOCK_LINES - 1);
    chunks.push(...splitLargeChunk(lines, start, end, null, 'block'));
  }
  return chunks;
}

function unquote(raw: string): string {
  return raw.replace(/^['"`]|['"`]$/g, '').trim();
}

function getChildByField(node: SyntaxNode, field: string): SyntaxNode | null {
  return node.childForFieldName(field);
}

function namedChildrenOf(node: SyntaxNode): SyntaxNode[] {
  return node.namedChildren.filter((c): c is SyntaxNode => c !== null);
}

function extractTsJs(root: SyntaxNode): { symbols: ExtractedSymbol[]; imports: string[] } {
  const symbols: ExtractedSymbol[] = [];
  const imports: string[] = [];

  const visit = (node: SyntaxNode, className?: string) => {
    switch (node.type) {
      case 'import_statement': {
        const source = getChildByField(node, 'source');
        if (source) {
          imports.push(unquote(source.text));
        }
        return;
      }
      case 'export_statement': {
        const source = getChildByField(node, 'source');
        if (source) {
          imports.push(unquote(source.text));
        }
        for (const child of namedChildrenOf(node)) {
          visit(child, className);
        }
        return;
      }
      case 'function_declaration': {
        const nameNode = getChildByField(node, 'name');
        if (nameNode) {
          symbols.push({
            name: nameNode.text,
            kind: 'function',
            signature: firstLineSignature(node.text),
            startLine: node.startPosition.row + 1,
            endLine: node.endPosition.row + 1,
          });
        }
        return;
      }
      case 'class_declaration': {
        const nameNode = getChildByField(node, 'name');
        const clsName = nameNode?.text ?? 'AnonymousClass';
        symbols.push({
          name: clsName,
          kind: 'class',
          signature: firstLineSignature(node.text),
          startLine: node.startPosition.row + 1,
          endLine: node.endPosition.row + 1,
        });
        const body = getChildByField(node, 'body');
        if (body) {
          for (const child of namedChildrenOf(body)) {
            visit(child, clsName);
          }
        }
        return;
      }
      case 'method_definition': {
        const nameNode = getChildByField(node, 'name');
        if (nameNode) {
          symbols.push({
            name: className ? `${className}.${nameNode.text}` : nameNode.text,
            kind: 'method',
            signature: firstLineSignature(node.text),
            startLine: node.startPosition.row + 1,
            endLine: node.endPosition.row + 1,
          });
        }
        return;
      }
      case 'interface_declaration':
      case 'type_alias_declaration':
      case 'enum_declaration': {
        const nameNode = getChildByField(node, 'name');
        if (nameNode) {
          const kind = node.type.replace('_declaration', '').replace('_alias', '');
          symbols.push({
            name: nameNode.text,
            kind,
            signature: firstLineSignature(node.text),
            startLine: node.startPosition.row + 1,
            endLine: node.endPosition.row + 1,
          });
        }
        return;
      }
      case 'lexical_declaration':
      case 'variable_declaration': {
        for (const child of namedChildrenOf(node)) {
          if (child.type === 'variable_declarator') {
            const nameNode = getChildByField(child, 'name');
            const valueNode = getChildByField(child, 'value');
            if (
              nameNode &&
              valueNode &&
              (valueNode.type === 'arrow_function' || valueNode.type === 'function_expression')
            ) {
              symbols.push({
                name: nameNode.text,
                kind: 'function',
                signature: firstLineSignature(node.text),
                startLine: node.startPosition.row + 1,
                endLine: node.endPosition.row + 1,
              });
            }
          }
        }
        return;
      }
      default: {
        for (const child of namedChildrenOf(node)) {
          visit(child, className);
        }
      }
    }
  };

  visit(root);
  return { symbols, imports };
}

function extractPhp(root: SyntaxNode): { symbols: ExtractedSymbol[]; imports: string[] } {
  const symbols: ExtractedSymbol[] = [];
  const imports: string[] = [];

  const visit = (node: SyntaxNode, className?: string) => {
    switch (node.type) {
      case 'namespace_use_declaration': {
        const text = node.text
          .replace(/^use\s+/i, '')
          .replace(/;\s*$/, '')
          .trim();
        if (text.length > 0) {
          imports.push(text);
        }
        return;
      }
      case 'class_declaration':
      case 'interface_declaration':
      case 'trait_declaration': {
        const nameNode = getChildByField(node, 'name');
        const clsName = nameNode?.text ?? 'AnonymousPhpClass';
        symbols.push({
          name: clsName,
          kind: node.type.replace('_declaration', ''),
          signature: firstLineSignature(node.text),
          startLine: node.startPosition.row + 1,
          endLine: node.endPosition.row + 1,
        });
        const body = getChildByField(node, 'body');
        if (body) {
          for (const child of namedChildrenOf(body)) {
            visit(child, clsName);
          }
        }
        return;
      }
      case 'method_declaration': {
        const nameNode = getChildByField(node, 'name');
        if (nameNode) {
          symbols.push({
            name: className ? `${className}::${nameNode.text}` : nameNode.text,
            kind: 'method',
            signature: firstLineSignature(node.text),
            startLine: node.startPosition.row + 1,
            endLine: node.endPosition.row + 1,
          });
        }
        return;
      }
      case 'function_definition': {
        const nameNode = getChildByField(node, 'name');
        if (nameNode) {
          symbols.push({
            name: nameNode.text,
            kind: 'function',
            signature: firstLineSignature(node.text),
            startLine: node.startPosition.row + 1,
            endLine: node.endPosition.row + 1,
          });
        }
        return;
      }
      default: {
        for (const child of namedChildrenOf(node)) {
          visit(child, className);
        }
      }
    }
  };

  visit(root);
  return { symbols, imports };
}

function extractDart(root: SyntaxNode): { symbols: ExtractedSymbol[]; imports: string[] } {
  const symbols: ExtractedSymbol[] = [];
  const imports: string[] = [];

  const visit = (node: SyntaxNode) => {
    switch (node.type) {
      case 'import_or_export': {
        const match = /['"]([^'"]+)['"]/.exec(node.text);
        if (match?.[1]) {
          imports.push(match[1]);
        }
        return;
      }
      case 'class_definition': {
        const nameNode = getChildByField(node, 'name');
        if (nameNode) {
          symbols.push({
            name: nameNode.text,
            kind: 'class',
            signature: firstLineSignature(node.text),
            startLine: node.startPosition.row + 1,
            endLine: node.endPosition.row + 1,
          });
        }
        for (const child of namedChildrenOf(node)) {
          visit(child);
        }
        return;
      }
      case 'function_signature':
      case 'method_signature': {
        const nameNode = getChildByField(node, 'name');
        if (nameNode) {
          symbols.push({
            name: nameNode.text,
            kind: node.type === 'function_signature' ? 'function' : 'method',
            signature: firstLineSignature(node.text),
            startLine: node.startPosition.row + 1,
            endLine: node.endPosition.row + 1,
          });
        }
        return;
      }
      default: {
        for (const child of namedChildrenOf(node)) {
          visit(child);
        }
      }
    }
  };

  visit(root);
  return { symbols, imports };
}

export async function parseSourceFile(content: string, language: string): Promise<ParsedFile> {
  const lines = content.split(/\r?\n/);
  const parser = await getParser(language);

  if (!parser) {
    return {
      symbols: [],
      chunks: buildFallbackChunks(content, language),
      imports: [],
    };
  }

  const tree = parser.parse(content);
  if (!tree) {
    return {
      symbols: [],
      chunks: buildFallbackChunks(content, language),
      imports: [],
    };
  }

  try {
    let extracted: { symbols: ExtractedSymbol[]; imports: string[] };
    if (language === 'php') {
      extracted = extractPhp(tree.rootNode);
    } else if (language === 'dart') {
      extracted = extractDart(tree.rootNode);
    } else {
      extracted = extractTsJs(tree.rootNode);
    }

    const chunks: ExtractedChunk[] = [];
    if (extracted.symbols.length === 0) {
      chunks.push(...buildFallbackChunks(content, language));
    } else {
      const sorted = [...extracted.symbols].sort((a, b) => a.startLine - b.startLine);
      for (const sym of sorted) {
        chunks.push(...splitLargeChunk(lines, sym.startLine, sym.endLine, sym.name, sym.kind));
      }
    }

    return {
      symbols: extracted.symbols,
      chunks,
      imports: [...new Set(extracted.imports)],
    };
  } finally {
    tree.delete();
  }
}
