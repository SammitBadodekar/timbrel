import js from '@eslint/js'
import tseslint from 'typescript-eslint'
export default tseslint.config({ ignores: ['src/routeTree.gen.ts', 'dist', 'node_modules'] }, js.configs.recommended, ...tseslint.configs.recommended, { files: ['**/*.{ts,tsx}'], rules: { '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }] } })
