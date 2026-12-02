import { copyFile, mkdir, access, writeFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()
const wasmSource = join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm')
const wasmTarget = join(root, 'public', 'mediapipe', 'wasm')
const modelDir = join(root, 'public', 'models')
const modelPath = join(modelDir, 'hand_landmarker.task')
const modelUrl =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'

async function exists(path) {
  try {
    await access(path, constants.F_OK)
    return true
  } catch {
    return false
  }
}

async function copyWasm() {
  await mkdir(wasmTarget, { recursive: true })
  const files = [
    'vision_wasm_internal.js',
    'vision_wasm_internal.wasm',
    'vision_wasm_nosimd_internal.js',
    'vision_wasm_nosimd_internal.wasm',
  ]
  let copied = 0
  for (const file of files) {
    const source = join(wasmSource, file)
    if (await exists(source)) {
      await copyFile(source, join(wasmTarget, file))
      copied += 1
    }
  }
  if (copied === 0 && !(await exists(join(wasmTarget, 'vision_wasm_internal.wasm')))) {
    console.warn('[fikr] MediaPipe WASM files were not found. Run npm install before building.')
  }
}

async function downloadModel() {
  if (await exists(modelPath)) return
  await mkdir(modelDir, { recursive: true })
  console.log('[fikr] Downloading the hand landmark model (one time)…')
  try {
    const response = await fetch(modelUrl)
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const data = Buffer.from(await response.arrayBuffer())
    await writeFile(modelPath, data)
    console.log(`[fikr] Saved ${(data.length / 1024 / 1024).toFixed(1)} MB model.`)
  } catch (error) {
    console.warn(
      `[fikr] Could not download the hand model: ${error.message}. ` +
        'Hand control will show an offline notice until the file is placed in public/models/hand_landmarker.task.',
    )
  }
}

await copyWasm()
await downloadModel()
