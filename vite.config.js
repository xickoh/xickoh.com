import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const page = (path) => fileURLToPath(new URL(path, import.meta.url))

// Em dev, o Vite não serve o index.html das pastas de public/ (ex.: /barbearia/) e cai na timeline.
// Este middleware reescreve /pasta/ para /pasta/index.html quando o ficheiro existe; em produção o host já o faz.
const publicDirIndex = () => ({
  name: 'public-dir-index',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const [url, query = ''] = req.url.split('?')
      const dir = url.endsWith('/') ? url : `${url}/`
      if (dir !== '/' && existsSync(page(`./public${dir}index.html`))) {
        if (!url.endsWith('/')) {
          // /barbearia sem barra vai para /barbearia/, como faz o alojamento
          res.statusCode = 302
          res.setHeader('Location', `${dir}${query ? `?${query}` : ''}`)
          res.end()
          return
        }
        req.url = `${url}index.html${query ? `?${query}` : ''}`
      }
      next()
    })
  },
})

// Duas páginas: a timeline em / e a versão curta (o portfolio em lista) em /cv/.
export default defineConfig({
  plugins: [react(), publicDirIndex()],
  build: {
    rollupOptions: {
      input: { main: page('./index.html'), cv: page('./cv/index.html') },
    },
  },
})
