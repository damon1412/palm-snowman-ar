import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  plugins: [{
    name: 'snow-offline',
    apply: 'build',
    writeBundle({dir}) {
      const files = readdirSync(dir,{recursive:true,withFileTypes:true})
        .filter(entry => entry.isFile())
        .map(entry => join(entry.parentPath,entry.name).slice(dir.length+1).replaceAll('\\','/'))
        .filter(file => !['.nojekyll','_headers','winter.png','sw.js'].includes(file))
        .sort();
      const worker = readFileSync('src/sw.js','utf8');
      const hash = createHash('sha256').update(worker);
      for (const file of files) hash.update(file).update(readFileSync(join(dir,file)));
      const version = hash.digest('hex').slice(0,20);
      writeFileSync(join(dir,'sw.js'),
        'const VERSION = '+JSON.stringify(version)+';\nconst FILES = '+JSON.stringify(files)+';\n'+worker);
    }
  }],
  server: {
    port: 5173,
    strictPort: false,
  },
  build: {
    rolldownOptions: { input: ['index.html', 'play.html'] }, chunkSizeWarningLimit: 1200,
  },
});
