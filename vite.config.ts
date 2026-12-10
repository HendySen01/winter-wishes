import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

const browserTargets = [
  'chrome111',
  'edge111',
  'firefox114',
  'safari15.6',
  'ios15.6',
]

export default defineConfig({
  plugins: [vue()],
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
