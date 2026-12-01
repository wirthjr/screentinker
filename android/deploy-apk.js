#!/usr/bin/env node
/**
 * Script de Deploy do APK OTA — ScreenTinker Android
 *
 * Envia o APK de release (app/build/outputs/apk/release/app-release.apk) para o
 * DATA_DIR (/data) do container Docker na VPS, permitindo que TV Boxes instaladas
 * via sideload atualizem automaticamente via /api/update/check.
 *
 * Uso (na pasta screentinker/android):
 *   npm run deploy              # envia o app-release.apk atual como /data/ScreenTinker.apk
 *   npm run deploy:build        # compila assembleRelease e envia como /data/ScreenTinker.apk
 *   npm run deploy:beta         # envia como /data/ScreenTinker-beta.apk (dispositivos ota_beta=1)
 *   npm run deploy:beta:build   # compila assembleRelease e envia como /data/ScreenTinker-beta.apk
 */

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

function loadRootEnv() {
  const envPath = path.resolve(__dirname, '..', '..', '.env');
  const env = {};
  if (!fs.existsSync(envPath)) return env;
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const i = t.indexOf('=');
    if (i !== -1) env[t.slice(0, i).trim()] = t.slice(i + 1).trim();
  }
  return env;
}

function runInteractive(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: 'inherit', shell: false, ...opts });
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`'${cmd}' saiu com código ${code}`))));
    child.on('error', reject);
  });
}

function readApkMetadata(metadataPath) {
  if (!fs.existsSync(metadataPath)) return null;
  try {
    const data = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
    const el = Array.isArray(data.elements) ? data.elements[0] : null;
    if (!el) return null;
    return { versionName: el.versionName, versionCode: el.versionCode };
  } catch (_) {
    return null;
  }
}

async function main() {
  const startTime = Date.now();
  const env = loadRootEnv();

  const SSH_USER = process.env.SSH_USER || env.SSH_USER || 'root';
  const SSH_HOST = process.env.SSH_HOST || env.SSH_HOST || '187.53.109.33';
  const SSH_PORT = process.env.SSH_PORT || env.SSH_PORT || '49222';
  const DOCKER_SERVICE = process.env.DOCKER_SERVICE || env.DOCKER_SERVICE || 'indoor';
  const APP_URL = env.APP_URL || 'https://player.arcotech.api.br';

  const IS_BETA = process.argv.includes('--beta');
  const WITH_BUILD = process.argv.includes('--build');

  const targetName = IS_BETA ? 'ScreenTinker-beta.apk' : 'ScreenTinker.apk';
  const releaseDir = path.join(__dirname, 'app', 'build', 'outputs', 'apk', 'release');
  const apkPath = path.join(releaseDir, 'app-release.apk');
  const metadataPath = path.join(releaseDir, 'output-metadata.json');
  const remoteTmp = `/tmp/${targetName}`;

  try {
    if (WITH_BUILD) {
      console.log('🔨 [0/2] Compilando assembleRelease...');
      const isWin = process.platform === 'win32';
      const gradleCmd = isWin ? path.join(__dirname, 'gradlew.bat') : path.join(__dirname, 'gradlew');
      await runInteractive(gradleCmd, ['assembleRelease'], { cwd: __dirname, shell: isWin });
      console.log('    ✓ Build concluído.\n');
    }

    if (!fs.existsSync(apkPath)) {
      throw new Error(
        `APK não encontrado em ${apkPath}.\n` +
        'Execute "npm run build" ou "npm run deploy:build" antes de enviar.'
      );
    }

    const sizeMB = (fs.statSync(apkPath).size / (1024 * 1024)).toFixed(2);
    const meta = readApkMetadata(metadataPath);
    const versionLabel = meta ? `${meta.versionName} (code ${meta.versionCode})` : 'desconhecida';

    console.log('\n======================================================');
    console.log('  📱 ARCO INDOOR - DEPLOY DE APK OTA');
    console.log('======================================================');
    console.log(`  Versão:    ${versionLabel}`);
    console.log(`  Tamanho:   ${sizeMB} MB`);
    console.log(`  Canal:     ${IS_BETA ? 'beta' : 'stable'} (${targetName})`);
    console.log(`  Servidor:  ${SSH_USER}@${SSH_HOST}:${SSH_PORT}`);
    console.log(`  Serviço:   ${DOCKER_SERVICE}`);
    console.log('======================================================\n');

    console.log(`📤 [1/2] Enviando APK para ${SSH_USER}@${SSH_HOST}:${remoteTmp}...`);
    await runInteractive('scp', [
      '-P', SSH_PORT,
      '-o', 'BatchMode=yes',
      '-o', 'StrictHostKeyChecking=accept-new',
      apkPath,
      `${SSH_USER}@${SSH_HOST}:${remoteTmp}`,
    ]);
    console.log('    ✓ Transferido.\n');

    console.log(`⚙️  [2/2] Copiando para /data/${targetName} no container "${DOCKER_SERVICE}"...`);
    const remoteScript = [
      'set -e',
      `CID=$(docker ps -qf "name=${DOCKER_SERVICE}" | head -n 1)`,
      `if [ -z "$CID" ]; then echo "❌ Nenhum container em execução para '${DOCKER_SERVICE}'."; rm -f ${remoteTmp}; exit 1; fi`,
      `echo "-> Container: $CID"`,
      `docker cp ${remoteTmp} "$CID:/data/${targetName}"`,
      `rm -f ${remoteTmp}`,
      `docker exec "$CID" ls -lh "/data/${targetName}"`,
    ].join('\n');

    await runInteractive('ssh', [
      '-p', SSH_PORT,
      '-o', 'BatchMode=yes',
      '-o', 'StrictHostKeyChecking=accept-new',
      `${SSH_USER}@${SSH_HOST}`,
      remoteScript,
    ]);

    const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
    console.log('\n======================================================');
    console.log(`✅ APK PUBLICADO NO OTA em ${elapsed}s!`);
    console.log(`   O servidor atualiza o cache em até 60s (sem restart).`);
    console.log(`   Teste: ${APP_URL}/api/update/check?version=0.0.0`);
    console.log('======================================================\n');
  } catch (err) {
    console.error('\n❌ Erro durante o deploy do APK:', err.message);
    process.exit(1);
  }
}

main();
