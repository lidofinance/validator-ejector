// Writes build-info.json from the Docker build args
import { writeFileSync } from 'node:fs'

const info = {
  version: process.env.BUILD_VERSION,
  branch: process.env.BUILD_BRANCH,
  commit: process.env.BUILD_COMMIT,
}

for (const [field, value] of Object.entries(info)) {
  if (!value) throw new Error(`BUILD_${field.toUpperCase()} is empty`)
}

writeFileSync('build-info.json', JSON.stringify(info))
