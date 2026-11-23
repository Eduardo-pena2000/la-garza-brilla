const fs = require("fs");
const path = require("path");
const sharp = require("sharp");

// Explicitly exclude animation files to guarantee 100% animation quality
const EXCLUDED_EXTENSIONS = [".gif", ".lottie", ".svg", ".mp3", ".wav", ".json", ".ts", ".tsx", ".js", ".html", ".css"];

async function getAllFiles(dir, fileList = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "node_modules" && entry.name !== ".git" && entry.name !== "dist" && entry.name !== ".output") {
        getAllFiles(fullPath, fileList);
      }
    } else {
      fileList.push(fullPath);
    }
  }
  return fileList;
}

async function optimizeImage(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (EXCLUDED_EXTENSIONS.includes(ext)) {
    return { skipped: true, reason: "excluded extension" };
  }
  if (![".jpg", ".jpeg", ".png"].includes(ext)) {
    return { skipped: true, reason: "not an image" };
  }

  const origSize = fs.statSync(filePath).size;
  // If file is already tiny (< 25KB), skip to avoid diminishing returns
  if (origSize < 25 * 1024) {
    return { skipped: true, reason: "already small" };
  }

  try {
    let pipeline = sharp(filePath);
    const meta = await pipeline.metadata();

    // Determine target dimensions based on folder context
    let targetWidth = meta.width;
    let targetHeight = meta.height;

    const normPath = filePath.replace(/\\/g, "/");

    if (normPath.includes("public/cards")) {
      // Cards: standard card display in grid is ~90-250px. Max 640px width is ultra-sharp retina
      if (meta.width > 640) targetWidth = 640;
    } else if (normPath.includes("public/chests")) {
      // Chests: modals display at ~200-300px. Max 512px
      if (meta.width > 512) targetWidth = 512;
    } else if (normPath.includes("public/images/icon-")) {
      // UI action button icons: displayed at ~48-80px. Max 256px
      if (meta.width > 256) targetWidth = 256;
    } else if (normPath.includes("public/wallpapers")) {
      // Wallpapers: Fullscreen mobile background. Max 1080px
      if (meta.width > 1080) targetWidth = 1080;
    }

    if (targetWidth < meta.width) {
      pipeline = pipeline.resize({ width: targetWidth, withoutEnlargement: true });
    }

    let outBuffer;
    if (ext === ".jpg" || ext === ".jpeg") {
      outBuffer = await pipeline
        .jpeg({ quality: 84, mozjpeg: true, progressive: true })
        .toBuffer();
    } else if (ext === ".png") {
      outBuffer = await pipeline
        .png({ quality: 90, compressionLevel: 9, palette: true })
        .toBuffer();
    }

    if (outBuffer && outBuffer.length < origSize) {
      fs.writeFileSync(filePath, outBuffer);
      return {
        optimized: true,
        origSize,
        newSize: outBuffer.length,
        saved: origSize - outBuffer.length,
      };
    } else {
      return { skipped: true, reason: "no size reduction" };
    }
  } catch (err) {
    return { skipped: true, reason: err.message };
  }
}

async function run() {
  const targets = [
    path.resolve(__dirname, "../public/cards"),
    path.resolve(__dirname, "../public/chests"),
    path.resolve(__dirname, "../public/images"),
    path.resolve(__dirname, "../public/wallpapers"),
    path.resolve(__dirname, "../public/stickers"),
    path.resolve(__dirname, "../public/roulette"),
    path.resolve(__dirname, "../src/assets"),
  ];

  let totalOrig = 0;
  let totalNew = 0;
  let count = 0;

  console.log("=== INICIANDO OPTIMIZACIÓN DE IMÁGENES ESTÁTICAS ===");
  console.log("(Animaciones .gif, .lottie, .svg completamente excluidas)");

  for (const dir of targets) {
    if (!fs.existsSync(dir)) continue;
    const files = await getAllFiles(dir);
    for (const file of files) {
      const res = await optimizeImage(file);
      if (res.optimized) {
        count++;
        totalOrig += res.origSize;
        totalNew += res.newSize;
        const rel = path.relative(path.resolve(__dirname, ".."), file);
        const origKb = (res.origSize / 1024).toFixed(0);
        const newKb = (res.newSize / 1024).toFixed(0);
        const pct = (((res.origSize - res.newSize) / res.origSize) * 100).toFixed(0);
        console.log(`✓ ${rel}: ${origKb}KB -> ${newKb}KB (-${pct}%)`);
      }
    }
  }

  const savedMb = ((totalOrig - totalNew) / (1024 * 1024)).toFixed(2);
  const origMb = (totalOrig / (1024 * 1024)).toFixed(2);
  const newMb = (totalNew / (1024 * 1024)).toFixed(2);

  console.log("\n=== RESUMEN DE OPTIMIZACIÓN ===");
  console.log(`Imágenes optimizadas: ${count}`);
  console.log(`Tamaño original: ${origMb} MB`);
  console.log(`Tamaño optimizado: ${newMb} MB`);
  console.log(`Espacio total liberado: ${savedMb} MB (-${(((totalOrig - totalNew) / totalOrig) * 100).toFixed(1)}%)`);
}

run();
