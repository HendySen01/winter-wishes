import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import deployment from './vercel.json' with { type: 'json' }

const browserTargets = [
  'chrome111',
  'edge111',
  'firefox114',
  'safari15.6',
  'ios15.6',
]

export default defineConfig({
  plugins: [vue()],
  preview: {
    headers: Object.fromEntries(
      deployment.headers[0].headers.map(({ key, value }) => [key, value]),
    ),
  },
  build: {
    target: browserTargets,
    cssTarget: browserTargets,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'three-core', test: /three\/build\/three\.core\.js$/ },
            { name: 'three-webgl', test: /three\/build\/three\.module\.js$/ },
          ],
        },
      },
    },
  },
})
