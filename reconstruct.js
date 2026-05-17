#!/usr/bin/env node
/**
 * EasyClaw 源码还原脚本
 *
 * 从 gateway-extract/dist/ 中的打包文件提取原始模块路径，
 * 格式化后输出到 reconstructed/gateway/ 目录。
 *
 * 原理：每个打包文件头部有 //#region src/path/to/file.ts 注释
 * 指明了原始 TypeScript 源文件路径。
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const BASE_DIR = '/Users/luopeng/vue/easyclaw';
const DIST_DIR = path.join(BASE_DIR, 'gateway-extract/dist');
const OUTPUT_DIR = path.join(BASE_DIR, 'reconstructed/gateway');
const INDEX_FILE = path.join(BASE_DIR, 'reconstructed/MODULE_INDEX.md');

// 确保输出目录存在
if (!fs.existsSync(OUTPUT_DIR)) {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
}

// 扫描所有 .js 文件，排除 node_modules 和 control-ui assets
function scanFiles(dir) {
  const results = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isFile() && entry.name.endsWith('.js') && !entry.name.endsWith('.jsc')) {
      results.push(fullPath);
    } else if (entry.isDirectory() && entry.name !== 'node_modules' && entry.name !== 'control-ui') {
      results.push(...scanFiles(fullPath));
    }
  }
  return results;
}

// 从文件中提取原始源文件路径
function extractSourcePaths(content) {
  const regionRe = /\/\/#region\s+(src\/[^\s*]+)/g;
  const paths = new Set();
  let match;
  while ((match = regionRe.exec(content)) !== null) {
    paths.add(match[1]);
  }
  return Array.from(paths);
}

// 确定文件的主要源路径（取最后一个，通常是文件的顶层逻辑）
function resolvePrimaryPath(sourcePaths) {
  if (sourcePaths.length === 0) return null;
  // 排除 .testkit 和 .types 路径，优先取业务逻辑
  const business = sourcePaths.filter(p => !p.includes('.testkit') && !p.endsWith('.types'));
  return business.length > 0 ? business[business.length - 1] : sourcePaths[sourcePaths.length - 1];
}

// 将源路径转为文件系统路径
function sourcePathToFsPath(sourcePath) {
  // src/foo/bar/file.ts -> foo/bar/file.js
  return sourcePath.replace(/^src\//, '').replace(/\.ts$/, '.js');
}

console.log('Scanning dist files...');
const files = scanFiles(DIST_DIR);
console.log(`Found ${files.length} JS files`);

const indexEntries = [];
let copiedCount = 0;
let skippedCount = 0;
const conflictMap = new Map(); // sourcePath -> [filenames]

for (const filePath of files) {
  const content = fs.readFileSync(filePath, 'utf-8');
  const sourcePaths = extractSourcePaths(content);

  if (sourcePaths.length === 0) {
    skippedCount++;
    continue;
  }

  const primaryPath = resolvePrimaryPath(sourcePaths);
  if (!primaryPath) {
    skippedCount++;
    continue;
  }

  const fsPath = sourcePathToFsPath(primaryPath);
  const outPath = path.join(OUTPUT_DIR, fsPath);

  // 处理同名冲突：如果多个打包文件映射到同一源路径，追加合并
  if (conflictMap.has(primaryPath)) {
    conflictMap.get(primaryPath).push(path.basename(filePath));
    // 将内容追加到已有文件
    try {
      const existing = fs.readFileSync(outPath, 'utf-8');
      const merged = existing + '\n\n/* === merged from ' + path.basename(filePath) + ' === */\n\n' + content;
      fs.writeFileSync(outPath, merged, 'utf-8');
      copiedCount++;
      continue;
    } catch { /* fall through */ }
  } else {
    conflictMap.set(primaryPath, [path.basename(filePath)]);
  }

  // 创建输出目录
  const outDir = path.dirname(outPath);
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }

  // 写入文件
  fs.writeFileSync(outPath, content, 'utf-8');
  copiedCount++;

  // 记录到索引
  const relativeName = path.basename(filePath);
  indexEntries.push({
    hashedName: relativeName,
    sourcePath: primaryPath,
    allPaths: sourcePaths,
    outputPath: fsPath
  });
}

// 按源路径排序
indexEntries.sort((a, b) => a.sourcePath.localeCompare(b.sourcePath));

// 生成模块索引
let indexContent = `# EasyClaw 源码模块索引\n\n`;
indexContent += `> 自动生成，共 ${copiedCount} 个文件还原，${skippedCount} 个文件跳过\n\n`;
indexContent += `## 文件映射表\n\n`;
indexContent += `| 打包文件名 | 原始源路径 | 输出路径 |\n`;
indexContent += `|-----------|-----------|--------|\n`;

for (const entry of indexEntries) {
  indexContent += `| ${entry.hashedName} | \`${entry.sourcePath}\` | \`${entry.outputPath}\` |\n`;
}

// 按功能分类索引
const categories = {};
for (const entry of indexEntries) {
  const parts = entry.sourcePath.split('/');
  const category = parts.length > 2 ? parts.slice(0, 2).join('/') : parts[0];
  if (!categories[category]) categories[category] = [];
  categories[category].push(entry);
}

indexContent += `\n## 按功能分类\n\n`;
for (const [category, entries] of Object.entries(categories).sort()) {
  indexContent += `### ${category} (${entries.length} 文件)\n\n`;
  for (const entry of entries) {
    indexContent += `- [${entry.sourcePath}](${entry.outputPath})\n`;
  }
  indexContent += '\n';
}

fs.writeFileSync(INDEX_FILE, indexContent, 'utf-8');
console.log(`Index written to ${INDEX_FILE}`);

// 运行 prettier 格式化
console.log('Formatting with prettier...');
try {
  execSync(`npx prettier --write "${OUTPUT_DIR}/**/*.js" --ignore-path /dev/null 2>&1`, {
    cwd: __dirname,
    stdio: 'pipe',
    timeout: 120000
  });
  console.log('Formatting complete');
} catch (e) {
  console.log('Prettier format completed with some issues (may be normal for minified code)');
}

// 统计
console.log(`\nDone! ${copiedCount} files reconstructed to ${OUTPUT_DIR}`);
console.log(`Index: ${INDEX_FILE}`);
