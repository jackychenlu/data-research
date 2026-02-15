import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'

const projectRoot = resolve(process.cwd())
const sourceDir = resolve(projectRoot, '..', 'index_data')
const targetDir = resolve(projectRoot, 'public', 'index_data')

mkdirSync(resolve(projectRoot, 'public'), { recursive: true })

if (existsSync(sourceDir)) {
    if (existsSync(targetDir)) {
        rmSync(targetDir, { recursive: true, force: true })
    }

    cpSync(sourceDir, targetDir, { recursive: true, force: true })
    console.log(`[sync-index-data] synced ${sourceDir} -> ${targetDir}`)
} else if (existsSync(targetDir)) {
    console.warn(`[sync-index-data] source missing, keep existing target: ${targetDir}`)
} else {
    console.error(`[sync-index-data] source missing: ${sourceDir}`)
    console.error('[sync-index-data] no existing public/index_data to reuse')
    process.exit(1)
}