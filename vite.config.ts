/// <reference types="vitest" />

import legacy from '@vitejs/plugin-legacy'
import vue from '@vitejs/plugin-vue'
import path from 'path'
import { defineConfig } from 'vitest/config'


import pkg from './package.json' with { type: 'json' }
import splitIonic from './scripts/vite-plugin-split-ionic'

// https://vitejs.dev/config/
export default defineConfig({
    plugins: [
        vue({
            template: {
                compilerOptions: {
                    // Strip HTML comments from the compiled output so internal dev notes
                    // don't leak into the shipped DOM (visible via browser devtools).
                    comments: false,
                },
            },
        }),
        splitIonic(),
        legacy()
    ],
    css: {
        modules: {
            generateScopedName: process.env.NODE_ENV === 'production'
                ? '[hash:base64:8]'
                : '[name]__[local]___[hash:base64:5]'
        }
    },

    optimizeDeps: {
        include: ['vue-advanced-cropper'],
    },
    resolve: {
        alias: {
            '@': path.resolve(__dirname, './src'),
        },
    },
    define: {
        __APP_VERSION__: JSON.stringify(pkg.version),
    },
    build: {
        minify: 'terser',
        terserOptions: {
            compress: {
                keep_fnames: false,
                keep_classnames: false,
            },
            mangle: {
                keep_fnames: false,
                keep_classnames: false,
                reserved: [
                    // html5-qrcode related names
                    'Html5Qrcode',
                    'Html5QrcodeScanner',
                    'Html5QrcodeScanType',
                    'Html5QrcodeSupportedFormats',
                    'QrDimensions',
                    'QrDimensionFunction',
                    'CameraDevice',
                    'Html5QrcodeResult',
                    'Html5QrcodeError',
                    'Html5QrcodeErrorFactory',
                    'Html5QrcodeCameraScanConfig',
                    'Html5QrcodeFileScanConfig',
                    'Html5QrcodeFullConfig',
                    'QrcodeSuccessCallback',
                    'QrcodeErrorCallback',
                    'Html5QrcodeConfigs',
                    // ZXing related (used internally by html5-qrcode)
                    'BrowserMultiFormatReader',
                    'MultiFormatReader',
                    'BarcodeFormat',
                    'DecodeHintType',
                    'Exception',
                    'ChecksumException',
                    'FormatException',
                    'NotFoundException',
                    'ReaderException',
                    // Common method names that shouldn't be mangled
                    'start',
                    'stop',
                    'clear',
                    'scanFile',
                    'scanFileV2',
                    'getState',
                    'getCameras',
                    'render',
                ],
            },
        },
        rollupOptions: {
            output: {
                manualChunks(id) {
                    // Isolate html5-qrcode in its own chunk to reduce minification impact.
                    if (/[\\/]node_modules[\\/]html5-qrcode[\\/]/.test(id)) return 'html5-qrcode'
                    // Rollup adds a manual chunk's dependencies to that chunk, so Rollup's
                    // shared CommonJS helper (used by main code too) ended up inside
                    // html5-qrcode, and every launch loaded all 340 KB of it just for that.
                    if (id === '\0commonjsHelpers.js') return 'commonjs-helpers'
                },
            },
        },
    },
    test: {
        globals: true,
        environment: 'jsdom',
        setupFiles: ['./tests/setup.ts'],
    },
})
