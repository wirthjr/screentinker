#!/usr/bin/env node
/**
 * Arco Indoor - Script de Persistência Anti-Update de Idioma PT-BR
 *
 * Garante que todas as traduções e customizações em Português do Brasil persistam
 * automaticamente após qualquer atualização via 'git pull', 'git merge' ou fetch upstream.
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const I18N_JS = path.join(ROOT, 'frontend', 'js', 'i18n.js');
const PT_JS = path.join(ROOT, 'frontend', 'js', 'i18n', 'pt.js');
const PT_ARCO_JS = path.join(ROOT, 'frontend', 'js', 'arco', 'pt-arco.js');

async function run() {
  console.log('🔄 [Arco Indoor] Verificando persistência de traduções PT-BR...');

  if (!fs.existsSync(PT_ARCO_JS)) {
    console.warn('⚠️ pt-arco.js não encontrado em frontend/js/arco/pt-arco.js');
    return;
  }

  // 1. Garantir que i18n.js importa e mescla pt-arco.js
  let i18nContent = fs.readFileSync(I18N_JS, 'utf8');
  if (!i18nContent.includes('ptArco')) {
    i18nContent = i18nContent.replace(
      "import pt from './i18n/pt.js';",
      "import ptBase from './i18n/pt.js';\nimport ptArco from './arco/pt-arco.js';\nconst pt = { ...ptBase, ...ptArco };"
    );
    fs.writeFileSync(I18N_JS, i18nContent, 'utf8');
    console.log('✅ i18n.js atualizado com camada de sobreposição ptArco.');
  }

  // 2. Mesclar chaves do pt-arco.js diretamente no pt.js para máxima compatibilidade
  const ptArcoModule = (await import('file://' + PT_ARCO_JS.replace(/\\/g, '/'))).default;
  let ptContent = fs.readFileSync(PT_JS, 'utf8');

  let added = 0;
  const additions = [];
  for (const [key, val] of Object.entries(ptArcoModule)) {
    const keyRegex = new RegExp(`^\\s*'${escapeRegex(key)}'\\s*:`, 'm');
    if (!keyRegex.test(ptContent)) {
      const safeKey = key.replace(/'/g, "\\'");
      additions.push(`  '${safeKey}': ${JSON.stringify(val)},\n`);
      added++;
    }
  }

  if (additions.length > 0) {
    const lastBrace = ptContent.lastIndexOf('};');
    if (lastBrace !== -1) {
      ptContent = ptContent.slice(0, lastBrace) + additions.join('') + ptContent.slice(lastBrace);
      fs.writeFileSync(PT_JS, ptContent, 'utf8');
      console.log(`✅ ${added} traduções do pt-arco.js mescladas ao pt.js.`);
    }
  } else {
    console.log('✅ pt.js já está 100% atualizado com todas as chaves.');
  }

  // 3. Garantir gancho git post-merge no repositório local
  setupGitHook();
}

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function setupGitHook() {
  const hooksDir = path.join(ROOT, '.git', 'hooks');
  if (!fs.existsSync(hooksDir)) return;

  const postMergeHook = path.join(hooksDir, 'post-merge');
  const hookScript = `#!/bin/sh\n# Arco Indoor - Post-merge hook para persistir traduções PT-BR\nnode scripts/persist-arco-i18n.js\n`;

  try {
    if (!fs.existsSync(postMergeHook) || !fs.readFileSync(postMergeHook, 'utf8').includes('persist-arco-i18n.js')) {
      fs.writeFileSync(postMergeHook, hookScript, { mode: 0o755 });
      console.log('✅ Git hook post-merge configurado para persistência automática.');
    }
  } catch (err) {
    // Ignora erro de permissão em Windows
  }
}

run().catch((err) => {
  console.error('Erro na persistência do i18n:', err);
});
